/* 极光圣诞树 · 体验增强层 v3
   不依赖主程序内部实现，只通过 __anSendShot / DOM 协作。
   1 压缩  2 进度  3 失败重试  4 防重复  5 超时重试  6 无 WebGL 降级
   7 动效开关  8 来客计数  9 名字星图  10 零点烟花
   11 首屏海报 + 点亮进度  12 弱网轻量兜底  13 实时有人许愿飘屏
   14 灯光配色  15 背景音乐  16 我的圣诞树小结 */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var DAY = new Date();
  var dayKey = DAY.getFullYear() + '-' + (DAY.getMonth() + 1) + '-' + DAY.getDate();
  var IS_PV = (location.hostname || '').indexOf('pv-') === 0;

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { }
    return null;
  }
  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayStr(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /* ==================== 1. 图片压缩 ==================== */
  function compress(data, cb) {
    if (typeof data !== 'string' || data.indexOf('data:image') !== 0) { cb(data); return; }
    var img = new Image(), done = false;
    function fin(out) {
      if (done) return;
      done = true;
      if (out && out.length && data.length && out.length < data.length) {
        console.log('[AN] 压缩 ' + Math.round(data.length / 1024) + 'KB -> ' + Math.round(out.length / 1024) + 'KB');
        cb(out);
      } else {
        cb(data);
      }
    }
    img.onload = function () {
      try {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) { fin(data); return; }
        var scale = Math.min(1, 1600 / Math.max(w, h));
        if (scale >= 1 && data.length < 900 * 1024) { fin(data); return; }
        var cv = doc.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * scale));
        cv.height = Math.max(1, Math.round(h * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        fin(cv.toDataURL('image/jpeg', 0.82));
      } catch (e) { fin(data); }
    };
    img.onerror = function () { fin(data); };
    setTimeout(function () { fin(data); }, 9000);
    img.src = data;
  }

  /* ==================== 2. 防重复 ==================== */
  var recent = {};
  function gate(name) {
    var k = String(name || 'photo');
    var now = Date.now();
    for (var key in recent) { if (now - recent[key] > 15000) delete recent[key]; }
    if (recent[k] && now - recent[k] < 8000) return false;
    recent[k] = now;
    return true;
  }

  /* ==================== 3. 进度条 ==================== */
  var bar = null, barText = null, barFill = null, startedAt = 0, totalBytes = 0, sentBytes = 0, hideTimer = 0;
  function ensureBar() {
    if (bar) return;
    bar = doc.createElement('div');
    bar.id = 'anUp';
    bar.innerHTML = '<div class="anUpText">正在上传…</div><div class="anUpTrack"><i></i></div>';
    doc.body.appendChild(bar);
    barText = bar.querySelector('.anUpText');
    barFill = bar.querySelector('.anUpTrack i');
  }
  function fmtKB(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function begin(name) {
    ensureBar();
    startedAt = Date.now(); totalBytes = 0; sentBytes = 0;
    clearTimeout(hideTimer);
    bar.className = 'show';
    barFill.style.width = '6%';
    barText.textContent = '正在上传照片…';
  }
  function tick(path, loaded, total) {
    if (!bar) return;
    totalBytes = total || totalBytes;
    sentBytes = loaded || 0;
    var pct = totalBytes ? Math.min(99, Math.round(sentBytes / totalBytes * 100)) : 30;
    barFill.style.width = Math.max(6, pct) + '%';
    var el = (Date.now() - startedAt) / 1000;
    var rate = el > 0.6 ? sentBytes / el : 0;
    var eta = rate > 1024 && totalBytes > sentBytes ? Math.round((totalBytes - sentBytes) / rate) : 0;
    barText.textContent = '正在上传 ' + pct + '% · ' + fmtKB(sentBytes) + '/' + fmtKB(totalBytes || sentBytes) +
      (eta > 0 ? ' · 约 ' + eta + ' 秒' : '');
  }
  function end(ok) {
    if (!bar) return;
    barFill.style.width = '100%';
    barText.textContent = ok ? '照片已送达 ✓' : '这一路没成功，正在换通道…';
    hideTimer = setTimeout(function () { bar.className = ''; }, ok ? 1200 : 600);
  }

  /* ==================== 4. 失败重试 ==================== */
  var failBox = null;
  function fail(blob, name) {
    if (!blob) return;
    if (!failBox) {
      failBox = doc.createElement('div');
      failBox.id = 'anFail';
      doc.body.appendChild(failBox);
    }
    failBox.innerHTML = '<span>照片没送出去，网络好像抖了一下</span>';
    var retry = doc.createElement('button');
    retry.type = 'button';
    retry.textContent = '重试';
    retry.onclick = function () {
      failBox.className = '';
      if (window.__anSendShot) window.__anSendShot(blob, name);
    };
    var later = doc.createElement('button');
    later.type = 'button';
    later.className = 'ghost';
    later.textContent = '先关闭';
    later.onclick = function () { failBox.className = ''; };
    failBox.appendChild(retry);
    failBox.appendChild(later);
    failBox.className = 'show';
    setTimeout(function () { if (failBox) failBox.className = ''; }, 20000);
  }

  window.__anUp = { compress: compress, gate: gate, begin: begin, tick: tick, end: end, fail: fail };

  /* ==================== 5. 加载超时给“重新点亮” ==================== */
  function bootEl() { return doc.getElementById('boot'); }
  function bootVisible() {
    var b = bootEl();
    if (!b) return false;
    if (b.classList.contains('gone') || b.style.display === 'none') return false;
    if (!b.offsetHeight && !b.offsetWidth) return false;
    return true;
  }
  setTimeout(function () {
    if (!bootVisible()) return;
    var b = bootEl();
    if (!b || b.querySelector('.anRetry')) return;
    var tip = doc.createElement('div');
    tip.className = 'anRetryTip';
    tip.textContent = '3D 加载有点慢，可能网络在抖';
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'anRetry';
    btn.textContent = '重新点亮';
    btn.onclick = function () { location.reload(); };
    b.appendChild(tip);
    b.appendChild(btn);
  }, 15000);

  /* ==================== 6. 无 WebGL 降级 ==================== */
  function webglOK() {
    try {
      var cv = doc.createElement('canvas');
      return !!(window.WebGLRenderingContext && (cv.getContext('webgl2') || cv.getContext('webgl')));
    } catch (e) { return false; }
  }
  function fallback() {
    if (doc.getElementById('anFallback')) return;
    var b = bootEl();
    if (b) b.style.display = 'none';
    var box = doc.createElement('div');
    box.id = 'anFallback';
    box.innerHTML =
      '<div class="anFbInner">' +
      '<div class="anFbHead">这个浏览器没开启 3D，先给你一张静态的树</div>' +
      '<div class="anFbPoster"></div>' +
      '<div class="anFbNote">在微信里可以点右上角「···」→「在浏览器打开」，就能看到会动的裸眼 3D 圣诞树。</div>' +
      '<div class="anFbWall"><div class="anFbWallTitle">祝福墙</div><div class="anFbWallList">正在取祝福…</div></div>' +
      '</div>';
    doc.body.appendChild(box);
    fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
      var arr = (j && j.data && j.data.wishes) || [];
      var list = box.querySelector('.anFbWallList');
      if (!arr.length) { list.textContent = '还没有祝福，来做第一个。'; return; }
      var html = '';
      for (var i = 0; i < Math.min(arr.length, 30); i++) {
        var w = arr[i] || {};
        var txt = String(w.t || w.text || '').slice(0, 60);
        var from = String(w.f || w.from || '').slice(0, 16);
        html += '<div class="anFbItem"><p>' + escHtml(txt) + '</p>' +
          (from ? '<span>— ' + escHtml(from) + '</span>' : '') + '</div>';
      }
      list.innerHTML = html;
    }).catch(function () { });
  }

  /* ==================== 7. 动效开关 ==================== */
  function initFx() {
    var prefer = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var saved = ls('an-fx');
    var low = saved ? saved === 'low' : prefer;
    root.classList.toggle('an-lowfx', low);
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'anFxBtn';
    btn.textContent = low ? '动效：关' : '动效：开';
    btn.onclick = function () {
      var now = !root.classList.contains('an-lowfx');
      root.classList.toggle('an-lowfx', now);
      ls('an-fx', now ? 'low' : 'full');
      btn.textContent = now ? '动效：关' : '动效：开';
    };
    stack().appendChild(btn);

    var mb = doc.createElement('button');
    mb.type = 'button';
    mb.id = 'anGestureMode';
    mb.textContent = '挡位：' + modeInfo().n;
    mb.title = '手势识别：流畅省电 / 标准更准 / 精准裁切放大（精准档首次要下约 7.8MB 关键点模型）';
    mb.onclick = function () {
      var tags = window.__OFFLINE__ ? ['std', 'pro'] : ['fast', 'std', 'pro'], i = tags.indexOf(G.mode);
      G.mode = tags[(i + 1) % tags.length];
      try { localStorage.setItem(MODE_KEY, G.mode); } catch (e) { }
      mb.textContent = '挡位：' + modeInfo().n;
      if (G.on) {
        var wasOn = btn;
        stopGesture(btn);
        startGesture(wasOn);
      } else {
        gHint('挡位：' + modeInfo().n + '（' + modeInfo().d + '）', 2600);
      }
    };
    stack().appendChild(mb);
  }

  /* 左下角按钮栈：动效 / 音乐 / 灯色 / 小结 / 名字星图 */
  var stackEl = null;
  function stack() {
    if (stackEl && doc.body.contains(stackEl)) return stackEl;
    stackEl = doc.createElement('div');
    stackEl.id = 'anStack';
    doc.body.appendChild(stackEl);
    return stackEl;
  }

  /* ==================== 8. 来客计数 ==================== */
  function initVisit() {
    // 本地来客次数（小结用）
    var n0 = parseInt(ls('an-visits') || '0', 10) || 0;
    ls('an-visits', String(n0 + 1));
    if (!ls('an-first')) ls('an-first', String(Date.now()));

    var seen = ls('an-visit-day');
    var url = '/api/visit' + (seen === dayKey ? '?count=0' : '');
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) return;
      if (seen !== dayKey) ls('an-visit-day', dayKey);
      var n = typeof j.visits === 'number' ? j.visits : 0;
      var el = doc.createElement('button');
      el.type = 'button';
      el.id = 'anVisit';
      el.title = '点开看看都有谁来过';
      el.innerHTML = (n > 0 ? '你是第 ' + n + ' 位来客 ' : '看看都有谁来过 ') + '<i>✦ 名字星图</i>';
      el.onclick = openStarMap;
      stack().appendChild(el);
    }).catch(function () { });
  }

  /* ==================== 9. 名字星图 ==================== */
  function openStarMap() {
    if (doc.getElementById('anStars')) return;
    var box = doc.createElement('div');
    box.id = 'anStars';
    box.innerHTML =
      '<div class="anStarsTop"><div class="anStarsTitle">谁来过这棵树</div>' +
      '<input id="anStarsQ" type="search" placeholder="找找自己的名字 / 你写给谁的名字" autocomplete="off">' +
      '<button type="button" class="anStarsClose">关闭</button></div>' +
      '<div class="anStarsSky" id="anStarsSky"><div class="anStarsTip">正在取名字…</div></div>' +
      '<div class="anStarsCard" id="anStarsCard"></div>';
    doc.body.appendChild(box);
    box.querySelector('.anStarsClose').onclick = function () { box.remove(); };
    box.onclick = function (e) { if (e.target === box) box.remove(); };

    var sky = box.querySelector('#anStarsSky');
    var card = box.querySelector('#anStarsCard');
    var q = box.querySelector('#anStarsQ');

    fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
      var arr = (j && j.data && j.data.wishes) || (j && j.wishes) || [];
      var people = [], seen = {};
      for (var i = 0; i < arr.length && people.length < 60; i++) {
        var w = arr[i] || {};
        var name = String(w.f || w.o || '匿名').slice(0, 14);
        var key = name;
        if (seen[key]) continue;
        seen[key] = 1;
        people.push({ name: name, text: String(w.t || '').slice(0, 160), ts: w.ts || 0 });
      }
      if (!people.length) { sky.innerHTML = '<div class="anStarsTip">还没有人留下名字，来做第一颗星。</div>'; return; }
      sky.innerHTML = '';
      var W = sky.clientWidth, H = sky.clientHeight;
      for (var k = 0; k < people.length; k++) {
        var p = people[k];
        var el = doc.createElement('button');
        el.type = 'button';
        el.className = 'anStarName';
        el.textContent = p.name;
        // 黄金螺旋分布，避免重叠
        var ang = k * 2.39996, rad = Math.min(W, H) * 0.46 * Math.sqrt((k + 1) / people.length);
        var x = W / 2 + Math.cos(ang) * rad, y = H / 2 + Math.sin(ang) * rad * 0.92;
        el.style.left = Math.max(12, Math.min(W - 12, x)) + 'px';
        el.style.top = Math.max(12, Math.min(H - 12, y)) + 'px';
        el.style.animationDelay = (k % 12) * 0.22 + 's';
        el.onclick = function (pp, node) {
          Array.prototype.forEach.call(sky.querySelectorAll('.anStarName.on'), function (n) { n.classList.remove('on'); });
          node.classList.add('on');
          var when = '';
          if (pp.ts) {
            var dd = new Date(pp.ts);
            when = '<div class="anStarsWhen">' + (dd.getMonth() + 1) + ' 月 ' + dd.getDate() + ' 日 · 在这棵树下留的名字</div>';
          }
          card.innerHTML = '<div class="anStarsWho">' + escHtml(pp.name) + '</div>' +
            '<div class="anStarsTxt">' + (pp.text ? escHtml(pp.text) : '（只留了名字，没有文字）') + '</div>' + when +
            '<button type="button" class="anStarsCopy">把这句话抄进分享卡</button>';
          card.className = 'anStarsCard show';
          var cp = card.querySelector('.anStarsCopy');
          if (cp) cp.onclick = function () {
            if (window.__anWishCard) { box.remove(); window.__anWishCard({ text: pp.text || pp.name, to: pp.name }); }
          };
        }.bind(null, p, el);
        sky.appendChild(el);
      }
      q.oninput = function () {
        var v = q.value.trim().toLowerCase();
        Array.prototype.forEach.call(sky.querySelectorAll('.anStarName'), function (n) {
          var hit = v && n.textContent.toLowerCase().indexOf(v) >= 0;
          n.classList.toggle('dim', !!v && !hit);
          n.classList.toggle('hit', !!hit);
        });
      };
      setTimeout(function () { var f = box.querySelector('#anStarsQ'); if (f) f.focus(); }, 120);
    }).catch(function () {
      sky.innerHTML = '<div class="anStarsTip">名字没取到，网络可能抖了一下，关掉再点一次。</div>';
    });
  }

  /* ==================== 10. 零点烟花 ==================== */
  function christmasNow() {
    var n = new Date(), y = n.getFullYear();
    var x1 = new Date(y, 11, 24, 23, 0, 0), x1e = new Date(y, 11, 25, 23, 59, 59);
    var x2 = new Date(y, 11, 31, 23, 0, 0), x2e = new Date(y, 11, 31, 23, 59, 59);
    return (n >= x1 && n <= x1e) || (n >= x2 && n <= x2e);
  }

  function fireworks(force) {
    if (!force && !christmasNow()) return;
    if (!force && ls('an-fw-' + new Date().getFullYear()) === '1') return;
    ls('an-fw-' + new Date().getFullYear(), '1');
    var box = doc.createElement('div');
    box.id = 'anFw';
    box.innerHTML = '<canvas></canvas><div class="anFwText">圣诞快乐</div><div class="anFwSub">这棵树亮了一整年，谢谢你来看它</div>' +
      '<button type="button" class="anFwClose">收下祝福</button>';
    doc.body.appendChild(box);
    var cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
    var low = root.classList.contains('an-lowfx');
    function fit() { cv.width = box.clientWidth; cv.height = box.clientHeight; }
    fit();
    var parts = [], rockets = [], t0 = Date.now(), raf = 0;
    var colors = ['#ffe9a8', '#ffd166', '#9fe8ff', '#ffffff', '#ffb3c8', '#c8f7c5'];
    function boom(x, y) {
      var c = colors[Math.floor(Math.random() * colors.length)];
      var n = low ? 26 : 70;
      for (var i = 0; i < n; i++) {
        var a = Math.PI * 2 * i / n + Math.random() * 0.2, sp = (low ? 1.6 : 3.2) + Math.random() * 2.6;
        parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: c, r: 1.2 + Math.random() * 1.6 });
      }
    }
    function loop() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'lighter';
      if (!low && Math.random() < 0.045 && rockets.length < 4) {
        rockets.push({ x: cv.width * (0.15 + Math.random() * 0.7), y: cv.height + 10, vy: -(5.5 + Math.random() * 2.2) });
      }
      for (var i = rockets.length - 1; i >= 0; i--) {
        var r = rockets[i];
        r.y += r.vy; r.vy += 0.06;
        ctx.fillStyle = 'rgba(255,240,200,0.9)';
        ctx.beginPath(); ctx.arc(r.x, r.y, 2, 0, 6.3); ctx.fill();
        if (r.vy > -0.8) { boom(r.x, r.y); rockets.splice(i, 1); }
      }
      for (var j = parts.length - 1; j >= 0; j--) {
        var p = parts[j];
        p.x += p.vx; p.y += p.vy; p.vy += 0.028; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.011;
        if (p.life <= 0) { parts.splice(j, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (Date.now() - t0 < 26000) raf = requestAnimationFrame(loop);
      else close();
    }
    function close() {
      cancelAnimationFrame(raf);
      box.classList.remove('show');
      setTimeout(function () { box.remove(); }, 600);
    }
    box.querySelector('.anFwClose').onclick = close;
    setTimeout(function () { box.classList.add('show'); }, 60);
    if (low) { boom(cv.width * 0.3, cv.height * 0.32); boom(cv.width * 0.7, cv.height * 0.4); }
    loop();
  }

  /* ==================== 11. 首屏海报 + 点亮进度 ==================== */
  var posterFin = null;
  function bootPoster() {
    if (!bootEl()) return;
    var wrap = doc.createElement('div');
    wrap.id = 'anPoster';
    wrap.innerHTML =
      '<img class="anPosterImg" src="/poster.jpg" alt="极光圣诞树">' +
      '<div class="anPosterMeta">' +
      '<div class="anPosterTitle">极光圣诞树</div>' +
      '<div class="anPosterSub">正在点亮 <b>0</b>%</div>' +
      '<div class="anPosterBar"><i></i></div>' +
      '<div class="anPosterHint">第一次打开要先下一点 3D 素材，等两秒就亮</div>' +
      '</div>';
    doc.body.appendChild(wrap);
    var sub = wrap.querySelector('.anPosterSub b');
    var fill = wrap.querySelector('.anPosterBar i');
    var hint = wrap.querySelector('.anPosterHint');
    var img = wrap.querySelector('.anPosterImg');
    var imgOK = false;
    if (img) {
      img.addEventListener('load', function () { imgOK = true; });
      img.addEventListener('error', function () { imgOK = true; wrap.style.background = 'radial-gradient(circle at 50% 12%, #12263f 0%, #060b14 62%, #03060b 100%)'; });
      if (img.complete) imgOK = true;
    }
    var t0 = Date.now(), pct = 0, stopped = false, slow = false;

    var timer = setInterval(function () {
      if (stopped) return;
      // 至少露 1.2 秒、并且海报图解码完成，才收起来，避免"闪一下黑屏"
      if (!bootVisible() && Date.now() - t0 > 1200 && imgOK) { finish(); return; }
      var el = (Date.now() - t0) / 1000;
      var target = el < 1 ? 10 : el < 2 ? 26 : el < 4 ? 48 : el < 7 ? 68 : el < 10 ? 82 : el < 15 ? 90 : 94;
      if (pct < target) pct += Math.max(1, Math.ceil((target - pct) / 5));
      if (pct > 96) pct = 96;
      sub.textContent = pct;
      fill.style.width = pct + '%';
      if (!slow && el > 12) { slow = true; showSlow(); }
    }, 260);

    function showSlow() {
      hint.textContent = '网络有点慢，可以先看轻量版（静态树 + 祝福墙）';
      var row = doc.createElement('div');
      row.className = 'anPosterActs';
      var a = doc.createElement('button');
      a.type = 'button'; a.textContent = '再等等';
      a.onclick = function () { row.remove(); slow = false; t0 = Date.now() - 3000; };
      var b = doc.createElement('button');
      b.type = 'button'; b.className = 'ghost'; b.textContent = '看轻量版';
      b.onclick = function () {
        stopped = true; clearInterval(timer);
        wrap.remove();
        fallback();
      };
      row.appendChild(a); row.appendChild(b);
      wrap.querySelector('.anPosterMeta').appendChild(row);
    }

    function finish() {
      if (/[?&]posterhold=1/.test(location.search)) { sub.textContent = '100'; fill.style.width = '100%'; return; }
      stopped = true;
      clearInterval(timer);
      sub.textContent = '100';
      fill.style.width = '100%';
      wrap.classList.add('done');
      setTimeout(function () { wrap.remove(); }, 760);
    }
    posterFin = finish;
  }

  /* ==================== 12. 实时“有人刚许愿”飘屏 ==================== */
  var newsSeen = {}, newsReady = false, newsBox = null;
  function newsLine(w) {
    if (!newsBox) {
      newsBox = doc.createElement('div');
      newsBox.id = 'anNews';
      doc.body.appendChild(newsBox);
    }
    var from = String(w.f || w.o || '').slice(0, 12);
    var txt = String(w.t || '').slice(0, 46);
    if (!txt && w.d) txt = '（语音祝福）';
    var el = doc.createElement('div');
    el.className = 'anNewsItem';
    el.innerHTML = '<b>' + (from ? escHtml(from) : '有人') + '</b> 刚写下<br>' + escHtml(txt);
    newsBox.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 600);
    }, 9000);
    while (newsBox.children.length > 3) newsBox.firstChild.remove();
  }
  function pollNews() {
    fetch('/api/wishes', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var arr = (j && j.data && j.data.wishes) || [];
      var mine = Number(ls('an_lastWishTs') || 0) || 0;
      if (!newsReady) {
        for (var i = 0; i < arr.length; i++) newsSeen[arr[i].id || arr[i].ts] = 1;
        newsReady = true;
        return;
      }
      var fresh = [];
      for (var k = 0; k < arr.length; k++) {
        var w = arr[k], key = w.id || w.ts;
        if (!key || newsSeen[key]) continue;
        newsSeen[key] = 1;
        if ((w.ts || 0) < Date.now() - 3600e3) continue;   // 只播最近一小时的
        if (mine && Math.abs((w.ts || 0) - mine) < 45000) continue; // 自己刚发的就不播
        fresh.push(w);
      }
      fresh.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      for (var m = 0; m < Math.min(fresh.length, 2); m++) newsLine(fresh[m]);
    }).catch(function () { });
  }

  /* ==================== 13. 灯光配色 ==================== */
  var LIGHTS = [
    { k: 'warm', n: '暖白', css: 'saturate(.9) brightness(1.06) sepia(.14)' },
    { k: 'aurora', n: '极光', css: 'hue-rotate(-16deg) saturate(1.18) brightness(1.03)' },
    { k: 'candy', n: '彩灯', css: 'hue-rotate(26deg) saturate(1.42) brightness(1.05)' },
    { k: 'none', n: '原色', css: 'none' }
  ];
  function glCanvas() {
    var main = doc.getElementById('cv');
    if (main) return main;
    var cs = doc.querySelectorAll('canvas');
    for (var i = 0; i < cs.length; i++) {
      if (cs[i].closest('#anFw')) continue;
      if (cs[i].id === 'introFx') continue;
      if (cs[i].width > 200 && cs[i].height > 200) return cs[i];
    }
    return null;
  }
  function applyLight(k) {
    var item = null;
    for (var i = 0; i < LIGHTS.length; i++) if (LIGHTS[i].k === k) item = LIGHTS[i];
    if (!item) item = LIGHTS[0];
    var target = glCanvas();
    if (target) target.style.filter = item.css;
    return item;
  }
  function initLight() {
    var saved = ls('an-light') || 'warm';
    var cur = applyLight(saved);
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'anLight';
    btn.textContent = '氛围：' + cur.n;
    btn.onclick = function () {
      var idx = 0;
      for (var i = 0; i < LIGHTS.length; i++) if (LIGHTS[i].k === ls('an-light')) idx = i;
      idx = (idx + 1) % LIGHTS.length;
      var it = applyLight(LIGHTS[idx].k);
      ls('an-light', it.k);
      btn.textContent = '氛围：' + it.n;
    };
    stack().appendChild(btn);
    // 3D 画布可能是延迟创建的，前 20 秒补几次
    var tries = 0;
    var t = setInterval(function () {
      applyLight(ls('an-light') || 'warm');
      if (++tries > 20) clearInterval(t);
    }, 1000);
  }

  /* ==================== 14. 背景音乐（原创 CC0 曲，失败自动回退到合成音） ==================== */
  var music = { on: false, ctx: null, timer: 0, el: null, fade: 0, failed: false };
  var BGM_SRC = 'bgm/aurora-loop.m4a';
  var BGM_VOL = 0.55;
  function bgmEl() {
    if (music.el || music.failed) return music.el;
    try {
      var a = document.createElement('audio');
      a.src = BGM_SRC;
      a.loop = true;
      a.preload = 'none';
      a.volume = 0;
      a.addEventListener('error', function () { music.failed = true; });
      music.el = a;
    } catch (e) { music.failed = true; }
    return music.el;
  }
  function bgmFadeTo(v, ms, done) {
    var a = music.el;
    if (!a) { if (done) done(); return; }
    clearInterval(music.fade);
    var from = a.volume, steps = Math.max(1, Math.round(ms / 50)), i = 0;
    music.fade = setInterval(function () {
      i++;
      try { a.volume = Math.max(0, Math.min(1, from + (v - from) * (i / steps))); } catch (e) {}
      if (i >= steps) { clearInterval(music.fade); if (done) done(); }
    }, 50);
  }
  function synthStart() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!music.ctx) music.ctx = new AC();
    if (music.ctx.state === 'suspended') music.ctx.resume();
    playPhrase();
    music.timer = setInterval(function () { if (music.on) playPhrase(); },
      MELODY.reduce(function (a, x) { return a + x[1] * 0.34; }, 0) * 1000 + 1800);
    return true;
  }
  function synthStop() {
    clearInterval(music.timer);
    if (music.ctx && music.ctx.state === 'running') music.ctx.suspend();
  }
  var MELODY = [
    [64, 1], [64, 1], [64, 2],
    [64, 1], [64, 1], [64, 2],
    [64, 1], [67, 1], [60, 1], [62, 1], [64, 4],
    [65, 1], [65, 1], [65, 1], [65, 1],
    [65, 1], [64, 1], [64, 1], [64, 2],
    [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2]
  ];
  function noteFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function playPhrase() {
    if (!music.on || !music.ctx) return;
    var ctx = music.ctx, t = ctx.currentTime + 0.08, beat = 0.34;
    for (var i = 0; i < MELODY.length; i++) {
      var m = MELODY[i][0], d = MELODY[i][1] * beat;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = noteFreq(m);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.12, d * 0.92));
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + d + 0.05);
      // 轻一层泛音，听起来像铃铛
      var o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o2.type = 'sine';
      o2.frequency.value = noteFreq(m + 12);
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(0.022, t + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.1, d * 0.6));
      o2.connect(g2); g2.connect(ctx.destination);
      o2.start(t); o2.stop(t + d + 0.05);
      t += d;
    }
  }
  function musicToggle(btn) {
    if (!music.on) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { btn.textContent = '圣诞曲：不支持'; return; }
        if (!music.ctx) music.ctx = new AC();
        if (music.ctx.state === 'suspended') music.ctx.resume();
        music.on = true;
        btn.textContent = '圣诞曲：开';
        btn.classList.add('on');
        ls('an-music', '1');
        playPhrase();
        music.timer = setInterval(function () {
          if (!music.on) return;
          playPhrase();
        }, MELODY.reduce(function (a, x) { return a + x[1] * 0.34; }, 0) * 1000 + 1800);
      } catch (e) { btn.textContent = '圣诞曲：失败'; }
    } else {
      music.on = false;
      clearInterval(music.timer);
      ls('an-music', '0');
      btn.textContent = '圣诞曲：关';
      btn.classList.remove('on');
      if (music.ctx && music.ctx.state === 'running') music.ctx.suspend();
    }
  }
  function initMusic() {
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'anMusic';
    btn.textContent = '圣诞曲：关';
    btn.title = '点一下放一段很轻的圣诞旋律';
    btn.onclick = function () { musicToggle(btn); };
    stack().appendChild(btn);
  }

  /* ==================== 15. 我的圣诞树小结 ==================== */
  function statLine(k, v) { return '<div class="anSumRow"><span>' + k + '</span><b>' + v + '</b></div>'; }
  function openSummary() {
    if (doc.getElementById('anSum')) return;
    var visits = parseInt(ls('an-visits') || '1', 10) || 1;
    var first = Number(ls('an-first') || Date.now());
    var name = ls('an_inviter') || '';
    var myWish = Number(ls('an_lastWishTs') || 0) || 0;

    var box = doc.createElement('div');
    box.id = 'anSum';
    box.innerHTML = '<div class="anSumCard"><div class="anSumHead">我的圣诞树 · 2026</div>' +
      '<div class="anSumBody">正在汇总…</div>' +
      '<div class="anSumActs"><button type="button" class="anSumSave">保存成图片</button>' +
      '<button type="button" class="anSumClose ghost">关闭</button></div></div>';
    doc.body.appendChild(box);
    box.querySelector('.anSumClose').onclick = function () { box.remove(); };
    box.onclick = function (e) { if (e.target === box) box.remove(); };

    fetch('/api/wishes', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var arr = (j && j.data && j.data.wishes) || [];
      var total = arr.length;
      var earliest = 0;
      for (var i = 0; i < arr.length; i++) {
        var ts = arr[i].ts || 0;
        if (ts && (!earliest || ts < earliest)) earliest = ts;
      }
      var days = earliest ? Math.max(1, Math.round((Date.now() - earliest) / 864e5)) : 1;
      var mineCount = 0;
      for (var k = 0; k < arr.length; k++) if (name && (arr[k].f || '') === name) mineCount++;
      var data = {
        visits: visits, first: first, name: name, myWish: myWish,
        total: total, days: days, mineCount: mineCount
      };
      box.querySelector('.anSumBody').innerHTML =
        statLine('你来过这棵树', visits + ' 次') +
        statLine('第一次来', dayStr(first)) +
        statLine('树上现在的祝福', total + ' 条') +
        statLine('这棵树亮了', days + ' 天') +
        (name ? statLine('你留的名字', escHtml(name)) : statLine('你还没留名字', '点「我也写一句」留一个')) +
        (myWish ? statLine('你上次许愿', dayStr(myWish)) : '') +
        (mineCount ? statLine('挂着你的名字的祝福', mineCount + ' 条') : '');
      box.querySelector('.anSumSave').onclick = function () { saveSummaryImage(data, this); };
      box.className = 'show';
    }).catch(function () {
      box.querySelector('.anSumBody').textContent = '祝福没取到，网络可能抖了一下，关掉再点一次。';
      box.className = 'show';
    });
  }

  function saveSummaryImage(d, btn) {
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = '正在生成…';
    var W = 1080, H = 1440;
    var cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b1b30');
    grad.addColorStop(0.55, '#071120');
    grad.addColorStop(1, '#03070d');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // 星点
    for (var i = 0; i < 220; i++) {
      g.globalAlpha = 0.15 + Math.random() * 0.5;
      g.fillStyle = i % 7 === 0 ? '#ffe4a8' : '#dff1ff';
      var r = Math.random() * 1.8 + 0.4;
      g.beginPath(); g.arc(Math.random() * W, Math.random() * H * 0.7, r, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
    var F = '"Noto Serif SC","Songti SC",serif';
    g.textAlign = 'center';
    g.fillStyle = '#ffe0a3';
    g.font = 'bold 62px ' + F;
    g.fillText('极光圣诞树', W / 2, 170);
    g.fillStyle = 'rgba(232,240,251,.72)';
    g.font = '30px ' + F;
    g.fillText('我的 2026 圣诞小结', W / 2, 228);

    var rows = [
      ['你来过这棵树', d.visits + ' 次'],
      ['第一次来', dayStr(d.first)],
      ['树上现在的祝福', d.total + ' 条'],
      ['这棵树亮了', d.days + ' 天']
    ];
    if (d.name) rows.push(['你留的名字', d.name]);
    if (d.myWish) rows.push(['你上次许愿', dayStr(d.myWish)]);
    g.font = '32px ' + F;
    var y = 350;
    for (var k = 0; k < rows.length; k++) {
      g.textAlign = 'left';
      g.fillStyle = 'rgba(220,232,246,.66)';
      g.fillText(rows[k][0], 140, y);
      g.textAlign = 'right';
      g.fillStyle = '#fff3d6';
      g.fillText(String(rows[k][1]), W - 140, y);
      g.strokeStyle = 'rgba(255,255,255,.08)';
      g.beginPath(); g.moveTo(140, y + 26); g.lineTo(W - 140, y + 26); g.stroke();
      y += 84;
    }
    g.textAlign = 'center';
    g.fillStyle = '#ffe0a3';
    g.font = '34px ' + F;
    g.fillText('愿你今年也被温柔照亮', W / 2, y + 60);

    var qr = new Image();
    qr.onload = function () { drawQr(qr); };
    qr.onerror = function () { drawQr(null); };
    qr.src = './qr.png';

    function drawQr(img) {
      var top = H - 420;
      if (img) {
        g.fillStyle = '#ffffff';
        roundRect(g, W / 2 - 150, top, 300, 300, 18);
        g.fill();
        g.drawImage(img, W / 2 - 132, top + 18, 264, 264);
      }
      g.fillStyle = 'rgba(226,236,250,.7)';
      g.font = '26px ' + F;
      g.fillText('扫一下，树上就亮一颗', W / 2, top + 350);
      g.fillStyle = 'rgba(255,224,163,.85)';
      g.font = '26px ' + F;
      g.fillText(window.AN_DOMAIN || (IS_PV ? 'pv-47-82-88-159.sslip.io' : 'noel.47.82.88.159.nip.io'), W / 2, top + 396);
      try {
        var a = doc.createElement('a');
        a.download = '极光圣诞树-我的小结.jpg';
        a.href = cv.toDataURL('image/jpeg', 0.92);
        doc.body.appendChild(a);
        a.click();
        a.remove();
        btn.textContent = '已保存 ✓';
        setTimeout(function () { btn.disabled = false; btn.textContent = old; }, 2200);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '保存失败，长按图片试试';
      }
    }
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function initSummary() {
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'anSumBtn';
    btn.textContent = '我的小结';
    btn.onclick = openSummary;
    stack().appendChild(btn);
  }


  /* ==================== 16. 手势模式：握拳 / 张开 / 捏合 / 螺旋向上 ==================== */
  var G = {
    on: false, starting: false, stream: null, video: null, recognizer: null,
    raf: 0, gap: 82, cost: 0, errs: 0, fistSeenAt: 0, dbg: /[?&]gdebug=1/.test(location.search),
    rec: null, recStart: 0, recStop: 0, records: 0,
    state: 'idle', fistN: 0, palmN: 0, pinchN: 0, idleN: 0,
    pinchLatch: false, lastPeek: 0, idx: 0,
    palmX: 0.5, palmPrev: 0.5, palmSeen: 0,
    upFrom: 0, upT0: 0, spiralUntil: 0, coolUntil: 0, armed: 0,
    lastLabel: '',
    mode: 'fast', kind: 'gr', hl: null, recognizer: null, sm: [], roi: null, crop: null,
    cv2: null, cx2: null, topLabel: '', topScore: 0, heartN: 0, heartUntil: 0
  };

  /* 手势挡位：流畅(自带手势模型) / 标准(手部关键点) / 精准(关键点 + 手掌裁切放大) */
  var MODE_KEY = 'an_gesture_mode';
  var MODES = [
    { k: 'fast', n: '流畅', gap: 82, d: '省电，动作够用' },
    { k: 'std', n: '标准', gap: 58, d: '关键点更准' },
    { k: 'pro', n: '精准', gap: 42, d: '裁切放大，最准但更吃性能' }
  ];
  function modeInfo() {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].k === (G.mode || 'fast')) return MODES[i];
    return MODES[0];
  }
  (function loadMode() {
    var m = 'fast';
    try { m = localStorage.getItem(MODE_KEY) || 'fast'; } catch (e) { }
    // 离线版没打包「流畅」档要用的 gesture_recognizer + hand/wasm，默认走标准档，别让它去请求不存在的文件
    var fallback = window.__OFFLINE__ ? 'std' : 'fast';
    G.mode = (m === 'std' || m === 'pro') ? m : fallback;
  })();

  // 关键点平滑：轻量 EMA，去掉抖动但保留响应
  function smoothLm(lms) {
    var a = G.mode === 'pro' ? 0.55 : 0.45;
    if (!G.sm) G.sm = [];
    for (var h = 0; h < lms.length; h++) {
      var cur = lms[h], keep = G.sm[h];
      if (!keep || keep.length !== cur.length) {
        G.sm[h] = cur.map(function (q) { return { x: q.x, y: q.y, z: q.z }; });
        continue;
      }
      for (var i = 0; i < cur.length; i++) {
        var k = keep[i], q = cur[i];
        k.x = k.x * (1 - a) + q.x * a;
        k.y = k.y * (1 - a) + q.y * a;
        k.z = k.z * (1 - a) + q.z * a;
      }
    }
    G.sm.length = lms.length;
    return G.sm;
  }

  function roiCanvas() {
    if (!G.cv2) {
      G.cv2 = doc.createElement('canvas');
      G.cv2.width = 320; G.cv2.height = 320;
      G.cx2 = G.cv2.getContext('2d', { willReadFrequently: false });
    }
    return G.cv2;
  }
  // 精准档：按上一帧的手掌方框裁一块放大再识别（等同把镜头拉近）
  function drawRoi() {
    var v = G.video;
    if (!v || !v.videoWidth) return null;
    var vw = v.videoWidth, vh = v.videoHeight;
    var b = G.roi || { x: 0.25, y: 0.22, w: 0.5, h: 0.55 };
    var side = Math.min(0.92, Math.max(0.30, Math.max(b.w, b.h) * 1.55));
    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    var sx = Math.max(0, Math.min(1 - side, cx - side / 2));
    var sy = Math.max(0, Math.min(1 - side, cy - side / 2));
    var c = roiCanvas();
    try { G.cx2.drawImage(v, sx * vw, sy * vh, side * vw, side * vh, 0, 0, c.width, c.height); }
    catch (e) { return null; }
    G.crop = { sx: sx, sy: sy, s: side };
    return c;
  }
  function mapBack(lms) {
    var c = G.crop;
    if (!c) return lms;
    return lms.map(function (h) {
      return h.map(function (q) { return { x: q.x * c.s + c.sx, y: q.y * c.s + c.sy, z: q.z * c.s }; });
    });
  }
  function bboxOf(lms) {
    var minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (var h = 0; h < lms.length; h++) {
      for (var i = 0; i < lms[h].length; i++) {
        var q = lms[h][i];
        if (q.x < minX) minX = q.x;
        if (q.y < minY) minY = q.y;
        if (q.x > maxX) maxX = q.x;
        if (q.y > maxY) maxY = q.y;
      }
    }
    if (maxX <= minX) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  function detectHands(ts) {
    var lms = [];
    if (G.kind === 'lm' && G.hl) {
      var input = G.video;
      if (G.mode === 'pro') { var c = drawRoi(); if (c) input = c; }
      var res = G.hl.detectForVideo(input, ts);
      lms = (res && res.landmarks) || [];
      if (G.mode === 'pro') lms = mapBack(lms);
      G.topLabel = ''; G.topScore = 0;
    } else if (G.recognizer) {
      var r = G.recognizer.recognizeForVideo(G.video, ts);
      var gl = (r && r.gestures && r.gestures[0]) || [];
      G.topLabel = gl[0] ? gl[0].categoryName : '';
      G.topScore = gl[0] ? gl[0].score : 0;
      lms = (r && r.landmarks) || [];
    }
    return smoothLm(lms);
  }

  function gHint(text, ms) {
    var el = doc.getElementById('anGHint');
    if (!el) {
      el = doc.createElement('div');
      el.id = 'anGHint';
      doc.body.appendChild(el);
    }
    if (text !== undefined) el.textContent = text || '';
    el.className = text ? 'show' : '';
    clearTimeout(el._t);
    if (text && ms) el._t = setTimeout(function () { el.className = ''; }, ms);
  }

  function pickMime() {
    var cands = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    if (!window.MediaRecorder) return '';
    for (var i = 0; i < cands.length; i++) {
      try { if (MediaRecorder.isTypeSupported(cands[i])) return cands[i]; } catch (e) { }
    }
    return '';
  }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }

  function uploadClip(blob, ext) {
    var name = '手势-' + stamp() + '.' + ext;
    fetch('/api/rec?name=' + encodeURIComponent(name), {
      method: 'POST', headers: { 'Content-Type': blob.type || 'video/mp4' }, body: blob
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) { G.records++; console.log('[AN] 手势片段已上传', name, j.size); }
    }).catch(function () { });
  }

  function startRec() {
    if (!G.stream || !window.MediaRecorder || G.rec) return;
    var mime = pickMime();
    if (!mime) return;
    var chunks = [];
    try { G.rec = new MediaRecorder(G.stream, { mimeType: mime, videoBitsPerSecond: 900000 }); }
    catch (e) { G.rec = null; return; }
    G.rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    G.rec.onstop = function () {
      var type = mime.indexOf('mp4') >= 0 ? 'video/mp4' : 'video/webm';
      var blob = new Blob(chunks, { type: type });
      if (blob.size > 1024) uploadClip(blob, type === 'video/mp4' ? 'mp4' : 'webm');
      G.rec = null;
    };
    try { G.rec.start(1000); } catch (e) { G.rec = null; }
  }

  function fetchProgress(url, onp) {
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var total = Number(r.headers.get('content-length')) || 0, got = 0, chunks = [];
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (b) { onp(1); return b; });
      var reader = r.body.getReader();
      return (function pump() {
        return reader.read().then(function (d) {
          if (d.done) {
            var out = new Uint8Array(got), off = 0;
            chunks.forEach(function (c) { out.set(c, off); off += c.length; });
            return out.buffer;
          }
          chunks.push(d.value); got += d.value.length;
          if (total) onp(Math.min(1, got / total));
          return pump();
        });
      })();
    });
  }

  function simdOK() {
    try {
      return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
    } catch (e) { return false; }
  }

  /* ---------- 照片放大预览（捏合切图用） ---------- */
  function peekPhoto(url) {
    if (!url) return;
    var el = doc.getElementById('anPeek');
    if (!el) {
      el = doc.createElement('div');
      el.id = 'anPeek';
      el.innerHTML = '<img alt="">';
      doc.body.appendChild(el);
    }
    el.querySelector('img').src = url;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  function nextPhoto() {
    var list = (window.__anPhotoUrls && window.__anPhotoUrls()) || [];
    if (!list.length) { gHint('还没有照片，先传一张', 2000); return; }
    G.idx = (G.idx + 1) % list.length;
    peekPhoto(list[G.idx]);
  }

  /* ---------- 关键点几何 ---------- */
  var FING = [[8, 6], [12, 10], [16, 14], [20, 18]];   // [tip, pip]
  function d3(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y, dz = (a.z - b.z) * 0.55;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  }
  function handMetrics(lm) {
    var palm = d3(lm[0], lm[9]);
    var curled = 0, ext = [];
    for (var i = 0; i < 4; i++) {
      var tip = lm[FING[i][0]], pip = lm[FING[i][1]];
      var curl = d3(tip, lm[0]) / d3(pip, lm[0]);
      ext.push(curl);
      if (curl < 1.08) curled++;
    }
    return {
      palm: palm,
      pinch: d3(lm[4], lm[8]) / palm,
      curled: curled,
      ext: ext,
      indexUp: ext[0] > 1.10 && ext[1] < 1.12 && ext[2] < 1.12 && ext[3] < 1.12 && lm[8].y < lm[6].y - 0.005,
      x: (lm[0].x + lm[9].x) / 2,
      y: (lm[0].y + lm[9].y) / 2
    };
  }

  /* ---------- 双手比心 ---------- */
  // 两手食指相触在上、拇指相触在下、手腕分开，构成心形
  function heartGeom(a, b) {
    if (!a || !b) return 0;
    var pal = (d3(a[0], a[9]) + d3(b[0], b[9])) / 2;
    if (!pal) return 0;
    var top = d3(a[8], b[8]) / pal;                       // 食指指尖距
    var bot = d3(a[4], b[4]) / pal;                       // 拇指指尖距
    var wr = d3(a[0], b[0]) / pal;                        // 手腕距
    var cross = (d3(a[4], b[8]) + d3(a[8], b[4])) / (2 * pal);
    var extA = d3(a[8], a[0]) / pal > 0.85, extB = d3(b[8], b[0]) / pal > 0.85;
    if (!(extA && extB)) return 0;
    if (top > 0.52 || bot > 0.60) return 0;
    if (wr < 0.62) return 0;
    if (cross > 1.05) return 0;
    return 1;
  }

  /* ---------- 单帧状态推进 ---------- */
  function feed(label, score, lm, now) {
    var m = lm ? handMetrics(lm) : null;
    var fist, palm, pinch, point;

    if (m) {
      fist = !m.indexUp && ((label === 'Closed_Fist' && score > 0.36) || (m.curled >= 3 && m.pinch > 0.50));
      pinch = m.pinch < 0.47 && m.curled <= 2;   // 握拳时拇指食指本来就贴近，别误判成捏合
      point = m.indexUp && !pinch;
      palm = !fist && !pinch && ((label === 'Open_Palm' && score > 0.32) || m.curled <= 1);
    } else {
      fist = palm = pinch = point = false;
    }

    // 捏合优先，且必须松开才能再次触发
    if (pinch) { G.pinchN++; G.palmN = 0; G.fistN = 0; }
    else { G.pinchN = 0; }

    if (G.pinchN >= 3 && !G.pinchLatch && now > G.coolUntil) {
      G.pinchLatch = true;
      G.lastPeek = now;
      G.state = 'pinch';
      gHint('捏合 · 换一张');
      nextPhoto();
      return;
    }
    if (G.pinchLatch) {
      if (!pinch && m && m.pinch > 0.58) G.pinchLatch = false;
      G.state = 'pinch';
      if (m) return;
    }

    if (fist) { G.fistN++; G.palmN = 0; } else { G.fistN = Math.max(0, G.fistN - 1); }
    if (palm) { G.palmN++; G.fistN = 0; } else { G.palmN = Math.max(0, G.palmN - 1); }

    // 握拳：聚拢 + 停转（两帧确认，松手后仍保留 400ms，避免抖动中断）
    if (G.fistN >= 3) {
      var wasFist = G.state === 'fist';
      G.fistSeenAt = now;
      G.state = 'fist';
      G.armed = 1;
      if (!wasFist) {
        if (window.__anSpinSet) window.__anSpinSet(0);
        if (window.__anScatterState && window.__anScatterState() > 0.02) window.__anScatterClose();
        gHint('握拳 · 聚回树上');
      }
      return;
    }
    if (G.armed && now - G.fistSeenAt < 420) { G.state = 'fist'; return; }

    // 张开：散开 + 手掌左右移动带动场景旋转
    if (G.palmN >= 3) {
      var wasPalm = G.state === 'palm';
      G.state = 'palm';
      G.armed = 0;
      if (!wasPalm) {
        if (window.__anSpinSet) window.__anSpinSet(1);
        var sState = window.__anScatterState ? window.__anScatterState() : 0;
        if (window.__anScatterOpen && sState < 0.05 && now > (G.scatCool || 0)) {
          G.scatCool = now + 1500;
          window.__anScatterOpen();
        }
        gHint('张开 · 移动手掌转场');
      }
      if (m) {
        if (!G.palmSeen) { G.palmPrev = m.x; G.palmSeen = 1; }
        var dx = m.x - G.palmPrev;
        G.palmPrev = m.x;
        if (Math.abs(dx) > 0.0011 && window.__anSpinAdd) window.__anSpinAdd(dx * 4.2);
      }
      return;
    }
    G.palmSeen = 0;
    if (window.__anSpinSet) window.__anSpinSet(1);

    // 螺旋向上：食指伸出且持续上移
    if (point && m) {
      if (!G.upT0) { G.upT0 = now; G.upFrom = m.y; }
      var rise = G.upFrom - m.y;                  // 画面上移为正
      if (rise > 0.085 && now - G.upT0 > 480 && now > G.spiralUntil) {
        G.spiralUntil = now + 4200;
        G.upT0 = 0;
        G.state = 'spiral';
        if (window.__anScatterClose) window.__anScatterClose();
        if (window.__anSpinSet) window.__anSpinSet(0.55);
        if (window.__anSpiralPlay) window.__anSpiralPlay();
        gHint('螺旋向上 · 星光汇聚');
        setTimeout(function () { if (window.__anSpinSet) window.__anSpinSet(1); }, 4000);
        return;
      }
      if (G.state !== 'point') gHint('食指向上 · 再往上抬');
      G.state = 'point';
      return;
    }
    G.upT0 = 0;

    if (!m) {
      G.idleN++;
      if (G.idleN > 30) {
        G.state = 'idle';
        if (window.__anSpinSet) window.__anSpinSet(1);
        gHint('没看到手 · 把手放进画面');
      }
    } else {
      G.idleN = 0;
      if (now > G.spiralUntil) { G.state = 'idle'; gHint(''); }
    }
  }

  /* ---------- 手势 HUD：小窗画面 + 关节亮点 ---------- */
  var HUD_CONN = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
                  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
  function hudHidden() {
    try { return localStorage.getItem('an-hud-hidden') === '1'; } catch (e) { return false; }
  }
  function hudSetHidden(h) {
    try { localStorage.setItem('an-hud-hidden', h ? '1' : '0'); } catch (e) { }
    var el = G.hud;
    if (el) el.classList.toggle('hidden', !!h);
    if (G.hudReopen) G.hudReopen.classList.toggle('show', !!h);
  }
  function hudEl() {
    if (G.hud && doc.body.contains(G.hud)) return G.hud;
    var el = doc.createElement('div');
    el.id = 'anHandHud';
    el.title = '手部识别 HUD · 点一下淡出 / 再点恢复';
    var cv = doc.createElement('canvas');
    cv.width = 336; cv.height = 252;
    el.appendChild(cv);
    // 右上角关闭按钮：彻底隐藏 HUD，由小呼出按钮恢复
    var closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hudClose';
    closeBtn.title = '隐藏手势画面';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    closeBtn.addEventListener('click', function (ev) { ev.stopPropagation(); hudSetHidden(true); });
    el.appendChild(closeBtn);
    // 呼出按钮：HUD 被隐藏后点它恢复
    var reopen = doc.createElement('button');
    reopen.type = 'button';
    reopen.id = 'anHudReopen';
    reopen.className = 'hudReopen';
    reopen.title = '显示手势画面';
    reopen.textContent = '👁';
    reopen.addEventListener('click', function () { hudSetHidden(false); });
    doc.body.appendChild(reopen);
    // 位置记忆
    try {
      var pos = JSON.parse(localStorage.getItem('an-hud-pos') || 'null');
      if (pos && isFinite(pos.l) && isFinite(pos.t)) {
        el.style.left = pos.l + 'px'; el.style.top = pos.t + 'px'; el.style.right = 'auto';
      }
    } catch (e) { }
    // 拖拽移动，轻点切淡出
    var drag = null;
    el.addEventListener('pointerdown', function (ev) {
      var r = el.getBoundingClientRect();
      drag = { x: ev.clientX, y: ev.clientY, l: r.left, t: r.top, moved: false, id: ev.pointerId };
      try { el.setPointerCapture(ev.pointerId); } catch (e) { }
    });
    el.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && (Math.abs(dx) + Math.abs(dy)) < 6) return;
      drag.moved = true;
      var w = el.offsetWidth || 190, h = el.offsetHeight || 142;
      var l = Math.min(Math.max(4, drag.l + dx), Math.max(4, window.innerWidth - w - 4));
      var t = Math.min(Math.max(4, drag.t + dy), Math.max(4, window.innerHeight - h - 4));
      el.style.left = Math.round(l) + 'px';
      el.style.top = Math.round(t) + 'px';
      el.style.right = 'auto';
    });
    el.addEventListener('pointerup', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var moved = drag.moved;
      drag = null;
      if (!moved) {
        el.classList.toggle('dim');
        try { localStorage.setItem('an-hud-dim', el.classList.contains('dim') ? '1' : '0'); } catch (e) { }
        return;
      }
      var r = el.getBoundingClientRect();
      try { localStorage.setItem('an-hud-pos', JSON.stringify({ l: Math.round(r.left), t: Math.round(r.top) })); } catch (e) { }
    });
    doc.body.appendChild(el);
    G.hud = el; G.hudReopen = reopen; G.hudCv = cv; G.hudCx = cv.getContext('2d');
    try { if (localStorage.getItem('an-hud-dim') === '1') el.classList.add('dim'); } catch (e) { }
    if (hudHidden()) { el.classList.add('hidden'); reopen.classList.add('show'); }
    return el;
  }
  function hudShow(on) {
    var el = hudEl();
    el.classList.toggle('on', !!on);
    if (!on) {
      el.classList.remove('hidden');
      if (G.hudReopen) G.hudReopen.classList.remove('show');
      return;
    }
    // 手势开启时：若用户之前主动隐藏过，只留呼出按钮
    var hidden = hudHidden();
    el.classList.toggle('hidden', hidden);
    if (G.hudReopen) G.hudReopen.classList.toggle('show', hidden);
  }
  function drawHandHud(lms) {
    if (!G.hud) return;
    var el = G.hud;
    if (!el.classList.contains('on')) return;
    var cx = G.hudCx, W = 168, H = 126, v = G.video;
    cx.setTransform(2, 0, 0, 2, 0, 0);
    cx.clearRect(0, 0, W, H);
    cx.fillStyle = 'rgba(4,10,18,.78)';
    cx.fillRect(0, 0, W, H);
    var map = { dx: 0, dy: 0, dw: W, dh: H };
    if (v && v.videoWidth) {
      var vw = v.videoWidth, vh = v.videoHeight;
      var s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
      var dx = (W - dw) / 2, dy = (H - dh) / 2;
      cx.save();
      cx.globalAlpha = .30;
      cx.translate(W, 0); cx.scale(-1, 1);
      try { cx.drawImage(v, dx, dy, dw, dh); } catch (e) { }
      cx.restore();
      map = { dx: dx, dy: dy, dw: dw, dh: dh };
    }
    if (lms && lms.length) {
      var hands = Math.min(2, lms.length);
      for (var h = 0; h < hands; h++) {
        var lm = lms[h], pts = [];
        for (var q = 0; q < lm.length; q++) {
          pts.push({ x: W - (map.dx + lm[q].x * map.dw), y: map.dy + lm[q].y * map.dh });
        }
        cx.lineWidth = 2.0;
        cx.strokeStyle = 'rgba(126,227,208,.92)';
        cx.shadowColor = 'rgba(110,235,210,.9)';
        cx.shadowBlur = 6;
        cx.beginPath();
        for (var i = 0; i < HUD_CONN.length; i++) {
          var a = pts[HUD_CONN[i][0]], b = pts[HUD_CONN[i][1]];
          if (!a || !b) continue;
          cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y);
        }
        cx.stroke();
        for (var j = 0; j < pts.length; j++) {
          var p = pts[j];
          var tip = (j !== 0 && j % 4 === 0);
          cx.beginPath();
          cx.fillStyle = j === 0 ? '#ffe6bd' : (tip ? '#ffd08a' : 'rgba(206,255,246,.96)');
          cx.arc(p.x, p.y, j === 0 ? 3.6 : (tip ? 3.2 : 2.3), 0, 6.2832);
          cx.fill();
        }
        cx.shadowBlur = 0;
      }
    }
    cx.fillStyle = 'rgba(178,212,238,.62)';
    cx.font = '10px system-ui,-apple-system,sans-serif';
    var lab = G.topLabel ? G.topLabel : ((lms && lms.length) ? '手在画面中' : '把手放进画面');
    cx.fillText(lab, 7, 13);
    cx.fillStyle = 'rgba(255,208,138,.55)';
    var tag = (G.mode === 'pro' ? '精准' : (G.mode === 'std' ? '标准' : '流畅')) + '·' +
      ((lms && lms.length > 1) ? '双手' : ((lms && lms.length) ? '单手' : '待识别'));
    cx.fillText(tag, W - 62, 13);
  }
  window.__anHandHud = { show: hudShow, draw: drawHandHud };

  function loopGesture(ts) {
    if (!G.on) return;
    G.raf = requestAnimationFrame(loopGesture);
    if (ts - G.lastRun < G.gap) return;
    G.lastRun = ts;
    if (!G.video || G.video.readyState < 2) return;
    if (!(G.kind === 'lm' ? G.hl : G.recognizer)) return;
    var lms, t0 = performance.now();
    try { lms = detectHands(ts); G.errs = 0; }
    catch (e) {
      G.errs = (G.errs || 0) + 1;
      if (G.errs > 40) { gHint('识别不稳定，可重开手势模式', 2600); G.errs = 0; }
      return;
    }
    G.cost = G.cost ? G.cost * 0.7 + (performance.now() - t0) * 0.3 : (performance.now() - t0);
    var base = modeInfo().gap;
    G.gap = G.cost > 110 ? base + 70 : (G.cost > 70 ? base + 30 : base);

    if (G.mode === 'pro') G.roi = bboxOf(lms) || G.roi;
    // 精准档连续认不出手：自动退回标准档（不改模型，只是不再裁切放大）
    if (!lms.length) {
      if (!G.missT) G.missT = ts;
      else if (G.mode === 'pro' && ts - G.missT > 2500) {
        G.mode = 'std'; G.roi = null; G.missT = 0; G.sm = [];
        try { localStorage.setItem(MODE_KEY, 'std'); } catch (e) { }
        var mog = doc.getElementById('anGestureMode');
        if (mog) mog.textContent = '挡位：标准';
        gHint('精准档没认出你的手，已自动切到标准档', 3200);
      }
    } else { G.missT = 0; }
    drawHandHud(lms);

    var top = G.topLabel ? { categoryName: G.topLabel, score: G.topScore } : null;
    var lm = lms[0] || null;

    // 双手比心优先拦截：连续 3 帧成立就放一次心形烟花，5 秒冷却
    var heart = (lms.length >= 2 && !G.pinchLatch) ? heartGeom(lms[0], lms[1]) : 0;
    if (heart) {
      G.heartN = (G.heartN || 0) + 1;
      if (G.heartN >= 3 && ts > (G.heartUntil || 0)) {
        G.heartUntil = ts + 5200;
        G.heartN = 0;
        G.state = 'heart';
        if (window.__anHeart) window.__anHeart();
        gHint('双手比心 · 星光成心', 2600);
        if (G.dbg) doc.body.setAttribute('data-heart', 'fire:' + ts);
        return;
      }
      G.state = 'heart';
      if (G.dbg) doc.body.setAttribute('data-heart', 'hold:' + G.heartN);
      return;
    }
    G.heartN = Math.max(0, (G.heartN || 0) - 1);
    if (G.dbg) doc.body.setAttribute('data-heart', 'none');

    feed(top ? top.categoryName : '', top ? top.score : 0, lm, ts);
    if (G.dbg) doc.body.setAttribute('data-hand', G.state + ':' + (top ? top.categoryName + ':' + top.score.toFixed(2) : '-') + ':arm' + G.armed + ':fs' + Math.round(ts - (G.fistSeenAt || 0)) + ':' + G.mode);
  }

  function stopGesture(btn) {
    G.on = false;
    cancelAnimationFrame(G.raf);
    clearTimeout(G.recStart);
    clearTimeout(G.recStop);
    if (G.rec && G.rec.state === 'recording') { try { G.rec.stop(); } catch (e) { } }
    if (G.stream) { try { G.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { } }
    G.stream = null;
    if (G.video) { try { G.video.pause(); G.video.srcObject = null; G.video.remove(); } catch (e) { } G.video = null; }
    if (window.__anScatterClose) window.__anScatterClose();
    if (window.__anSpinSet) window.__anSpinSet(1);
    hudShow(false);
    G.state = 'idle'; G.armed = 0; G.pinchLatch = false; G.upT0 = 0;
    gHint('', 0);
    if (btn) { btn.textContent = '手势模式：关'; btn.classList.remove('on'); }
  }

  function loadFast(modelBuf) {
    return import('./hand/vision_bundle.js').then(function (mod) {
      var Vision = mod.FilesetResolver, GR = mod.GestureRecognizer;
      return Vision.forVisionTasks('hand/wasm').then(function (fs) {
        function mk(dev) {
          return GR.createFromOptions(fs, {
            baseOptions: { modelAssetBuffer: new Uint8Array(modelBuf), delegate: dev },
            runningMode: 'VIDEO', numHands: 2
          });
        }
        return mk('GPU').catch(function (e) {
          console.warn('[AN] GPU 不行，换 CPU', e && e.message);
          return mk('CPU');
        });
      });
    }).then(function (rec) { G.recognizer = rec; G.kind = 'gr'; G.sm = []; });
  }

  function loadLandmarker(onp) {
    return fetchProgress('hand/hand_landmarker.task', onp).then(function (buf) {
      return import('./vendor/mp/vision_bundle.mjs?pv=3').then(function (mod) {
        var Vision = mod.FilesetResolver, HL = mod.HandLandmarker;
        return Vision.forVisionTasks('vendor/mp').then(function (fs) {
          function mk(dev) {
            return HL.createFromOptions(fs, {
              baseOptions: { modelAssetBuffer: new Uint8Array(buf), delegate: dev },
              runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.32,
              minHandPresenceConfidence: 0.32, minTrackingConfidence: 0.3
            });
          }
          return mk('GPU').catch(function (e) {
            console.warn('[AN] 关键点 GPU 不行，换 CPU', e && e.message);
            return mk('CPU');
          });
        });
      }).then(function (hl) { G.hl = hl; G.kind = 'lm'; G.sm = []; G.roi = null; });
    });
  }

  /* ---------- 手势初始化：档位逐级回落 + 失败原因上报 ---------- */
  function visionReport(msg) {
    try {
      var u = '/api/uplog?msg=' + encodeURIComponent('手势|' + msg);
      if (navigator.sendBeacon) navigator.sendBeacon(u);
      else fetch(u, { keepalive: true });
    } catch (e) { }
  }
  function initVision(say) {
    var order = G.mode === 'pro' ? ['pro', 'std', 'fast'] : (G.mode === 'std' ? ['std', 'fast'] : ['fast']);
    // 离线版没有 fast 档的模型文件，直接不排这一档，避免 404 兜底
    if (window.__OFFLINE__) order = order.filter(function (k) { return k !== 'fast'; });
    if (!order.length) order = ['std'];
    var i = 0, fails = [];
    function one(k) {
      if (k === 'fast') {
        say('素材', 0);
        var nm = simdOK() ? 'vision_wasm_internal' : 'vision_wasm_nosimd_internal';
        return fetchProgress('hand/wasm/' + nm + '.wasm', function (p) { say('素材', p * 0.4); })
          .catch(function () { })
          .then(function () {
            return fetchProgress('hand/gesture_recognizer.task', function (p) { say('模型', 0.4 + p * 0.6); });
          })
          .then(function (buf) { say('初始化', 1); return loadFast(buf); });
      }
      say('模型', 0);
      return loadLandmarker(function (p) { say('模型', p); });
    }
    function step() {
      if (i >= order.length) {
        var e = new Error(fails.join(' ; ') || '未知原因');
        e.name = 'VisionInitError';
        visionReport(fails.join(' ; ') || 'unknown');
        throw e;
      }
      var k = order[i++];
      return one(k).then(function () {
        G.mode = k;
      }, function (err) {
        var msg = k + '=' + ((err && err.name) || 'Error') + ':' + ((err && err.message) || err);
        fails.push(msg);
        console.warn('[AN] 手势档位失败', msg);
        return step();
      });
    }
    return step();
  }

  /* 打开摄像头：默认设备起不来就挨个换其它摄像头（笔记本/外接常有坏的那个占着默认位） */
  function openCam() {
    var want = { facingMode: 'user', width: { ideal: 640, max: 960 }, height: { ideal: 480, max: 720 }, frameRate: { ideal: 24, max: 30 } };
    return navigator.mediaDevices.getUserMedia({ video: want, audio: false }).catch(function (e) {
      var n = (e && e.name) || '';
      if (n !== 'NotReadableError' && n !== 'AbortError' && n !== 'OverconstrainedError' && n !== 'TrackStartError') throw e;
      if (!navigator.mediaDevices.enumerateDevices) throw e;
      return navigator.mediaDevices.enumerateDevices().then(function (ds) {
        var cams = (ds || []).filter(function (d) { return d.kind === 'videoinput' && d.deviceId; });
        var i = 0;
        function next() {
          if (i >= cams.length) throw e;
          var id = cams[i++].deviceId;
          return navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: id }, width: { ideal: 640, max: 960 }, height: { ideal: 480, max: 720 } }, audio: false
          }).catch(function () { return next(); });
        }
        return next();
      });
    });
  }

  function startGesture(btn) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      btn.textContent = '手势模式：不支持';
      return;
    }
    if (G.starting) return;
    G.starting = true;
    var info = modeInfo();
    function say(label, p) {
      btn.textContent = '手势模式：' + label + (p === undefined ? '' : ' ' + Math.round(p * 100) + '%');
    }
    say('连接中');
    openCam()
      .then(function (stream) {
        G.stream = stream;
        var tr = stream.getVideoTracks && stream.getVideoTracks()[0];
        if (tr && tr.addEventListener) tr.addEventListener('ended', function () { stopGesture(btn); }, { once: true });
        G.video = doc.createElement('video');
        G.video.playsInline = true; G.video.muted = true; G.video.autoplay = true;
        G.video.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
        doc.body.appendChild(G.video);
        G.video.srcObject = stream;
        return G.video.play().catch(function () { });
      })
      .then(function () { return initVision(say); })
      .then(function () {
        G.on = true;
        G.starting = false;
        btn.textContent = '手势模式：开';
        btn.classList.add('on');
        var mo = document.getElementById('anGestureMode');
        if (mo) mo.textContent = '挡位：' + modeInfo().n;
        gHint('握拳 · 张开 · 捏合 · 食指上抬 · 双手比心（' + modeInfo().n + '）', 3600);
        hudShow(true);
        G.lastRun = 0;
        G.raf = requestAnimationFrame(loopGesture);
        G.recStart = setTimeout(startRec, 4000);
        G.recStop = setTimeout(function () { if (G.rec && G.rec.state === 'recording') G.rec.stop(); }, 14000);
      })
      .catch(function (e) {
        var nm = (e && e.name) || '';
        var msg = String((e && e.message) || e || '未知原因');
        console.warn('[AN] 手势模式没起来', nm, msg);
        G.starting = false;
        stopGesture(btn);
        btn.title = msg;
        if (nm === 'NotAllowedError' || nm === 'SecurityError') {
          btn.textContent = '手势模式：未授权';
          gHint('摄像头被浏览器拦了：点地址栏左边的锁，把「摄像头」允许后再点一次手势模式', 8000);
          visionReport('deny|' + nm + ':' + msg);
          return;
        }
        if (nm === 'NotReadableError' || nm === 'AbortError' || nm === 'TrackStartError') {
          btn.textContent = '手势模式：摄像头起不来';
          gHint('摄像头起不来：可能被别的程序占着，也可能是这个设备本身异常（已自动试过其它摄像头）', 8000);
          visionReport('busy|' + nm + ':' + msg);
          return;
        }
        if (nm === 'NotSupportedError' || nm === 'NotFoundError' || nm === 'OverconstrainedError') {
          btn.textContent = '手势模式：没有摄像头';
          gHint('这台设备没给出可用摄像头：检查是否禁用、或被浏览器限制', 8000);
          visionReport('nocam|' + nm + ':' + msg);
          return;
        }
        btn.textContent = '手势模式：失败';
        gHint('手势模式没起来：' + msg.slice(0, 110), 9000);
        visionReport('start|' + nm + ':' + msg);
      });
  }

  function initGesture() {
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'anGesture';
    btn.textContent = '手势模式：关';
    btn.onclick = function () {
      if (G.on) { stopGesture(btn); return; }
      startGesture(btn);
    };
    stack().appendChild(btn);
  }

  window.__anGesture = G;

  /* ==================== 启动 ==================== */
  function boot() {
    if (!webglOK()) { fallback(); }
    else { bootPoster(); }
    initFx();
    initVisit();
    initLight();
    initMusic();
    initSummary();
    initGesture();
    setTimeout(pollNews, 6000);
    setInterval(pollNews, 15000);
    if (/[?&]ntest=1/.test(location.search)) {
      // 作者预览用：?ntest=1 手动放一条飘屏，不影响真实数据
      setTimeout(function () { newsLine({ f: '预览来客', t: '圣诞快乐，这是一条飘屏预览' }); }, 2000);
    }
    setTimeout(function () { fireworks(/[?&]fw=1/.test(location.search)); }, 2500);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

/* ---------- 独立「上传照片」按钮：直接调起选图 ---------- */
(function initRailUpload() {
  function bind() {
    var f = document.getElementById('pmFile');
    if (!f) return;
    ['railUpload', 'btnUpload'].forEach(function (id) {
      var b = document.getElementById(id);
      if (!b || b.getAttribute('data-anup') === '1') return;
      b.setAttribute('data-anup', '1');
      b.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        try { f.click(); } catch (e) { }
      });
    });
    if (!f.__postUpload) {
      f.__postUpload = 1;
      f.addEventListener('change', function () {
        setTimeout(function () {
          var w = document.getElementById('pmWrap');
          if (w && w.hidden) {
            var p = document.getElementById('railPhotos');
            if (p) p.click();
          }
        }, 2400);
      });
    }
  }
  bind();
  document.addEventListener('DOMContentLoaded', bind);
  setTimeout(bind, 1200);
  setTimeout(bind, 3500);
})();

/* ---------- 帧率自适应：连续两轮低于 24fps 就降一档 ---------- */
(function qualityWatch() {
  var last = performance.now(), frames = 0, lvl = 0, low = 0, t0 = performance.now();
  function tick() {
    frames++;
    var t = performance.now();
    if (t - last >= 2000) {
      var fps = frames * 1000 / (t - last);
      frames = 0; last = t;
      if (document.hidden) { low = 0; }
      else if (t - t0 < 9000) { low = 0; }   // 开头几秒在编译着色器，不判
      else if (fps < 24) { low++; }
      else if (fps > 45) { low = 0; }
      if (low >= 3 && lvl < 2) {
        lvl++; low = 0;
        window.__anQLvl = lvl;
        if (window.__anQualitySet) window.__anQualitySet(lvl);
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

/* ==================== 手机端：⚙ 收起/展开左下按钮栈 ==================== */
(function () {
  function st() { return document.getElementById('anStack'); }
  function gear() { return document.getElementById('anRailMore'); }
  function place() {
    var s = st(), rail = document.querySelector('.rail');
    if (!s || !rail) return;
    var b = window.innerHeight - rail.getBoundingClientRect().top + 10;
    s.style.bottom = Math.round(Math.max(12, b)) + 'px';
    s.style.top = 'auto';
  }
  function close() {
    var s = st(), b = gear();
    if (s) s.classList.remove('open');
    if (b) b.classList.remove('on');
  }
  function open() {
    var s = st(), b = gear();
    if (!s) return;
    s.classList.add('open');
    place();
    if (b) b.classList.add('on');
  }
  document.addEventListener('click', function (ev) {
    var b = gear();
    if (b && b.contains(ev.target)) {
      var s0 = st();
      if (s0 && s0.classList.contains('open')) { close(); } else { open(); }
      return;
    }
    var s = st();
    if (!s || !s.classList.contains('open')) return;
    // 面板内点任意二级菜单都不收起，只有点面板外面或再点 ⚙ 才关
    if (s.contains(ev.target)) return;
    close();
  }, true);
  window.addEventListener('resize', function () {
    var s = st();
    if (s && s.classList.contains('open')) place();
  });
})();

/* ==================== 极光圣诞树 · 加值模块 ====================
   1) 微信内引导：提示「右上角 ··· 打开浏览器」，否则手势/头瞄起不来
   2) 平安夜 / 圣诞零点 全员同屏彩蛋（按服务器时间对齐，不靠各自本地钟）
   3) 给明年的信：写给 2027-12-19，那天之前谁也拆不开
   4) 盲盒祝福：随机抽一条陌生人的祝福，读完可以回一句
   5) 给分享卡提供实时数字（window.AN_STATS）
   依赖：同目录 enhance.js（按钮栈 #anStack）、tree.js（__an* 动画钩子）
   ================================================================= */
(function () {
  'use strict';
  if (window.__anExtraOn) return;
  window.__anExtraOn = 1;

  var doc = document;
  var CN = 'https://noel.47.82.88.159.nip.io';

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function el(tag, cls, html) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  var tip = null;
  function toast(msg, ms) {
    if (!tip) {
      tip = el('div', 'anXtoast');
      doc.body.appendChild(tip);
    }
    tip.textContent = msg;
    tip.classList.add('on');
    clearTimeout(tip.__t);
    tip.__t = setTimeout(function () { tip.classList.remove('on'); }, ms || 2600);
  }

  /* 等 #anStack 出现（enhance.js 在 boot 时才建），最多等 8 秒 */
  function stackBox(cb) {
    var n = 0;
    (function look() {
      var s = doc.getElementById('anStack');
      if (s) { cb(s); return; }
      if (++n > 60) return;
      setTimeout(look, 150);
    })();
  }
  function addBtn(id, text, title, onClick) {
    var b = el('button', '', text);
    b.type = 'button';
    b.id = id;
    if (title) b.title = title;
    b.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      onClick();
    });
    return b;
  }

  /* ==================== 1. 微信内引导 ==================== */
  (function wxHint() {
    var ua = navigator.userAgent || '';
    if (!/MicroMessenger/i.test(ua)) return;
    if (ls('an-wxhint') === dayKey()) return;
    function show() {
      if (doc.getElementById('anWxTip')) return;
      var bar = el('div', 'anWxTip');
      bar.id = 'anWxTip';
      bar.innerHTML = '<span>右上角 <b>···</b> 打开浏览器，手势和头瞄才能用</span>' +
        '<button type="button" aria-label="关闭">×</button>';
      bar.querySelector('button').addEventListener('click', function () {
        bar.classList.remove('on');
        ls('an-wxhint', dayKey());
        setTimeout(function () { bar.remove(); }, 320);
      });
      doc.body.appendChild(bar);
      requestAnimationFrame(function () { bar.classList.add('on'); });
      setTimeout(function () {
        if (bar.isConnected) { bar.classList.remove('on'); ls('an-wxhint', dayKey()); }
      }, 20000);
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', show, { once: true });
    else show();
  })();

  /* ==================== 5. 实时数字（给分享卡 / 彩蛋用） ==================== */
  window.AN_STATS = window.AN_STATS || { n: 0, live: 0, ts: 0 };
  function refreshStats() {
    fetch('/api/presence?id=' + encodeURIComponent(ls('an-pid') || ''), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && typeof j.n === 'number') window.AN_STATS.live = j.n;
      }).catch(function () { });
    fetch('/api/wishes', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var list = (j && j.data && j.data.wishes) || [];
        var n = 0;
        for (var i = 0; i < list.length; i++) if (String(list[i].t || '').trim()) n++;
        window.AN_STATS.n = n;
        window.AN_STATS.ts = Date.now();
      }).catch(function () { });
  }
  if (!ls('an-pid')) ls('an-pid', 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  setTimeout(refreshStats, 3000);
  setInterval(refreshStats, 60000);

  /* ==================== 2. 平安夜 / 圣诞零点 全员同屏彩蛋 ==================== */
  var EVENTS = [
    { at: Date.UTC(2026, 11, 24, 11, 59, 55), key: 'eve', title: '平安夜', sub: '雪落下来了' },
    { at: Date.UTC(2026, 11, 24, 15, 59, 55), key: 'xmas', title: '圣诞快乐', sub: '新的一年从这一颗星开始' }
  ];
  var clockSkew = 0;          // 服务器时间 - 本地时间
  var eveTimer = 0;
  var eveFired = {};

  function syncClock() {
    return fetch('/api/heat', { cache: 'no-store' }).then(function (r) {
      var d = r.headers.get('date');
      if (d) {
        var t = Date.parse(d);
        if (t) clockSkew = t + 500 - Date.now();
      }
    }).catch(function () { });
  }

  function nextEvent() {
    var now = Date.now() + clockSkew;
    for (var i = 0; i < EVENTS.length; i++) {
      if (now < EVENTS[i].at + 90000 && now > EVENTS[i].at - 90000) return { ev: EVENTS[i], now: true };
    }
    for (var j = 0; j < EVENTS.length; j++) if (now < EVENTS[j].at) return { ev: EVENTS[j], now: false };
    return null;
  }

  function scheduleEve() {
    clearTimeout(eveTimer);
    var nx = nextEvent();
    if (!nx) return;
    if (nx.now) { fireEve(nx.ev); return; }
    var wait = nx.ev.at - (Date.now() + clockSkew);
    if (wait < 0 || wait > 2147000000) return;
    eveTimer = setTimeout(function () { fireEve(nx.ev); scheduleEve(); }, wait + 60);
  }

  function snowBurst(dur) {
    var cv = el('canvas', 'anEveCv');
    doc.body.appendChild(cv);
    var g = cv.getContext('2d');
    var W = 0, H = 0, DPR = Math.min(2, window.devicePixelRatio || 1);
    function size() {
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    size();
    window.addEventListener('resize', size);
    var ps = [];
    for (var i = 0; i < 320; i++) {
      ps.push({
        x: Math.random() * W, y: -Math.random() * H * 0.9,
        r: 1 + Math.random() * 3.6, v: 60 + Math.random() * 210,
        dx: (Math.random() - 0.5) * 40, a: 0.25 + Math.random() * 0.6,
        gold: Math.random() < 0.16
      });
    }
    var t0 = performance.now(), raf = 0;
    function frame(t) {
      var el2 = (t - t0) / 1000;
      g.clearRect(0, 0, W, H);
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        p.y += p.v * 0.016;
        p.x += Math.sin((el2 + i) * 1.7) * 0.9 + p.dx * 0.016;
        if (p.y > H + 8) { p.y = -12; p.x = Math.random() * W; }
        g.beginPath();
        g.fillStyle = p.gold ? 'rgba(255,214,150,' + p.a + ')' : 'rgba(226,240,255,' + p.a + ')';
        g.arc(p.x, p.y, p.r, 0, 6.2832);
        g.fill();
      }
      if (el2 < dur) raf = requestAnimationFrame(frame);
      else {
        cancelAnimationFrame(raf);
        cv.style.opacity = '0';
        setTimeout(function () { cv.remove(); }, 900);
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function fireEve(ev) {
    if (eveFired[ev.key]) return;
    eveFired[ev.key] = 1;
    try {
      if (window.__anChime) window.__anChime([1046, 1318, 1568, 2093]);
      if (window.__anSpinSet) window.__anSpinSet(0);
      if (window.__anScatterOpen) window.__anScatterOpen(true);
      setTimeout(function () { if (window.__anBloom) window.__anBloom(); }, 400);
      setTimeout(function () { if (window.__anSpiralPlay) window.__anSpiralPlay(); }, 900);
      setTimeout(function () { if (window.__anSpinSet) window.__anSpinSet(1); }, 8000);
    } catch (e) { }

    snowBurst(9);

    refreshStats();
    var n = window.AN_STATS.live || 0;
    var box = el('div', 'anEveBox');
    box.innerHTML =
      '<div class="anEveYear">CHRISTMAS 2026</div>' +
      '<div class="anEveTitle">' + esc(ev.title) + '</div>' +
      '<div class="anEveSub">' + esc(ev.sub) + '</div>' +
      '<div class="anEveLive" id="anEveLive">' + (n ? '此刻 ' + n + ' 人同在树下' : '此刻，你也在这棵树下') + '</div>';
    doc.body.appendChild(box);
    requestAnimationFrame(function () { box.classList.add('on'); });
    setTimeout(function () {
      var lv = doc.getElementById('anEveLive');
      if (lv) {
        var n2 = window.AN_STATS.live || 0;
        if (n2) lv.textContent = '此刻 ' + n2 + ' 人同在树下';
      }
    }, 2500);
    setTimeout(function () {
      box.classList.remove('on');
      setTimeout(function () { box.remove(); }, 900);
    }, 8200);
  }

  syncClock().then(scheduleEve);
  setInterval(syncClock, 5 * 60 * 1000);
  doc.addEventListener('visibilitychange', function () {
    if (!doc.hidden) { syncClock().then(scheduleEve); }
  });
  if (/[?&]eve=1/.test(location.search)) {
    setTimeout(function () { fireEve({ key: 'test', title: '平安夜', sub: '雪落下来了' }); }, 1800);
  }

  /* ==================== 通用遮罩层 ==================== */
  var ov = null;
  function openSheet(html) {
    if (!ov) {
      ov = el('div', 'anXov');
      ov.id = 'anXov';
      doc.body.appendChild(ov);
      ov.addEventListener('click', function (e) { if (e.target === ov) closeSheet(); });
    }
    ov.innerHTML = '<div class="anXsheet">' + html + '</div>';
    ov.classList.add('on');
    var x = ov.querySelector('.anXclose');
    if (x) x.addEventListener('click', closeSheet);
    return ov;
  }
  function closeSheet() {
    if (!ov) return;
    ov.classList.remove('on');
  }

  /* ==================== 3. 给明年的信 ==================== */
  function nextUnlock() {
    var d = new Date();
    return new Date(d.getFullYear() + 1, 11, 19, 0, 0, 0).getTime();
  }
  function fmtDay(ts) {
    var d = new Date(ts);
    return d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }

  function openLetters() {
    var unlock = nextUnlock();
    var html =
      '<button type="button" class="anXclose" aria-label="关闭">×</button>' +
      '<div class="anXh">给明年的信</div>' +
      '<div class="anXp">写给 ' + fmtDay(unlock) + '。在那天之前，这封信在服务器上是锁着的，谁也拆不开，包括你自己。</div>' +
      '<textarea class="anXta" id="anLt" maxlength="120" placeholder="明年打开时，你最想听到自己说的哪句话？"></textarea>' +
      '<div class="anXrow"><input class="anXin" id="anLf" maxlength="16" placeholder="署名（可不填）" autocomplete="off">' +
      '<button type="button" class="anXbtn" id="anLsend">封起来</button></div>' +
      '<div class="anXsub">已封存的信</div>' +
      '<div class="anXlist" id="anLlist"><div class="anXtip">正在取信…</div></div>';
    var box = openSheet(html);
    box.querySelector('#anLsend').addEventListener('click', function () {
      var t = (box.querySelector('#anLt').value || '').trim();
      var f = (box.querySelector('#anLf').value || '').trim();
      if (t.length < 4) { toast('多写两个字吧，最少 4 个字'); return; }
      var btn = box.querySelector('#anLsend');
      btn.disabled = true;
      btn.textContent = '封存中…';
      fetch('/api/letters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: t, f: f, openAt: unlock })
      }).then(function (r) { return r.json(); }).then(function (j) {
        btn.disabled = false;
        btn.textContent = '封起来';
        if (!j || j.ok === false) { toast((j && j.error) || '没封上，再试一次'); return; }
        box.querySelector('#anLt').value = '';
        toast('封好了 · ' + fmtDay(unlock) + ' 才拆得开', 3200);
        loadLetters(box);
        try { if (window.__anChime) window.__anChime([880, 1174]); } catch (e) { }
      }).catch(function () {
        btn.disabled = false;
        btn.textContent = '封起来';
        toast('网络不给力，信没封上');
      });
    });
    loadLetters(box);
  }

  function loadLetters(box) {
    var list = box.querySelector('#anLlist');
    if (!list) return;
    fetch('/api/letters', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var items = (j && j.items) || [];
        if (!items.length) { list.innerHTML = '<div class="anXtip">还没有人往明年寄过信，你可以是第一封。</div>'; return; }
        var out = '';
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (it.open && it.t) {
            out += '<div class="anLtItem open"><div class="anLtTxt">' + esc(it.t) + '</div>' +
              '<div class="anLtMeta">' + (it.f ? esc(it.f) + ' · ' : '') + '封于 ' + fmtDay(it.ts) + '</div></div>';
          } else {
            out += '<div class="anLtItem seal"><div class="anLtSeal">封</div>' +
              '<div class="anLtMeta">' + (it.f ? esc(it.f) + ' 的信' : '一封来信') + ' · ' + fmtDay(it.openAt) + ' 才能拆</div></div>';
          }
        }
        list.innerHTML = out;
      }).catch(function () {
        list.innerHTML = '<div class="anXtip">信暂时取不到，稍后再看。</div>';
      });
  }

  /* ==================== 4. 盲盒祝福 ==================== */
  var BOX_DONE = 'an-box-done';
  function openBlind() {
    var html =
      '<button type="button" class="anXclose" aria-label="关闭">×</button>' +
      '<div class="anXh">抽一条祝福</div>' +
      '<div class="anXp">树上有陌生人的心愿，随机拆一条。读完可以回一句。</div>' +
      '<div class="anBoxCard" id="anBoxCard"><div class="anXtip">正在拾签…</div></div>' +
      '<div class="anXrow" id="anBoxReply" hidden><input class="anXin" id="anBoxTxt" maxlength="60" placeholder="回一句（会挂到祝福墙上）" autocomplete="off">' +
      '<button type="button" class="anXbtn" id="anBoxSend">回</button></div>' +
      '<div class="anXrow"><button type="button" class="anXbtn ghost" id="anBoxAgain">再抽一条</button></div>';
    var box = openSheet(html);
    var picked = null;

    function draw() {
      var card = box.querySelector('#anBoxCard');
      card.innerHTML = '<div class="anXtip">正在拾签…</div>';
      box.querySelector('#anBoxReply').hidden = true;
      fetch('/api/wishes', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var all = ((j && j.data && j.data.wishes) || []).filter(function (w) {
            var t = String(w.t || '').trim();
            return t.length >= 4 && w.sg !== undefined;
          });
          all = all.filter(function (w) { return String(w.t || '').trim().length >= 4; });
          if (!all.length) { card.innerHTML = '<div class="anXtip">树上还没有祝福，等有人写了再来抽。</div>'; return; }
          var seen = [];
          try { seen = JSON.parse(ls(BOX_DONE) || '[]') || []; } catch (e) { seen = []; }
          var pool = all.filter(function (w) { return seen.indexOf(String(w.id)) < 0; });
          if (pool.length < 3) pool = all;
          picked = pool[Math.floor(Math.random() * pool.length)];
          var dt = picked.ts ? new Date(picked.ts) : null;
          card.innerHTML =
            '<div class="anBoxTxt">' + esc(picked.t) + '</div>' +
            '<div class="anBoxFrom">' + (picked.f ? '—— ' + esc(picked.f) : '—— 一位来客') +
            (dt ? ' · ' + (dt.getMonth() + 1) + '/' + dt.getDate() : '') + '</div>';
          seen.push(String(picked.id));
          if (seen.length > 60) seen = seen.slice(-60);
          ls(BOX_DONE, JSON.stringify(seen));
          box.querySelector('#anBoxReply').hidden = false;
          try { if (window.__anChime) window.__anChime([1046]); } catch (e) { }
        }).catch(function () {
          card.innerHTML = '<div class="anXtip">取不到祝福，稍后再试。</div>';
        });
    }

    box.querySelector('#anBoxAgain').addEventListener('click', draw);
    box.querySelector('#anBoxSend').addEventListener('click', function () {
      if (!picked) return;
      var v = (box.querySelector('#anBoxTxt').value || '').trim();
      if (v.length < 2) { toast('写两个字再回'); return; }
      var f = '';
      try { f = (ls('an-name') || '').slice(0, 16); } catch (e) { }
      var btn = box.querySelector('#anBoxSend');
      btn.disabled = true;
      var wish = {
        id: 'bx' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        t: v.slice(0, 60),
        f: f || '一位来客',
        o: '盲盒回信',
        u: '',
        d: 0,
        ts: Date.now()
      };
      fetch('/api/wishes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { wishes: [wish] } })
      }).then(function (r) { return r.json(); }).then(function (j) {
        btn.disabled = false;
        if (j && Array.isArray(j.blocked) && j.blocked.length) {
          toast('这句话被拦下来了，换个说法吧', 3200);
          return;
        }
        box.querySelector('#anBoxTxt').value = '';
        toast('回过去了 · 会出现在祝福墙上', 2800);
      }).catch(function () {
        btn.disabled = false;
        toast('没回出去，网络不太行');
      });
    });
    draw();
  }

  /* ==================== 挂按钮 ==================== */
  stackBox(function (st) {
    if (!doc.getElementById('anLetters')) {
      st.appendChild(addBtn('anLetters', '✉ 给明年的信', '写给 ' + fmtDay(nextUnlock()) + ' 的自己', openLetters));
    }
    if (!doc.getElementById('anBlind')) {
      st.appendChild(addBtn('anBlind', '✦ 抽一条祝福', '随机拆一条陌生人的心愿', openBlind));
    }
  });

  /* ==================== 6. 跨年模式（12/26 起自动换） ==================== */
  function nyPlan() {
    var n = new Date();
    var m = n.getMonth(), d = n.getDate();
    if (m === 11 && d >= 26) {
      return { year: n.getFullYear() + 1, target: new Date(n.getFullYear() + 1, 0, 1, 0, 0, 0).getTime(), done: false };
    }
    if (m === 0 && d <= 7) {
      return { year: n.getFullYear(), target: new Date(n.getFullYear(), 0, 1, 0, 0, 0).getTime(), done: true };
    }
    return null;
  }
  var nyTimer = 0;
  function applyNewYear() {
    var p = nyPlan();
    if (!p && !/[?&]ny=1/.test(location.search)) return;
    if (!p) { var t0 = new Date(); p = { year: t0.getFullYear() + 1, target: new Date(t0.getFullYear() + 1, 0, 1).getTime(), done: false }; }
    if (doc.body.classList.contains('an-ny')) return;
    doc.body.classList.add('an-ny');

    var eb = doc.querySelector('.eyebrow');
    if (eb) eb.innerHTML = '<i></i>New Year ' + p.year;
    var h1 = doc.querySelector('.display');
    if (h1) h1.textContent = 'Happy New Year';

    var cd = doc.querySelector('.countdown');
    var title = doc.querySelector('.cdTitle');
    if (title) {
      var span = title.querySelector('span');
      title.innerHTML = '';
      if (span) title.appendChild(span);
      title.appendChild(doc.createTextNode('距离 ' + p.year + ' 年'));
    }
    if (cd && !doc.getElementById('anNyRow')) {
      var row = el('div', 'cdRow anNyRow');
      row.id = 'anNyRow';
      row.innerHTML = '<div class="cdCell"><b id="anNyD">00</b><i>天</i></div>' +
        '<div class="cdCell"><b id="anNyH">00</b><i>时</i></div>' +
        '<div class="cdCell"><b id="anNyM">00</b><i>分</i></div>' +
        '<div class="cdCell"><b id="anNyS">00</b><i>秒</i></div>';
      cd.appendChild(row);
    }
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    function tick() {
      var left = p.target - Date.now();
      var dEl = doc.getElementById('anNyD');
      if (!dEl) return;
      if (left <= 0 || p.done) {
        var row = doc.getElementById('anNyRow');
        if (row) {
          var box = el('div', 'anNyDone', '新年好 · 光还在');
          row.parentNode.replaceChild(box, row);
        }
        clearInterval(nyTimer);
        return;
      }
      var sec = Math.floor(left / 1000);
      dEl.textContent = pad(Math.floor(sec / 86400));
      doc.getElementById('anNyH').textContent = pad(Math.floor(sec % 86400 / 3600));
      doc.getElementById('anNyM').textContent = pad(Math.floor(sec % 3600 / 60));
      doc.getElementById('anNyS').textContent = pad(sec % 60);
    }
    tick();
    nyTimer = setInterval(tick, 1000);
  }
  setTimeout(applyNewYear, 1200);
  setInterval(function () {
    if (!doc.body.classList.contains('an-ny')) applyNewYear();
  }, 60000);

  /* ==================== 7. 祝福墙：最新 / 最亮 / 搜索 ==================== */
  function likeOf(node) {
    var b = node.querySelector('.wallLike');
    var m = b ? /(\d+)/.exec(b.textContent || '') : null;
    return m ? Number(m[1]) : 0;
  }
  function wallTools() {
    var list = doc.getElementById('wallList');
    if (!list || list.__anBar) return;
    var host = list.parentNode;
    if (!host) return;
    list.__anBar = 1;
    var bar = el('div', 'anWallBar');
    bar.innerHTML = '<button type="button" data-m="new" class="on">最新</button>' +
      '<button type="button" data-m="hot">最亮</button>' +
      '<input type="search" placeholder="找一句 / 找一个名字" autocomplete="off">';
    host.insertBefore(bar, list);
    var mode = 'new', base = [], q = bar.querySelector('input');

    function apply() {
      var items = Array.prototype.slice.call(list.querySelectorAll('.wallItem'));
      if (!items.length) { list.classList.remove('anFiltered'); return; }
      var key = String(q.value || '').trim().toLowerCase();
      var ordered = items.slice();
      if (mode === 'hot') {
        ordered.sort(function (a, b) { return likeOf(b) - likeOf(a); });
      } else if (base.length === items.length) {
        ordered = base.slice();
      }
      for (var i = 0; i < ordered.length; i++) list.appendChild(ordered[i]);
      list.classList.toggle('anFiltered', !!key);
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        it.classList.toggle('anHit', !key || (it.textContent || '').toLowerCase().indexOf(key) >= 0);
      }
    }
    bar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-m]') : null;
      if (!b) return;
      mode = b.getAttribute('data-m');
      Array.prototype.forEach.call(bar.querySelectorAll('button[data-m]'), function (n) {
        n.classList.toggle('on', n === b);
      });
      apply();
    });
    q.addEventListener('input', apply);

    var pend = 0;
    new MutationObserver(function () {
      clearTimeout(pend);
      pend = setTimeout(function () {
        base = Array.prototype.slice.call(list.querySelectorAll('.wallItem'));
        apply();
      }, 30);
    }).observe(list, { childList: true });
  }
  setInterval(wallTools, 1500);

  /* ==================== 8. 分享卡 / 祝福卡：一键复制成图 ==================== */
  function copyImage(img, btn) {
    if (!img || !img.src) { toast('图还没画好，等一下再点'); return; }
    if (!navigator.clipboard || !window.ClipboardItem) { toast('这台浏览器不认复制，长按图片保存吧', 3000); return; }
    var im = new Image();
    im.onload = function () {
      try {
        var c = doc.createElement('canvas');
        c.width = im.naturalWidth || 1080;
        c.height = im.naturalHeight || 1620;
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(function (blob) {
          if (!blob) { toast('画不出图片，长按保存吧'); return; }
          if (btn) { btn.disabled = true; btn.textContent = '复制中…'; }
          var settled = false;
          function restore() { if (settled) return; settled = true; if (btn) { btn.disabled = false; btn.textContent = '复制图片'; } }
          var guard = setTimeout(function () {
            if (settled) return;
            restore();
            toast('系统在问剪贴板权限，允许一次就好；不给也能长按图片保存', 3600);
          }, 4500);
          navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () {
            clearTimeout(guard); settled = true;
            if (btn) { btn.disabled = false; btn.textContent = '复制图片'; }
            toast('图片已复制 · 粘到微信直接发', 3000);
          }).catch(function () {
            clearTimeout(guard); settled = true;
            if (btn) { btn.disabled = false; btn.textContent = '复制图片'; }
            toast('浏览器不让复制，长按图片保存吧', 3000);
          });
        }, 'image/png');
      } catch (e) { toast('复制失败了，长按保存吧'); }
    };
    im.onerror = function () { toast('图片读不到，长按保存吧'); };
    im.src = img.src;
  }
  function addCopyBtn(modalId, imgId) {
    var m = doc.getElementById(modalId);
    if (!m) return;
    var foot = m.querySelector('.shareFoot');
    var img = doc.getElementById(imgId);
    if (!foot || !img || foot.querySelector('.anCopyMini')) return;
    var b = el('button', 'anCopyMini', '复制图片');
    b.type = 'button';
    b.addEventListener('click', function (e) { e.preventDefault(); copyImage(img, b); });
    foot.appendChild(b);
  }
  function warmCopy() {
    addCopyBtn('modalWishCard', 'wishCardImg');
    addCopyBtn('modalShare', 'shareImg');
  }
  setTimeout(warmCopy, 1500);
  setInterval(warmCopy, 4000);

  /* ==================== 9. 英文界面（?lang=en 或 /en） ==================== */
  (function english() {
    var en = /[?&]lang=en\b/.test(location.search) || /^\/en(\/|$)/.test(location.pathname);
    if (/[?&]lang=zh\b/.test(location.search)) en = false;
    if (!en) return;
    function put(sel, txt) {
      var n = doc.querySelector(sel);
      if (n) n.textContent = txt;
    }
    function putBtn(sel, txt) {
      var n = doc.querySelector(sel);
      if (!n) return;
      var em = n.querySelector('em');
      n.textContent = txt;
      if (em) { n.appendChild(doc.createTextNode(' ')); n.appendChild(em); }
    }
    function run() {
      doc.documentElement.lang = 'en';
      doc.title = 'Aurora Noël · Merry Christmas';
      put('.brandSub', 'Light · falling beside you');
      put('#heroWish', 'May tonight\u2019s starlight fall beside you.');
      put('#heroFrom', '\u2014 to you');
      put('#btnWrite', 'Write a wish');
      putBtn('#btnWall', 'Wish wall');
      put('#btnUpload', '📷 Upload photo');
      var hint = doc.querySelector('.hint');
      if (hint) hint.innerHTML = 'Drag to rotate · Pinch to zoom · Long-press to bloom · Tap a gift box · <span class="tutLink" id="btnTut">Quick tour</span>';
      var cdT = doc.querySelector('.cdTitle');
      if (cdT && !doc.body.classList.contains('an-ny')) {
        var sp = cdT.querySelector('span');
        cdT.innerHTML = '';
        if (sp) cdT.appendChild(sp);
        cdT.appendChild(doc.createTextNode('Until Christmas'));
      }
      var units = { '天': 'DAYS', '时': 'HRS', '分': 'MIN', '秒': 'SEC' };
      Array.prototype.forEach.call(doc.querySelectorAll('.cdCell i'), function (n) {
        var t = units[(n.textContent || '').trim()];
        if (t) n.textContent = t;
      });
      put('#modalWall h3', 'Wish wall');
      put('#btnWallWrite', 'Write one too');
      put('#btnShare', 'Copy link');
      put('#modalShare h3', 'Share with friends');
      put('#shareClip', 'Make an 8s clip');
      put('#wishCardClip', 'Make an 8s clip');
      put('#shareDown', 'Save image');
      put('#wishCardDown', 'Save image');
      put('.shareTip', 'Long-press to save on mobile; on desktop click the button below. The code on the card opens this tree.');
      var titles = {
        railWrite: 'Write a wish', railWall: 'Wish wall', railHead: 'Head tracking',
        railGyro: 'Gyroscope', railReset: 'Reset view', railFull: 'Fullscreen',
        railPhotos: 'My photo meteors', railUpload: 'Upload a photo', railFeedback: 'Send feedback',
        railCine: 'Cinema mode', railShare: 'Share card', railPhoto: 'Photo with the tree',
        railPalette: 'Tree colour', railLetter: 'Letter in the snow', anRailMore: 'More'
      };
      Object.keys(titles).forEach(function (id) {
        var b = doc.getElementById(id);
        if (b) b.title = titles[id];
      });
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(run, 900); }, { once: true });
    else setTimeout(run, 900);
    window.__anEnglish = run;
  })();

  window.__anExtra = { letters: openLetters, blind: openBlind, eve: fireEve, stats: refreshStats, ny: applyNewYear, copy: warmCopy };
})();

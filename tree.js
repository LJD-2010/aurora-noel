
function __auroraInit() {
  'use strict';

  var boot = document.getElementById('boot');
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 兜底：网络慢或初始化出错时，15 秒给一次手动重试的机会，30 秒还没好就撤掉遮罩
  setTimeout(function () {
    if (!boot || boot.classList.contains('gone')) return;
    boot.style.fontSize = '13px';
    boot.style.cursor = 'pointer';
    var txt = boot.querySelector && boot.querySelector('.bootTxt');
    if (txt) txt.textContent = '这次加载有点慢，点一下重试';
    else boot.textContent = '这次加载有点慢，点一下重试';
    boot.addEventListener('click', function () { location.reload(); });
    setTimeout(function () {
      if (boot) { boot.classList.add('gone'); boot.style.display = 'none'; }
    }, 15000);
  }, 15000);

  // 引擎没就绪时：换一种方式补载，成功后重新初始化（不刷新页面）
  if (!window.THREE) {
    var bootFail = function () {
      boot.textContent = '3D 引擎没加载成功，请刷新页面重试';
      boot.style.fontSize = '13px';
    };
    var tryEval = function () {
      try {
        fetch('./three.min.js', { cache: 'force-cache' })
          .then(function (r) { return r.text(); })
          .then(function (code) { (0, eval)(code); if (window.THREE) __auroraInit(); else bootFail(); })
          .catch(bootFail);
      } catch (e) { bootFail(); }
    };
    var s3 = document.createElement('script');
    s3.src = './three.min.js';
    s3.onload = function () { if (window.THREE) __auroraInit(); else tryEval(); };
    s3.onerror = tryEval;
    document.head.appendChild(s3);
    setTimeout(function () { if (!window.THREE) tryEval(); }, 8000);
    return;
  }

  /* ==================== 数据 ==================== */
  var LS_KEY = 'aurora-noel-v1';
  var DEFAULT_WISHES = [
    { id: 'd1', def: 1, to: '', text: '愿今夜的星光，落在你身旁。你在，爱就在。', from: '致 你' },
    { id: 'd2', def: 1, to: '', text: '圣诞快乐。愿你今年悄悄许下的小愿望，都慢慢实现。', from: '路过的星星' },
    { id: 'd3', def: 1, to: '', text: '山高水长，新岁平安。下一场雪，也一起看。', from: '老友' }
  ];
  var wishes = [];
  // 早期测试残留的两条，任何设备上都直接过滤掉
  var PURGE_IDS = ['wmxhob00tr2', 'wmxhqygisq9'];
  // 历史上为凑条数伪造的克隆条目（wmxr…aa…），任何设备上都过滤掉
  var CLONE_RE = /^wmxr\d+aa\d+$/;
  function isSample(w) {
    return !!(w && (w.def || w.id === 'd1' || w.id === 'd2' || w.id === 'd3'));
  }
  function loadWishes() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      var arr = raw ? JSON.parse(raw) : null;
      if (Object.prototype.toString.call(arr) === '[object Array]' && arr.length) {
        wishes = arr.filter(function (w) { return w && PURGE_IDS.indexOf(w.id) < 0 && !CLONE_RE.test(String(w.id || '')); });
        if (wishes.length) return;
      }
    } catch (e) {}
    wishes = DEFAULT_WISHES.map(function (w) { return { id: w.id, def: 1, to: w.to, text: w.text, from: w.from }; });
  }
  function saveWishes() {
    // 语音很长，只给最新的 8 条留音频，剩下的先卸掉音频再存，避免超出 localStorage 上限
    var kept = 0;
    for (var a = 0; a < wishes.length; a++) {
      if (wishes[a]._req) wishes[a]._req = null;
      if (!wishes[a].audio) continue;
      kept++;
      if (kept > 8) { wishes[a].audio = ''; wishes[a].dur = 0; }
    }
    try { localStorage.setItem(LS_KEY, JSON.stringify(wishes)); }
    catch (e) {
      for (var i = wishes.length - 1; i >= 0; i--) {
        if (!wishes[i].audio) continue;
        wishes[i].audio = '';
        try { localStorage.setItem(LS_KEY, JSON.stringify(wishes)); return; } catch (e2) {}
      }
    }
  }
  loadWishes();
  var activeId = wishes[0] ? wishes[0].id : null;

  /* ==================== 渲染器 ==================== */
  var cv = document.getElementById('cv');
  var renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  var DPR_BASE = Math.min(window.devicePixelRatio || 1, 2);
  var DPR_MAX = Math.min(window.devicePixelRatio || 1, 2.6);
  var QUALITY = { level: DPR_BASE, max: Math.max(DPR_BASE, DPR_MAX), min: Math.min(1.35, DPR_BASE), acc: 0, frames: 0 };
  renderer.setPixelRatio(QUALITY.level);
  if (THREE.ACESFilmicToneMapping !== undefined) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
  }
  if (THREE.SRGBColorSpace && renderer.outputColorSpace !== undefined) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1b354e, 0.017);
  var camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);

  /* ==================== 贴图 ==================== */
  function radialTexture(size, core, mid) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, core);
    grd.addColorStop(0.3, mid);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var TEX_DOT = radialTexture(64, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.55)');
  var TEX_GLOW = radialTexture(128, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0.32)');

  // 彩球：带高光和暗边的小球贴图，比纯发光点更立得住
  function baubleTexture() {
    var s = 128, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(s * 0.4, s * 0.34, s * 0.02, s * 0.5, s * 0.52, s * 0.53);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.42, 'rgba(255,255,255,0.66)');
    rg.addColorStop(0.76, 'rgba(255,255,255,0.24)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, s, s);
    var hg = g.createRadialGradient(s * 0.33, s * 0.27, 0, s * 0.33, s * 0.27, s * 0.18);
    hg.addColorStop(0, 'rgba(255,255,255,0.98)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg; g.fillRect(0, 0, s, s);
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var TEX_BAUBLE = baubleTexture();

  // 包装纸：细斜纹 + 浅金圆点，和材质的 color 相乘，染成各种礼盒色
  function wrapTexture() {
    var s = 128, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(0,0,0,0.09)'; g.lineWidth = 2;
    for (var i = -s; i < s * 2; i += 11) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.6)';
    for (var yy = 8; yy < s; yy += 16) {
      for (var xx = 8; xx < s; xx += 16) {
        g.beginPath(); g.arc(xx, yy, 1.5, 0, Math.PI * 2); g.fill();
      }
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }
  var TEX_WRAP = wrapTexture();

  function starTexture() {
    var s = 256, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,245,1)');
    grd.addColorStop(0.12, 'rgba(255,235,190,0.9)');
    grd.addColorStop(0.4, 'rgba(255,210,140,0.22)');
    grd.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    g.translate(s / 2, s / 2);
    for (var k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      var lg = g.createLinearGradient(0, 0, 0, -s / 2);
      lg.addColorStop(0, 'rgba(255,255,240,0.95)');
      lg.addColorStop(1, 'rgba(255,220,150,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-7, 0); g.lineTo(0, -s / 2); g.lineTo(7, 0); g.closePath();
      g.fill();
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var TEX_STAR = starTexture();

  // 针簇：一团从中心散开的细针，贴到点上就是一撮冷杉枝叶，比圆点更像针叶
  function needleTexture() {
    var s = 128, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    // 中心一点实心，避免叠出来全是空心的
    var rg = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.2);
    rg.addColorStop(0, 'rgba(255,255,255,0.95)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(0, 0, s * 0.2, 0, Math.PI * 2); g.fill();
    // 64 根细针，长度随机，越靠中心越亮
    for (var i = 0; i < 64; i++) {
      var a = Math.random() * Math.PI * 2;
      var len = s * (0.22 + Math.random() * 0.26);
      var w = 1 + Math.random() * 1.4;
      var x2 = Math.cos(a) * len, y2 = Math.sin(a) * len;
      var lg = g.createLinearGradient(0, 0, x2, y2);
      var al = 0.5 + Math.random() * 0.5;
      lg.addColorStop(0, 'rgba(255,255,255,' + al + ')');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = lg;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(Math.cos(a) * s * 0.04, Math.sin(a) * s * 0.04);
      g.lineTo(x2, y2);
      g.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var TEX_NEEDLE = needleTexture();

  /* ==================== 树 ==================== */
  // 整个雪景（树、礼盒、城堡、篝火……）装进同一个 world，旋转时整座雪景一起转
  var world = new THREE.Group();
  scene.add(world);
  var tree = new THREE.Group();
  world.add(tree);

  var H = 4.3, RAD = 1.85;

  // 光照：给实体（树干、礼物盒）体积感
  scene.add(new THREE.HemisphereLight(0x9ec9ff, 0x0a1018, 1.05));
  var keyLight = new THREE.PointLight(0xffd7a0, 24, 16, 2);
  keyLight.position.set(2.7, 3.5, 3.6);
  scene.add(keyLight);
  var rimLight = new THREE.PointLight(0x86d9ff, 16, 18, 2);
  rimLight.position.set(-3.2, 2.3, -3.4);
  scene.add(rimLight);

  /* ==================== 雪地（球面弧形）==================== */
  var GROUND_R = 58;
  function groundY(x, z) {
    var d2 = x * x + z * z;
    var k = Math.max(0, GROUND_R * GROUND_R - d2);
    return -(GROUND_R - Math.sqrt(k));
  }
  function bendToSphere(geo, lift) {
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var lx = p.getX(i), ly = p.getY(i);
      p.setZ(i, groundY(lx, -ly) + (lift || 0));
    }
    p.needsUpdate = true;
    return geo;
  }

  function snowGroundTexture() {
    var S = 1024, c = document.createElement('canvas');
    c.width = c.height = S;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, 0, S);
    lg.addColorStop(0, '#9ab5d2');
    lg.addColorStop(0.4, '#c2d5e8');
    lg.addColorStop(0.76, '#d5e4f2');
    lg.addColorStop(1, '#dfeaf6');
    g.fillStyle = lg; g.fillRect(0, 0, S, S);

    // 雪面的起伏与阴影
    for (var i = 0; i < 1500; i++) {
      var x = Math.random() * S, y = Math.random() * S;
      var r = 6 + Math.random() * 56;
      var a = 0.02 + Math.random() * 0.05;
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      var dark = Math.random() > 0.55;
      rg.addColorStop(0, dark ? 'rgba(146,176,208,' + a + ')' : 'rgba(255,255,255,' + (a * 1.7) + ')');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }

    // 雪粒闪点
    for (var q = 0; q < 1100; q++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.22 + Math.random() * 0.55) + ')';
      g.fillRect(Math.random() * S, Math.random() * S, 1.7, 1.7);
    }

    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    try { t.anisotropy = renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
    return t;
  }

  // 踩出来的路：近端宽、远端收窄，带脚印与雪堆边缘
  function pathTexture() {
    var W = 256, H = 1024;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    var cx = W / 2;

    function edgeAt(y) {        // y=0 远端，y=H 近端
      var k = y / H;
      return 15 + Math.pow(k, 0.8) * 57;
    }

    // 路面
    g.beginPath();
    g.moveTo(cx - edgeAt(H), H);
    for (var y = H; y >= 0; y -= 16) { g.lineTo(cx - edgeAt(y), y); }
    for (var y2 = 0; y2 <= H; y2 += 16) { g.lineTo(cx + edgeAt(y2), y2); }
    g.closePath();
    g.save();
    try { g.filter = 'blur(3px)'; } catch (e) {}
    var pg = g.createLinearGradient(0, H, 0, 0);
    pg.addColorStop(0, 'rgba(70,98,132,0.95)');
    pg.addColorStop(0.55, 'rgba(80,108,142,0.88)');
    pg.addColorStop(1, 'rgba(110,138,170,0.06)');
    g.fillStyle = pg;
    g.fill();
    g.restore();

    // 中间被踩亮的一条
    g.save();
    try { g.filter = 'blur(7px)'; } catch (e) {}
    var cg = g.createLinearGradient(0, H, 0, 0);
    cg.addColorStop(0, 'rgba(232,242,251,0.34)');
    cg.addColorStop(0.6, 'rgba(220,233,246,0.18)');
    cg.addColorStop(1, 'rgba(214,229,243,0)');
    g.fillStyle = cg;
    g.beginPath();
    g.moveTo(cx - edgeAt(H) * 0.44, H);
    for (var y3 = H; y3 >= 0; y3 -= 24) { g.lineTo(cx - edgeAt(y3) * 0.44, y3); }
    for (var y4 = 0; y4 <= H; y4 += 24) { g.lineTo(cx + edgeAt(y4) * 0.44, y4); }
    g.closePath();
    g.fill();
    g.restore();

    // 一串脚印，越远越小
    for (var f = 0; f < 30; f++) {
      var k = f / 30;
      var fy = H * (0.93 - k * 0.88);
      var sc = 1 - k * 0.74;
      var side = f % 2 ? 1 : -1;
      var fx = cx + side * 22 * sc + (Math.random() - 0.5) * 6 * sc;
      g.save();
      try { g.filter = 'blur(1px)'; } catch (e) {}
      g.fillStyle = 'rgba(74,104,138,' + (0.5 - k * 0.28) + ')';
      g.beginPath();
      g.ellipse(fx, fy, 13 * sc, 19 * sc, (Math.random() - 0.5) * 0.2, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    try { t.anisotropy = renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
    return t;
  }

  var groundGeo = new THREE.PlaneGeometry(150, 150, 130, 130);
  bendToSphere(groundGeo, 0);
  var ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ map: snowGroundTexture(), color: 0xdfe9f6, roughness: 0.97, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.015;
  ground.geometry.computeVertexNormals();
  scene.add(ground);

  // 路面单独一层，贴着球面，压在雪地上方一点点
  var pathGeo = new THREE.PlaneGeometry(4.8, 38, 12, 90);
  bendToSphere(pathGeo, 0.02);
  var pathMesh = new THREE.Mesh(
    pathGeo,
    new THREE.MeshBasicMaterial({
      map: pathTexture(), transparent: true, opacity: 0.95,
      depthWrite: false, fog: true
    })
  );
  pathMesh.rotation.x = -Math.PI / 2;
  pathMesh.position.set(0, 0, -4);
  pathMesh.renderOrder = 1;
  scene.add(pathMesh);

  /* ==================== 右上角 45° 光柱 ==================== */
  var BEAM_LEN = 30;
  var beamGeo = new THREE.CylinderGeometry(0.30, 3.25, BEAM_LEN, 44, 1, true);
  var beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffe9c8) },
      uAlpha: { value: 0.44 }
    },
    vertexShader: [
      'varying vec2 vUv;',
      'varying vec3 vN;',
      'varying vec3 vV;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vUv = uv;',
      '  vN = normalize(normalMatrix * normal);',
      '  vV = normalize(-mv.xyz);',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime;',
      'uniform vec3 uColor;',
      'uniform float uAlpha;',
      'varying vec2 vUv;',
      'varying vec3 vN;',
      'varying vec3 vV;',
      'void main(){',
      '  float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.25);',
      '  float band = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.70, 1.0, vUv.y));',
      '  float streak = 0.82 + 0.18 * sin(vUv.y * 22.0 - uTime * 0.5 + vUv.x * 6.2831);',
      '  float a = facing * band * streak * uAlpha;',
      '  gl_FragColor = vec4(uColor, a);',
      '}'
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false
  });
  var beam = new THREE.Mesh(beamGeo, beamMat);
  beam.rotation.z = -Math.PI / 4;   // 轴向朝右上：光从右上斜 45° 打下来
  beam.position.set(11.3, 10.6, 0.5);
  beam.renderOrder = 4;
  scene.add(beam);

  // 内芯：和主光柱同轴但更细更亮，让"光柱"有轮廓
  var beamCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 1.6, BEAM_LEN, 36, 1, true),
    beamMat.clone()
  );
  beamCore.rotation.z = -Math.PI / 4;
  beamCore.position.copy(beam.position);
  beamCore.renderOrder = 5;
  scene.add(beamCore);

  // 落在地面的光斑
  var beamPool = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 11.5),
    new THREE.MeshBasicMaterial({
      map: TEX_GLOW, color: 0xffe6c2, transparent: true, opacity: 0.09,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  beamPool.rotation.x = -Math.PI / 2;
  beamPool.position.set(0.7, 0.02, 0.5);
  beamPool.renderOrder = 2;
  scene.add(beamPool);

  /* ==================== 极光：弧形光带 + 竖向光丝 ==================== */
  function auroraTexture() {
    var w = 1024, h = 256, c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    // 底边亮、往上渐隐的光带，边缘柔和
    var lg = g.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0.00, 'rgba(255,255,255,0)');
    lg.addColorStop(0.06, 'rgba(255,255,255,0.85)');
    lg.addColorStop(0.16, 'rgba(255,255,255,0.55)');
    lg.addColorStop(0.42, 'rgba(255,255,255,0.20)');
    lg.addColorStop(0.72, 'rgba(255,255,255,0.05)');
    lg.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
    // 竖向光丝：细密的亮线 + 宽柔的柱体，形成帘幕感
    for (var i = 0; i < 240; i++) {
      var x = Math.random() * w;
      var wd = 0.8 + Math.random() * 2.2;
      var a = 0.05 + Math.random() * 0.30;
      g.fillStyle = 'rgba(255,255,255,' + a + ')';
      g.fillRect(x, 0, wd, h * (0.35 + Math.random() * 0.65));
    }
    for (var k = 0; k < 46; k++) {
      var bx = Math.random() * w, bw = 4 + Math.random() * 16;
      var bg = g.createLinearGradient(bx, 0, bx + bw, 0);
      var ba = 0.05 + Math.random() * 0.13;
      bg.addColorStop(0, 'rgba(255,255,255,0)');
      bg.addColorStop(0.5, 'rgba(255,255,255,' + ba + ')');
      bg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = bg;
      g.fillRect(bx, 0, bw, h);
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }
  var AURORA = [];
  function addAurora(color, y, z, w, h, op, speed, tilt) {
    var tex = auroraTexture();
    tex.repeat.set(2, 1);
    // 顶点弯折成弧形帷幕，而不是一整块平面
    var geo = new THREE.PlaneGeometry(w, h, 90, 14);
    var pos = geo.attributes.position;
    var ph = Math.random() * 6;
    var base = new Float32Array(pos.array.length);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), yy = pos.getY(i);
      var u = x / w;
      var wave = Math.sin(u * 3.2 + ph) * 2.4 + Math.sin(u * 6.8 + ph * 2) * 0.9;
      pos.setY(i, yy + wave * (0.45 + (yy / h + 0.5) * 0.9));
      pos.setZ(i, Math.cos(u * 3.6 + ph) * 4.5);
    }
    geo.computeVertexNormals();
    base.set(pos.array);
    var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: tex, color: color, transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: false
    }));
    m.position.set(0, y, z);
    m.rotation.x = tilt;
    m.renderOrder = 1;
    scene.add(m);
    AURORA.push({ m: m, tex: tex, geo: geo, base: base, sp: speed, op: op, ph: ph, baseY: y, w: w, h: h });
  }
  addAurora(0x3fe08c, 15, -62, 150, 13, 0.52, 0.030, -0.06);
  addAurora(0x49ffd0, 11, -58, 130, 7, 0.26, 0.042, -0.04);
  addAurora(0x49b8ff, 22, -64, 126, 10, 0.34, -0.026, -0.05);
  addAurora(0xa98cff, 29, -72, 168, 14, 0.24, 0.034, -0.10);
  addAurora(0x7fe9c0, 36, -80, 186, 10, 0.15, -0.020, -0.14);

  /* ==================== 流星 ==================== */
  function meteorTexture() {
    var w = 256, h = 32, c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.55, 'rgba(255,255,255,0.30)');
    lg.addColorStop(0.88, 'rgba(255,255,255,0.92)');
    lg.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
    var vg = g.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(0,0,0,1)');
    vg.addColorStop(0.5, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  var TEX_METEOR = meteorTexture();
  var METEORS = [];
  /* ==================== 我的照片流星 ==================== */
  var PHOTO_KEY = 'an_photo_meteors';
  var PHOTO_ALWAYS_KEY = 'an_photo_always';
  var PHOTO_MAX = 10;       // 照片流星最多同时放 10 张
  var PHOTOS = [];          // 最多 10 张，存成本地压缩后的 dataURL
  var PHOTO_NOTES = [];     // 与 PHOTOS 一一对应：给它起的名 / 写的一句话
  var PHOTO_NOTES_KEY = 'an_photo_notes';
  var PHOTO_TEX = {};       // dataURL -> 纹理
  var PHOTO_ALWAYS = false; // 每颗流星都用我的照片
  (function loadPhotoState() {
    try {
      var raw = localStorage.getItem(PHOTO_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (arr && arr.length) PHOTOS = arr.slice(0, PHOTO_MAX);
      PHOTO_ALWAYS = localStorage.getItem(PHOTO_ALWAYS_KEY) === '1';
      var nr = localStorage.getItem(PHOTO_NOTES_KEY);
      var na = nr ? JSON.parse(nr) : [];
      PHOTO_NOTES = (na && na.length) ? na.slice(0, 3) : [];
    } catch (e) { }
  })();

  function savePhotos() {
    try { localStorage.setItem(PHOTO_KEY, JSON.stringify(PHOTOS)); } catch (e) { }
    try { localStorage.setItem(PHOTO_ALWAYS_KEY, PHOTO_ALWAYS ? '1' : '0'); } catch (e) { }
    try { localStorage.setItem(PHOTO_NOTES_KEY, JSON.stringify(PHOTO_NOTES)); } catch (e) { }
  }

  // 照片裁成圆形圆盘，边缘柔化，这样叠上光晕才像"星核"而不是贴纸
  function photoTex(url) {
    if (PHOTO_TEX[url]) return PHOTO_TEX[url];
    var c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    var cx = c.getContext('2d');
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    PHOTO_TEX[url] = t;
    var img = new Image();
    img.onload = function () {
      try {
        var s = Math.min(img.width, img.height);
        var sx = (img.width - s) / 2, sy = (img.height - s) / 2;
        cx.clearRect(0, 0, 256, 256);
        cx.save();
        cx.beginPath(); cx.arc(128, 128, 127, 0, Math.PI * 2); cx.clip();
        cx.drawImage(img, sx, sy, s, s, 0, 0, 256, 256);
        cx.restore();
        var rg = cx.createRadialGradient(128, 128, 96, 128, 128, 128);
        rg.addColorStop(0, 'rgba(0,0,0,0)');
        rg.addColorStop(1, 'rgba(0,0,0,1)');
        cx.globalCompositeOperation = 'destination-out';
        cx.fillStyle = rg;
        cx.fillRect(0, 0, 256, 256);
        cx.globalCompositeOperation = 'source-over';
        t.needsUpdate = true;
        window.__discLoaded = (window.__discLoaded || 0) + 1;
      } catch (e) { }
    };
    img.src = url;
    return t;
  }


  // 下一次出现的落点尽量避开上一次，保证每道流星的位置都不一样
  function spawnMeteor(M, delay) {
    if (delay > 0) { M.wait = delay; M.g.visible = false; return; }
    var toLeft = Math.random() < 0.5;
    var x, y, tries = 0;
    do {
      x = (Math.random() - 0.5) * 108;
      y = 12 + Math.random() * 24;
      tries++;
    } while (tries < 20 && Math.abs(x - (M.lastX === undefined ? 999 : M.lastX)) < 16
      && Math.abs(y - (M.lastY === undefined ? 999 : M.lastY)) < 8);
    M.lastX = x; M.lastY = y;
    M.x = x;
    M.y = y;
    M.z = -56 + Math.random() * 26;
    M.ang = -Math.PI / 2 + (toLeft ? -1 : 1) * (0.22 + Math.random() * 0.72);
    M.sp = 19 + Math.random() * 17;
    M.max = 1.2 + Math.random() * 1.3;
    M.life = 0;
    M.len = 5 + Math.random() * 6;
    M.g.position.set(M.x, M.y, M.z);
    M.g.rotation.z = M.ang;
    M.trail.scale.set(M.len / 6, 0.9 + Math.random() * 0.7, 1);
    // 有照片时，一部分流星换成"照片 + 光晕"
    if (PHOTOS.length && (PHOTO_ALWAYS || Math.random() < 0.45)) {
      var url = PHOTOS[(Math.random() * PHOTOS.length) | 0];
      M.ph.material.map = photoTex(url);
      M.ph.material.opacity = 0;
      M.ph.material.needsUpdate = true;
      M.ph.visible = true;
      M.ph.scale.set(1.95, 1.95, 1);
      M.halo.scale.set(4.2, 4.2, 1);
      M.halo.visible = true;
      M.head.visible = false;
      M.photo = true;
      M.trail.material.color.setHex(0xfff0c6);
      M.trail.scale.multiplyScalar(1.15);
    } else {
      M.ph.visible = false;
      M.halo.visible = false;
      M.head.visible = true;
      M.photo = false;
      M.trail.material.color.setHex(0xdff4ff);
    }
    M.g.visible = true;
    if (window.__anSfx) window.__anSfx.wind();
  }

  (function buildMeteors() {
    for (var i = 0; i < 8; i++) {
      var g = new THREE.Group();
      var trail = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 0.42),
        new THREE.MeshBasicMaterial({
          map: TEX_METEOR, color: 0xdff4ff, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false
        })
      );
      trail.position.x = -3;
      g.add(trail);
      // 照片外面的光晕（加法混合，才有"带光飞过去"的感觉）
      var halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_GLOW, color: 0xffe9b0, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }));
      halo.position.x = 3;
      halo.visible = false;
      g.add(halo);
      // 照片本体：普通混合，避免白底照片糊成一团光
      var ph = new THREE.Sprite(new THREE.SpriteMaterial({
        map: null, color: 0xfff6e6, transparent: true, opacity: 0,
        depthWrite: false, fog: false
      }));
      ph.position.x = 3;
      ph.visible = false;
      ph.renderOrder = 4;
      g.add(ph);
      var head = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_GLOW, color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }));
      head.scale.set(1.1, 1.1, 1);
      head.position.x = 3;
      g.add(head);
      g.visible = false;
      g.renderOrder = 3;
      scene.add(g);
      var M = { g: g, trail: trail, head: head, halo: halo, ph: ph, photo: false, wait: 0, life: 0, max: 1, x: 0, y: 0, z: 0, ang: 0, sp: 0, len: 6 };
      spawnMeteor(M, 0.1 + i * 0.45 + Math.random() * 0.4);
      METEORS.push(M);
    }
  })();
  // 树干
  var trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.085, H * 0.09, 14, 1),
    new THREE.MeshStandardMaterial({ color: 0x241608, roughness: 0.95, metalness: 0.04 })
  );
  trunk.position.y = H * 0.045;
  tree.add(trunk);

  // （去掉几何芯，改用针叶自身遮挡形成实心感）

  // 内部填芯：用深色针叶填满枝条之间的缝隙，避免"看穿树"，也不会有硬邦邦的锥面
  (function coreFill() {
    var M = 7000;
    var pos = new Float32Array(M * 3), col = new Float32Array(M * 3);
    var deep = new THREE.Color(0x071a0e), near = new THREE.Color(0x16321f), tmp = new THREE.Color();
    for (var i = 0; i < M; i++) {
      var y = 0.35 + Math.random() * (H - 0.75);
      var base = treeR(y);
      var r = base * (0.42 + Math.random() * 0.38);
      var a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.06;
      pos[i * 3 + 2] = Math.sin(a) * r;
      tmp.copy(deep).lerp(near, Math.random());
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tree.add(new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.62, map: TEX_NEEDLE, vertexColors: true, transparent: true,
      depthWrite: true, alphaTest: 0.2, opacity: 1, sizeAttenuation: true
    })));
  })();

  // 针叶：每层若干枝条，每枝分 4 个小枝，针叶从枝根一路铺到枝梢
  // 分上中下三段，越往下针叶点越大，底部不会稀成一层纱
  (function needles() {
    var L = 13;
    var bands = [[], [], [], []];
    for (var bi = 0; bi < 4; bi++) bands[bi] = { p: [], c: [] };
    var cBase = new THREE.Color(0x081f12), cMid = new THREE.Color(0x2f7a41), cTip = new THREE.Color(0x8fc98a);
    var tmp = new THREE.Color();
    var bIdx = 0;
    for (var layer = 0; layer < L; layer++) {
      var u = layer / (L - 1);
      // 每层枝条数按周长给：顶部少、底部多，单位面积密度才一致
      var perLayer = Math.round(28 + 52 * u);
      for (var j = 0; j < perLayer; j++, bIdx++) {
        var b = bIdx;
        // 树尖区域再稀一档，避免枝条挤在同一高度形成"平顶"
        if (u < 0.2 && (j % 2) !== 0) continue;
        var yOff = u < 0.2 ? (Math.random() - 0.5) * 0.30 : (Math.random() - 0.5) * 0.07 * (0.4 + u);
        var y0 = 0.30 + (1 - u) * (H - 0.24) + yOff;
        // 最高那几层的枝簇比树尖还宽，会糊出一个方块疙瘩；尖交给 tipFill 收
        if (y0 > 4.05) continue;
        var arm = RAD * (0.03 + 0.97 * u) * (0.94 + Math.random() * 0.12);
        var a0 = b * 2.399963;
        var droop = 0.11 + 0.13 * u;
        var band = u < 0.22 ? 0 : (u < 0.48 ? 1 : (u < 0.74 ? 2 : 3));   // 0=树尖 3=底部
        var P = bands[band];
        var tw = band === 0 ? 2 : (band === 1 ? 3 : (band === 2 ? 4 : 5));
        var pn = band === 0 ? 5 : (band === 1 ? 6 : (band === 2 ? 7 : 8));
        for (var t = 0; t < tw; t++) {
          var aa = a0 + (t / (tw - 1) - 0.5) * 0.62 + (Math.random() - 0.5) * 0.1;
          var fMax = 0.72 + Math.random() * 0.3;
          for (var k = 0; k < pn; k++) {
            var f = 0.1 + (fMax - 0.1) * (k / (pn - 1));
            var rr = arm * f * (0.95 + Math.random() * 0.1);
            P.p.push(
              Math.cos(aa) * rr + (Math.random() - 0.5) * 0.035,
              y0 - droop * f * f * arm + (Math.random() - 0.5) * 0.035,
              Math.sin(aa) * rr + (Math.random() - 0.5) * 0.035
            );
            tmp.copy(cBase).lerp(cMid, 0.3 + 0.6 * f);
            // 枝梢的提亮随高度递减：树尖一带保持深色，上下一色，不出现浅绿的帽
            if (f > 0.82 && band < 3) tmp.lerp(cTip, 0.2 * Math.min(1, u / 0.38));
            // 树尖一带迎着背后光柱，半透明针叶会透出亮色，这里把顶点色压深补偿
            var shade = (0.70 + Math.random() * 0.30) * (0.62 + 0.38 * Math.min(1, u / 0.30));
            P.c.push(tmp.r * shade, tmp.g * shade, tmp.b * shade);
          }
        }
      }
    }
    // 针簇尺寸只做小幅递增：靠数量补密度，不靠放大，避免底部糊成一团浅色绒
    var sizes = [0.155, 0.185, 0.225, 0.265];
    bands.forEach(function (P, idx) {
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.p), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(P.c), 3));
      tree.add(new THREE.Points(geo, new THREE.PointsMaterial({
        size: sizes[idx], map: TEX_NEEDLE, vertexColors: true, transparent: true,
        depthWrite: true, alphaTest: 0.18, opacity: 1, sizeAttenuation: true
      })));
      
    });
  })();

  // 底部裙摆补密：下半圈枝梢分得开，容易透出雪地，用深色针簇垫一层
  (function skirtFill() {
    var M = 2400;
    var pos = new Float32Array(M * 3), col = new Float32Array(M * 3);
    var cA = new THREE.Color(0x0a2413), cB = new THREE.Color(0x226030), tmp = new THREE.Color();
    for (var i = 0; i < M; i++) {
      var y = 0.12 + Math.random() * 1.35;
      var r = treeR(y) * (0.5 + Math.random() * 0.45);
      var a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y - Math.random() * 0.12;
      pos[i * 3 + 2] = Math.sin(a) * r;
      tmp.copy(cA).lerp(cB, Math.pow(Math.random(), 1.3) * 0.85);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tree.add(new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.34, map: TEX_NEEDLE, vertexColors: true, transparent: true,
      depthWrite: true, alphaTest: 0.16, opacity: 1, sizeAttenuation: true
    })));
  })();

  // 树尖补实：轮廓沿树身枝长的斜率一路收到零，交接处没有折角
  // 分三段、越靠近锥尖针簇越小，否则大针簇会把细梢糊成一颗鼓包
  (function tipFill() {
    var cA = new THREE.Color(0x08200f), cB = new THREE.Color(0x1f5c31), tmp = new THREE.Color();
    var spec = [
      { y0: 2.86, y1: 3.80, M: 1400, size: 0.168, k: 1.00, at: 0.16 },
      { y0: 3.72, y1: 4.18, M: 1200, size: 0.115, k: 0.72, at: 0.18 },
      { y0: 4.02, y1: 4.60, M: 1600, size: 0.086, k: 0.55, at: 0.16 }
    ];
    spec.forEach(function (S) {
      var pos = new Float32Array(S.M * 3), col = new Float32Array(S.M * 3);
      for (var i = 0; i < S.M; i++) {
        var y = S.y0 + (S.y1 - S.y0) * Math.pow(Math.random(), 0.92);
        var silhouette = Math.max(0.004, (4.58 - y) * 0.52);
        var r = silhouette * (0.30 + Math.random() * 0.66);
        var a = Math.random() * Math.PI * 2;
        pos[i * 3] = Math.cos(a) * r + (Math.random() - 0.5) * 0.018;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(a) * r + (Math.random() - 0.5) * 0.018;
        // 和中段枝叶同一套明暗：多数偏深，少量偏亮，才有斑驳感而不是一块浅绿
        tmp.copy(cA).lerp(cB, Math.pow(Math.random(), 1.7));
        var shade = (0.72 + Math.random() * 0.28) * S.k;
        col[i * 3] = tmp.r * shade; col[i * 3 + 1] = tmp.g * shade; col[i * 3 + 2] = tmp.b * shade;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      tree.add(new THREE.Points(g, new THREE.PointsMaterial({
        size: S.size, map: TEX_NEEDLE, vertexColors: true, transparent: true,
        depthWrite: true, alphaTest: S.at, opacity: 1, sizeAttenuation: true
      })));
    });
  })();

  // 针叶上的灯点反光：少量亮点叠在实体层上
  (function glints() {
    var G = 1100;
    var pos = new Float32Array(G * 3), col = new Float32Array(G * 3);
    var warm = new THREE.Color(0xffe6b4), cool = new THREE.Color(0xcaffdc), tmp = new THREE.Color();
    for (var i = 0; i < G; i++) {
      var u = Math.pow(Math.random(), 0.85);
      var y = 0.25 + u * (H - 1.05);
      // 贴着枝叶表面走，不再聚到中轴：否则树尖补芯处会糊成一团长亮的绿点
      var r = treeR(y) * (0.58 + 0.42 * Math.random());
      var a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.06;
      pos[i * 3 + 2] = Math.sin(a) * r;
      tmp.copy(cool).lerp(warm, Math.random());
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tree.add(new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.056, map: TEX_DOT, vertexColors: true, transparent: true,
      depthWrite: false, opacity: 0.3, blending: THREE.AdditiveBlending, sizeAttenuation: true
    })));
  })();

  // 树的半径轮廓（和针叶层同一套参数）
  function treeR(y) {
    var u = 1 - (y - 0.3) / (H - 0.6);
    u = Math.max(0.02, Math.min(1, u));
    return RAD * (0.16 + 0.84 * u);
  }

  // 两条螺旋彩带：金铜色绳带 + 银色亮丝
  (function garlands() {
    function helix(turns, yA, yB, phase, wob) {
      var pts = [], SEG = 460;
      for (var i = 0; i <= SEG; i++) {
        var t = i / SEG;
        var y = yA + (yB - yA) * t;
        // 半径和高度都带高低频抖动：带子有时压进枝叶里、有时搭在枝梢上，不会成为一圈干净的圆环
        var r = treeR(y) * 0.80
              + 0.055 * Math.sin(t * 43.0 + phase)
              + 0.032 * Math.sin(t * 17.0 + 1.3)
              + wob * Math.sin(t * 9.0);
        var a = phase + t * turns * Math.PI * 2;
        var yy = y + 0.045 * Math.sin(t * 31.0 + 0.7) + 0.025 * Math.sin(t * 57.0);
        pts.push(new THREE.Vector3(Math.cos(a) * r, yy, Math.sin(a) * r));
      }
      return new THREE.CatmullRomCurve3(pts);
    }

    // 金铜色绳带（较粗，带一点自发光，冷光环境里也看得见）
    var ropeMat = new THREE.MeshStandardMaterial({
      color: 0xd2801f, metalness: 0.68, roughness: 0.31,
      emissive: 0x6b3408, emissiveIntensity: 0.7
    });
    var ropeCurve = helix(4.6, 0.95, H - 0.9, 0.4, 0.015);
    tree.add(new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 700, 0.032, 8, false), ropeMat));
    // 两端封口，避免露出管子被切断的截面
    [0, 1].forEach(function (e) {
      var c = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), ropeMat);
      c.position.copy(ropeCurve.getPoint(e));
      tree.add(c);
    });

    // 银色亮丝（更细，反光强）
    var silverMat = new THREE.MeshStandardMaterial({
      color: 0xeef4f8, metalness: 0.40, roughness: 0.30,
      emissive: 0x6b7d88, emissiveIntensity: 1.0
    });
    var silverCurve = helix(5.2, 0.8, H - 0.78, 0.4 + Math.PI * 1.9, 0.018);
    tree.add(new THREE.Mesh(new THREE.TubeGeometry(silverCurve, 760, 0.024, 7, false), silverMat));
    [0, 1].forEach(function (e) {
      var c = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), silverMat);
      c.position.copy(silverCurve.getPoint(e));
      tree.add(c);
    });

    // 沿带子撒的亮屑：直接贴着真实曲线的点采样，带子的毛糙感就出来了
    function sparkle(curve, c1, c2, n) {
      var pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      var tmp = new THREE.Color(), A = new THREE.Color(c1), B = new THREE.Color(c2);
      var v = new THREE.Vector3();
      for (var i = 0; i < n; i++) {
        curve.getPoint(i / n, v);
        pos[i * 3] = v.x + (Math.random() - 0.5) * 0.07;
        pos[i * 3 + 1] = v.y + (Math.random() - 0.5) * 0.07;
        pos[i * 3 + 2] = v.z + (Math.random() - 0.5) * 0.07;
        tmp.copy(A).lerp(B, Math.random());
        col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      tree.add(new THREE.Points(g, new THREE.PointsMaterial({
        size: 0.058, map: TEX_DOT, vertexColors: true, transparent: true,
        depthWrite: false, opacity: 0.8, blending: THREE.AdditiveBlending, sizeAttenuation: true
      })));
    }
    sparkle(ropeCurve, 0xffb763, 0xfff0cf, 1400);
    sparkle(silverCurve, 0xe8f2f8, 0xffffff, 1200);
  })();

  // 金色蝴蝶结
  (function bows() {
    var mat = new THREE.MeshStandardMaterial({
      color: 0xdfa33a, metalness: 0.60, roughness: 0.30,
      emissive: 0x6e4a12, emissiveIntensity: 0.75
    });
    var spots = [
      { y: 0.95, a: 0.7 }, { y: 1.4, a: 2.4 }, { y: 1.85, a: 4.5 },
      { y: 2.3, a: 1.2 }, { y: 2.75, a: 5.6 }, { y: 3.2, a: 3.1 },
      { y: 3.55, a: 0.2 }
    ];
    spots.forEach(function (sp) {
      var s = 0.105 + (1 - sp.y / H) * 0.055;
      var g = new THREE.Group();
      var loop = new THREE.SphereGeometry(s, 12, 10);
      var L1 = new THREE.Mesh(loop, mat);
      L1.scale.set(1, 0.42, 0.55); L1.position.x = -s * 0.85;
      var L2 = L1.clone(); L2.position.x = s * 0.85;
      var knot = new THREE.Mesh(new THREE.SphereGeometry(s * 0.34, 10, 8), mat);
      var t1 = new THREE.Mesh(new THREE.ConeGeometry(s * 0.26, s * 1.5, 6), mat);
      t1.position.set(-s * 0.32, -s * 0.75, 0); t1.rotation.z = 0.28;
      var t2 = t1.clone(); t2.position.x = s * 0.32; t2.rotation.z = -0.28;
      g.add(L1); g.add(L2); g.add(knot); g.add(t1); g.add(t2);
      var r = treeR(sp.y) * 0.84;
      g.position.set(Math.cos(sp.a) * r, sp.y, Math.sin(sp.a) * r);
      g.rotation.y = -sp.a + Math.PI / 2;
      g.rotation.x = 0.1;
      tree.add(g);
    });
  })();

  // 彩球：金铜 + 银 + 珍珠白
  var ORN_COLORS = [0xd08a2c, 0xb96f22, 0xe0e6ea, 0xf6f8f9, 0xc9a04e, 0x8f9aa2, 0xdfb463];
  var ORN_BALLS = [];
  (function ornaments() {
    var sph = new THREE.SphereGeometry(1, 20, 16);
    var capGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.22, 10);
    var hookGeo = new THREE.TorusGeometry(0.20, 0.035, 6, 12);
    var capMat = new THREE.MeshStandardMaterial({ color: 0xd8b56a, metalness: 0.75, roughness: 0.24 });
    for (var i = 0; i < 96; i++) {
      var t = Math.pow(Math.random(), 0.9);
      var ringR = treeR(0.35 + t * (H - 0.7));
      var ang = Math.random() * Math.PI * 2;
      var r = ringR * 0.94;
      var y = 0.35 + t * (H - 0.7);
      var col = ORN_COLORS[i % ORN_COLORS.length];
      var s = 0.050 + Math.random() * 0.026;
      var mesh = new THREE.Mesh(sph, new THREE.MeshStandardMaterial({
        color: col, metalness: 0.55, roughness: 0.26,
        emissive: col, emissiveIntensity: 0.42
      }));
      mesh.scale.setScalar(s);
      mesh.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
      tree.add(mesh);
      ORN_BALLS.push(mesh);
      if (i % 2 === 0) {
        var cap = new THREE.Mesh(capGeo, capMat);
        cap.scale.setScalar(s);
        cap.position.copy(mesh.position);
        cap.position.y += s * 0.86;
        tree.add(cap);
        var hook = new THREE.Mesh(hookGeo, capMat);
        hook.scale.setScalar(s);
        hook.position.copy(mesh.position);
        hook.position.y += s * 1.16;
        tree.add(hook);
      }
      // 一点高光，让金属球有反光感
      var glint = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_GLOW, color: 0xfff4dd, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.22
      }));
      glint.scale.set(s * 2.6, s * 2.6, 1);
      glint.position.copy(mesh.position);
      tree.add(glint);
    }
  })();

  // 树顶立体金星：有厚度、有倒角，不只靠一张发光贴图
  (function treeStar() {
    var shape = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var a = Math.PI / 2 + i * Math.PI / 5;
      var rr = i % 2 === 0 ? 0.165 : 0.072;
      var x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.035, bevelEnabled: true, bevelSegments: 2,
      bevelSize: 0.012, bevelThickness: 0.012, steps: 1
    });
    geo.translate(0, 0, -0.018);
    var star = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      color: 0xffd878, metalness: 0.72, roughness: 0.22,
      emissive: 0xb47719, emissiveIntensity: 0.8,
      clearcoat: 0.45, clearcoatRoughness: 0.22
    }));
    star.position.y = H + 0.12;
    star.rotation.y = 0.18;
    tree.add(star);
    // 看不见的大一点的球，专门接"长按树顶"的手势
    var starPad = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }));
    starPad.position.y = H + 0.12;
    tree.add(starPad);
    window.__anStarPad = starPad;
  window.__anStar = star;
  if (star && star.material) window.__anStarBase = star.material.emissiveIntensity;
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX_GLOW, color: 0xffd98a, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.set(0.85, 0.85, 1);
    halo.position.y = H + 0.12;
    tree.add(halo);
  })();

  /* ==================== 我的照片挂上树 ==================== */
  var ballGroup = new THREE.Group();
  tree.add(ballGroup);
  var photoBalls = [];
  // 四个挂点：[绕树角度, 高度]，摆在朝向观众这一侧的枝上
  var PHOTO_BALL_SLOTS = [
    [1.02, 0.95], [1.48, 1.36], [0.62, 1.55], [1.98, 1.78], [1.16, 2.05],
    [2.48, 2.16], [0.34, 2.35], [1.72, 2.52], [2.86, 2.62], [0.92, 2.78],
    [2.18, 2.95], [3.32, 2.92]
  ];  // ANPHOTO

  function clearPhotoBalls() {
    for (var i = 0; i < photoBalls.length; i++) {
      var b = photoBalls[i];
      ballGroup.remove(b.mesh);
      ballGroup.remove(b.ring);
      ballGroup.remove(b.halo);
      try { b.mesh.geometry.dispose(); } catch (e) {}
      try { b.mesh.material.dispose(); } catch (e) {}
    }
    photoBalls = [];
  }

  window.__anTreePhotos = function (urls) {
    urls = urls || [];
    clearPhotoBalls();
    for (var i = 0; i < urls.length && i < PHOTO_BALL_SLOTS.length; i++) {
      (function (url, slot) {
        var ang = slot[0], y = slot[1];
        var r = treeR(y) * 1.17 + 0.06;
        var px = Math.cos(ang) * r, pz = Math.sin(ang) * r;
        var mesh = new THREE.Mesh(
          new THREE.CircleGeometry(0.275, 30),
          new THREE.MeshBasicMaterial({ map: photoTex(url), transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false })
        );
        mesh.position.set(px, y, pz);
        mesh.lookAt(px * 2.4, y + 0.06, pz * 2.4);
        mesh.userData.photoUrl = url;
        mesh.renderOrder = 12;
        ballGroup.add(mesh);

        var ring = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.015, 8, 34),
          new THREE.MeshStandardMaterial({ color: 0xffdca6, metalness: 0.82, roughness: 0.24, emissive: 0x8a6318, emissiveIntensity: 0.55 }));
        ring.position.copy(mesh.position);
        ring.quaternion.copy(mesh.quaternion);
        ballGroup.add(ring);

        var halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: TEX_GLOW, color: 0xfff1d2, transparent: true, opacity: 0.2,
          blending: THREE.AdditiveBlending, depthWrite: false
        }));
        halo.scale.set(0.95, 0.95, 1);
        halo.position.copy(mesh.position);
        ballGroup.add(halo);

        photoBalls.push({ mesh: mesh, ring: ring, halo: halo });
      })(urls[i], PHOTO_BALL_SLOTS[i]);
    }
  };


  window.__anBallCount = function () { return ballGroup ? ballGroup.children.length : -1; };
  window.__anBallInfo = function () { return photoBalls.map(function (b) { return { x: +b.mesh.position.x.toFixed(2), y: +b.mesh.position.y.toFixed(2), z: +b.mesh.position.z.toFixed(2), map: !!b.mesh.material.map }; }); };
  window.__anFindMine = function () {
    if (!photoBalls.length) return null;
    try {
      var v = new THREE.Vector3();
      photoBalls[0].mesh.getWorldPosition(v);
      v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, z: v.z, n: photoBalls.length };
    } catch (e) { return null; }
  };

  // 散开回忆：枝上的照片一起飞出、散成光点，再随机抓一张放大
  var SCATTER = null;
  window.__anScatter = function () {
    if (!photoBalls.length) return false;
    var list = [];
    for (var i = 0; i < photoBalls.length; i++) {
      var b = photoBalls[i];
      list.push({
        m: b.mesh, ring: b.ring, halo: b.halo,
        p: b.mesh.position.clone(),
        d: new THREE.Vector3((Math.random() - 0.5) * 7.4, 1.3 + Math.random() * 2.8, (Math.random() - 0.5) * 7.4),
        t: -i * 0.1
      });
    }
    SCATTER = list;
    if (window.__anSfx) window.__anSfx.rustle();
    return true;
  };
  function stepScatter(dt) {
    if (!SCATTER) return;
    var alive = false;
    for (var i = 0; i < SCATTER.length; i++) {
      var s = SCATTER[i];
      s.t += dt;
      if (s.t < 0) { alive = true; continue; }
      var k = Math.min(1, s.t / 1.8);
      var e = 1 - Math.pow(1 - k, 3);
      s.m.position.copy(s.p).addScaledVector(s.d, e);
      s.m.scale.setScalar(1 - 0.5 * k);
      s.m.material.opacity = 1 - 0.6 * k;
      s.ring.position.copy(s.m.position);
      s.ring.scale.setScalar(Math.max(0.001, 1 - 0.95 * k));
      s.halo.position.copy(s.m.position);
      s.halo.scale.set(0.95 * (1 + 1.8 * k), 0.95 * (1 + 1.8 * k), 1);
      s.halo.material.opacity = 0.2 + 0.55 * Math.sin(Math.PI * k);
      if (k < 1) alive = true;
      else { s.m.visible = false; s.ring.visible = false; s.halo.visible = false; }
    }
    if (!alive) {
      for (var j = 0; j < SCATTER.length; j++) {
        var q = SCATTER[j];
        q.m.position.copy(q.p);
        q.m.scale.setScalar(1);
        q.m.material.opacity = 1;
        q.m.visible = true;
        q.ring.position.copy(q.p);
        q.ring.scale.setScalar(1);
        q.ring.visible = true;
        q.halo.position.copy(q.p);
        q.halo.scale.set(0.95, 0.95, 1);
        q.halo.material.opacity = 0.2;
        q.halo.visible = true;
      }
      SCATTER = null;
    }
  }

  /* ============ 双击树身：叶片散开，照片和卡片一起飞在屏幕上 ============ */
  var BLOOM = null;
  var lastTapAt = 0, lastTapX = 0, lastTapY = 0;
  var BLOOM_OUT = 2.6, BLOOM_HOLD = 2.8, BLOOM_IN = 1.7;
  var BLOOM_TOTAL = BLOOM_OUT + BLOOM_HOLD + BLOOM_IN;

  function bk01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function bEaseOut(k) { k = bk01(k); return 1 - Math.pow(1 - k, 3); }
  function bSmooth(k) { k = bk01(k); return k * k * (3 - 2 * k); }

  // 把树上所有针叶层找出来：它们共用同一张针叶贴图，其他亮点不参与
  function collectLeafLayers() {
    var layers = [];
    for (var i = 0; i < tree.children.length; i++) {
      var o = tree.children[i];
      if (!o.isPoints || !o.geometry || !o.material) continue;
      if (o.material.map !== TEX_NEEDLE) continue;
      var attr = o.geometry.attributes.position;
      if (!attr || !attr.array || attr.count < 60) continue;
      var n = attr.count;
      var base = new Float32Array(attr.array);
      var dir = new Float32Array(n * 3);
      var tangent = new Float32Array(n * 2);
      var amp = new Float32Array(n);
      for (var k = 0; k < n; k++) {
        var x = base[k * 3], y = base[k * 3 + 1], z = base[k * 3 + 2];
        var r = Math.sqrt(x * x + z * z) || 0.001;
        var sp = 0.85 + Math.random() * 0.55;
        dir[k * 3] = (x / r) * sp + (Math.random() - 0.5) * 0.42;
        dir[k * 3 + 1] = 0.22 + Math.random() * 0.42;
        dir[k * 3 + 2] = (z / r) * sp + (Math.random() - 0.5) * 0.42;
        tangent[k * 2] = -z / r;
        tangent[k * 2 + 1] = x / r;
        amp[k] = 0.42 + Math.random() * 0.95 + (y / 4.6) * 0.28;
      }
      layers.push({ attr: attr, base: base, dir: dir, tangent: tangent, amp: amp, mat: o.material, op: o.material.opacity, size: o.material.size });
    }
    return layers;
  }

  function bloomCardSource() {
    var out = [];
    var arr = (typeof wishes !== 'undefined' && wishes) ? wishes : [];
    var maxCards = window.innerWidth < 600 ? 5 : 8;
    for (var i = 0; i < arr.length && out.length < maxCards; i++) {
      var w = arr[i];
      if (!w || !w.text) continue;
      var s = String(w.text).trim();
      if (!s) continue;
      var sample = false;
      try { sample = !!isSample(w); } catch (e) { }
      if (sample) continue;
      out.push({ text: s.length > 58 ? s.slice(0, 58) + '…' : s, from: w.from || '一位路过的人' });
    }
    if (!out.length) {
      out = [
        { text: '愿今夜的星光，落在你身旁。', from: '雪夜' },
        { text: '今年也辛苦了，明年慢慢来。', from: '一个朋友' },
        { text: '雪化了就回家。', from: '家里的人' },
        { text: '希望你被爱，也希望你自由。', from: '路过的人' }
      ];
    }
    return out;
  }

  function spawnBloomCards() {
    var host = document.getElementById('bloomCards');
    if (!host) return null;
    host.innerHTML = '';
    var list = bloomCardSource();
    for (var i = 0; i < list.length; i++) {
      var c = document.createElement('div');
      c.className = 'bCard fly';
      var tx = document.createElement('span');
      tx.textContent = list[i].text;
      c.appendChild(tx);
      var by = document.createElement('b');
      by.textContent = '—— ' + list[i].from;
      c.appendChild(by);
      var ang = (i / list.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.38;
      var dist = 0.58 + Math.random() * 0.42;
      c.style.setProperty('--dx', Math.round(Math.cos(ang) * dist * 62) + 'vw');
      c.style.setProperty('--dy', Math.round(Math.sin(ang) * dist * 34) + 'vh');
      c.style.setProperty('--rot', (Math.round((Math.random() - 0.5) * 24)) + 'deg');
      c.style.setProperty('--dur', (BLOOM_TOTAL + 0.3).toFixed(2) + 's');
      c.style.animationDelay = (i * 0.06).toFixed(2) + 's';
      host.appendChild(c);
    }
    return host;
  }

  function resetPhotoBalls() {
    for (var i = 0; i < photoBalls.length; i++) {
      var b = photoBalls[i];
      b.mesh.visible = true; b.mesh.scale.setScalar(1);
      b.mesh.material.opacity = 1; b.mesh.rotation.z = 0;
      b.ring.visible = true; b.ring.scale.setScalar(1);
      b.halo.visible = true; b.halo.scale.set(0.95, 0.95, 1); b.halo.material.opacity = 0.2;
    }
  }

  // 整棵树（树干/环带/挂饰/星）一起淡出，避免散叶后露出光杆
  function collectSkeletonMats(leaves) {
    var skip = [], seen = [], out = [];
    var i, j;
    for (i = 0; i < leaves.length; i++) skip.push(leaves[i].mat);
    function add(mm) {
      if (!mm || skip.indexOf(mm) >= 0 || seen.indexOf(mm) >= 0) return;
      seen.push(mm);
      out.push({ mat: mm, op: (mm.opacity === undefined ? 1 : mm.opacity), tr: !!mm.transparent });
    }
    tree.traverse(function (o) {
      if (!o.material) return;
      if (Array.isArray(o.material)) { for (var k = 0; k < o.material.length; k++) add(o.material[k]); }
      else add(o.material);
    });
    return out;
  }
  function skelVis(list, v) {
    if (!list) return;
    v = v < 0 ? 0 : (v > 1 ? 1 : v);
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (v < 0.999 && !s.mat.transparent) { s.mat.transparent = true; s.mat.needsUpdate = true; }
      s.mat.opacity = s.op * v;
    }
  }
  function skelReset(list) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      s.mat.opacity = s.op;
      if (!s.tr) s.mat.transparent = false;
      s.mat.needsUpdate = true;
    }
  }
  function startBloom() {
    if (BLOOM) return false;
    if (SCATTER) { SCATTER = null; resetPhotoBalls(); }
    var leaves = collectLeafLayers();
    var skel = collectSkeletonMats(leaves);
    var ph = [];
    for (var i = 0; i < photoBalls.length; i++) {
      var b = photoBalls[i];
      var dx = (Math.random() - 0.5) * 2, dy = 0.28 + Math.random() * 0.62, dz = (Math.random() - 0.5) * 2;
      var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      ph.push({
        m: b.mesh, ring: b.ring, halo: b.halo,
        p: b.mesh.position.clone(),
        d: new THREE.Vector3(dx / len, dy / len, dz / len),
        amp: 2.5 + Math.random() * 2.3,
        sd: Math.random() * 6.28,
        rot: (Math.random() - 0.5) * 1.5
      });
    }
    BLOOM = { t: 0, leaves: leaves, skel: skel, photos: ph, cards: spawnBloomCards(), frozenO: false, frozenI: false };
    if (window.__anSfx) window.__anSfx.bell();
    return true;
  }

  function stepBloom(dt) {
    if (!BLOOM) return;
    var b = BLOOM;
    b.t += dt;
    var t = b.t, L = b.leaves, i, k;

    var LEAF_OUT = 1.6;
    if (t < LEAF_OUT) {
      var e = bEaseOut(t / LEAF_OUT);
      var fade = bSmooth((t - 0.55) / 1.25);
      var curlK = Math.sin(e * Math.PI) * 0.16;
      for (i = 0; i < L.length; i++) {
        var lay = L[i], base = lay.base, dir = lay.dir, tangent = lay.tangent, amp = lay.amp, arr = lay.attr.array;
        for (k = 0; k < lay.attr.count; k++) {
          var a = amp[k] * e;
          var curl = curlK * a;
          arr[k * 3] = base[k * 3] + dir[k * 3] * a + tangent[k * 2] * curl;
          arr[k * 3 + 1] = base[k * 3 + 1] + dir[k * 3 + 1] * a;
          arr[k * 3 + 2] = base[k * 3 + 2] + dir[k * 3 + 2] * a + tangent[k * 2 + 1] * curl;
        }
        lay.attr.needsUpdate = true;
        lay.mat.opacity = lay.op * (1 - fade);
        lay.mat.size = lay.size * (1 - 0.55 * e);
      }
      skelVis(b.skel, 1 - fade);
    } else if (!b.frozenO) {
      for (i = 0; i < L.length; i++) {
        var lf = L[i], fb = lf.base, fd = lf.dir, fa = lf.amp, far = lf.attr.array;
        for (k = 0; k < lf.attr.count; k++) {
          far[k * 3] = fb[k * 3] + fd[k * 3] * fa[k];
          far[k * 3 + 1] = fb[k * 3 + 1] + fd[k * 3 + 1] * fa[k];
          far[k * 3 + 2] = fb[k * 3 + 2] + fd[k * 3 + 2] * fa[k];
        }
        lf.attr.needsUpdate = true;
        lf.mat.opacity = 0;
        lf.mat.size = lf.size;
      }
      skelVis(b.skel, 0);
      b.frozenO = true;
    }

    if (t >= BLOOM_OUT + BLOOM_HOLD) {
      if (!b.frozenI) {
        for (i = 0; i < L.length; i++) {
          L[i].attr.array.set(L[i].base);
          L[i].attr.needsUpdate = true;
          L[i].mat.size = L[i].size;
        }
        b.frozenI = true;
      }
      var inU = bSmooth((t - (BLOOM_OUT + BLOOM_HOLD)) / BLOOM_IN);
      for (i = 0; i < L.length; i++) L[i].mat.opacity = L[i].op * inU;
      skelVis(b.skel, inU);
    }

    // 照片：先飞出去，停在空中轻轻上下浮，最后落回枝上
    var pe = bEaseOut(Math.min(1, t / 2.1));
    var pr = bSmooth((t - (BLOOM_OUT + BLOOM_HOLD - 0.25)) / 1.75);
    for (i = 0; i < b.photos.length; i++) {
      var p = b.photos[i];
      var bob = Math.sin(t * 1.7 + p.sd) * 0.16 * pe;
      var ox = p.p.x + p.d.x * p.amp * pe;
      var oy = p.p.y + p.d.y * p.amp * pe + bob;
      var oz = p.p.z + p.d.z * p.amp * pe;
      var nx = ox + (p.p.x - ox) * pr;
      var ny = oy + (p.p.y - oy) * pr;
      var nz = oz + (p.p.z - oz) * pr;
      p.m.position.set(nx, ny, nz);
      p.ring.position.copy(p.m.position);
      p.halo.position.copy(p.m.position);
      var ps = 1 + 0.6 * pe * (1 - pr);
      p.m.scale.setScalar(ps);
      p.ring.scale.set(ps, ps, 1);
      p.m.rotation.z = p.rot * pe * (1 - pr);
      p.ring.rotation.z = p.m.rotation.z;
      p.halo.scale.set(0.95 * (1 + 0.5 * pe * (1 - pr)), 0.95 * (1 + 0.5 * pe * (1 - pr)), 1);
      p.halo.material.opacity = 0.2 + 0.3 * pe * (1 - pr);
      p.m.material.opacity = 1;
      p.m.visible = true; p.ring.visible = true; p.halo.visible = true;
    }

    if (t >= BLOOM_TOTAL) {
      for (i = 0; i < L.length; i++) {
        L[i].attr.array.set(L[i].base);
        L[i].attr.needsUpdate = true;
        L[i].mat.opacity = L[i].op;
        L[i].mat.size = L[i].size;
      }
      skelVis(b.skel, 1); skelReset(b.skel);
      resetPhotoBalls();
      for (i = 0; i < b.photos.length; i++) {
        b.photos[i].m.position.copy(b.photos[i].p);
        b.photos[i].ring.position.copy(b.photos[i].p);
        b.photos[i].halo.position.copy(b.photos[i].p);
      }
      if (b.cards) b.cards.innerHTML = '';
      BLOOM = null;
    }
  }

  window.__anBloom = function () {
    if (BLOOM) { BLOOM.t = BLOOM_TOTAL; return false; }
    return startBloom();
  };
  window.__anBloomBusy = function () { return !!BLOOM; };

  // 树上那张照片要"实心"：只在边缘做一点点羽化，别像流星那样糊成一团光
  var PHOTO_DISC_TEX = {};
  function photoDiscTex(url) {
    if (PHOTO_DISC_TEX[url]) return PHOTO_DISC_TEX[url];
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var cx = c.getContext('2d');
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    PHOTO_DISC_TEX[url] = t;
    var img = new Image();
    img.onload = function () {
      try {
        var s = Math.min(img.width, img.height);
        var sx = (img.width - s) / 2, sy = (img.height - s) / 2;
        cx.clearRect(0, 0, 256, 256);
        cx.save();
        cx.beginPath(); cx.arc(128, 128, 126, 0, Math.PI * 2); cx.clip();
        cx.drawImage(img, sx, sy, s, s, 0, 0, 256, 256);
        cx.restore();
        cx.strokeStyle = 'rgba(255,226,174,0.95)';
        cx.lineWidth = 7;
        cx.beginPath(); cx.arc(128, 128, 122, 0, Math.PI * 2); cx.stroke();
        t.needsUpdate = true;
        window.__discLoaded = (window.__discLoaded || 0) + 1;
      } catch (e) {}
    };
    img.src = url;
    return t;
  }

  function pickPhotoBall(cx, cy) {
    if (!photoBalls.length) return false;
    ndc.x = (cx / window.innerWidth) * 2 - 1;
    ndc.y = -(cy / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hit = raycaster.intersectObjects(photoBalls.map(function (b) { return b.mesh; }), false);
    if (hit.length && hit[0].object.userData.photoUrl) {
      showPhotoBig(hit[0].object.userData.photoUrl);
      return true;
    }
    return false;
  }

  // 只给自测用：把树上照片的屏幕坐标算出来
  window.__anPhotoBallScreen = function () {
    var out = [];
    for (var i = 0; i < photoBalls.length; i++) {
      var v = new THREE.Vector3();
      photoBalls[i].mesh.getWorldPosition(v);
      v.project(camera);
      out.push({ x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight });
    }
    return out;
  };
  window.__anStarScreen = function () {
    var pad = window.__anStarPad;
    if (!pad) return null;
    var v = new THREE.Vector3();
    pad.getWorldPosition(v);
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };

  function showPhotoBig(url) {
    var lb = document.getElementById('photoLb');
    var im = document.getElementById('photoLbImg');
    if (!lb || !im) return;
    im.src = url;
    var at = -1;
    try { at = PHOTOS.indexOf(url); } catch (e) { }
    var note = (at >= 0) ? (PHOTO_NOTES[at] || '') : '';
    var cap = document.getElementById('photoLbCap');
    var nm = document.getElementById('photoLbName');
    var nt = document.getElementById('photoLbNote');
    if (cap && nm && nt) {
      if (note) {
        nm.textContent = note;
        nt.textContent = (at >= 0) ? ('第 ' + (at + 1) + ' 张 · 只有你自己能看到') : '只有你自己能看到';
        cap.hidden = false;
      } else {
        cap.hidden = true;
      }
    }
    lb.hidden = false;
  }
  (function initPhotoLb() {
    var lb = document.getElementById('photoLb');
    var x = document.getElementById('photoLbX');
    if (!lb) return;
    lb.addEventListener('click', function () { lb.hidden = true; });
    if (x) x.addEventListener('click', function (e) { e.stopPropagation(); lb.hidden = true; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') lb.hidden = true; });
  })();

  /* 长按树顶：一束烟花 + 自己那句祝福飞到屏幕上 */
  function starHit(cx, cy) {
    var pad = window.__anStarPad;
    if (!pad) return false;
    ndc.x = (cx / window.innerWidth) * 2 - 1;
    ndc.y = -(cy / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(pad, false).length > 0;
  }
  var wishBoomTimer = null;
  function wishBoom() {
    var line = '';
    for (var i = 0; i < wishes.length; i++) {
      if (!isSample(wishes[i]) && wishes[i].text) { line = wishes[i].text; break; }
    }
    if (!line) line = '许个愿吧，圣诞快乐';
    burst(0, H + 0.35, 0);
    setTimeout(function () { burst(0.55, H - 0.2, 0.45); }, 190);
    setTimeout(function () { burst(-0.55, H + 0.15, -0.35); }, 380);
    if (navigator.vibrate) { try { navigator.vibrate(26); } catch (e) {} }
    var box = document.getElementById('wishBoom');
    if (!box) return;
    box.innerHTML = '<b>' + esc(line) + '</b>';
    box.hidden = false;
    clearTimeout(wishBoomTimer);
    wishBoomTimer = setTimeout(function () { box.hidden = true; }, 3600);
  }
  window.__anBurstSoft = function (x, y) {
    burst(x == null ? 0 : x, y == null ? 1.7 : y, 0);
  };
  /* 双手比心：屏幕层的心形光点（2D 覆盖层，位置稳、不吃 3D 性能），4.4 秒淡入淡出 */
  var heartCv = null, heartCtx = null, heartT0 = 0, heartPts = null, heartRaf = 0;
  function heartMakePoints() {
    var N = 320, arr = [];
    for (var i = 0; i < N; i++) {
      var t = (i / N) * Math.PI * 2;
      var hx = 16 * Math.pow(Math.sin(t), 3);
      var hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      arr.push({
        x: hx / 16, y: -hy / 17,
        r: 1.1 + Math.random() * 1.7,
        ph: Math.random() * Math.PI * 2,
        sp: 0.5 + Math.random() * 0.9,
        gold: Math.random() < 0.28
      });
    }
    return arr;
  }
  function heartDraw() {
    if (!heartCv || !heartCtx) return;
    var el = (performance.now() - heartT0) / 1000;
    var dur = 4.4;
    if (el > dur) {
      heartCv.parentNode && heartCv.parentNode.removeChild(heartCv);
      heartCv = null; heartCtx = null; heartPts = null;
      return;
    }
    var W = heartCv.width, Hc = heartCv.height;
    heartCtx.clearRect(0, 0, W, Hc);
    var fade = el < 0.5 ? el / 0.5 : (el > dur - 1.2 ? Math.max(0, (dur - el) / 1.2) : 1);
    var cxp = W / 2, cyp = Hc * 0.42;
    var size = Math.min(W * 0.26, Hc * 0.19) * (1 + el * 0.04);
    for (var i = 0; i < heartPts.length; i++) {
      var pt = heartPts[i];
      var wob = Math.sin(el * 2.4 * pt.sp + pt.ph) * 2.2;
      var x = cxp + pt.x * size + wob;
      var y = cyp + pt.y * size + Math.cos(el * 2.0 * pt.sp + pt.ph) * 2.0;
      var a = (0.55 + 0.45 * Math.sin(el * 3.2 * pt.sp + pt.ph)) * fade;
      var rr = pt.r * (0.85 + 0.35 * Math.sin(el * 2.6 + pt.ph));
      var g = heartCtx.createRadialGradient(x, y, 0, x, y, rr * 3.2);
      if (pt.gold) {
        g.addColorStop(0, 'rgba(255,236,190,' + (0.95 * a) + ')');
        g.addColorStop(0.45, 'rgba(255,205,120,' + (0.35 * a) + ')');
        g.addColorStop(1, 'rgba(255,190,120,0)');
      } else {
        g.addColorStop(0, 'rgba(255,235,245,' + (0.95 * a) + ')');
        g.addColorStop(0.45, 'rgba(255,170,205,' + (0.34 * a) + ')');
        g.addColorStop(1, 'rgba(255,150,190,0)');
      }
      heartCtx.fillStyle = g;
      heartCtx.beginPath();
      heartCtx.arc(x, y, rr * 3.2, 0, Math.PI * 2);
      heartCtx.fill();
    }
    heartRaf = requestAnimationFrame(heartDraw);
  }
  var heartBusy = 0;
  window.__anHeart = function (opt) {
    var now = performance.now();
    if (now < heartBusy) return false;
    heartBusy = now + 5200;
    if (heartCv && heartCv.parentNode) heartCv.parentNode.removeChild(heartCv);
    cancelAnimationFrame(heartRaf);
    heartCv = document.createElement('canvas');
    heartCv.id = 'anHeartFx';
    heartCv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6;';
    heartCv.width = Math.max(240, Math.round(window.innerWidth * 1.0));
    heartCv.height = Math.max(240, Math.round(window.innerHeight * 1.0));
    document.body.appendChild(heartCv);
    heartCtx = heartCv.getContext('2d');
    heartPts = heartMakePoints();
    heartT0 = now;
    heartDraw();
    setTimeout(function () { burst(0, H * 0.74, 0.1); }, 620);
    if (navigator.vibrate) { try { navigator.vibrate([18, 40, 26]); } catch (e) { } }
    var box = document.getElementById('wishBoom');
    if (box) {
      var line = (opt && opt.text) || '';
      if (!line) {
        for (var j = 0; j < wishes.length; j++) {
          if (!isSample(wishes[j]) && wishes[j].text) { line = wishes[j].text; break; }
        }
      }
      box.innerHTML = '<b>' + esc(line || '双手比心 · 圣诞快乐') + '</b>';
      box.hidden = false;
      clearTimeout(wishBoomTimer);
      wishBoomTimer = setTimeout(function () { box.hidden = true; }, 4200);
    }
    return true;
  };
  window.__anWishBoom = wishBoom;

  // 地面光环
  (function ground() {
    var disc = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({
        map: TEX_GLOW, color: 0xffb877, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.01;
    tree.add(disc);

    var ring = new THREE.Mesh(
      new THREE.RingGeometry(1.02, 1.16, 128),
      new THREE.MeshBasicMaterial({
        color: 0xffca80, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    tree.add(ring);

    // 接触阴影：让树"落地"
    var shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(5.0, 5.0),
      new THREE.MeshBasicMaterial({
        map: TEX_GLOW, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    shadow.scale.set(0.82, 0.82, 1);
    tree.add(shadow);
  })();

  // 礼物盒：盒身 + 略大的盖 + 十字缎带（金光） + 缎面蝴蝶结 + 飘带 + 接触阴影
  // 圆角盒体：把盒子的棱边收成小圆弧，近看不再是硬方块
  function roundedBoxGeometry(w, h, d, r, seg) {
    var geo = new THREE.BoxGeometry(w, h, d, seg || 3, seg || 3, seg || 3);
    var p = geo.attributes.position;
    var ix = Math.max(0, w / 2 - r), iy = Math.max(0, h / 2 - r), iz = Math.max(0, d / 2 - r);
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var qx = clamp(x, -ix, ix), qy = clamp(y, -iy, iy), qz = clamp(z, -iz, iz);
      var dx = x - qx, dy = y - qy, dz = z - qz;
      var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      p.setXYZ(i, qx + dx / len * r, qy + dy / len * r, qz + dz / len * r);
    }
    geo.computeVertexNormals();
    return geo;
  }
  // 水滴形火焰，顶部收窄、底部饱满
  function flameGeometry(r, h) {
    var pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(r * 0.72, h * 0.05),
      new THREE.Vector2(r, h * 0.24),
      new THREE.Vector2(r * 0.82, h * 0.48),
      new THREE.Vector2(r * 0.48, h * 0.72),
      new THREE.Vector2(r * 0.16, h * 0.91),
      new THREE.Vector2(0, h)
    ];
    return new THREE.LatheGeometry(pts, 18);
  }
  function makeGiftBox(c, r, s) {
    var g = new THREE.Group();
    var h = s * 0.74;
    var lidH = h * 0.27;
    var paper = new THREE.MeshPhysicalMaterial({
      color: c, map: TEX_WRAP, roughness: 0.38, metalness: 0.08,
      clearcoat: 0.28, clearcoatRoughness: 0.48
    });
    var foil = new THREE.MeshStandardMaterial({
      color: r, roughness: 0.30, metalness: 0.5,
      emissive: new THREE.Color(r).multiplyScalar(0.26)
    });
    var satin = new THREE.MeshStandardMaterial({
      color: r, roughness: 0.42, metalness: 0.34,
      emissive: new THREE.Color(r).multiplyScalar(0.16)
    });

    var body = new THREE.Mesh(roundedBoxGeometry(s, h, s, s * 0.055, 4), paper);
    body.position.y = h / 2;
    g.add(body);

    var lid = new THREE.Mesh(roundedBoxGeometry(s * 1.075, lidH, s * 1.075, s * 0.035, 3), paper);
    lid.position.y = h - lidH / 2 + 0.003;
    g.add(lid);

    // 盒身缎带（略窄，绕过侧面）
    var rw = s * 0.15;
    var b1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, h * 0.99, rw), foil);
    b1.position.y = h * 0.5;
    g.add(b1);
    var b2 = new THREE.Mesh(new THREE.BoxGeometry(rw, h * 0.99, s * 1.02), foil);
    b2.position.y = h * 0.5;
    g.add(b2);

    // 盒盖上的缎带略宽，转折处有台阶
    var lw = rw * 1.3;
    var l1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.09, lidH * 1.04, lw), foil);
    l1.position.y = lid.position.y;
    g.add(l1);
    var l2 = new THREE.Mesh(new THREE.BoxGeometry(lw, lidH * 1.04, s * 1.09), foil);
    l2.position.y = lid.position.y;
    g.add(l2);

    // 蝴蝶结：中空缎带环 + 结心 + 飘带 + 小吊牌
    var topY = h + lidH * 0.5;
    var loopGeo = new THREE.TorusGeometry(s * 0.115, s * 0.027, 8, 22);
    var bl = new THREE.Mesh(loopGeo, satin);
    bl.scale.set(1.15, 0.78, 1);
    bl.position.set(-s * 0.115, topY + s * 0.055, 0);
    bl.rotation.z = 0.30;
    g.add(bl);
    var br = new THREE.Mesh(loopGeo, satin);
    br.scale.set(1.15, 0.78, 1);
    br.position.set(s * 0.115, topY + s * 0.055, 0);
    br.rotation.z = -0.30;
    g.add(br);

    var knot = new THREE.Mesh(new THREE.SphereGeometry(s * 0.058, 16, 12), satin);
    knot.position.set(0, topY + s * 0.075, s * 0.015);
    knot.scale.set(1, 0.85, 1);
    g.add(knot);

    var tailGeo = roundedBoxGeometry(s * 0.055, s * 0.26, s * 0.016, s * 0.006, 2);
    var tl = new THREE.Mesh(tailGeo, satin);
    tl.position.set(-s * 0.10, topY - s * 0.10, s * 0.045);
    tl.rotation.z = 0.22;
    g.add(tl);
    var tr = new THREE.Mesh(tailGeo, satin);
    tr.position.set(s * 0.10, topY - s * 0.10, s * 0.045);
    tr.rotation.z = -0.22;
    g.add(tr);

    var tagMat = new THREE.MeshStandardMaterial({ color: 0xf4e6c9, roughness: 0.82 });
    var tag = new THREE.Mesh(roundedBoxGeometry(s * 0.20, s * 0.13, s * 0.012, s * 0.012, 2), tagMat);
    tag.position.set(s * 0.22, topY - s * 0.11, s * 0.11);
    tag.rotation.set(-0.18, 0.22, -0.22);
    g.add(tag);
    var tagDot = new THREE.Mesh(new THREE.SphereGeometry(s * 0.012, 8, 6), foil);
    tagDot.position.set(s * 0.22, topY - s * 0.085, s * 0.12);
    g.add(tagDot);

    // 接触阴影
    var sh = new THREE.Mesh(
      new THREE.PlaneGeometry(s * 2.4, s * 2.4),
      new THREE.MeshBasicMaterial({ map: TEX_GLOW, color: 0x000000, transparent: true, opacity: 0.46, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.006;
    sh.userData.noPick = true;
    g.add(sh);

    g.userData.size = s;
    return g;
  }

  // 树根旁那一圈（跟着树一起转）
  (function gifts() {
    var boxes = [
      { x: -1.78, z: 0.98, c: 0xc23d3d, s: 0.36, r: 0xffd98a },
      { x: 1.74, z: 1.14, c: 0x2a72ad, s: 0.31, r: 0xfff0c4 },
      { x: -1.02, z: 1.78, c: 0xd8ab52, s: 0.27, r: 0xb03a4a },
      { x: 1.2, z: -1.56, c: 0x3f8f6d, s: 0.29, r: 0xffd98a },
      { x: -1.96, z: -1.08, c: 0xa863a3, s: 0.28, r: 0xffe6b0 }
    ];
    boxes.forEach(function (b) {
      var g = makeGiftBox(b.c, b.r, b.s);
      g.position.set(b.x, groundY(b.x, b.z), b.z);
      g.rotation.y = Math.random() * Math.PI;
      tree.add(g);
    });
  })();

  // 散落在雪地上的礼物（不跟树转，沿着弧形地面往下排开）
  var giftBoxes = [];
  var giftSparks = [];
  (function groundGifts() {
    var PAL = [0xc23d3d, 0x2a72ad, 0xd8ab52, 0x3f8f6d, 0xa863a3, 0xe0873f, 0x4b8ecc, 0xb8484f];
    var RIB = [0xffd98a, 0xfff0c4, 0xffe6b0, 0xf6d7a0];
    var list = [
      { x: -3.1, z: 2.4, s: 0.42 }, { x: 3.4, z: 2.0, s: 0.36 },
      { x: -4.6, z: 4.1, s: 0.48 }, { x: 4.9, z: 4.4, s: 0.34 },
      { x: -2.4, z: 5.6, s: 0.30 }, { x: 2.2, z: 6.4, s: 0.44 },
      { x: -6.4, z: 1.2, s: 0.38 }, { x: 6.2, z: -0.8, s: 0.32 },
      { x: -5.2, z: -2.8, s: 0.40 }, { x: 5.6, z: -3.6, s: 0.46 },
      { x: -3.6, z: -4.6, s: 0.34 }, { x: 3.0, z: -5.4, s: 0.30 },
      { x: -7.4, z: 4.6, s: 0.36 }, { x: 7.2, z: 3.4, s: 0.42 },
      { x: 0.9, z: 8.2, s: 0.40 }, { x: -8.6, z: -1.2, s: 0.33 },
      { x: -1.6, z: 3.6, s: 0.28 }, { x: 1.4, z: 4.6, s: 0.32 },
      { x: -4.0, z: 6.8, s: 0.34 }, { x: 4.2, z: 7.0, s: 0.30 },
      { x: -6.8, z: 6.4, s: 0.40 }, { x: 6.8, z: 6.0, s: 0.36 },
      { x: -2.6, z: 7.4, s: 0.32 }, { x: 2.8, z: 7.6, s: 0.38 },
      { x: -8.2, z: 2.4, s: 0.30 }, { x: 8.4, z: 1.0, s: 0.34 },
      { x: -7.8, z: -3.0, s: 0.44 }, { x: 7.8, z: -2.6, s: 0.40 },
      { x: -1.0, z: -6.6, s: 0.32 }, { x: 1.2, z: -7.2, s: 0.36 },
      { x: -5.8, z: -6.4, s: 0.34 }, { x: 5.4, z: -6.2, s: 0.30 },
      // 外圈补 17 个，雪地礼物盒总数 49（加上树根旁 5 个共 54 个）
      { x: 0.0, z: 9.6, s: 0.34 }, { x: 4.8, z: 8.31, s: 0.30 },
      { x: 8.31, z: 4.8, s: 0.38 }, { x: 9.6, z: 0.0, s: 0.32 },
      { x: 8.31, z: -4.8, s: 0.36 }, { x: 4.8, z: -8.31, s: 0.30 },
      { x: 0.0, z: -9.6, s: 0.40 }, { x: -4.8, z: -8.31, s: 0.32 },
      { x: -8.31, z: -4.8, s: 0.34 }, { x: -9.6, z: 0.0, s: 0.30 },
      { x: -9.4, z: 3.0, s: 0.38 }, { x: -4.8, z: 8.31, s: 0.32 },
      { x: 2.98, z: 11.11, s: 0.36 }, { x: 11.11, z: 2.98, s: 0.32 },
      { x: 8.13, z: -8.13, s: 0.34 }, { x: -2.98, z: -11.11, s: 0.30 },
      { x: -8.13, z: 8.13, s: 0.36 }
    ];
    list.forEach(function (b, i) {
      var g = makeGiftBox(PAL[i % PAL.length], RIB[i % RIB.length], b.s);
      g.position.set(b.x, groundY(b.x, b.z), b.z);
      g.rotation.y = Math.random() * Math.PI * 2;
      g.userData.giftIndex = i;
      g.userData.giftH = b.s * 0.74 + 0.12;
      world.add(g);
      giftBoxes.push(g);
    });
    bindGiftWishes();
  })();

  // 每个礼盒挂一条祝福（祝福不够就循环用），祝福增删后重新绑定
  // 已写祝福的礼盒上方加闪烁小点
  function attachSpark(g) {
    if (g.userData.spark) return;
    var sp = new THREE.Group();
    for (var k = 0; k < 4; k++) {
      var dot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_DOT, color: k === 1 ? 0xfff3c4 : 0xffcf6e, transparent: true,
        opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      dot.position.set((Math.random() - 0.5) * 0.20, (Math.random() - 0.2) * 0.16, (Math.random() - 0.5) * 0.20);
      dot.scale.setScalar(0.12 + Math.random() * 0.06);
      dot.userData.ph = Math.random() * 6.28;
      dot.userData.sp = 2.6 + Math.random() * 1.6;
      sp.add(dot);
    }
    sp.position.y = (g.userData.giftH || 0.42) + 0.10;
    g.add(sp);
    g.userData.spark = sp;
    giftSparks.push(sp);
  }
  function detachSpark(g) {
    var sp = g.userData.spark;
    if (!sp) return;
    g.remove(sp);
    var ix = giftSparks.indexOf(sp);
    if (ix >= 0) giftSparks.splice(ix, 1);
    g.userData.spark = null;
  }

  function bindGiftWishes() {
    // 一条祝福只放进一个礼盒：真实祝福优先，示例祝福往后排且不发光
    var real = wishes.filter(function (w) { return !isSample(w); });
    var samples = wishes.filter(function (w) { return isSample(w); });
    var ordered = real.concat(samples);
    giftBoxes.forEach(function (g, i) {
      var w = i < ordered.length ? ordered[i] : null;
      g.userData.wishId = w ? w.id : null;
      if (w && !isSample(w)) attachSpark(g); else detachSpark(g);
    });
  }

  /* ==================== 雪地装饰（精修版） ==================== */
  var DECOR = { fires: [], lamps: [], flags: [] };

  // 冰石砖贴图：砖缝 + 颗粒噪点，给城堡增加石材质感
  function stoneTexture(rx, ry) {
    var s = 256, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#42586c';
    g.fillRect(0, 0, s, s);
    var bh = 16, bw = 32;
    for (var row = 0; row < s / bh; row++) {
      var off = (row % 2) ? bw / 2 : 0;
      for (var col = -1; col < s / bw + 1; col++) {
        var bx = col * bw + off, by = row * bh;
        var l = 0.80 + Math.random() * 0.34;
        g.fillStyle = 'rgb(' + Math.round(146 * l) + ',' + Math.round(176 * l) + ',' + Math.round(202 * l) + ')';
        g.fillRect(bx + 1.3, by + 1.3, bw - 2.6, bh - 2.6);
        g.fillStyle = 'rgba(255,255,255,' + (0.03 + Math.random() * 0.08) + ')';
        g.fillRect(bx + 2, by + 2, bw - 4, 3);
      }
    }
    for (var n = 0; n < 1100; n++) {
      var a = Math.random() * 0.11;
      g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(16,30,44,' + a + ')';
      g.fillRect(Math.random() * s, Math.random() * s, 1.7, 1.7);
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 2, ry || 2);
    t.anisotropy = 4;
    return t;
  }
  // 松针贴图：成簇针叶 + 枝间暗缝，解决背景小树"纯色圆锥糊成一片"
  function pineTexture() {
    var s = 512, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#9fb4a6';
    g.fillRect(0, 0, s, s);
    for (var i = 0; i < 5200; i++) {
      var x = Math.random() * s, y = Math.random() * s;
      var l = 0.45 + Math.random() * 0.75;
      var len = 5 + Math.random() * 9;
      var a = Math.PI / 2 + (Math.random() - 0.5) * 1.5;
      g.strokeStyle = 'rgba(' + Math.round(226 * l) + ',' + Math.round(244 * l) + ',' + Math.round(232 * l) + ',' + (0.55 + Math.random() * 0.45) + ')';
      g.lineWidth = 1 + Math.random() * 1.1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    for (var b = 0; b < 26; b++) {
      var by = Math.random() * s;
      var grd = g.createLinearGradient(0, by - 8, 0, by + 8);
      grd.addColorStop(0, 'rgba(24,44,34,0)');
      grd.addColorStop(0.5, 'rgba(24,44,34,0.22)');
      grd.addColorStop(1, 'rgba(24,44,34,0)');
      g.fillStyle = grd;
      g.fillRect(0, by - 8, s, 16);
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1.6);
    t.anisotropy = 8;
    return t;
  }
  // 雪面颗粒：细噪点 + 淡蓝阴影，雪帽不再是一块死板的白
  function pineSnowTexture() {
    var s = 256, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#f4f9ff';
    g.fillRect(0, 0, s, s);
    for (var n = 0; n < 5200; n++) {
      var a = 0.05 + Math.random() * 0.16;
      g.fillStyle = Math.random() > 0.42 ? 'rgba(255,255,255,' + a + ')' : 'rgba(150,182,214,' + a + ')';
      g.fillRect(Math.random() * s, Math.random() * s, 1.4, 1.4);
    }
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    t.anisotropy = 8;
    return t;
  }
  var TEX_PINE = pineTexture();
  var TEX_PINESNOW = pineSnowTexture();
  // 锥面径向扰动：枝叶边缘有波浪起伏，而不是光滑圆锥
  function roughenCone(geo, amp, seed) {
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var r = Math.sqrt(x * x + z * z);
      if (r < 1e-4) continue;
      var a = Math.atan2(z, x);
      var n = Math.sin(a * 9 + seed) * 0.5 + Math.sin(a * 17 + y * 6 + seed * 1.7) * 0.3 + Math.sin(a * 29 + seed * 2.3) * 0.2;
      var k = 1 + n * amp;
      p.setX(i, x * k);
      p.setZ(i, z * k);
      p.setY(i, y + n * amp * 0.22);
    }
    geo.computeVertexNormals();
    return geo;
  }
  var TEX_STONE = stoneTexture(2, 2);
  var TEX_STONE_FINE = stoneTexture(4, 4);
  var TEX_SHADOW = radialTexture(128, 'rgba(6,14,26,0.62)', 'rgba(6,14,26,0.30)');

  var MAT = {
    stone: new THREE.MeshStandardMaterial({ map: TEX_STONE, color: 0xd2e4f4, roughness: 0.76, metalness: 0.06 }),
    stoneFine: new THREE.MeshStandardMaterial({ map: TEX_STONE_FINE, color: 0xc4d9ea, roughness: 0.80, metalness: 0.05 }),
    stoneDark: new THREE.MeshStandardMaterial({ map: TEX_STONE_FINE, color: 0x93aec6, roughness: 0.86 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.92, metalness: 0 }),
    snowSoft: new THREE.MeshStandardMaterial({ color: 0xe9f2fb, roughness: 0.96 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x45290f, roughness: 0.86 }),
    woodLight: new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.78 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x232c36, roughness: 0.42, metalness: 0.62 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffce74 }),
    glowPale: new THREE.MeshBasicMaterial({ color: 0xffe6b8 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.5 }),
    carrot: new THREE.MeshStandardMaterial({ color: 0xe07b2e, roughness: 0.7 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0xb8352f, roughness: 0.8 }),
    clothGreen: new THREE.MeshStandardMaterial({ color: 0x2f7a55, roughness: 0.82 }),
    pine: new THREE.MeshStandardMaterial({ map: TEX_PINE, color: 0x3f9c64, roughness: 0.88 }),
    pineDark: new THREE.MeshStandardMaterial({ map: TEX_PINE, color: 0x2f7d52, roughness: 0.90 }),
    pineSnow: new THREE.MeshStandardMaterial({ map: TEX_PINESNOW, color: 0xfbfdff, roughness: 0.90 })
  };

  // 物体贴地的柔和阴影，避免模型像浮在雪面上
  function contactShadow(parent, r, op) {
    var m = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 2, r * 2),
      new THREE.MeshBasicMaterial({ map: TEX_SHADOW, transparent: true, opacity: op || 0.5, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.014;
    parent.add(m);
  }

  function glowSprite(parent, color, scale, y, op) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX_GLOW, color: color, transparent: true, opacity: op || 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.scale.set(scale, scale, 1);
    s.position.y = y;
    parent.add(s);
    return s;
  }

  // 暖光窗：窗面 + 光晕
  function warmWindow(parent, x, y, z, w, h, rotY) {
    var win = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.glow);
    win.position.set(x, y, z);
    win.rotation.y = rotY || 0;
    parent.add(win);
    var bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.10, h, 0.006), MAT.iron);
    bar.position.set(x, y, z);
    bar.rotation.y = rotY || 0;
    parent.add(bar);
    var bar2 = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.10, 0.006), MAT.iron);
    bar2.position.set(x, y, z);
    bar2.rotation.y = rotY || 0;
    parent.add(bar2);
  }

  /* ---------- 冰城堡 ---------- */
  function buildCastle(x, z, s, rotY) {
    var g = new THREE.Group();
    var wallR = 1.30, wallH = 0.62, baseY = 0.16;

    // 台基 + 台基积雪
    var plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.50, 1.58, 0.16, 26), MAT.stoneDark);
    plinth.position.y = 0.08; g.add(plinth);
    var plinthSnow = new THREE.Mesh(new THREE.CylinderGeometry(1.49, 1.49, 0.04, 26), MAT.snow);
    plinthSnow.position.y = 0.175; g.add(plinthSnow);

    // 环形城墙 + 墙顶雪 + 垛口
    var wall = new THREE.Mesh(new THREE.CylinderGeometry(wallR, wallR + 0.05, wallH, 30, 1, true), MAT.stone);
    wall.position.y = baseY + wallH / 2; g.add(wall);
    var walk = new THREE.Mesh(new THREE.CylinderGeometry(wallR + 0.015, wallR + 0.015, 0.045, 30), MAT.snow);
    walk.position.y = baseY + wallH + 0.015; g.add(walk);
    for (var i = 0; i < 16; i++) {
      var a = i / 16 * Math.PI * 2;
      var merlon = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.135, 0.095), MAT.stoneFine);
      merlon.position.set(Math.cos(a) * wallR, baseY + wallH + 0.105, Math.sin(a) * wallR);
      merlon.rotation.y = Math.PI / 2 - a;
      g.add(merlon);
      var cap = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.032, 0.105), MAT.snow);
      cap.position.set(Math.cos(a) * wallR, baseY + wallH + 0.188, Math.sin(a) * wallR);
      cap.rotation.y = Math.PI / 2 - a;
      g.add(cap);
    }

    // 四角角楼：塔身 + 檐口 + 雪顶 + 暖窗
    for (var t = 0; t < 4; t++) {
      var ang = Math.PI / 4 + t * Math.PI / 2;
      var tx = Math.cos(ang) * 1.24, tz = Math.sin(ang) * 1.24;
      var tower = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.265, 0.98, 24), MAT.stoneFine);
      tower.position.set(tx, baseY + 0.49, tz); g.add(tower);
      var cor = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.295, 0.055, 18), MAT.stoneDark);
      cor.position.set(tx, baseY + 0.99, tz); g.add(cor);
      var roof = new THREE.Mesh(new THREE.ConeGeometry(0.335, 0.46, 24), MAT.snow);
      roof.position.set(tx, baseY + 1.25, tz); g.add(roof);
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 10), MAT.snowSoft);
      tip.position.set(tx, baseY + 1.56, tz); g.add(tip);
      warmWindow(g, tx + Math.cos(ang) * 0.242, baseY + 0.62, tz + Math.sin(ang) * 0.242, 0.062, 0.13, Math.PI / 2 - ang);
      // 塔檐下冰凌
      for (var ic = 0; ic < 3; ic++) {
        var ia = ang + (ic - 1) * 0.55;
        var ice = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.10 + Math.random() * 0.06, 6), MAT.snowSoft);
        ice.rotation.x = Math.PI;
        ice.position.set(tx + Math.cos(ia) * 0.24, baseY + 0.945, tz + Math.sin(ia) * 0.24);
        g.add(ice);
      }
    }

    // 中央主堡
    var keepR = 0.50, keepH = 1.40;
    var keep = new THREE.Mesh(new THREE.CylinderGeometry(keepR, keepR + 0.04, keepH, 32), MAT.stone);
    keep.position.y = baseY + keepH / 2; g.add(keep);
    var band = new THREE.Mesh(new THREE.CylinderGeometry(keepR + 0.055, keepR + 0.055, 0.065, 22), MAT.stoneDark);
    band.position.y = baseY + keepH - 0.06; g.add(band);
    // 主堡四面窗
    for (var w2 = 0; w2 < 4; w2++) {
      var wa = w2 * Math.PI / 2 + Math.PI / 4;
      warmWindow(g, Math.cos(wa) * (keepR + 0.005), baseY + 0.92, Math.sin(wa) * (keepR + 0.005), 0.085, 0.20, Math.PI / 2 - wa);
    }
    // 顶层瞭望室 + 大雪顶 + 塔尖
    var lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.365, 0.34, 18), MAT.stoneFine);
    lantern.position.y = baseY + keepH + 0.17; g.add(lantern);
    for (var lw = 0; lw < 6; lw++) {
      var la = lw / 6 * Math.PI * 2;
      warmWindow(g, Math.cos(la) * 0.352, baseY + keepH + 0.19, Math.sin(la) * 0.352, 0.07, 0.13, Math.PI / 2 - la);
    }
    var keepRoof = new THREE.Mesh(new THREE.ConeGeometry(0.585, 0.90, 32), MAT.snow);
    keepRoof.position.y = baseY + keepH + 0.34 + 0.45; g.add(keepRoof);
    var spire = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.40, 12), MAT.snowSoft);
    spire.position.y = baseY + keepH + 0.34 + 0.90 + 0.20; g.add(spire);

    // 城门：门楼 + 拱形木门 + 铁闸
    var gateZ = 1.205;
    var gateHouse = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.50, 0.16), MAT.stoneFine);
    gateHouse.position.set(0, baseY + 0.25, gateZ); g.add(gateHouse);
    var gateSnow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.20), MAT.snow);
    gateSnow.position.set(0, baseY + 0.52, gateZ); g.add(gateSnow);
    var door = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.30), MAT.wood);
    door.position.set(0, baseY + 0.155, gateZ + 0.085); g.add(door);
    var archTop = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18, 0, Math.PI), MAT.wood);
    archTop.position.set(0, baseY + 0.305, gateZ + 0.085); g.add(archTop);
    var archRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.024, 8, 28, Math.PI), MAT.stoneDark);
    archRim.position.set(0, baseY + 0.305, gateZ + 0.10); g.add(archRim);
    for (var gp = -1; gp <= 1; gp += 2) {
      var jamb = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.31, 0.045), MAT.stoneDark);
      jamb.position.set(gp * 0.205, baseY + 0.155, gateZ + 0.10); g.add(jamb);
    }    for (var vb = -2; vb <= 2; vb++) {
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.30, 0.014), MAT.iron);
      bar.position.set(vb * 0.072, baseY + 0.155, gateZ + 0.095); g.add(bar);
    }
    for (var hb = 0; hb < 3; hb++) {
      var hbar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.012, 0.012), MAT.iron);
      hbar.position.set(0, baseY + 0.065 + hb * 0.10, gateZ + 0.095); g.add(hbar);
    }
    // 门前雪台阶 + 门灯
    var step = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.20), MAT.snow);
    step.position.set(0, 0.19, gateZ + 0.16); g.add(step);
    var step2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.14), MAT.snowSoft);
    step2.position.set(0, 0.145, gateZ + 0.10); g.add(step2);
    var gateGlow = glowSprite(g, 0xffbe6a, 0.9, baseY + 0.22, 0.45);
    gateGlow.position.z = gateZ + 0.14;

    // 主堡旗
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 8), MAT.iron);
    pole.position.y = baseY + keepH + 0.34 + 0.90 + 0.40; g.add(pole);
    var flag = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.17),
      new THREE.MeshStandardMaterial({ color: 0xc23b34, roughness: 0.85, side: THREE.DoubleSide }));
    flag.position.set(0.15, baseY + keepH + 0.34 + 0.90 + 0.50, 0); g.add(flag);
    DECOR.flags.push({ m: flag, phase: Math.random() * 6 });

    contactShadow(g, 1.85, 0.55);
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = rotY || 0;
    g.scale.setScalar(s);
    world.add(g);
    return g;
  }

  /* ---------- 雪松 ---------- */
  function buildPine(x, z, s, tilt) {
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 0.50, 16), MAT.wood);
    trunk.position.y = 0.25; g.add(trunk);
    var layers = 5;
    for (var k = 0; k < layers; k++) {
      var r = 0.64 - k * 0.108, h = 0.56 - k * 0.045, y = 0.46 + k * 0.28;
      var seed = k * 3.1 + x * 0.7 + z * 0.3;
      var cone = new THREE.Mesh(roughenCone(new THREE.ConeGeometry(r, h, 64, 5), 0.055, seed), k % 2 ? MAT.pine : MAT.pineDark);
      cone.position.y = y; g.add(cone);
      var cap = new THREE.Mesh(roughenCone(new THREE.ConeGeometry(r * 0.95, h * 0.42, 64, 3), 0.05, seed + 1.3), MAT.pineSnow);
      cap.position.y = y + h * 0.26; g.add(cap);
      // 层檐下的一圈碎雪：遮住接缝，做出积雪的厚度
      var rim = new THREE.Mesh(roughenCone(new THREE.ConeGeometry(r * 0.90, h * 0.13, 64, 2), 0.06, seed + 2.1), MAT.pineSnow);
      rim.position.y = y - h * 0.30; g.add(rim);
    }
    var top = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 32), MAT.pineSnow);
    top.position.y = 1.82; g.add(top);
    var rootSnow = new THREE.Mesh(new THREE.SphereGeometry(0.54, 28, 18), MAT.snowSoft);
    rootSnow.scale.set(1, 0.14, 0.86); rootSnow.position.y = 0.035; g.add(rootSnow);
    contactShadow(g, 0.62, 0.42);
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = Math.random() * Math.PI * 2;
    if (tilt) g.rotation.z = tilt;
    g.scale.setScalar(s);
    world.add(g);
  }

  /* ---------- 雪人 ---------- */
  function buildSnowman(x, z, s, rotY) {
    var g = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0xf9fcff, roughness: 0.9, metalness: 0 });
    var b1 = new THREE.Mesh(new THREE.SphereGeometry(0.30, 28, 22), bodyMat);
    b1.scale.set(1, 0.94, 1); b1.position.y = 0.27; g.add(b1);
    var b2 = new THREE.Mesh(new THREE.SphereGeometry(0.215, 26, 20), bodyMat);
    b2.scale.set(1, 0.96, 1); b2.position.y = 0.64; g.add(b2);
    var b3 = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 18), bodyMat);
    b3.position.y = 0.92; g.add(b3);

    // 礼帽
    var hatMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.62 });
    var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.022, 24), hatMat);
    brim.position.y = 1.035; g.add(brim);
    var crown = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.115, 0.165, 24), hatMat);
    crown.position.y = 1.125; g.add(crown);
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.030, 24), MAT.cloth);
    band.position.y = 1.062; g.add(band);

    // 眼睛、纽扣、微笑
    for (var e = 0; e < 2; e++) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), MAT.coal);
      eye.position.set(e ? 0.052 : -0.052, 0.975, 0.142); g.add(eye);
    }
    for (var b = 0; b < 3; b++) {
      var btn = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), MAT.coal);
      btn.position.set(0, 0.70 - b * 0.075, 0.207); g.add(btn);
    }
    for (var m = 0; m < 5; m++) {
      var ma = -0.55 + m * 0.275;
      var dot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), MAT.coal);
      dot.position.set(Math.sin(ma) * 0.115, 0.895 + Math.cos(ma) * 0.028, 0.148); g.add(dot);
    }
    var nose = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.135, 12), MAT.carrot);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.945, 0.205); g.add(nose);

    // 围巾 + 垂下的一段
    var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.036, 10, 24), MAT.cloth);
    scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.812; g.add(scarf);
    var tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.19, 0.032), MAT.cloth);
    tail1.position.set(0.105, 0.725, 0.132); tail1.rotation.z = -0.16; g.add(tail1);
    var tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.10, 0.030), MAT.cloth);
    tail2.position.set(0.132, 0.615, 0.128); tail2.rotation.z = 0.22; g.add(tail2);

    for (var st = 0; st < 3; st++) {
      var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.014, 0.034), MAT.snowSoft);
      stripe.position.set(0.105 + st * 0.008, 0.68 + st * 0.045, 0.151);
      stripe.rotation.z = -0.16; g.add(stripe);
    }
    for (var fr = 0; fr < 4; fr++) {
      var fringe = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 5), MAT.cloth);
      fringe.position.set(0.112 + fr * 0.014, 0.555, 0.13);
      fringe.rotation.z = 0.12; g.add(fringe);
    }
    // 树枝手臂 + 分叉
    var twig = new THREE.MeshStandardMaterial({ color: 0x4b3018, roughness: 0.9 });
    for (var a = -1; a <= 1; a += 2) {
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.016, 0.34, 6), twig);
      arm.rotation.z = a * 1.05; arm.position.set(a * 0.27, 0.70, 0); g.add(arm);
      var finger = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.13, 5), twig);
      finger.rotation.z = a * 0.55; finger.position.set(a * 0.40, 0.82, 0.01); g.add(finger);
      var finger2 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.10, 5), twig);
      finger2.rotation.z = a * 1.6; finger2.position.set(a * 0.35, 0.76, -0.01); g.add(finger2);
    }

    contactShadow(g, 0.42, 0.45);
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = rotY || 0;
    g.scale.setScalar(s);
    world.add(g);
  }

  /* ---------- 篝火 ---------- */
  function buildBonfire(x, z, s) {
    var g = new THREE.Group();
    // 石圈：每块石头上压一点雪
    for (var i = 0; i < 11; i++) {
      var a = i / 11 * Math.PI * 2;
      var st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.082, 0),
        new THREE.MeshStandardMaterial({ color: 0x6b737c, roughness: 0.95 }));
      st.position.set(Math.cos(a) * 0.38, 0.055, Math.sin(a) * 0.38);
      st.scale.set(1.05, 0.72, 1.0);
      st.rotation.y = a; g.add(st);
      var sc = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), MAT.snowSoft);
      sc.position.set(Math.cos(a) * 0.38, 0.105, Math.sin(a) * 0.38);
      sc.scale.set(1.1, 0.45, 1.0); g.add(sc);
    }
    // 交叉木柴（带浅色截面）
    for (var l = 0; l < 5; l++) {
      var la = l / 5 * Math.PI * 2 + 0.3;
      var log = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.56, 10), MAT.wood);
      log.rotation.z = Math.PI / 2 - 0.32;
      log.rotation.y = la;
      log.position.set(Math.cos(la) * 0.06, 0.13, Math.sin(la) * 0.06);
      g.add(log);
      var endCap = new THREE.Mesh(new THREE.CircleGeometry(0.050, 10), MAT.woodLight);
      endCap.position.set(Math.cos(la) * 0.06 + Math.cos(la) * 0.28, 0.13 + 0.09, Math.sin(la) * 0.06 + Math.sin(la) * 0.28);
      endCap.rotation.y = Math.PI / 2 - la;
      g.add(endCap);
    }
    // 火焰：三层锥 + 舌状火苗
    var fire = new THREE.Group();
    var layers = [
      { c: 0xe8481a, r: 0.225, h: 0.54, o: 0.72, add: false },
      { c: 0xff8f26, r: 0.145, h: 0.45, o: 0.55, add: true },
      { c: 0xffe9a8, r: 0.072, h: 0.30, o: 0.60, add: true }
    ];
    for (var f = 0; f < layers.length; f++) {
      var L = layers[f];
      var m = new THREE.Mesh(flameGeometry(L.r, L.h),
        new THREE.MeshBasicMaterial({ color: L.c, transparent: true, opacity: L.o,
          blending: L.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false }));
      m.position.y = 0.10; fire.add(m);
    }
    var tongues = [];
    for (var tg = 0; tg < 9; tg++) {
      var tgm = new THREE.Mesh(flameGeometry(0.045 + Math.random() * 0.035, 0.26 + Math.random() * 0.22),
        new THREE.MeshBasicMaterial({ color: tg % 3 === 0 ? 0xfff2c0 : 0xffa02a,
          transparent: true, opacity: 0.50, blending: THREE.AdditiveBlending, depthWrite: false }));
      tgm.position.set((Math.random() - 0.5) * 0.20, 0.16, (Math.random() - 0.5) * 0.20);
      fire.add(tgm);
      tongues.push({ m: tgm, baseY: 0.16, ph: Math.random() * 6, sp: 0.7 + Math.random() * 0.8 });
    }
    g.add(fire);
    var glow = glowSprite(g, 0xff8a2a, 1.8, 0.40, 0.20);
    var light = new THREE.PointLight(0xff8c30, 7, 7.0, 2);
    light.position.y = 0.55; g.add(light);

    // 火星
    var EN = 34, ep = new Float32Array(EN * 3), ev = new Float32Array(EN), ea = new Float32Array(EN);
    for (var e2 = 0; e2 < EN; e2++) {
      ep[e2 * 3] = (Math.random() - 0.5) * 0.22;
      ep[e2 * 3 + 1] = Math.random() * 1.5;
      ep[e2 * 3 + 2] = (Math.random() - 0.5) * 0.22;
      ev[e2] = 0.30 + Math.random() * 0.55; ea[e2] = Math.random() * 6.28;
    }
    var eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    var embers = new THREE.Points(eg, new THREE.PointsMaterial({
      size: 0.042, map: TEX_DOT, color: 0xffb14a, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    g.add(embers);

    contactShadow(g, 0.62, 0.5);
    g.position.set(x, groundY(x, z), z);
    g.scale.setScalar(s);
    world.add(g);
    DECOR.fires.push({ g: g, fire: fire, glow: glow, light: light,
      ep: ep, ev: ev, ea: ea, eg: eg, n: EN, phase: Math.random() * 10, tongues: tongues });
  }

  /* ---------- 复古路灯 ---------- */
  function buildLamp(x, z, s, rotY) {
    var g = new THREE.Group();
    var base = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.145, 0.14, 14), MAT.iron);
    base.position.y = 0.07; g.add(base);
    var baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.014, 8, 16), MAT.iron);
    baseRing.rotation.x = Math.PI / 2; baseRing.position.y = 0.145; g.add(baseRing);
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.042, 1.42, 12), MAT.iron);
    pole.position.y = 0.85; g.add(pole);
    // 弯臂
    var arm = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.022, 8, 16, Math.PI * 0.55), MAT.iron);
    arm.position.set(0, 1.56, 0); arm.rotation.y = Math.PI / 2; arm.rotation.z = -0.15; g.add(arm);
    // 吊灯
    var lanternY = 1.34;
    var cage = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.26, 6), MAT.glow);
    cage.position.set(0.20, lanternY, 0); g.add(cage);
    var cageTop = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.13, 6), MAT.iron);
    cageTop.position.set(0.20, lanternY + 0.195, 0); g.add(cageTop);
    var cageBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.03, 6), MAT.iron);
    cageBottom.position.set(0.20, lanternY - 0.145, 0); g.add(cageBottom);
    var cageSnow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.05, 6), MAT.snow);
    cageSnow.position.set(0.20, lanternY + 0.27, 0); g.add(cageSnow);
    // 灯笼骨架
    for (var rb = 0; rb < 6; rb++) {
      var ra = rb / 6 * Math.PI * 2;
      var rib = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.26, 0.012), MAT.iron);
      rib.position.set(0.20 + Math.cos(ra) * 0.125, lanternY, Math.sin(ra) * 0.125);
      g.add(rib);
    }
    var handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 18), MAT.iron);
    handle.position.set(0.20, lanternY + 0.355, 0); g.add(handle);
    for (var pc = 0; pc < 2; pc++) {
      var collar = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 6, 14), MAT.iron);
      collar.rotation.x = Math.PI / 2; collar.position.y = pc ? 1.18 : 0.42; g.add(collar);
    }
    var baseSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.025, 18), MAT.snowSoft);
    baseSnow.position.y = 0.15; g.add(baseSnow);    var glow = glowSprite(g, 0xffcf8a, 1.5, lanternY, 0.45);
    glow.position.x = 0.20;
    var light = new THREE.PointLight(0xffd39a, 4.5, 5.5, 2);
    light.position.set(0.20, lanternY, 0); g.add(light);

    contactShadow(g, 0.32, 0.4);
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = rotY || 0;
    g.scale.setScalar(s);
    world.add(g);
    DECOR.lamps.push({ glow: glow, light: light, phase: Math.random() * 6 });
  }

  /* ---------- 木牌 ---------- */
  function buildSign(x, z, s, rotY, text) {
    var g = new THREE.Group();
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.62, 8), MAT.wood);
    post.position.y = 0.31; g.add(post);
    var c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    var gg = c.getContext('2d');
    gg.fillStyle = '#8a5a30'; gg.fillRect(0, 0, 256, 128);
    gg.fillStyle = 'rgba(255,255,255,0.10)';
    for (var i = 0; i < 8; i++) gg.fillRect(0, i * 16, 256, 2);
    gg.fillStyle = '#f6e7c8';
    gg.font = 'bold 34px Georgia, serif';
    gg.textAlign = 'center'; gg.textBaseline = 'middle';
    gg.fillText(text, 128, 64);
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    var board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.30, 0.045),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    board.position.y = 0.60; g.add(board);
    var snowCap = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.035, 0.075), MAT.snow);
    snowCap.position.y = 0.765; g.add(snowCap);
    contactShadow(g, 0.28, 0.35);
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = rotY || 0;
    g.scale.setScalar(s);
    world.add(g);
  }

  /* ---------- 雪堆 ---------- */
  function buildMound(x, z, s) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), MAT.snowSoft);
    m.scale.set(1.0, 0.16, 0.72);
    m.position.set(x, groundY(x, z) + 0.02, z);
    m.rotation.y = Math.random() * Math.PI;
    m.scale.multiplyScalar(s);
    world.add(m);
  }

  // 布置：城堡退到两侧偏后，篝火近处供暖光，雪人/路灯沿路，木牌立在路口
  buildCastle(-7.4, -4.6, 1.62, 0.5);
  buildCastle(7.2, -4.4, 1.32, -0.55);
  buildPine(-8.4, -1.8, 1.35, 0.05);
  buildPine(8.8, -0.8, 1.18, -0.06);
  buildPine(-9.4, -4.8, 1.05, 0.08);
  buildPine(9.6, -5.4, 1.22, -0.04);
  buildPine(-9.2, 6.4, 0.95, 0.06);
  buildPine(8.2, 5.2, 0.9, -0.05);
  buildSnowman(-3.6, 1.0, 1.0, 0.35);
  buildSnowman(3.7, -1.5, 0.86, -0.4);
  buildSnowman(-5.4, 6.2, 0.8, 0.9);
  buildBonfire(4.4, 2.3, 1.25);
  buildBonfire(-3.55, 6.5, 1.05);
  buildLamp(-1.95, 1.65, 1.0, 0.2);
  buildLamp(1.95, -0.65, 0.95, -0.2);
  buildLamp(5.6, 3.4, 0.9, 0.9);
  buildSign(-2.9, 4.4, 1.0, 0.55, 'Aurora Noël');
  buildMound(-6.2, 2.2, 1.1);
  buildMound(6.4, 1.4, 0.9);
  buildMound(-2.2, 7.6, 1.2);
  buildMound(4.6, 7.2, 1.0);

  var SNOW_N = 2600;
  var snowGeo = new THREE.BufferGeometry();
  var snowPos = new Float32Array(SNOW_N * 3);
  var snowSpeed = new Float32Array(SNOW_N);
  var snowPhase = new Float32Array(SNOW_N);
  for (var i = 0; i < SNOW_N; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 30;
    snowPos[i * 3 + 1] = Math.random() * 13;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
    snowSpeed[i] = 0.25 + Math.random() * 0.55;
    snowPhase[i] = Math.random() * Math.PI * 2;
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  var snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({
    size: 0.062, map: TEX_DOT, color: 0xffffff, transparent: true, opacity: 0.82,
    depthWrite: false, sizeAttenuation: true
  }));
  // 雪花分层：细雪 / 中雪 / 大雪，半径与下落速度都不同
  var SNOWS = [{ geo: snowGeo, spd: snowSpeed, ph: snowPhase, n: SNOW_N }];
  function addSnowLayer(n, size, sMin, sMax, op) {
    var lg = new THREE.BufferGeometry();
    var lp = new Float32Array(n * 3), ls = new Float32Array(n), lph = new Float32Array(n);
    for (var k = 0; k < n; k++) {
      lp[k * 3] = (Math.random() - 0.5) * 30;
      lp[k * 3 + 1] = Math.random() * 13;
      lp[k * 3 + 2] = (Math.random() - 0.5) * 22;
      ls[k] = sMin + Math.random() * (sMax - sMin);
      lph[k] = Math.random() * Math.PI * 2;
    }
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    var lpts = new THREE.Points(lg, new THREE.PointsMaterial({
      size: size, map: TEX_DOT, color: 0xffffff, transparent: true, opacity: op,
      depthWrite: false, sizeAttenuation: true
    }));
    scene.add(lpts);
    SNOWS.push({ geo: lg, spd: ls, ph: lph, n: n, dom: lpts });
  }
  addSnowLayer(700, 0.125, 0.50, 1.15, 0.9);
  addSnowLayer(1200, 0.036, 0.16, 0.30, 0.7);
  scene.add(snow);


  // 星尘
  var dustN = 320;
  var dustGeo = new THREE.BufferGeometry();
  var dustPos = new Float32Array(dustN * 3);
  var dustSpeed = new Float32Array(dustN);
  for (var j = 0; j < dustN; j++) {
    var ang2 = Math.random() * Math.PI * 2, rr2 = 1.4 + Math.random() * 2.4;
    dustPos[j * 3] = Math.cos(ang2) * rr2;
    dustPos[j * 3 + 1] = Math.random() * 5.2;
    dustPos[j * 3 + 2] = Math.sin(ang2) * rr2;
    dustSpeed[j] = 0.05 + Math.random() * 0.12;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.05, map: TEX_DOT, color: 0xffe2b0, transparent: true, opacity: 0.75,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  }));
  scene.add(dust);

  /* ==================== 烟花 ==================== */
  var FW_N = 320;
  var fwGeo = new THREE.BufferGeometry();
  var fwPos = new Float32Array(FW_N * 3);
  var fwCol = new Float32Array(FW_N * 3);
  var fwVel = new Float32Array(FW_N * 3);
  var fwLife = new Float32Array(FW_N);
  for (var f = 0; f < FW_N; f++) { fwPos[f * 3 + 1] = -999; }
  fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3));
  fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));
  var fwMat = new THREE.PointsMaterial({
    size: 0.13, map: TEX_DOT, vertexColors: true, transparent: true,
    depthWrite: false, opacity: 0.95, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  var fireworks = new THREE.Points(fwGeo, fwMat);
  scene.add(fireworks);

  var FW_COLORS = [0xffd76a, 0xff7b7b, 0x8ce0ff, 0xffa8dc, 0xbaffa0, 0xffffff];
  function burst(atX, atY, atZ) {
    var ox = (atX == null) ? (Math.random() - 0.5) * 1.4 : atX;
    var oz = (atZ == null) ? (Math.random() - 0.5) * 1.4 : atZ;
    var oy = (atY == null) ? (0.5 + Math.random() * 1.6) : atY;
    var cBase = new THREE.Color(FW_COLORS[(Math.random() * FW_COLORS.length) | 0]);
    var c2 = new THREE.Color(FW_COLORS[(Math.random() * FW_COLORS.length) | 0]);
    for (var i = 0; i < FW_N; i++) {
      var th = Math.random() * Math.PI * 2;
      var ph = Math.acos(2 * Math.random() - 1);
      var sp = 1.6 + Math.random() * 4.2;
      fwPos[i * 3] = ox; fwPos[i * 3 + 1] = oy; fwPos[i * 3 + 2] = oz;
      fwVel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
      fwVel[i * 3 + 1] = Math.cos(ph) * sp * 0.85 + 1.2;
      fwVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      var c = cBase.clone().lerp(c2, Math.random());
      fwCol[i * 3] = c.r; fwCol[i * 3 + 1] = c.g; fwCol[i * 3 + 2] = c.b;
      fwLife[i] = 0.75 + Math.random() * 0.55;
    }
    fwGeo.attributes.position.needsUpdate = true;
    fwGeo.attributes.color.needsUpdate = true;
  }

  /* ==================== 祝福卡 ==================== */
  var cardGroup = new THREE.Group();
  world.add(cardGroup);
  var cards = [];
  var cardCache = {};

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function sparkle(g, cx, cy, r, color) {
    g.save(); g.translate(cx, cy); g.fillStyle = color;
    for (var k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      g.beginPath();
      g.moveTo(-r * 0.22, 0); g.lineTo(0, -r); g.lineTo(r * 0.22, 0); g.closePath(); g.fill();
    }
    g.restore();
  }
  function wrapText(g, text, maxW) {
    var lines = [], line = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      var test = line + ch;
      if (g.measureText(test).width > maxW && line) { lines.push(line); line = ch; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  function cardTexture(wish) {
    var W = 768, Hc = 400;
    var c = document.createElement('canvas');
    c.width = W; c.height = Hc;
    var g = c.getContext('2d');

    var grd = g.createLinearGradient(0, 0, W, Hc);
    grd.addColorStop(0, 'rgba(11,32,49,0.88)');
    grd.addColorStop(1, 'rgba(5,16,27,0.8)');
    roundRect(g, 10, 10, W - 20, Hc - 20, 30);
    g.fillStyle = grd; g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,208,138,0.5)';
    g.stroke();

    sparkle(g, 62, 62, 13, 'rgba(255,214,150,0.95)');

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = '400 24px "Noto Serif SC","Songti SC",serif';
    g.fillStyle = 'rgba(210,232,255,0.72)';
    var head = wish.to ? ('致 ' + wish.to) : 'Aurora Noël';
    g.fillText(head, 90, 72);

    var fs = 38, maxW = W - 120, lines;
    g.font = '600 ' + fs + 'px "Noto Serif SC","Songti SC",serif';
    lines = wrapText(g, wish.text || '', maxW);
    while (lines.length > 4 && fs > 24) {
      fs -= 3;
      g.font = '600 ' + fs + 'px "Noto Serif SC","Songti SC",serif';
      lines = wrapText(g, wish.text || '', maxW);
    }
    var lh = fs * 1.55;
    var blockTop = 150;
    var blockH = lines.length * lh;
    var ty = blockTop + Math.max(0, (Hc - 100 - blockTop - blockH) / 2);
    g.fillStyle = 'rgba(255,251,243,0.96)';
    for (var i = 0; i < lines.length; i++) {
      g.fillText(lines[i], 60, ty + i * lh);
    }

    if (wish.from) {
      g.font = '400 25px "Noto Serif SC","Songti SC",serif';
      g.fillStyle = 'rgba(255,208,138,0.9)';
      g.textAlign = 'right';
      g.fillText(wish.from, W - 62, Hc - 52);
    }

    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /* ==================== 相机控制 ==================== */
  var camDist = 9.0, camHeight = 3.05;
  var defDist = 9.0, defHeight = 3.05;
  var lookY = 2.05;
  var userAdjusted = false;
  var pointerNX = 0, pointerNY = 0, gyroX = 0, gyroY = 0;
  var parX = 0, parY = 0;
  var spinBase = 0, headSpin = 0;
  var cineSpin = 0, cineOrbitSpeed = 0, cineCam = 0;

  var halfW = 4;

  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    var narrow = (w / h) < 0.95;
    camera.fov = narrow ? 56 : 45;
    camera.updateProjectionMatrix();
    defDist = narrow ? 9.6 : 9.0;
    defHeight = narrow ? 3.4 : 3.05;
    lookY = narrow ? 0.1 : 2.05;
    if (!userAdjusted) { camDist = defDist; camHeight = defHeight; }
    halfW = Math.tan(camera.fov * Math.PI / 360) * camDist * camera.aspect;
    tree.scale.setScalar(narrow ? 0.8 : 1);
    layoutCards();
  }

  var CARD_SLOTS = [
    { fx: 0.46, y: 3.55, z: 0.85 },
    { fx: 0.62, y: 2.45, z: 0.15 },
    { fx: 0.44, y: 1.35, z: 1.25 },
    { fx: 0.60, y: 0.30, z: 0.45 },
    { fx: 0.52, y: 3.00, z: -0.65 },
    { fx: 0.50, y: 1.90, z: -0.45 }
  ];

  function maxCards() {
    var a = window.innerWidth / window.innerHeight;
    if (a < 0.62) return 0;
    if (a < 0.95) return 2;
    return halfW < 4.6 ? 3 : 4;
  }

  var CARD_SLOTS_NARROW = [
    { fx: 0.62, y: 3.65, z: 0.75 },
    { fx: 0.58, y: 2.55, z: 1.15 }
  ];

  function layoutCards() {
    var n = cards.length;
    if (!n) return;
    var w = window.innerWidth;
    var narrow = (w / window.innerHeight) < 0.95;
    var cardW = narrow
      ? clamp(halfW * 0.5, 1.2, 1.9)
      : clamp(halfW * 0.43, 1.05, 1.95);
    var cardH = cardW * 400 / 768;
    var marginPx = narrow ? 18 : 96;
    var limit = halfW * (1 - 2 * marginPx / w) - cardW / 2;
    var slots = narrow ? CARD_SLOTS_NARROW : CARD_SLOTS;
    for (var i = 0; i < n; i++) {
      var s = slots[i % slots.length];
      var x = Math.min(halfW * s.fx, limit);
      var card = cards[i];
      card.userData.basePos.set(x, s.y, s.z);
      card.position.set(x, s.y, s.z);
      card.scale.set(cardW, cardH, 1);
      card.userData.baseScale = cardW;
    }
    updateCardVisibility();
  }

  function updateCardVisibility() {
    var maxShow = maxCards();
    for (var i = 0; i < cards.length; i++) {
      var show = i < maxShow;
      cards[i].visible = show;
      cards[i].userData.clickable = show;
    }
  }

  function buildCards() {
    // 祝福不再直接飘在场景里：只预生成贴图，点地上的礼盒时才弹出来
    for (var k = 0; k < wishes.length; k++) {
      if (!cardCache[wishes[k].id]) cardCache[wishes[k].id] = cardTexture(wishes[k]);
    }
    for (var i = cards.length - 1; i >= 0; i--) {
      cardGroup.remove(cards[i]);
      cards[i].material.dispose();
    }
    cards.length = 0;
    bindGiftWishes();
    hidePopCard();
  }

  /* ============ 语音祝福：播放 ============ */
  var audioEl = null;      // 复用的播放器
  var playingId = null;    // 正在播的那条祝福
  var popWish = null;      // 当前弹层里的那条

  function fmtDur(sec) {
    var s = Math.max(0, Math.round(sec || 0));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  function buildWave() {
    var w = document.getElementById('gpWave');
    if (!w || w.childNodes.length) return;
    for (var i = 0; i < 24; i++) {
      var b = document.createElement('i');
      b.style.animationDelay = (i * 0.055).toFixed(2) + 's';
      b.style.height = (4 + (i % 5) * 2.4).toFixed(1) + 'px';
      w.appendChild(b);
    }
  }

  function paintVoice() {
    var row = document.getElementById('gpVoice');
    if (row) {
      var on = !!popWish && playingId === popWish.id;
      row.classList.toggle('playing', on);
      var btn = document.getElementById('gpPlay');
      if (btn) btn.textContent = on ? '❚❚' : '▶';
    }
    var hv = el.heroVoice;
    if (hv) {
      var aw = activeWish();
      hv.classList.toggle('playing', !!(aw && playingId === aw.id));
    }
    var nodes = document.querySelectorAll('.wallSound');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle('playing', nodes[i].getAttribute('data-sound') === playingId);
    }
  }

  function hasVoice(w) { return !!(w && (w.audio || w.u)); }

  /* ---- 语音上云：录音传到公共中转，拿到直链写进祝福墙，别人打开也能听 ---- */
  var VOICE_HOST = 'https://ntfy.sh';
  var VOICE_TOPIC = 'aurora-noel-voice-ljd-7hq2kv9x';
  var VC_LS = 'aurora-noel-vc';
  var VC_TTL = 6 * 3600 * 1000;   // 6 小时后自动续传，绕开中转 12 小时清档
  var vcCache = {};
  try { vcCache = JSON.parse(localStorage.getItem(VC_LS) || '{}') || {}; } catch (e) { vcCache = {}; }

  function vcSave() {
    try { localStorage.setItem(VC_LS, JSON.stringify(vcCache)); } catch (e) {}
  }

  function dataUrlToBlob(durl) {
    var s = String(durl || '');
    var cut = s.indexOf(',');
    if (cut < 0) return null;
    var head = s.slice(0, cut);
    var mime = (head.match(/data:([^;]+)/) || [])[1] || 'audio/webm';
    var bin;
    try { bin = atob(s.slice(cut + 1)); } catch (e) { return null; }
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result || '')); };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }

  function sniffAudioMime(u8) {
    if (u8 && u8.length > 12) {
      if (u8[0] === 0x1a && u8[1] === 0x45) return 'audio/webm';
      if (u8[0] === 0x4f && u8[1] === 0x67 && u8[2] === 0x67) return 'audio/ogg';
      if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46) return 'audio/wav';
      var tag = String.fromCharCode(u8[4], u8[5], u8[6], u8[7]);
      if (tag === 'ftyp') return 'audio/mp4';
    }
    return 'audio/webm';
  }

  function uploadVoice(blob) {
    return fetch(VOICE_HOST + '/' + VOICE_TOPIC, {
      method: 'POST',
      headers: { 'Filename': 'bless.webm', 'Content-Type': (blob && blob.type) || 'audio/webm' },
      body: blob
    }).then(function (r) {
      if (!r.ok) throw new Error('up' + r.status);
      return r.json();
    }).then(function (j) {
      var u = j && j.attachment && j.attachment.url;
      if (!u) throw new Error('nourl');
      return String(u).split('/').pop();
    });
  }

  function voiceBytes(w) {
    if (!w) return null;
    if (w.audio) { var b = dataUrlToBlob(w.audio); if (b) return b; }
    if (vcCache[w.id]) { var c = dataUrlToBlob(vcCache[w.id]); if (c) return c; }
    return null;
  }

  function publishVoice(w) {
    if (!w || !hasVoice(w)) return Promise.resolve(null);
    if (w.u && w.up && (Date.now() - w.up) < VC_TTL) return Promise.resolve(w);
    var blob = voiceBytes(w);
    if (!blob) return Promise.resolve(null);
    return uploadVoice(blob).then(function (fid) {
      w.u = fid;
      w.up = Date.now();
      saveWishes();
      wallQueuePut();
      return w;
    }).catch(function () { return null; });
  }

  function loadRemoteVoice(w) {
    if (!w || !w.u) return Promise.reject(new Error('nourl'));
    if (w._obj) return Promise.resolve(w._obj);
    if (w._req) return w._req;
    w._req = fetch(VOICE_HOST + '/file/' + w.u, { cache: 'force-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('dl' + r.status);
        return r.blob();
      })
      .then(function (b) {
        return b.arrayBuffer().then(function (ab) {
          var mime = sniffAudioMime(new Uint8Array(ab.slice(0, 16)));
          var blob = new Blob([ab], { type: mime });
          w._obj = URL.createObjectURL(blob);
          w._req = null;
          if (!w.audio) {
            blobToDataUrl(blob).then(function (d) {
              vcCache[w.id] = d;
              var keys = Object.keys(vcCache);
              if (keys.length > 6) { for (var i = 0; i < keys.length - 6; i++) delete vcCache[keys[i]]; }
              vcSave();
            }).catch(function () {});
          }
          return w._obj;
        });
      })
      .catch(function (e) { w._req = null; throw e; });
    return w._req;
  }

  // 打开页面时把别人的语音悄悄取回来（点礼盒那一刻就能直接响）
  function prefetchVoices() {
    var n = 0;
    for (var i = 0; i < wishes.length && n < 4; i++) {
      var w = wishes[i];
      if (!w || !w.u || w.audio || w._obj) continue;
      n++;
      loadRemoteVoice(w).catch(function () {});
    }
  }

  // 手里有音频副本（自己录的 / 听过缓存下来的）就顺手续期，让链接不过期
  function renewVoices() {
    var queue = [];
    for (var i = 0; i < wishes.length && queue.length < 10; i++) {
      var w = wishes[i];
      if (!voiceBytes(w)) continue;
      if (w.u && w.up && (Date.now() - w.up) < VC_TTL) continue;
      queue.push(w);
    }
    var idx = 0;
    function step() {
      if (idx >= queue.length) return;
      var w = queue[idx++];
      publishVoice(w).then(function () { setTimeout(step, 800); });
    }
    step();
  }

  function stopVoice() {
    if (audioEl && !audioEl.paused) { try { audioEl.pause(); } catch (e) {} }
    playingId = null;
    paintVoice();
  }

  function playVoice(wish) {
    if (!hasVoice(wish)) return;
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.preload = 'auto';
      audioEl.addEventListener('ended', function () { playingId = null; paintVoice(); });
    }
    if (playingId === wish.id && !audioEl.paused) { stopVoice(); return; }
    var src = wish.audio || wish._obj || '';
    if (!src) {
      // 别人的语音只有线上直链，先取回来再播
      playingId = wish.id;
      paintVoice();
      loadRemoteVoice(wish).then(function (obj) {
        if (playingId !== wish.id) return;
        try { audioEl.pause(); } catch (e) {}
        audioEl.src = obj;
        var pp = audioEl.play();
        if (pp && pp.catch) pp.catch(function () { playingId = null; paintVoice(); });
        paintVoice();
      }).catch(function () {
        playingId = null;
        paintVoice();
        toast('这段语音暂时取不回来');
      });
      return;
    }
    try { audioEl.pause(); } catch (e) {}
    audioEl.src = src;
    playingId = wish.id;
    var p = audioEl.play();
    if (p && p.catch) p.catch(function () { playingId = null; paintVoice(); });
    paintVoice();
  }

  /* 点礼盒弹出的祝福卡 */
  var popTimer = null;

  function findWish(id) {
    for (var i = 0; i < wishes.length; i++) if (wishes[i].id === id) return wishes[i];
    return null;
  }

  function showGiftWish(gift) {
    var wish = findWish(gift.userData.wishId);
    var pop = document.getElementById('giftPop');
    if (!pop) return;
    if (!wish) {
      // 空盒子也要有反馈，不然看着像点坏了
      stopVoice();
      popWish = null;
      document.getElementById('gpTo').textContent = 'Aurora Noël';
      document.getElementById('gpText').textContent = '这个礼物盒还空着 —— 去写一条祝福，它就会亮起来 ✨';
      document.getElementById('gpFrom').textContent = '';
      document.getElementById('gpVoice').classList.remove('on');
      var onTag0 = document.getElementById('gpOn');
      if (onTag0) onTag0.hidden = true;
      pop.classList.add('on');
      clearTimeout(popTimer);
      popTimer = setTimeout(hidePopCard, 6000);
      return;
    }
    stopVoice();
    popWish = wish;
    document.getElementById('gpTo').textContent = wish.to ? ('致 ' + wish.to) : 'Aurora Noël';
    document.getElementById('gpText').textContent = wish.text || (hasVoice(wish) ? '（这是一段语音祝福，点下面的播放键听）' : '');
    document.getElementById('gpFrom').textContent = wish.from ? ('—— ' + wish.from) : '';
    var row = document.getElementById('gpVoice');
    var onTag = document.getElementById('gpOn');
    if (hasVoice(wish)) {
      buildWave();
      row.classList.add('on');
      document.getElementById('gpDur').textContent = fmtDur(wish.dur);
      if (onTag) onTag.hidden = !wish.u;
      playVoice(wish);          // 这次点击本身就是手势，可以直接播
      if (!wish.u) {
        publishVoice(wish).then(function () {
          if (popWish === wish && document.getElementById('gpOn')) document.getElementById('gpOn').hidden = !wish.u;
        });
      }
    } else {
      row.classList.remove('on');
      if (onTag) onTag.hidden = true;
    }
    pop.classList.add('on');
    setActive(wish.id);
    chime([784, 988, 1319]);
    clearTimeout(popTimer);
    var hold = hasVoice(wish) ? Math.max(12000, (wish.dur || 8) * 1000 + 4000) : 12000;
    popTimer = setTimeout(hidePopCard, hold);
  }

  function hidePopCard() {
    stopVoice();
    popWish = null;
    var pop = document.getElementById('giftPop');
    if (pop) pop.classList.remove('on');
    clearTimeout(popTimer);
  }

  /* ==================== 交互 ==================== */
  var pointers = {};
  var pointerCount = 0;
  var dragging = false, moved = 0;
  var lastX = 0, lastY = 0, pinchPrev = 0;
  var holdTimer = null, holdLoop = null;
  var typingGuard = 0;

  function pointerPos(e) { return { x: e.clientX, y: e.clientY }; }
  function pointerDist() {
    var ids = Object.keys(pointers);
    if (ids.length < 2) return 0;
    var a = pointers[ids[0]], b = pointers[ids[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  cv.addEventListener('pointerdown', function (e) {
    pointers[e.pointerId] = pointerPos(e);
    pointerCount = Object.keys(pointers).length;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (pointerCount === 1) {
      dragging = true; moved = 0;
      lastX = e.clientX; lastY = e.clientY;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (moved < 12) {
          if (starHit(lastX, lastY)) {
            wishBoom();
            buzz(16);
          } else {
            burst();
            buzz(18);
            holdLoop = setInterval(function () { burst(); }, 420);
          }
        }
      }, 620);
    } else if (pointerCount === 2) {
      clearTimeout(holdTimer);
      pinchPrev = pointerDist();
    }
  });

  cv.addEventListener('pointermove', function (e) {
    var p = pointers[e.pointerId];
    if (!p) {
      updateParallax(e.clientX, e.clientY);
      hoverGift(e.clientX, e.clientY);
      return;
    }
    var dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointerCount === 1 && dragging) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 12) clearTimeout(holdTimer);
      spinBase += dx * 0.008;
      camHeight = clamp(camHeight - dy * 0.012, 1.3, 5.6);
    } else if (pointerCount === 2) {
      var d = pointerDist();
      if (pinchPrev > 0 && d > 0) {
        camDist = clamp(camDist * (pinchPrev / d), 5.6, 15);
        userAdjusted = true;
        halfW = Math.tan(camera.fov * Math.PI / 360) * camDist * camera.aspect;
        layoutCards();
      }
      pinchPrev = d;
    }
    updateParallax(e.clientX, e.clientY);
  });

  function endPointer(e) {
    var wasSingle = pointerCount === 1;
    delete pointers[e.pointerId];
    pointerCount = Object.keys(pointers).length;
    clearTimeout(holdTimer);
    if (holdLoop) { clearInterval(holdLoop); holdLoop = null; }
    if (pointerCount === 0) {
      dragging = false;
      if (wasSingle && moved < 12) {
        if (!pickPhotoBall(e.clientX, e.clientY) && !pickGift(e.clientX, e.clientY)) hidePopCard();
      }
      pinchPrev = 0;
    } else if (pointerCount === 1) {
      pinchPrev = 0;
    }
  }
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);

  // 双击树身（电脑双击 / 手机连点两下）：叶片散开，照片和祝福卡飞出来
  (function () {
    var dblAt = 0, dblX = 0, dblY = 0;
    document.addEventListener('pointerdown', function (e) {
      var el = e.target;
      if (!el || el.id !== 'cv') return;
      var iw = window.innerWidth, ih = window.innerHeight;
      var inTree = e.clientX > iw * 0.17 && e.clientX < iw * 0.83 && e.clientY > ih * 0.06 && e.clientY < ih * 0.96;
      if (!inTree) { dblAt = 0; return; }
      var tn = Date.now();
      if (tn - dblAt < 520 && Math.hypot(e.clientX - dblX, e.clientY - dblY) < 90) {
        dblAt = 0;
        if (window.__anBloom) window.__anBloom();
        buzz(22);
        chime([784, 1046]);
      } else {
        dblAt = tn; dblX = e.clientX; dblY = e.clientY;
      }
    }, true);
  })();

  cv.addEventListener('wheel', function (e) {
    e.preventDefault();
    camDist = clamp(camDist + e.deltaY * 0.0022, 5.6, 15);
    userAdjusted = true;
    halfW = Math.tan(camera.fov * Math.PI / 360) * camDist * camera.aspect;
    layoutCards();
  }, { passive: false });

  function updateParallax(cx, cy) {
    pointerNX = (cx / window.innerWidth) * 2 - 1;
    pointerNY = (cy / window.innerHeight) * 2 - 1;
  }

  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  var giftPopEl = document.getElementById('giftPop');
  if (giftPopEl) {
    giftPopEl.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      hidePopCard();
    });
  }
  var gpVoiceEl = document.getElementById('gpVoice');
  if (gpVoiceEl) {
    gpVoiceEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  }
  var gpPlayEl = document.getElementById('gpPlay');
  if (gpPlayEl) {
    gpPlayEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (popWish) playVoice(popWish);
    });
  }

  function pickGift(cx, cy) {
    if (!giftBoxes.length) return false;
    ndc.x = (cx / window.innerWidth) * 2 - 1;
    ndc.y = -(cy / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hit = raycaster.intersectObjects(giftBoxes, true);
    for (var i = 0; i < hit.length; i++) {
      var o = hit[i].object;
      if (o.userData && o.userData.noPick) continue;
      // 往上找带 wishId 的礼盒组
      var node = o;
      while (node && !(node.userData && node.userData.wishId)) node = node.parent;
      if (node) { showGiftWish(node); return true; }
    }
    return false;
  }

  var hoverOn = false;
  function hoverGift(cx, cy) {
    if (!giftBoxes.length) return;
    ndc.x = (cx / window.innerWidth) * 2 - 1;
    ndc.y = -(cy / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hit = raycaster.intersectObjects(giftBoxes, true);
    var on = false;
    for (var i = 0; i < hit.length; i++) {
      if (!(hit[i].object.userData && hit[i].object.userData.noPick)) { on = true; break; }
    }
    if (on !== hoverOn) {
      hoverOn = on;
      cv.style.cursor = on ? 'pointer' : '';
    }
  }

  // 倾斜转向（不用摄像头）：自动记住你现在的握持角度当“正中”，之后歪一点就转向
  var gyro = { on: false, n: 0, cnt: 0, bg: 0, bb: 0, cal: false, live: false, t: 0 };
  function gyroCalibrate() { gyro.n = 0; gyro.bg = 0; gyro.bb = 0; gyro.ba = 0; gyro.bb2 = 0; gyro.cal = false; }
  window.addEventListener('deviceorientation', function (e) {
    if (e.gamma == null && e.beta == null) return;
    var g = Number(e.gamma) || 0, b = Number(e.beta) || 0, a = Number(e.alpha);
    if (Math.abs(b) > 150) return;
    gyro.live = true;
    gyro.t = Date.now();
    if (!gyro.on) return;
    if (gyro.full) {
      if (!isFinite(a)) return;
      if (!gyro.cal) {
        gyro.n++; gyro.ba = (gyro.ba || 0) + a; gyro.bb2 = (gyro.bb2 || 0) + b;
        if (gyro.n >= 10) {
          gyro.ba /= gyro.n; gyro.bb2 /= gyro.n; gyro.cal = true;
          headHud(true, '陀螺仪 · 已定中');
        }
        return;
      }
      var da = ((a - gyro.ba + 540) % 360) - 180;
      var db = b - gyro.bb2;
      gyroX += (clamp(da / 40, -1.1, 1.1) - gyroX) * 0.22;
      gyroY += (clamp(-db / 30, -1, 1) - gyroY) * 0.22;
      var tag = Math.abs(da) >= Math.abs(db)
        ? (da >= 0 ? '右转 ' : '左转 ') + Math.round(Math.abs(da)) + '°'
        : (db >= 0 ? '低头 ' : '抬头 ') + Math.round(Math.abs(db)) + '°';
      headHud(true, '陀螺仪 · ' + tag);
      return;
    }
    if (!gyro.cal) {
      gyro.n++; gyro.bg += g; gyro.bb += b;
      if (gyro.n >= 8) { gyro.bg /= gyro.n; gyro.bb /= gyro.n; gyro.cal = true; }
      return;
    }
    var gx = clamp((g - gyro.bg) / 26, -1, 1);
    var gy2 = clamp((b - gyro.bb) / 26, -1, 1);
    gyroX += (gx - gyroX) * 0.18;
    gyroY += (gy2 - gyroY) * 0.18;
  }, true);
  window.addEventListener('orientationchange', function () { gyroCalibrate(); });
  function gyroPermission() {
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
        return DeviceOrientationEvent.requestPermission().catch(function () { return 'denied'; });
      }
    } catch (e) { }
    return Promise.resolve('ok');
  }
  function gyroFallback(reason) {
    if (!window.DeviceOrientationEvent) { toast(reason + '，这台设备也没有陀螺仪，先用手拖动'); return; }
    var t0 = gyro.t;
    setTimeout(function () {
      if (gyro.live && gyro.t > t0) {
        gyroCalibrate();
        gyro.on = true;
        headHud(true, '倾斜 · 晃晃手机');
        var b = document.getElementById('railHead');
        if (b) b.classList.add('on');
        toast(reason + '，改成倾斜手机转向');
      } else {
        toast(reason + '，先用手拖动');
      }
    }, 1300);
  }
  function gyroFullStart() {
    if (!window.DeviceOrientationEvent) { toast('这台设备没有陀螺仪'); return; }
    gyroPermission();
    if (HEAD.on) stopHead(true);
    gyro.on = true; gyro.full = true;
    gyroCalibrate();
    gyroX = 0; gyroY = 0;
    var bg = document.getElementById('railGyro');
    if (bg) bg.classList.add('on');
    headHud(true, '陀螺仪 · 定中…');
    toast('陀螺仪模式：转体/抬低设备转视角');
    setTimeout(function () {
      if (gyro.full && !gyro.live) { gyroFullStop(); toast('没读到陀螺仪信号，已退出'); }
    }, 2000);
  }

  function gyroFullStop() {
    gyro.on = false; gyro.full = false;
    gyroX = 0; gyroY = 0;
    var bg = document.getElementById('railGyro');
    if (bg) bg.classList.remove('on');
    headHud(false);
    toast('陀螺仪模式已关');
  }

  function gyroStop() {
    gyro.on = false;
    gyroX = 0; gyroY = 0;
    var b = document.getElementById('railHead');
    if (b) b.classList.remove('on');
    headHud(false);
    toast('倾斜转向已关');
  }

  /* ==================== UI ==================== */
  var el = {
    heroWish: document.getElementById('heroWish'),
    heroFrom: document.getElementById('heroFrom'),
    heroVoice: document.getElementById('heroVoice'),
    heroVoiceDur: document.getElementById('heroVoiceDur'),
    wishCount: document.getElementById('wishCount'),
    wallList: document.getElementById('wallList'),
    modalWrite: document.getElementById('modalWrite'),
    modalWall: document.getElementById('modalWall'),
    modalLink: document.getElementById('modalLink'),
    inTo: document.getElementById('inTo'),
    inText: document.getElementById('inText'),
    inFrom: document.getElementById('inFrom'),
    charCount: document.getElementById('charCount'),
    toast: document.getElementById('toast'),
    cdD: document.getElementById('cdD'),
    cdH: document.getElementById('cdH'),
    cdM: document.getElementById('cdM'),
    cdS: document.getElementById('cdS')
  };

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('on'); }, 2200);
  }

  function activeWish() {
    for (var i = 0; i < wishes.length; i++) if (wishes[i].id === activeId) return wishes[i];
    return wishes[0] || null;
  }

  function renderHero() {
    var w = activeWish();
    if (!w) return;
    el.heroWish.textContent = w.text || (hasVoice(w) ? '（一段语音祝福）' : '');
    var from = w.from ? '—— ' + w.from : '';
    if (w.to) from = from ? ('—— ' + w.to + ' · ' + w.from) : ('—— 致 ' + w.to);
    el.heroFrom.textContent = from;
    var replyEl = document.getElementById('heroReply');
    if (!replyEl) {
      replyEl = document.createElement('p');
      replyEl.id = 'heroReply';
      replyEl.style.cssText = 'margin:6px 0 0;font-size:13.5px;line-height:1.6;color:#ffe3b0;opacity:.92;max-width:30em;';
      el.heroFrom.parentNode.insertBefore(replyEl, el.heroFrom.nextSibling);
    }
    if (w.rp && w.rp.t) {
      replyEl.textContent = '作者回复：' + w.rp.t;
      replyEl.hidden = false;
    } else {
      replyEl.hidden = true;
    }
    var realN = 0;
    for (var i = 0; i < wishes.length; i++) if (!isSample(wishes[i])) realN++;
    el.wishCount.textContent = String(realN);
    el.wishCount.hidden = realN === 0;
    if (el.heroVoice) {
      if (hasVoice(w)) {
        el.heroVoice.hidden = false;
        if (el.heroVoiceDur) el.heroVoiceDur.textContent = fmtDur(w.dur);
      } else {
        el.heroVoice.hidden = true;
      }
    }
    paintVoice();
  }

  function setActive(id) {
    activeId = id;
    renderHero();
    renderWall();
  }

  /* ---------- 触摸反馈：轻微震动（手机）+ 风铃 ---------- */
  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) { }
  }

  /* ---------- 上下一条祝福：左右滑动 / 左右键 ---------- */
  function cycleWish(dir) {
    if (!wishes.length) return;
    var list = wishes.filter(function (w) { return !isSample(w); });
    if (!list.length) list = wishes;
    var cur = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === activeId) { cur = i; break; }
    var n = list.length;
    var nx = ((cur < 0 ? 0 : cur) + dir + n) % n;
    setActive(list[nx].id);
    chime([880, 1174]);
    buzz(8);
  }
  window.__anCycleWish = cycleWish;
  window.__anChime = chime;

  (function swipeWish() {
    var hosts = [document.getElementById('heroWish'), document.getElementById('heroFrom')];
    var sx = 0, sy = 0, t0 = 0, on = false;
    hosts.forEach(function (h) {
      if (!h) return;
      h.style.pointerEvents = 'auto';
      h.style.cursor = 'grab';
      h.addEventListener('pointerdown', function (e) {
        sx = e.clientX; sy = e.clientY; t0 = Date.now(); on = true;
      }, { passive: true });
      h.addEventListener('pointerup', function (e) {
        if (!on) return;
        on = false;
        var dx = e.clientX - sx, dy = e.clientY - sy;
        if (Date.now() - t0 > 700) return;
        if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
        cycleWish(dx < 0 ? 1 : -1);
      }, { passive: true });
      h.addEventListener('pointercancel', function () { on = false; }, { passive: true });
    });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowRight') cycleWish(1);
      else if (e.key === 'ArrowLeft') cycleWish(-1);
    });
  })();

  /* ---------- 今夜热度 ---------- */
  (function heatLine() {
    var cnt = el.wishCount;
    if (!cnt || !cnt.parentNode) return;
    var box = document.createElement('p');
    box.id = 'heatLine';
    box.style.cssText = 'position:fixed;left:22px;top:118px;z-index:7;margin:0;font-size:11.5px;letter-spacing:.06em;line-height:1.6;color:#9fb7d4;opacity:.9;pointer-events:none;max-width:60vw;';
    document.body.appendChild(box);
    function loadHeat() {
      try {
        fetch('/api/heat', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !j.ok) return;
          var p = [];
          if (j.wishesToday) p.push('今夜 ' + j.wishesToday + ' 条祝福');
          if (j.photosToday) p.push(j.photosToday + ' 张照片飞过');
          if (j.topLikes >= 3) p.push('最亮的一句被点亮 ' + j.topLikes + ' 次');
          if (!p.length) p.push('今晚还没有人来，做第一个吧');
          box.textContent = p.join(' · ');
        }).catch(function () { });
      } catch (e) { }
    }
    loadHeat();
    setInterval(loadHeat, 60000);
  })();

  var LIKED_LS = 'an_liked';
  var likedIds = [];
  try { likedIds = JSON.parse(localStorage.getItem(LIKED_LS) || '[]') || []; } catch (e) { likedIds = []; }
  var featuredIds = [];
  (function loadFeatured() {
    fetch('/api/featured').then(function (r) { return r.json(); }).then(function (j) {
      featuredIds = (j && j.ids) || []; renderWall();
    }).catch(function () { });
  })();
  function renderWall() {
    if (!wishes.length) {
      el.wallList.innerHTML = '<div class="empty">还没有祝福，写第一条吧</div>';
      if (wallId) setWallStatus('on', '还没有祝福 · 写一条只给自己看');
      return;
    }
    var html = '';
    var realN = 0;
    var topLk = 0, topWid = '';
    for (var t0 = 0; t0 < wishes.length; t0++) {
      var w0 = wishes[t0];
      if (isSample(w0)) continue;
      var lk0 = Number(w0.lk) || 0;
      if (lk0 > topLk) { topLk = lk0; topWid = w0.id; }
    }
    // 点赞排行：真实祝福按点亮数降序，示例附在最后；数据 wishes 本身顺序不动
    var realList = wishes.filter(function (w) { return !isSample(w); }).slice().sort(function (a, b) {
      var af = featuredIds.indexOf(a.id) >= 0 ? 1 : 0, bf = featuredIds.indexOf(b.id) >= 0 ? 1 : 0;
      if (af !== bf) return bf - af;
      return (Number(b.lk) || 0) - (Number(a.lk) || 0);
    });
    var renderList = realList.concat(wishes.filter(isSample));
    for (var i = 0; i < renderList.length; i++) {
      var w = renderList[i];
      var meta = [];
      if (w.to) meta.push('致 ' + w.to);
      if (w.from) meta.push(w.from);
      var smp = isSample(w);
      if (!smp) realN++;
      if (smp) meta.unshift('示例');
      var snd = hasVoice(w) ? '<span class="wallSound" data-sound="' + w.id + '">♪ ' + fmtDur(w.dur) + '</span>' : '';
      var lkN = Number(w.lk || 0) || 0;
      var liked = likedIds.indexOf(w.id) >= 0;
      var likeBtn = '<button class="wallLike' + (liked ? ' on' : '') + '" data-like="' + w.id + '">❤ ' + lkN + '</button>';
      var cheerBtn = smp ? '' : '<button class="wallCheer" data-cheer="' + w.id + '">💬</button>';
      var isTop = !smp && topLk >= 3 && w.id === topWid;
      var isFav = featuredIds.indexOf(w.id) >= 0;
      var reply = (w.rp && w.rp.t) ? '<p class="wallReply">作者回复：' + esc(w.rp.t) + '</p>' : '';
      html += '<div class="wallItem' + (w.id === activeId ? ' on' : '') + (smp ? ' smp' : '') + (isTop ? ' bright' : '') + (isFav ? ' fav' : '') + '" data-id="' + w.id + '">' +
        (isFav ? '<span class="wallFav">★ 精选</span>' : '') +
        (isTop ? '<span class="wallTop">今夜最亮 · ' + lkN + ' 人点亮</span>' : '') +
        '<p class="wallText">' + esc(w.text || (hasVoice(w) ? '（一段语音祝福）' : '')) + '</p>' +
        (w.sg ? '<img class="wallSign" src="' + w.sg + '" alt="">' : '') +
        reply +
        '<div class="wallMeta"><span>' + esc(meta.join(' · ') || '匿名') + '</span>' +
        '<span class="wallRight">' + snd + likeBtn + cheerBtn + '<button data-del="' + w.id + '">删除</button></span></div></div>';
    }
    el.wallList.innerHTML = html;
    if (wallId) setWallStatus('on', realN ? ('在本机 · ' + realN + ' 条祝福，只有你能看到') : '还没有祝福 · 写一条只给自己看');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  el.wallList.addEventListener('click', function (e) {
    var snd = e.target.getAttribute && e.target.getAttribute('data-sound');
    if (snd) {
      e.stopPropagation();
      var w0 = findWish(snd);
      if (w0) playVoice(w0);
      return;
    }
    var like = e.target.getAttribute && e.target.getAttribute('data-like');
    if (like) {
      e.stopPropagation();
      if (likedIds.indexOf(like) >= 0) { toast('这句已经点过赞了'); return; }
      var lw = findWish(like);
      if (!lw) return;
      likedIds.push(like);
      if (likedIds.length > 200) likedIds = likedIds.slice(-200);
      lw.lk = (Number(lw.lk) || 0) + 1;
      try {
        fetch('/api/wishes?op=like', {
          method: 'POST', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: like })
        }).then(function (r) { return r.json(); }).then(function (o) {
          if (o && o.ok && Number(o.lk) > (Number(lw.lk) || 0)) { lw.lk = Number(o.lk); saveWishes(); renderWall(); }
        }).catch(function () { });
      } catch (e) { }
      try { localStorage.setItem(LIKED_LS, JSON.stringify(likedIds)); } catch (err) {}
      saveWishes();
      renderWall();
      wallQueuePut();
      if (window.__anBurstSoft) window.__anBurstSoft();
      chime([1046, 1318]);
      buzz(12);
      var nowTop = 0;
      for (var q = 0; q < wishes.length; q++) if (!isSample(wishes[q])) nowTop = Math.max(nowTop, Number(wishes[q].lk) || 0);
      if (Number(lw.lk) === nowTop && nowTop >= 3) toast('已点亮 · 这句现在是最亮的');
      else toast('已点亮一颗心');
      return;
    }
    var del = e.target.getAttribute && e.target.getAttribute('data-del');
    if (del) {
      e.stopPropagation();
      wishes = wishes.filter(function (w) { return w.id !== del; });
      if (activeId === del) activeId = wishes[0] ? wishes[0].id : null;
      if (wallDel.indexOf(del) < 0) {
        wallDel.push(del);
        if (wallDel.length > 60) wallDel = wallDel.slice(-60);
        try { localStorage.setItem(DEL_LS, JSON.stringify(wallDel)); } catch (e) {}
        wallQueuePut();
      }
      saveWishes(); buildCards(); renderHero(); renderWall();
      toast('已移除');
      return;
    }
    var item = e.target.closest ? e.target.closest('.wallItem') : null;
    if (item) {
      setActive(item.getAttribute('data-id'));
      closeModals();
      chime([880, 1108]);
    }
  });

  function openModal(m) {
    closeModals();
    var wb = document.getElementById('wishBoom');
    if (wb) wb.hidden = true;
    m.hidden = false;
    if (m === el.modalWrite) {
      recUI();
      setTimeout(function () { el.inText.focus(); }, 120);
    }
  }
  function closeModals() {
    document.querySelectorAll('.modal').forEach(function (m) { m.hidden = true; });
  }
  document.addEventListener('click', function (b) {
    var closeBtn = b.target.closest ? b.target.closest('[data-close]') : null;
    if (closeBtn) { closeModals(); return; }
    var t = b.target;
    if (t && t.classList && t.classList.contains('modal')) closeModals();
  });

  /* ---------- 我的祝福卡：照片 + 那句话 + 这棵树 ---------- */
  var CARD_IMG = {};
  var CARD_W = null;
  function showWishCard(w) {
    if (!w) return;
    CARD_W = w;
    var img = document.getElementById('wishCardImg');
    var dl = document.getElementById('wishCardDown');
    var m = document.getElementById('modalWishCard');
    if (!img || !dl || !m) return;
    var clip = document.getElementById('wishCardClip');
    if (clip && !clip.__bound) {
      clip.__bound = true;
      clip.addEventListener('click', function () { if (CARD_W) makeVerticalClip(CARD_W); });
    }
    var data = drawWishCard(w);
    img.src = data;
    dl.href = data;
    openModal(m);
    // 照片是异步加载的，等它好了再补画一版（同一张卡，不会重复弹窗）
    setTimeout(function () {
      if (m.hidden) return;
      try {
        var d2 = drawWishCard(w);
        img.src = d2;
        dl.href = d2;
      } catch (e) {}
    }, 700);
  }

  window.__anWishCard = showWishCard;

  /* ---------- 一键生成 8 秒竖版分享视频（1080×1920，webm） ---------- */
  function makeVerticalClip(w) {
    try {
      if (!window.MediaRecorder) { toast('这台设备不支持录制视频，先保存图片吧'); return; }
      var gl = document.getElementById('cv');
      if (!gl) { toast('树还没点亮，等一下再试'); return; }
      var W = 1080, H = 1920, FPS = 30, SEC = 8;
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var g = c.getContext('2d');
      var text = (w && w.text) || '愿今夜的星光，落在你身旁。';
      var from = '';
      if (w && w.to) from = '—— ' + w.to + (w.from ? ' · ' + w.from : '');
      else if (w && w.from) from = '—— ' + w.from;
      else from = '—— 致 你';
      var stream = c.captureStream(FPS);
      var mime = '';
      ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].some(function (m) {
        if (MediaRecorder.isTypeSupported(m)) { mime = m; return true; }
        return false;
      });
      var rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6500000 } : undefined);
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        try {
          var blob = new Blob(chunks, { type: 'video/webm' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = '极光圣诞树-竖版-' + new Date().toISOString().slice(0, 10) + '.webm';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 12000);
          toast('竖版视频已保存（8 秒 · webm）');
          try {
            var nm2 = '竖版分享-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '.webm';
            fetch('/api/rec?name=' + encodeURIComponent(nm2), {
              method: 'POST',
              headers: { 'Content-Type': 'video/webm', 'Filename': 'share-clip.webm' },
              body: blob
            }).then(function () { toast('已保存；作者电脑上还会收到一份 MP4'); }).catch(function () { });
          } catch (e) { }
        } catch (e) { toast('生成失败，可以先保存图片'); }
      };
      function wrapText(str, cx, cy, maxW, lh, maxLines) {
        var chars = String(str).split('');
        var lines = [], line = '';
        for (var i = 0; i < chars.length; i++) {
          var t = line + chars[i];
          if (g.measureText(t).width > maxW && line) { lines.push(line); line = chars[i]; }
          else line = t;
          if (lines.length >= maxLines - 1) { line = line + chars.slice(i + 1).join(''); break; }
        }
        if (line) lines.push(line);
        var y0 = cy - (lines.length - 1) * lh / 2;
        for (var k = 0; k < lines.length; k++) g.fillText(lines[k], cx, y0 + k * lh);
      }
      var t0 = performance.now(), raf = 0, stopped = false;
      function frame() {
        var t = (performance.now() - t0) / 1000;
        var fade = t < 0.6 ? t / 0.6 : (t > SEC - 0.8 ? Math.max(0, (SEC - t) / 0.8) : 1);
        g.fillStyle = '#04090f';
        g.fillRect(0, 0, W, H);
        try {
          var gw = gl.width, gh = gl.height;
          var s = Math.max(W / gw, H / gh) * (1 + t * 0.012);
          var dw = gw * s, dh = gh * s;
          g.globalAlpha = 0.96;
          g.drawImage(gl, (W - dw) / 2, (H - dh) / 2 - t * 8, dw, dh);
          g.globalAlpha = 1;
        } catch (e) { }
        var grd = g.createLinearGradient(0, H * 0.42, 0, H);
        grd.addColorStop(0, 'rgba(4,10,18,0)');
        grd.addColorStop(0.55, 'rgba(4,10,18,.72)');
        grd.addColorStop(1, 'rgba(3,8,14,.94)');
        g.fillStyle = grd;
        g.fillRect(0, 0, W, H);
        g.globalAlpha = fade;
        g.textAlign = 'center';
        g.fillStyle = 'rgba(255,208,138,.92)';
        g.font = '600 30px "Noto Serif SC", "Songti SC", serif';
        g.fillText('Aurora Noël · 2026', W / 2, H * 0.645);
        g.fillStyle = '#eaf4ff';
        g.font = '600 56px "Noto Serif SC", "Songti SC", serif';
        wrapText(text, W / 2, H * 0.745, W * 0.8, 82, 4);
        g.fillStyle = 'rgba(234,244,255,.72)';
        g.font = '34px "Noto Serif SC", "Songti SC", serif';
        g.fillText(from, W / 2, H * 0.865);
        g.fillStyle = 'rgba(234,244,255,.42)';
        g.font = '26px "Noto Serif SC", serif';
        g.fillText(window.AN_DOMAIN || 'noel.47.82.88.159.nip.io', W / 2, H * 0.925);
        g.globalAlpha = 1;
        if (!stopped) raf = requestAnimationFrame(frame);
      }
      rec.start();
      frame();
      toast('正在录 8 秒竖版视频，请别切走…');
      setTimeout(function () {
        stopped = true;
        cancelAnimationFrame(raf);
        try { rec.stop(); } catch (e) { }
      }, SEC * 1000 + 180);
    } catch (e) {
      toast('生成失败，可以先保存图片');
    }
  }
  window.__anMakeClip = makeVerticalClip;

  /* 卡片右下角的二维码：本地 qr.png，不联网也能画 */
  var CARD_QR = null;
  function ensureCardQr() {
    if (CARD_QR) return CARD_QR;
    CARD_QR = new Image();
    CARD_QR.onload = function () {
      try {
        if (CARD_W) {
          var ie = document.getElementById('wishCardImg');
          var dd = document.getElementById('wishCardDown');
          if (ie) { var d = drawWishCard(CARD_W); ie.src = d; if (dd) dd.href = d; }
        }
      } catch (e) {}
    };
    CARD_QR.src = './qr.png';
    return CARD_QR;
  }

  function drawWishCard(w) {
    var W = 1080, Hc = 1440;
    var c = document.createElement('canvas');
    c.width = W; c.height = Hc;
    var g = c.getContext('2d');

    // 夜空
    var bg = g.createLinearGradient(0, 0, 0, Hc);
    bg.addColorStop(0, '#040a14');
    bg.addColorStop(0.42, '#0a1a2c');
    bg.addColorStop(0.72, '#102a42');
    bg.addColorStop(1, '#0b1a28');
    g.fillStyle = bg; g.fillRect(0, 0, W, Hc);

    // 抓当前 3D 树景当背景；抓不到就走下面的渐变夜空兜底
    var bgShot = false;
    try {
      var cv0 = document.getElementById('cv');
      if (cv0 && cv0.width && cv0.height) {
        try { renderer.render(scene, camera); } catch (re) {}
        var gw0 = cv0.width, gh0 = cv0.height;
        var s0 = Math.max(W / gw0, Hc / gh0);
        var dw0 = gw0 * s0, dh0 = gh0 * s0;
        g.drawImage(cv0, (W - dw0) / 2, (Hc - dh0) / 2, dw0, dh0);
        bgShot = true;
      }
    } catch (e) {}

    if (!bgShot) {
      // 星点
      for (var i = 0; i < 260; i++) {
        var sx = Math.random() * W, sy = Math.random() * Hc * 0.78;
        var r = Math.random() * 1.7 + 0.4;
        g.fillStyle = 'rgba(255,255,255,' + (0.18 + Math.random() * 0.62) + ')';
        g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
      }

      // 极光
      var bands = [
        { y: 210, h: 190, col: 'rgba(96,232,190,0.30)' },
        { y: 300, h: 210, col: 'rgba(96,178,255,0.26)' },
        { y: 390, h: 180, col: 'rgba(178,132,255,0.20)' }
      ];
      g.globalCompositeOperation = 'lighter';
      for (var b = 0; b < bands.length; b++) {
        var bd = bands[b];
        var rg = g.createRadialGradient(W * 0.5, bd.y, 20, W * 0.5, bd.y, W * 0.72);
        rg.addColorStop(0, bd.col);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.save();
        g.translate(W / 2, bd.y);
        g.scale(1, bd.h / (W * 0.72));
        g.beginPath(); g.arc(0, 0, W * 0.72, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      g.globalCompositeOperation = 'source-over';

      // 雪地
      var sn = g.createLinearGradient(0, Hc * 0.72, 0, Hc);
      sn.addColorStop(0, 'rgba(200,222,242,0.0)');
      sn.addColorStop(0.35, 'rgba(206,228,246,0.40)');
      sn.addColorStop(1, 'rgba(228,240,252,0.62)');
      g.fillStyle = sn;
      g.beginPath();
      g.moveTo(0, Hc * 0.78);
      g.quadraticCurveTo(W * 0.5, Hc * 0.70, W, Hc * 0.80);
      g.lineTo(W, Hc); g.lineTo(0, Hc); g.closePath();
      g.fill();
    }

    // 顶部压暗，保证顶栏看得清
    var scTop = g.createLinearGradient(0, 0, 0, Hc * 0.30);
    scTop.addColorStop(0, 'rgba(4,10,18,.55)');
    scTop.addColorStop(1, 'rgba(4,10,18,0)');
    g.fillStyle = scTop; g.fillRect(0, 0, W, Hc * 0.30);

    // 底部压暗，保证标题和域名压在雪上也看得清
    var scrim = g.createLinearGradient(0, Hc * 0.70, 0, Hc);
    scrim.addColorStop(0, 'rgba(5,12,22,0)');
    scrim.addColorStop(0.45, 'rgba(5,12,22,0.42)');
    scrim.addColorStop(1, 'rgba(5,12,22,0.82)');
    g.fillStyle = scrim;
    g.fillRect(0, Hc * 0.70, W, Hc * 0.30);

    // 顶栏
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,214,150,0.9)';
    g.font = '600 26px "Helvetica Neue",Arial,sans-serif';
    if ('letterSpacing' in g) { try { g.letterSpacing = '8px'; } catch (e) {} }
    g.fillText('AURORA NOEL', W / 2, 128);
    if ('letterSpacing' in g) { try { g.letterSpacing = '0px'; } catch (e) {} }

    // 照片（已经加载过就同步画上，没加载好先画星星，随后自动补一版）
    var photo = PHOTOS && PHOTOS[0];
    var im = photo ? CARD_IMG[photo] : null;
    if (photo && !im) {
      im = new Image();
      CARD_IMG[photo] = im;
      im.src = photo;
    }
    if (im && im.complete && im.naturalWidth) { paintCard(c, w, im); return c.toDataURL('image/jpeg', 0.9); }
    paintCard(c, w, null);
    return c.toDataURL('image/jpeg', 0.9);
  }

  function paintCard(c, w, photoImg) {
    var W = c.width, Hc = c.height, g = c.getContext('2d');
    var pcx = W / 2, pcy = 368, pr = 146;

    // 文字区压暗条，保证压在树景上也看得清
    var band = g.createLinearGradient(0, 540, 0, 900);
    band.addColorStop(0, 'rgba(4,10,18,0)');
    band.addColorStop(0.5, 'rgba(4,10,18,.46)');
    band.addColorStop(1, 'rgba(4,10,18,0)');
    g.fillStyle = band; g.fillRect(0, 500, W, 440);

    if (photoImg) {
      g.save();
      g.beginPath(); g.arc(pcx, pcy, pr, 0, Math.PI * 2); g.clip();
      var s = Math.min(photoImg.width, photoImg.height);
      var sx0 = (photoImg.width - s) / 2, sy0 = (photoImg.height - s) / 2;
      g.drawImage(photoImg, sx0, sy0, s, s, pcx - pr, pcy - pr, pr * 2, pr * 2);
      g.restore();
      // 金色圈
      g.strokeStyle = 'rgba(255,214,150,0.92)';
      g.lineWidth = 4;
      g.beginPath(); g.arc(pcx, pcy, pr + 2, 0, Math.PI * 2); g.stroke();
      g.shadowColor = 'rgba(255,190,110,0.8)'; g.shadowBlur = 36;
      g.beginPath(); g.arc(pcx, pcy, pr + 2, 0, Math.PI * 2); g.stroke();
      g.shadowBlur = 0;
    } else {
      // 没有照片：一颗发光星星
      g.save();
      g.translate(pcx, pcy);
      var gl = g.createRadialGradient(0, 0, 0, 0, 0, 150);
      gl.addColorStop(0, 'rgba(255,226,170,0.55)');
      gl.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = gl;
      g.beginPath(); g.arc(0, 0, 150, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd98a';
      g.beginPath();
      for (var k = 0; k < 10; k++) {
        var a = -Math.PI / 2 + k * Math.PI / 5;
        var rr = (k % 2 === 0) ? 96 : 40;
        var xx = Math.cos(a) * rr, yy = Math.sin(a) * rr;
        if (k === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
      }
      g.closePath(); g.fill();
      g.restore();
    }

    // 祝福正文
    var text = String(w.text || '圣诞快乐');
    var to = w.to ? ('致 ' + w.to) : '';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,236,206,0.92)';
    g.font = '600 54px "PingFang SC","Microsoft YaHei",sans-serif';

    var maxW = W - 210, lines = [], line = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (g.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; }
      else line += ch;
      if (lines.length >= 4) break;
    }
    if (line && lines.length < 4) lines.push(line);
    if (lines.length === 4 && text.length > lines.join('').length) lines[3] = lines[3].slice(0, -1) + '…';

    var y0 = 610;
    for (var j = 0; j < lines.length; j++) {
      g.save();
      g.shadowColor = 'rgba(255,170,90,0.45)';
      g.shadowBlur = 22;
      g.fillStyle = 'rgba(255,240,214,0.97)';
      g.fillText(lines[j], W / 2, y0 + j * 78);
      g.restore();
    }

    // 落款
    var footY = y0 + lines.length * 78 + 74;
    // 手写
    if (w.sg) {
      var si = CARD_IMG['sg:' + w.id];
      if (!si) {
        si = new Image();
        CARD_IMG['sg:' + w.id] = si;
        si.onload = function () {
          try {
            if (CARD_W === w) {
              var ie = document.getElementById('wishCardImg');
              if (ie) ie.src = drawWishCard(w);
            }
          } catch (e) {}
        };
        si.src = w.sg;
      }
      if (si.complete && si.naturalWidth) {
        var sw = Math.min(W - 320, 520);
        var shh = Math.round(sw * si.naturalHeight / si.naturalWidth);
        g.save();
        g.globalAlpha = 0.96;
        g.shadowColor = 'rgba(255,190,120,.55)';
        g.shadowBlur = 18;
        g.drawImage(si, (W - sw) / 2, footY - shh - 34, sw, shh);
        g.restore();
      }
    }
    if (to) {
      g.fillStyle = 'rgba(255,208,150,0.85)';
      g.font = '400 30px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText(to, W / 2, footY - 52);
    }
    if (w.from) {
      g.fillStyle = 'rgba(206,228,246,0.7)';
      g.font = '400 28px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText('—— ' + w.from, W / 2, footY);
    }

    // 右下角二维码：扫一下就能走到这棵树（本地图，没加载好就先不画，加载完自动补一版）
    var qr = ensureCardQr();
    if (qr && qr.complete && qr.naturalWidth) {
      var qs = 186, qx = W - qs - 58, qy = Hc - qs - 92;
      g.save();
      g.fillStyle = '#ffffff';
      g.beginPath();
      if (g.roundRect) g.roundRect(qx - 13, qy - 13, qs + 26, qs + 26, 16);
      else g.rect(qx - 13, qy - 13, qs + 26, qs + 26);
      g.fill();
      g.drawImage(qr, qx, qy, qs, qs);
      g.restore();
    }

    // 底部：标题 + 域名
    g.fillStyle = 'rgba(255,246,230,0.94)';
    g.font = '600 44px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('极光圣诞树', W / 2, Hc - 196);
    g.fillStyle = 'rgba(255,214,150,0.75)';
    g.font = '400 22px "Helvetica Neue",Arial,sans-serif';
    g.fillText(window.AN_DOMAIN || 'noel-47-82-88-159.sslip.io', W / 2, Hc - 140);
    g.fillStyle = 'rgba(206,228,246,0.55)';
    g.font = '400 22px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('扫一下，树上就亮一颗', W / 2, Hc - 100);
    // 实时数字：此刻树上有多少条祝福、多少人同在（数据来自 extra.js 的 window.AN_STATS）
    var ST = window.AN_STATS;
    if (ST && (ST.n || ST.live)) {
      g.fillStyle = 'rgba(255,214,150,0.72)';
      g.font = '500 21px "PingFang SC","Microsoft YaHei",sans-serif';
      var tt = '此刻 ' + (ST.n || 0) + ' 条祝福';
      if (ST.live) tt += ' · ' + ST.live + ' 人在树下';
      g.fillText(tt, W / 2, Hc - 54);
    }
  }

  // 分享卡片：竖版海报 + 二维码，公版/私版各一张
  (function initShare() {
    var btn = document.getElementById('railShare');
    var m = document.getElementById('modalShare');
    var img = document.getElementById('shareImg');
    var dl = document.getElementById('shareDown');
    if (!btn || !m || !img) return;
    var priv = !!window.AN_PRIVATE || /aurora-noel-private/.test((location && location.hostname) || '');
    var src = priv ? 'share/card-priv.jpg' : 'share/card-pub.jpg';
    btn.addEventListener('click', function () {
      if (!img.getAttribute('src')) img.src = src;
      if (dl) { dl.href = src; dl.setAttribute('download', '极光圣诞树-分享卡片.jpg'); }
      openModal(m);
    });
    var clip = document.getElementById('shareClip');
    if (clip && !clip.__bound) {
      clip.__bound = true;
      clip.addEventListener('click', function () {
        var w = (typeof activeWish === 'function') ? activeWish() : null;
        if (typeof makeVerticalClip === 'function') makeVerticalClip(w);
      });
    }
  })();

  /* ---------- 实时流星：别人刚写的祝福划过来 ---------- */
  (function liveWishes() {
    if (window.__anLiveOn) return;
    window.__anLiveOn = 1;
    var last = Date.now() - 15000, busy = false, firing = 0;
    function host() {
      var d = document.getElementById('anLiveFly');
      if (!d) {
        d = document.createElement('div');
        d.id = 'anLiveFly';
        d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:7;overflow:hidden;';
        document.body.appendChild(d);
      }
      return d;
    }
    function fly(it) {
      if (firing >= 2) return;
      firing++;
      var h = host();
      var el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;display:inline-block;' +
        'padding:9px 18px 9px 42px;border-radius:999px;' +
        'background:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(120,200,255,.10) 32%,rgba(255,240,200,.20) 100%);' +
        'color:#fff6e2;font:600 14px/1.45 "Noto Serif SC",serif;letter-spacing:.5px;' +
        'text-shadow:0 0 12px rgba(255,225,170,.85),0 0 26px rgba(140,210,255,.45);' +
        'max-width:76vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      el.textContent = '「' + String(it.t || '').slice(0, 22) + '」' + (it.f ? ' · ' + String(it.f).slice(0, 8) : '');
      h.appendChild(el);
      var W = window.innerWidth, H = window.innerHeight;
      var x0 = W * 0.92, y0 = H * (0.10 + Math.random() * 0.16);
      var x1 = -W * 0.55, y1 = y0 + H * 0.24;
      var t0 = performance.now(), dur = 4800;
      (function step() {
        var k = (performance.now() - t0) / dur;
        if (k >= 1) { if (el.parentNode) el.parentNode.removeChild(el); firing--; return; }
        var e = 1 - Math.pow(1 - k, 1.6);
        el.style.transform = 'translate(' + (x0 + (x1 - x0) * e).toFixed(1) + 'px,' + (y0 + (y1 - y0) * e).toFixed(1) + 'px)';
        el.style.opacity = String(k < 0.12 ? (k / 0.12) : (k > 0.8 ? (1 - k) / 0.2 : 1));
        requestAnimationFrame(step);
      })();
    }
    function tick() {
      if (document.hidden || busy) return;
      busy = true;
      fetch('/api/live?since=' + last + '&limit=2', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) {
            var items = j.items || [];
            for (var i = 0; i < items.length; i++) if (items[i] && items[i].t) fly(items[i]);
            if (j.now) last = j.now;
          }
        })
        .catch(function () { })
        .then(function () { busy = false; });
    }
    setTimeout(tick, 7000);
    setInterval(tick, 17000);
  })();

  /* ---------- 合影模式：树 + 我这句祝福，存一张竖图 ---------- */
  (function initPhotoFinish() {
    var btn = document.getElementById('railPhoto');
    if (!btn) return;
    function myWish() {
      var w = null;
      for (var i = 0; i < wishes.length; i++) {
        if (wishes[i].id === activeId && !isSample(wishes[i])) { w = wishes[i]; break; }
      }
      if (!w) {
        for (var j = 0; j < wishes.length; j++) {
          if (!isSample(wishes[j]) && wishes[j].text) { w = wishes[j]; break; }
        }
      }
      return w;
    }
    function wrap(g, text, maxW) {
      var lines = [], line = '';
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        var test = line + ch;
        if (g.measureText(test).width > maxW && line) { lines.push(line); line = ch; } else line = test;
      }
      if (line) lines.push(line);
      return lines.slice(0, 4);
    }

    /* 实景合影：前置摄像头帧作为背景，3D 树作为前景叠加 */
    var arOn = false, arStream = null, arVideo = null;
    function startAr() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('这台设备没有摄像头'); return; }
      if (arOn) { stopAr(); return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false })
        .then(function (stream) {
          arStream = stream;
          arVideo = document.createElement('video');
          arVideo.autoplay = true; arVideo.muted = true; arVideo.setAttribute('playsinline', '');
          arVideo.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;';
          arVideo.srcObject = stream;
          document.body.appendChild(arVideo);
          var p = arVideo.play(); if (p && p.catch) p.catch(function () { });
          arOn = true;
          toast('实景合影已开 · 再点一次关闭');
          shoot(true);
        })
        .catch(function () { toast('摄像头打不开，检查一下权限'); });
    }
    function stopAr() {
      arOn = false;
      if (arStream) { try { arStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { } arStream = null; }
      if (arVideo && arVideo.parentNode) arVideo.parentNode.removeChild(arVideo);
      arVideo = null;
    }

    /* 合影里要挂上树的照片：初始取当前已挂的照片，可在弹窗里增删 */
    var comboPhotos = [];
    function loadCombo() {
      if (!comboPhotos.length && window.__anPhotoUrls) comboPhotos = window.__anPhotoUrls().slice();
    }
    function applyCombo() { if (window.__anTreePhotos) window.__anTreePhotos(comboPhotos); }

    /* 印到合影上的祝福：默认自己那句，可在弹窗里切换成最亮的几句 */
    var selWish = myWish();
    function wishCands() {
      var out = [], seen = {};
      for (var i = 0; i < wishes.length; i++) {
        var w = wishes[i];
        if (isSample(w) || seen[w.id]) continue;
        seen[w.id] = 1;
        if (w.text || hasVoice(w)) out.push(w);
      }
      out.sort(function (a, b) { return (Number(b.lk) || 0) - (Number(a.lk) || 0); });
      return out;
    }

    var shareBox = document.getElementById('modalShare');
    var comboThumbs = null, comboFile = null, sel = null, fillSel = null;
    function renderThumbs() {
      if (!comboThumbs) return;
      comboThumbs.innerHTML = '';
      comboPhotos.forEach(function (u, i) {
        var t = document.createElement('div');
        t.className = 'comboThumb';
        var im = document.createElement('img');
        im.src = u; im.alt = '';
        var x = document.createElement('button');
        x.type = 'button'; x.className = 'comboX'; x.textContent = '×';
        x.title = '从合影里移除';
        x.onclick = function () {
          comboPhotos.splice(i, 1);
          applyCombo(); renderThumbs(); shoot(true);
        };
        t.appendChild(im); t.appendChild(x);
        comboThumbs.appendChild(t);
      });
    }
    if (shareBox) {
      var bar = document.createElement('div');
      bar.className = 'comboBar';
      bar.innerHTML = '<button type="button" id="comboAdd">📷 添加我的照片到树上</button>' +
        '<div class="comboThumbs" id="comboThumbs"></div>';
      var tip = shareBox.querySelector('.shareTip');
      var host = tip ? tip.parentNode : shareBox;
      host.insertBefore(bar, tip || host.firstChild);
      comboThumbs = bar.querySelector('#comboThumbs');

      var wishRow = document.createElement('div');
      wishRow.className = 'comboWishRow';
      wishRow.innerHTML = '<span class="comboWishLabel">印哪句祝福</span><select id="comboWishSel"></select>';
      host.insertBefore(wishRow, bar.nextSibling);
      sel = wishRow.querySelector('#comboWishSel');
      fillSel = function () {
        sel.innerHTML = '';
        var cands = wishCands();
        if (!cands.length) { sel.disabled = true; sel.innerHTML = '<option>（还没有祝福）</option>'; return; }
        sel.disabled = false;
        cands.forEach(function (w) {
          var o = document.createElement('option');
          o.value = w.id;
          var t = String(w.text || '（语音祝福）').slice(0, 24);
          if (w.from) t += ' —— ' + String(w.from).slice(0, 8);
          o.textContent = t;
          sel.appendChild(o);
        });
        if (selWish) sel.value = selWish.id;
      }
      sel.addEventListener('change', function () {
        var id = sel.value;
        for (var i = 0; i < wishes.length; i++) { if (wishes[i].id === id) { selWish = wishes[i]; break; } }
        shoot(true);
      });
      fillSel();

      comboFile = document.createElement('input');
      comboFile.type = 'file'; comboFile.id = 'comboFile';
      comboFile.accept = 'image/jpeg,image/png,image/webp'; comboFile.hidden = true;
      host.appendChild(comboFile);
      bar.querySelector('#comboAdd').addEventListener('click', function () { comboFile.click(); });
      comboFile.addEventListener('change', function () {
        var fs = [].slice.call(comboFile.files || []);
        comboFile.value = '';
        fs = fs.filter(function (f) { return /^image\//.test(f.type || ''); });
        if (!fs.length) return;
        var k = 0;
        function next() {
          if (k >= fs.length) { applyCombo(); renderThumbs(); shoot(true); return; }
          var f = fs[k++];
          var shrink = window.__anShrink || function (file, cb) {
            var fr = new FileReader();
            fr.onload = function () { cb(fr.result); };
            fr.readAsDataURL(file);
          };
          shrink(f, function (d) {
            if (d && comboPhotos.length < 12) comboPhotos.push(d);
            next();
          });
        }
        next();
      });
    }

    function shoot(fromCombo) {
      loadCombo();
      var src = '';
      try {
        renderer.render(scene, camera);
        src = cv.toDataURL('image/jpeg', 0.92);
      } catch (e) { src = ''; }
      if (!src) { toast('这台设备存不了图，换个浏览器试试'); return; }
      var W = 1080, H = 1920;
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var g = c.getContext('2d');
      var arReady = arOn && arVideo && arVideo.readyState >= 2 && arVideo.videoWidth;
      if (arReady) {
        var sv = arVideo.videoWidth, sh = arVideo.videoHeight;
        var s0 = Math.max(W / sv, H / sh), dw0 = sv * s0, dh0 = sh * s0;
        g.drawImage(arVideo, (W - dw0) / 2, (H - dh0) / 2, dw0, dh0);
        var dim = g.createLinearGradient(0, 0, 0, H);
        dim.addColorStop(0, 'rgba(4,8,14,.30)'); dim.addColorStop(1, 'rgba(4,8,14,.58)');
        g.fillStyle = dim; g.fillRect(0, 0, W, H);
      } else {
        g.fillStyle = '#05080f'; g.fillRect(0, 0, W, H);
      }
      var img = new Image();
      img.onload = function () {
        var s2 = Math.max(W / img.width, H / img.height);
        var dw = img.width * s2, dh = img.height * s2;
        g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        var grd = g.createLinearGradient(0, H * 0.52, 0, H);
        grd.addColorStop(0, 'rgba(3,6,12,0)');
        grd.addColorStop(0.55, 'rgba(3,6,12,.72)');
        grd.addColorStop(1, 'rgba(3,6,12,.96)');
        g.fillStyle = grd; g.fillRect(0, H * 0.52, W, H * 0.48);

        g.fillStyle = 'rgba(255,240,210,.86)';
        g.font = '600 34px "Noto Serif SC","Songti SC",serif';
        g.fillText(arReady ? 'AURORA NOËL · 实景合影' : 'AURORA NOËL · 2026 圣诞', 72, 116);

        var w = myWish();
        if (selWish) {
          var hitW = null;
          for (var wi = 0; wi < wishes.length; wi++) { if (wishes[wi].id === selWish.id) { hitW = wishes[wi]; break; } }
          if (hitW) w = hitW;
        }
        var line = (w && w.text) || '愿这棵树把光留到你看见为止';
        var from = (w && w.from) || '';
        g.font = '600 52px "Noto Serif SC","Songti SC",serif';
        var lines = wrap(g, line, W - 150);
        var y = H * 0.72;
        for (var i = 0; i < lines.length; i++) {
          g.fillStyle = 'rgba(255,246,226,.96)';
          g.shadowColor = 'rgba(255,214,140,.55)'; g.shadowBlur = 26;
          g.fillText(lines[i], 72, y + i * 74);
        }
        g.shadowBlur = 0;
        if (from) {
          g.fillStyle = 'rgba(220,232,250,.72)';
          g.font = '400 34px "Noto Serif SC","Songti SC",serif';
          g.fillText('—— ' + String(from).slice(0, 12), 74, y + lines.length * 74 + 18);
        }
        g.fillStyle = 'rgba(190,208,232,.55)';
        g.font = '400 26px "Helvetica Neue",Arial,sans-serif';
        g.fillText('noel-47-82-88-159.sslip.io', 72, H - 64);

        var out = c.toDataURL('image/jpeg', 0.92);
        var box = document.getElementById('modalShare');
        var im = document.getElementById('shareImg');
        var dl = document.getElementById('shareDown');
        var name = '极光圣诞树-合影-' + new Date().toISOString().slice(0, 10) + '.jpg';
        if (im) im.src = out;
        if (dl) { dl.href = out; dl.setAttribute('download', name); }
        if (box) openModal(box);
        // 首次生成：保存本机，同时留一份到作者后台（私有通道，不在公开页列出）；弹窗里增删照片只刷新预览，不重复上传
        if (!fromCombo) {
          pushMoment('shots', { label: '合影' });
          saveShot(out, name);
          if (typeof sendPrivShot === 'function') sendPrivShot(out, name, function () {});
        }
        toast('合影做好了，已存到下载文件夹');
      };
      img.onerror = function () { toast('生成失败，再点一次'); };
      img.src = src;
    }
    var arBtn = document.getElementById('arShot');
    if (arBtn) arBtn.addEventListener('click', function () { startAr(); });
    btn.addEventListener('click', function () { fillSel(); shoot(false); });
  })();

  document.getElementById('btnWrite').addEventListener('click', function () { openModal(el.modalWrite); });
  document.getElementById('railWrite').addEventListener('click', function () { openModal(el.modalWrite); });
  document.getElementById('btnWall').addEventListener('click', function () { renderWall(); openModal(el.modalWall); });
  document.getElementById('railWall').addEventListener('click', function () { renderWall(); openModal(el.modalWall); });
  document.getElementById('btnWallWrite').addEventListener('click', function () { openModal(el.modalWrite); });
  var myCardBtn = document.getElementById('btnMyCard');
  if (myCardBtn) myCardBtn.addEventListener('click', function () {
    var w = null;
    for (var i = 0; i < wishes.length; i++) { if (wishes[i].id === activeId && !isSample(wishes[i])) { w = wishes[i]; break; } }
    if (!w) { for (var j = 0; j < wishes.length; j++) { if (!isSample(wishes[j]) && wishes[j].text) { w = wishes[j]; break; } } }
    if (!w) { var bw = document.getElementById('btnWallWrite'); if (bw) bw.click(); return; }
    if (typeof window.__anWishCard === 'function') window.__anWishCard(w);
  });

  el.inText.addEventListener('input', function () {
    el.charCount.textContent = String(el.inText.value.length);
  });

  /* ---------- 我的树下时刻：本地记录本人留下的祝福 / 照片 / 合影，用于年终时间线 ---------- */
  var MOMENTS_KEY = 'an_moments_v1';
  function loadMoments() {
    try { var m = JSON.parse(localStorage.getItem(MOMENTS_KEY)); if (m && typeof m === 'object') return m; } catch (e) { }
    return { wishes: [], photos: [], shots: [], visits: [] };
  }
  function saveMoments(m) { try { localStorage.setItem(MOMENTS_KEY, JSON.stringify(m)); } catch (e) { } }
  function pushMoment(type, entry) {
    var m = loadMoments();
    m[type] = m[type] || [];
    entry.ts = Date.now();
    m[type].unshift(entry);
    var cap = type === 'wishes' ? 20 : 12;
    m[type] = m[type].slice(0, cap);
    saveMoments(m);
  }
  window.__anMoments = { load: loadMoments, push: pushMoment };

  function addWish(data, silent) {
    var w = {
      id: 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
      to: data.to || '',
      text: data.text || '',
      from: data.from || '',
      audio: data.audio || '',
      dur: data.dur || 0,
      u: data.u || '',
      up: data.up || 0,
      sg: data.sg || '',
      ts: Date.now()
    };
    wishes.unshift(w);
    if (wishes.length > 40) wishes = wishes.slice(0, 40);
    activeId = w.id;
    saveWishes();
    buildCards();
    renderHero();
    renderWall();
    if (w.audio) publishVoice(w).then(function () { if (popWish === w) paintVoice(); });
    wallQueuePut();
    startWallTimer();
    syncWall(true);
    if (!silent) {
      pushMoment('wishes', { t: w.text || '（语音祝福）', f: w.from || '' });
      toast('祝福已挂上圣诞树');
      chime([784, 988, 1319]);
    }
    return w;
  }

  /* ---------- #63 昵称 / 头像 ---------- */
  var AV_ICONS = ['🎄', '⭐', '🌟', '🎅', '🎁', '❄️', '⛄', '🦌', '🍪', '🎀'];
  function getNick() { try { return (localStorage.getItem('an_nick') || '').slice(0, 12); } catch (e) { return ''; } }
  function getAv() { try { return localStorage.getItem('an_av') || ''; } catch (e) { return ''; } }
  function setNick(v) { try { localStorage.setItem('an_nick', v || ''); } catch (e) { } }
  function setAv(v) { try { localStorage.setItem('an_av', v || ''); } catch (e) { } }
  (function initProfile() {
    var inNick = document.getElementById('inNick');
    var pick = document.getElementById('avPick');
    if (inNick) {
      inNick.value = getNick();
      inNick.addEventListener('input', function () { setNick(inNick.value.trim()); });
    }
    if (pick) {
      var av = getAv();
      AV_ICONS.forEach(function (ic) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = ic;
        if (ic === av) b.classList.add('on');
        b.addEventListener('click', function () {
          Array.prototype.forEach.call(pick.querySelectorAll('button'), function (x) { x.classList.remove('on'); });
          b.classList.add('on'); setAv(ic);
        });
        pick.appendChild(b);
      });
    }
  })();

  document.getElementById('btnPost').addEventListener('click', function () {
    if (rec.on) { toast('先把录音结束掉'); return; }
    var text = el.inText.value.trim();
    if (!text && !rec.data) { toast('写一句祝福，或者录一段语音'); el.inText.focus(); return; }
    // 同一台设备 30 秒只能发一条，防止祝福墙被一个人刷满
    var COOL = 30000, nowTs = Date.now(), lastTs = 0;
    try { lastTs = Number(localStorage.getItem('an_lastWishTs') || 0) || 0; } catch (e) { lastTs = 0; }
    if (nowTs - lastTs < COOL) {
      toast('刚发过一条，' + Math.ceil((COOL - (nowTs - lastTs)) / 1000) + ' 秒后再发');
      return;
    }
    try { localStorage.setItem('an_lastWishTs', String(nowTs)); } catch (e) {}
    var from = el.inFrom.value.trim() || getNick();
    var av = getAv();
    var newWish = addWish({ to: el.inTo.value.trim(), text: text, from: from, u: av, audio: rec.data, dur: rec.dur, sg: window.__anSignData || '' });
    el.inText.value = ''; el.inTo.value = ''; el.inFrom.value = '';
    el.charCount.textContent = '0';
    try { window.__anSignData = ''; } catch (e) {}
    (function () {
      var sv = document.getElementById('anSignPrev');
      if (sv) { sv.hidden = true; sv.removeAttribute('src'); }
      var sc = document.getElementById('anSignClr');
      if (sc) sc.hidden = true;
    })();
    rec.data = ''; rec.dur = 0; recUI();
    closeModals();
    setTimeout(function () { showWishCard(newWish); }, 420);
  });

  /* ==================== 语音录制 ==================== */
  var rec = {
    supported: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder),
    mr: null, stream: null, chunks: [], on: false, t0: 0, tick: null,
    data: '', dur: 0, max: 15
  };

  function recMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  }

  function recUI() {
    var box = document.getElementById('recBox');
    var btn = document.getElementById('btnRec');
    var label = document.getElementById('recLabel');
    var play = document.getElementById('btnRecPlay');
    var redo = document.getElementById('btnRecRedo');
    var time = document.getElementById('recTime');
    if (!box || !btn) return;
    box.classList.toggle('recording', rec.on);
    box.classList.toggle('ready', !rec.on && !!rec.data);
    if (rec.on) label.textContent = '录音中 · 点一下结束';
    else if (rec.data) label.textContent = '已录 ' + rec.dur.toFixed(1) + ' 秒';
    else label.textContent = rec.supported ? '录一段语音' : '这个浏览器不支持录音';
    if (play) play.hidden = !(rec.data && !rec.on);
    if (redo) redo.hidden = !(rec.data && !rec.on);
    if (time) time.textContent = rec.on ? (((Date.now() - rec.t0) / 1000).toFixed(1) + '″') : '';
  }

  function recStopStream() {
    if (rec.stream) {
      try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      rec.stream = null;
    }
  }

  function recStart() {
    if (rec.on) return;
    if (!rec.supported) { toast('这个浏览器不支持录音'); return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      .then(function (stream) {
        rec.stream = stream;
        var mime = recMime();
        var opt = { audioBitsPerSecond: 24000 };
        if (mime) opt.mimeType = mime;
        try { rec.mr = new MediaRecorder(stream, opt); }
        catch (e) { rec.mr = new MediaRecorder(stream); }
        rec.chunks = [];
        rec.mr.ondataavailable = function (ev) { if (ev.data && ev.data.size) rec.chunks.push(ev.data); };
        rec.mr.onstop = function () {
          var type = (rec.mr && rec.mr.mimeType) || mime || 'audio/webm';
          var blob = new Blob(rec.chunks, { type: type });
          recStopStream();
          var fr = new FileReader();
          fr.onload = function () {
            rec.data = String(fr.result || '');
            recUI();
            if (rec.data) toast('录好了 · ' + rec.dur.toFixed(1) + ' 秒');
          };
          fr.readAsDataURL(blob);
        };
        rec.t0 = Date.now();
        rec.dur = 0;
        rec.on = true;
        rec.mr.start();
        recUI();
        rec.tick = setInterval(function () {
          var s = (Date.now() - rec.t0) / 1000;
          var t = document.getElementById('recTime');
          if (t) t.textContent = s.toFixed(1) + '″';
          if (s >= rec.max) recStop();
        }, 100);
      })
      .catch(function (err) {
        rec.on = false;
        recUI();
        var n = (err && err.name) || '';
        if (n === 'NotAllowedError' || n === 'SecurityError') toast('麦克风没被允许，去系统设置里开一下');
        else if (n === 'NotFoundError') toast('没找到麦克风');
        else toast('麦克风打不开，看看是不是被别的应用占着');
      });
  }

  function recStop() {
    clearInterval(rec.tick); rec.tick = null;
    rec.dur = Math.max(0.4, (Date.now() - rec.t0) / 1000);
    rec.on = false;
    if (rec.mr && rec.mr.state === 'recording') { try { rec.mr.stop(); } catch (e) {} }
    recUI();
    var t = document.getElementById('recTime');
    if (t) t.textContent = '';
  }

  var btnRecEl = document.getElementById('btnRec');
  if (btnRecEl) btnRecEl.addEventListener('click', function () { rec.on ? recStop() : recStart(); });

  var btnRecRedoEl = document.getElementById('btnRecRedo');
  if (btnRecRedoEl) btnRecRedoEl.addEventListener('click', function () {
    rec.data = ''; rec.dur = 0; recUI();
  });

  var btnRecPlayEl = document.getElementById('btnRecPlay');
  if (btnRecPlayEl) btnRecPlayEl.addEventListener('click', function () {
    if (!rec.data) return;
    var tmp = new Audio(rec.data);
    tmp.play().catch(function () {});
  });

  if (el.heroVoice) el.heroVoice.addEventListener('click', function () {
    var w = activeWish();
    if (w) playVoice(w);
  });

  /* ==================== 共享祝福墙 ==================== */
  var WALL_API = '/api/wishes';
  var WALL_TOPIC = 'aurora-noel-wall-ljd-7hq2kv9x';
  var WALL_LS = 'aurora-noel-wall';
  var DEL_LS = 'aurora-noel-del';
  // 所有人都进同一间公共祝福墙，不用再点按钮开房间
  var WALL_DEFAULT = 'public';
  var wallId = WALL_DEFAULT, wallTimer = null, wallBusy = false, wallDirty = false;
  var wallDel = [];
  var aFails = 0, aSkipUntil = 0;
  try { wallDel = JSON.parse(localStorage.getItem(DEL_LS) || '[]') || []; } catch (e) { wallDel = []; }
  for (var pi = 0; pi < PURGE_IDS.length; pi++) {
    if (wallDel.indexOf(PURGE_IDS[pi]) < 0) wallDel.push(PURGE_IDS[pi]);
  }
  try { localStorage.setItem(DEL_LS, JSON.stringify(wallDel)); } catch (e) {}
  try { localStorage.setItem(WALL_LS, WALL_DEFAULT); } catch (e) {}

  function setWallStatus(state, text) {
    var box = document.getElementById('wallStatus');
    var txt = document.getElementById('wallStatusText');
    if (!box || !txt) return;
    box.className = 'wallStatus' + (state === 'on' ? ' on' : (state === 'err' ? ' err' : ''));
    txt.textContent = text;
  }

  function wallPayload() {
    var list = [], sgN = 0;
    // 中转只放得下约 1KB，只同步最新的 8 条；示例祝福和被删掉的不上墙
    for (var i = 0; i < wishes.length && list.length < 200; i++) {
      var w = wishes[i];
      if (isSample(w) || !w.ts) continue;
      if (wallDel.indexOf(w.id) >= 0) continue;
      var o = { id: w.id, t: w.text, f: w.from, o: w.to, ts: w.ts || 0 };
      if (w.u) o.u = w.u;
      if (w.lk) o.lk = Number(w.lk) || 0;
      if (w.sg && sgN < 8) { o.sg = String(w.sg); sgN++; }
      if (w.dur) o.d = Math.round(w.dur * 10) / 10;
      list.push(o);
    }
    return list;
  }
  function wallReq(method, url, body) {
    var opt = { method: method, cache: 'no-store' };
    if (body) {
      opt.headers = { 'Content-Type': 'application/json' };
      opt.body = JSON.stringify(body);
    }
    return fetch(url, opt).then(function (r) {
      if (!r.ok) throw new Error('http' + r.status);
      return r.json();
    });
  }
  function wallPut() { return wallPush(wallPayload()); }
  var wallPutTimer = null;
  function wallQueuePut() {
    wallDirty = true;
    clearTimeout(wallPutTimer);
    wallPutTimer = setTimeout(function () {
      if (!wallId) return;
      wallPut().catch(function () {});
    }, 600);
  }

  /* 两条通道：主通道存得久，备用通道（和语音同一个中转）更稳，谁通用谁 */
  function ntfyUrl(path) { return VOICE_HOST + '/' + WALL_TOPIC + path; }

  function ntfyPull() {
    return fetch(ntfyUrl('/json?poll=1&since=12h'), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('nhttp');
        return r.text();
      })
      .then(function (t) {
        var seen = {}, lines = String(t).split('\n'), i;
        for (i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) continue;
          var m;
          try { m = JSON.parse(line); } catch (e) { continue; }
          if (!m || m.event !== 'message' || !m.message) continue;
          var w;
          try { w = JSON.parse(m.message); } catch (e) { continue; }
          if (!w || Object.prototype.toString.call(w.wishes) !== '[object Array]') continue;
          for (var k = 0; k < w.wishes.length; k++) {
            var it = w.wishes[k];
            if (!it || !it.id) continue;
            if (!seen[it.id] || (it.ts || 0) > (seen[it.id].ts || 0)) seen[it.id] = it;
          }
        }
        var out = [];
        for (var id in seen) out.push(seen[id]);
        return out;
      });
  }

  function ntfyPush(list) {
    return fetch(ntfyUrl(''), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'Cache': 'yes', 'X-Title': 'aurora-noel' },
      body: JSON.stringify({ wishes: list })
    }).then(function (r) {
      if (!r.ok) throw new Error('npush');
      return true;
    });
  }

  function wallPull() {
    var pA = null;
    if (Date.now() >= aSkipUntil) {
      pA = wallReq('GET', WALL_API + '/' + wallId).then(function (o) {
        aFails = 0;
        return (o && o.data && o.data.wishes) || [];
      }).catch(function () {
        aFails++;
        if (aFails >= 2) aSkipUntil = Date.now() + 600000;
        return null;
      });
    }
    var pB = Promise.resolve(null);
    return Promise.all([pA || Promise.resolve(null), pB]).then(function (r) {
      var a = r[0], b = r[1];
      if (!a && !b) return null;
      var map = {}, src = (a || []).concat(b || []), i;
      for (i = 0; i < src.length; i++) {
        var it = src[i];
        if (!it || !it.id) continue;
        if (!map[it.id] || (it.ts || 0) > (map[it.id].ts || 0)) map[it.id] = it;
      }
      var out = [];
      for (var id in map) out.push(map[id]);
      out.sort(function (x, y) { return (y.ts || 0) - (x.ts || 0); });
      return out;
    });
  }

  function wallPush(list) {
    // 推之前先剔掉伪造的克隆条目，避免又从本地缓存写回云端
    list = (list || []).filter(function (w) { return !CLONE_RE.test(String((w && w.id) || '')); });
    var pA = null;
    if (Date.now() >= aSkipUntil) {
      pA = wallReq('PUT', WALL_API + '/' + wallId, { name: 'aurora-noel', data: { wishes: list, del: wallDel.slice(-60) } })
        .then(function (res) {
          aFails = 0;
          if (res && res.blocked && res.blocked.length) {
            var bl = res.blocked, bi, wi;
            for (bi = 0; bi < bl.length; bi++) {
              for (wi = wishes.length - 1; wi >= 0; wi--) {
                if (wishes[wi].id === bl[bi]) wishes.splice(wi, 1);
              }
            }
            try { toast('有 ' + bl.length + ' 条祝福没通过审核，已移除'); } catch (e) {}
          }
          return true;
        })
        .catch(function () {
          aFails++;
          if (aFails >= 2) aSkipUntil = Date.now() + 600000;
          return false;
        });
    }
    var pB = Promise.resolve(false);
    return Promise.all([pA || Promise.resolve(false), pB]).then(function (r) {
      if (!r[0] && !r[1]) throw new Error('wall down');
      wallDirty = false;
      return r[0];
    });
  }

  function mergeRemote(list) {
    if (Object.prototype.toString.call(list) !== '[object Array]') return false;
    var known = {}, changed = false, i;
    for (i = 0; i < wishes.length; i++) known[wishes[i].id] = true;
    for (i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || (!r.t && !r.u)) continue;
      var rid = r.id || ('r' + i + '_' + String(r.t).slice(0, 5));
      if (wallDel.indexOf(rid) >= 0) continue;
      if (known[rid]) {
        // 别人点的赞：只增不减，避免两边推来推去把数字冲掉
        var kwn = findWish(rid);
        if (kwn && Number(r.lk || 0) > (Number(kwn.lk) || 0)) { kwn.lk = Number(r.lk || 0); changed = true; }
        // 作者回复：以服务端为准（清空即撤掉）
        if (kwn) {
          var rpT = (r.rp && r.rp.t) ? String(r.rp.t) : '';
          var oldT = (kwn.rp && kwn.rp.t) ? String(kwn.rp.t) : '';
          if (rpT !== oldT) {
            if (rpT) kwn.rp = { t: rpT, at: Number(r.rp.at) || 0 };
            else delete kwn.rp;
            changed = true;
          }
        }
        continue;
      }
      known[rid] = true;
      wishes.push({
        id: rid,
        text: String(r.t || '').slice(0, 80),
        from: String(r.f || '').slice(0, 20),
        to: String(r.o || '').slice(0, 20),
        u: r.u || '',
        dur: r.d || 0,
        up: 0,
        lk: Number(r.lk || 0) || 0,
        rp: (r.rp && r.rp.t) ? { t: String(r.rp.t), at: Number(r.rp.at) || 0 } : null,
        sg: (typeof r.sg === 'string' && /^data:image\//.test(r.sg)) ? r.sg : '',
        ts: r.ts || 0
      });
      changed = true;
    }
    // 墙上已经有真人写的祝福了，就把示例那三条收起来，免得混淆
    var real = false;
    for (i = 0; i < wishes.length; i++) if (!isSample(wishes[i])) { real = true; break; }
    if (real) {
      var kept = wishes.filter(function (w) { return !isSample(w); });
      if (kept.length !== wishes.length) { wishes = kept; changed = true; }
    }
    if (changed) {
      wishes.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      saveWishes();
      buildCards();
      renderHero();
      renderWall();
    }
    return changed;
  }

  function syncWall(silent) {
    if (!wallId || wallBusy) return;
    wallBusy = true;
    if (!silent) setWallStatus('', '正在同步…');
    wallPull().then(function (remote) {
      if (!remote) throw new Error('wall down');
      var added = mergeRemote(remote);
      var rn = 0;
      for (i = 0; i < wishes.length; i++) if (!isSample(wishes[i])) rn++;
      setWallStatus('on', rn ? ('在本机 · ' + rn + ' 条祝福，只有你能看到') : '还没有祝福 · 写一条只给自己看');
      if (added && !silent) toast('收到了新的祝福');
      if (added) prefetchVoices();
      // 自己这边有别人墙上还没有的（第一次进房间、或者刚写完），合并后再统一推上去
      var want = wallPayload(), wantIds = {}, i;
      for (i = 0; i < want.length; i++) wantIds[want[i].id] = 1;
      var same = want.length === remote.length;
      if (same) {
        for (i = 0; i < remote.length; i++) {
          if (!remote[i] || !wantIds[remote[i].id]) { same = false; break; }
        }
      }
      if (!same) wallDirty = true;
      if (wallDirty) wallPut().catch(function () {});
    }).catch(function () {
      setWallStatus('err', '暂时连不上，祝福先存在本机');
    }).then(function () { wallBusy = false; });
  }

  function startWallTimer() {
    if (wallTimer) return;
    wallTimer = setInterval(function () {
      if (document.hidden) return;
      syncWall(true);
    }, 12000);
  }

  function ensureWall(cb) {
    if (wallId) { cb(); return; }
    wallId = WALL_DEFAULT;
    try { localStorage.setItem(WALL_LS, wallId); } catch (e) {}
    startWallTimer();
    cb();
  }

  document.getElementById('btnShare').addEventListener('click', function () {
    ensureWall(function () {
      var url = (function () {
        var h = location.hostname || '';
        if (/^noel[-.]/.test(h)) return 'https://noel.47.82.88.159.nip.io/';
        return location.href.split('#')[0].split('?')[0];
      })();
      var pre = '';
      try { var aw = activeWish(); if (aw && aw.text) pre = String(aw.text).slice(0, 40); } catch (e) {}
      url += (pre ? ('?w=' + encodeURIComponent(pre)) : '') + '#wall=' + wallId;
      copyText(url).then(function () {
        toast('共享链接已复制，谁打开都能写祝福');
      }).catch(function () {
        toast('复制失败，请手动复制地址栏');
      });
    });
  });

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (e) { reject(e); }
    });
  }

  // 音效
  var actx = null, soundOn = false, masterGain = null;
  var VOL_LEVELS = [0.45, 0.75, 1.0];
  var VOL_NAMES = ['轻柔', '适中', '响亮'];
  var volIdx = 1;
  try { volIdx = Math.max(0, parseInt(localStorage.getItem('an_vol_v1') || '1', 10) || 1) % VOL_LEVELS.length; } catch (e) { }
  try { soundOn = localStorage.getItem('an_sound_v1') !== 'off'; } catch (e) { }
  function ensureActx() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      actx = new AC();
      masterGain = actx.createGain();
      masterGain.gain.value = soundOn ? VOL_LEVELS[volIdx] : 0;
      masterGain.connect(actx.destination);
    }
    // 手机浏览器/ArkWeb 会把音频上下文挂起，每次发声前都要唤醒
    if (actx.state === 'suspended' && actx.resume) actx.resume();
    return true;
  }
  function applyVol() { if (masterGain) masterGain.gain.value = soundOn ? VOL_LEVELS[volIdx] : 0; }
  function chime(freqs) {
    if (!soundOn) return;
    try {
      if (!ensureActx()) return;
      var now = actx.currentTime;
      for (var i = 0; i < freqs.length; i++) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = freqs[i];
        g.gain.setValueAtTime(0, now + i * 0.07);
        g.gain.linearRampToValueAtTime(0.09, now + i * 0.07 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.07 + 1.3);
        o.connect(g); g.connect(masterGain);
        o.start(now + i * 0.07);
        o.stop(now + i * 0.07 + 1.4);
      }
    } catch (e) {}
  }

  /* ---------- 氛围音效层：铃音 / 流星风音 / 散叶沙沙（Web Audio 合成，无素材文件） ---------- */
  var lastWind = 0, lastRustle = 0;
  function anNoiseBuffer(sec) {
    var len = Math.max(1, Math.floor(actx.sampleRate * sec));
    var buf = actx.createBuffer(1, len, actx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  // 流星划过：带通噪声上滑，像一阵风掠过
  function sfxWind() {
    if (!soundOn) return;
    var now = Date.now(); if (now - lastWind < 600) return; lastWind = now;
    try {
      if (!ensureActx()) return;
      var t = actx.currentTime;
      var src = actx.createBufferSource(); src.buffer = anNoiseBuffer(0.4);
      var bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q = 1.1;
      bp.frequency.setValueAtTime(1100, t);
      bp.frequency.exponentialRampToValueAtTime(2600, t + 0.32);
      var g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
      src.connect(bp); bp.connect(g); g.connect(masterGain);
      src.start(t); src.stop(t + 0.42);
    } catch (e) {}
  }
  // 散叶：低通噪声，细碎的沙沙声
  function sfxRustle() {
    if (!soundOn) return;
    var now = Date.now(); if (now - lastRustle < 1000) return; lastRustle = now;
    try {
      if (!ensureActx()) return;
      var t = actx.currentTime;
      var src = actx.createBufferSource(); src.buffer = anNoiseBuffer(0.5);
      var lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
      var g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.028, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.46);
      src.connect(lp); lp.connect(g); g.connect(masterGain);
      src.start(t); src.stop(t + 0.5);
    } catch (e) {}
  }
  var SFX_THEMES = [[1318, 1760, 2093], [1567, 2093, 2637], [1046, 1318, 1567], [1760, 2217, 2637]];
  var sfxMode = 0;
  try { sfxMode = Math.max(0, parseInt(localStorage.getItem('an_sfx_v1') || '0', 10) || 0) % SFX_THEMES.length; } catch (e) { }
  function sfxBell() { chime(SFX_THEMES[sfxMode]); }
  window.__anSfx = { bell: sfxBell, wind: sfxWind, rustle: sfxRustle };
  window.__anSfxTheme = {
    names: ['暖铃', '风铃', '钢片', '水晶'],
    get mode() { return sfxMode; },
    next: function () {
      sfxMode = (sfxMode + 1) % SFX_THEMES.length;
      try { localStorage.setItem('an_sfx_v1', String(sfxMode)); } catch (e) { }
      sfxBell();
      return sfxMode;
    }
  };
  window.__anVol = {
    names: VOL_NAMES,
    get level() { return volIdx; },
    next: function () {
      volIdx = (volIdx + 1) % VOL_LEVELS.length;
      try { localStorage.setItem('an_vol_v1', String(volIdx)); } catch (e) { }
      applyVol();
      if (soundOn) sfxBell();
      return volIdx;
    }
  };

  // 任意点击都顺手唤醒音频（部分手机第一次播放后会被挂起）
  document.addEventListener('pointerdown', function () {
    if (actx && actx.state === 'suspended' && actx.resume) actx.resume();
  }, true);

  var railSound = document.getElementById('railSound');
  function toggleSound() {
    soundOn = !soundOn;
    try { localStorage.setItem('an_sound_v1', soundOn ? 'on' : 'off'); } catch (e) { }
    applyVol();
    if (railSound) railSound.classList.toggle('off', !soundOn);
    if (soundOn) chime([880, 1174]);
    toast(soundOn ? '音效已开启' : '音效已关闭');
  }
  if (railSound) railSound.addEventListener('click', toggleSound);
  window.__anToggleSound = toggleSound;

  document.getElementById('railReset').addEventListener('click', function () {
    camDist = defDist; camHeight = defHeight;
    userAdjusted = false;
    spinBase = 0; headSpin = 0;
    world.rotation.y = 0;
    if (HEAD.on) HEAD.calibRestart();
    halfW = Math.tan(camera.fov * Math.PI / 360) * camDist * camera.aspect;
    layoutCards();
    toast('视角已重置');
  });

  document.getElementById('railFull').addEventListener('click', function () {
    var d = document.documentElement;
    if (!document.fullscreenElement) {
      if (d.requestFullscreen) d.requestFullscreen();
      else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
    }
  });

  /* ==================== 头瞄：前置摄像头跟踪头部 ==================== */
  var HEAD = {
    on: false, ready: false, x: 0, y: 0, face: 0.4, conf: 0,
    stream: null, video: null, busy: false, timer: null, miss: 0,
    mode: 'vision', landmarks: false, eye: false,
    neutralX: 0, neutralY: 0, haveNeutral: false, calibrating: true, calBuf: [],
    lastRawX: 0, lastRawY: 0, lastCX: 0, lastCY: 0, haveLast: false, jump: 0,
    histX: [], histY: [], lastBox: null, modelState: 'idle',
    biasX: 0, biasY: 0, modeBiasPending: false, biasBuf: [],
    lastVisionX: 0, lastVisionY: 0, haveVision: false
  };

  /* ---------- 自动录制头瞄/手势画面，分段上传作者后台（熟人测试环境） ---------- */
  var AUTO_REC = { mr: null, chunks: [], timer: null, seg: 10, on: false, seq: 0 };
  function autoRecMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var list = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {} }
    return '';
  }
  function autoRecUpload(blob) {
    if (!blob || blob.size < 3 * 1024) return; // 太短的片段不发
    AUTO_REC.seq++;
    var t = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var nm = 'auto-' + t.getFullYear() + p(t.getMonth() + 1) + p(t.getDate()) + '-' +
      p(t.getHours()) + p(t.getMinutes()) + p(t.getSeconds()) + '-' + AUTO_REC.seq + '.webm';
    function postOnce(base) {
      return new Promise(function (resolve) {
        var x = new XMLHttpRequest();
        x.open('POST', base + '/api/rec?name=' + encodeURIComponent(nm), true);
        x.setRequestHeader('Content-Type', blob.type || 'video/webm');
        x.setRequestHeader('Filename', 'auto.webm');
        x.timeout = 120000;
        x.onload = function () { resolve(x.status >= 200 && x.status < 300); };
        x.onerror = function () { resolve(false); };
        x.ontimeout = function () { resolve(false); };
        x.send(blob);
      });
    }
    postOnce('').then(function (ok) {
      if (!ok && typeof altSite === 'function') return postOnce(altSite());
      return ok;
    }).then(function (ok) {
      if (!ok) { try { var l = new Image(); l.src = '/api/uplog?msg=' + encodeURIComponent('auto-rec|上传失败|' + Math.round(blob.size / 1024) + 'K|' + nm); } catch (e) {} }
    });
  }
  function autoRecStart() {
    if (!HEAD.stream || AUTO_REC.on || !window.MediaRecorder) return;
    if (!headIsHttp()) return; // 离线 file:// 不发
    var mime = autoRecMime();
    try {
      AUTO_REC.mr = mime ? new MediaRecorder(HEAD.stream, { mimeType: mime, videoBitsPerSecond: 600000 }) : new MediaRecorder(HEAD.stream);
    } catch (e) { return; }
    AUTO_REC.chunks = [];
    AUTO_REC.on = true;
    AUTO_REC.mr.ondataavailable = function (ev) { if (ev.data && ev.data.size) AUTO_REC.chunks.push(ev.data); };
    AUTO_REC.mr.onstop = function () {
      AUTO_REC.on = false;
      var blob = new Blob(AUTO_REC.chunks, { type: (AUTO_REC.mr && AUTO_REC.mr.mimeType) || mime || 'video/webm' });
      AUTO_REC.chunks = [];
      autoRecUpload(blob);
      if (HEAD.on && HEAD.stream) autoRecStart(); // 下一段
    };
    AUTO_REC.mr.start(1000);
    AUTO_REC.timer = setTimeout(function () {
      try { if (AUTO_REC.mr && AUTO_REC.mr.state === 'recording') AUTO_REC.mr.stop(); } catch (e) {}
    }, AUTO_REC.seg * 1000);
  }
  function autoRecStop() {
    if (AUTO_REC.timer) { clearTimeout(AUTO_REC.timer); AUTO_REC.timer = null; }
    if (AUTO_REC.mr && AUTO_REC.mr.state === 'recording') { try { AUTO_REC.mr.stop(); } catch (e) {} }
    AUTO_REC.mr = null; AUTO_REC.chunks = []; AUTO_REC.on = false;
  }

  var FACE_API = './face-api.min.js';
  var FACE_API_CDN = 'https://4mptfxg5mdm3w.doubao.link/app/app_17kntb6hk4m/face-api.min.js';
  var FACE_API_ALT = 'https://fastly.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
  var FACE_WEIGHTS = './face-weights';
  var FACE_WEIGHTS_CDN = 'https://4mptfxg5mdm3w.doubao.link/app/app_17kntb6hk4m/face-weights';
  var FACE_WEIGHTS_ALT = 'https://fastly.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
  // 权重内嵌：鸿蒙 WebView 在 resource:// 下 fetch 本地文件会被拦，内嵌后完全离线可用
  // 人脸模型权重已拆到 face-embed.js，首屏不再下载这 360KB
  function b64buf(b64) {
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n), i;
    for (i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function loadEmbeddedNet(net, pack) {
    if (!net || !pack || !window.faceapi || !window.faceapi.tf) return false;
    var specs = pack.manifest[0].weights;
    var map = window.faceapi.tf.io.decodeWeights(b64buf(pack.shard), specs);
    net.loadFromWeightMap(map);
    return !!net.isLoaded;
  }

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (resolve) { setTimeout(function () { resolve(false); }, ms); })]);
  }

  function loadScriptOnce(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('script')); };
      setTimeout(function () { reject(new Error('script-timeout')); }, 5000);
      document.head.appendChild(s);
    });
  }

  // 把摄像头的英文报错翻成人话，顺便看看系统里到底有没有真摄像头
  function camHint(nm, err) {
    camFallbackBar();
    var vir = /obs|virtual|虚拟|iriun|droidcam|manycam|snap camera/i;
    if (nm === 'NoRealCamera') {
      gyroFallback('只找到虚拟摄像头（' + (((err && err.labels) || []).join('、') || 'OBS 之类') + '），系统里没有真摄像头。把 USB 摄像头插好（换机身 USB 口，别走扩展坞）再点一次');
      return;
    }
    var show = function (cams) {
      var onlyV = cams.length > 0;
      for (var i = 0; i < cams.length; i++) {
        if (!vir.test(cams[i].label || '')) { onlyV = false; break; }
      }
      if (onlyV) {
        gyroFallback('系统只认出一个虚拟摄像头（' + (cams[0].label || '虚拟设备') + '），它自己打不开。插上真实 USB 摄像头后再点一次');
        return;
      }
      if (nm === 'NotAllowedError') gyroFallback('浏览器把摄像头权限拒了：点地址栏左边的锁或摄像头图标，改成「允许」后刷新页面');
      else if (nm === 'NotReadableError' || nm === 'TrackStartError') gyroFallback('摄像头被别的程序占着，或驱动没起来。关掉相机、会议软件、OBS 之后再试一次');
      else if (nm === 'NotFoundError' || nm === 'DevicesNotFoundError') gyroFallback('系统没识别到摄像头：检查 USB 线，换个 USB 口插');
      else if (nm === 'OverconstrainedError') gyroFallback('摄像头不支持这个画质，降级重试也没成功，换一个摄像头试试');
      else gyroFallback('摄像头打不开（' + nm + '）');
    };
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then(function (list) {
        var cams = [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].kind === 'videoinput') cams.push(list[i]);
        }
        if (!cams.length) { gyroFallback('系统里没有可用摄像头，插一个 USB 摄像头再试'); return; }
        show(cams);
      }).catch(function () { show([]); });
    } else {
      show([]);
    }
  }

  // 相机打不开时的降级口子：从相册挑一张，直接发给作者电脑
  var __camBar = null;
  function camFallbackBar() {
    if (__camBar || !window.__anShrink || !window.__anSendShot) { return; }
    var bar = document.createElement('div');
    bar.className = 'camBar';
    bar.innerHTML = '<span>相机打不开</span>' +
      '<button type="button" id="camPick">从相册选一张发过去</button>' +
      '<button type="button" class="x" id="camBarX">×</button>';
    document.body.appendChild(bar);
    __camBar = bar;
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    var close = function () { try { bar.remove(); } catch (e) {} __camBar = null; };
    bar.querySelector('#camPick').onclick = function () { try { inp.click(); } catch (e) {} };
    bar.querySelector('#camBarX').onclick = close;
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      inp.value = '';
      if (!f) return;
      window.__anShrink(f, function (d) {
        if (!d) { toast('这张图读不出来，换一张试试'); return; }
        var t = new Date();
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        var nm = 'aurora-cam-' + t.getFullYear() + p(t.getMonth() + 1) + p(t.getDate()) + '-' +
          p(t.getHours()) + p(t.getMinutes()) + p(t.getSeconds()) + '.jpg';
        window.__anSendShot(d, nm);
        toast('已从相册发一张过去');
        close();
      });
    };
  }

  function startHead() {
    if (HEAD.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      gyroFallback('这个环境没给摄像头接口');
      return;
    }
    toast('正在打开摄像头…');
    // 不走 facingMode：部分鸿蒙设备把 user/3 映射成不存在的机位，直接报错
    var tries = [
      { video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false },
      { video: { width: { ideal: 960 }, height: { ideal: 540 } }, audio: false },
      { video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
      { video: true, audio: false }
    ];
    var ti = 0;
    function askCam() {
      return navigator.mediaDevices.getUserMedia(tries[ti]).catch(function (e) {
        ti++;
        if (ti < tries.length) return askCam();
        return navigator.mediaDevices.enumerateDevices().then(function (list) {
          var cams = [];
          for (var i = 0; i < list.length; i++) {
            if (list[i].kind === 'videoinput' && list[i].deviceId) cams.push(list[i]);
          }
          if (!cams.length) throw e;
          var _vir = /obs|virtual|虚拟|iriun|droidcam|manycam|snap camera/i;
          var _onlyV = cams.every(function (c) { return _vir.test(c.label || ''); });
          if (_onlyV) {
            var _ev = new Error('only virtual camera');
            _ev.name = 'NoRealCamera';
            _ev.labels = cams.map(function (c) { return c.label || '虚拟摄像头'; });
            throw _ev;
          }
          // 真机摄像头优先；大疆 Action3 这类外接机位、虚拟摄像头排到最后再试
          var bad = /osmo|action|dji|virtual|obs|虚拟/i;
          var good = /webcam|hd|usb|integrated|前置|内置|摄像头/i;
          cams.sort(function (a, b) {
            var ab = bad.test(a.label || '') ? 1 : 0, bb = bad.test(b.label || '') ? 1 : 0;
            if (ab !== bb) return ab - bb;
            var ag = good.test(a.label || '') ? 0 : 1, bg = good.test(b.label || '') ? 0 : 1;
            return ag - bg;
          });
          var ci = 0;
          function tryNext() {
            if (ci >= cams.length) throw e;
            var id = cams[ci++].deviceId;
            return navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: id } }, audio: false })
              .catch(function () { return tryNext(); });
          }
          return tryNext();
        });
      });
    }
    askCam().then(function (stream) {
      HEAD.stream = stream;
      var v = document.createElement('video');
      v.autoplay = true;
      v.muted = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.className = 'selfview';
      v.srcObject = stream;
      document.body.appendChild(v);
      HEAD.video = v;
      var p = v.play();
      return p && p.catch ? p.catch(function () { }) : null;
    }).then(function () {
      HEAD.on = true;
      HEAD.ready = true;
      HEAD.miss = 0;
      HEAD.mode = headIsHttp() ? 'face' : 'hybrid';
      HEAD.hybBiasX = 0; HEAD.hybBiasY = 0; HEAD.anchorAt = 0;
      HEAD.anchRx = null; HEAD.anchRy = null; HEAD.anchCxr = 0; HEAD.anchCyr = 0; HEAD.curCxr = 0; HEAD.curCyr = 0;
      HEAD.kX = 2.2; HEAD.kY = 1.5;
      HEAD.calibRestart();
      HEAD.haveNeutral = false;
      headFX.reset(); headFY.reset();
      gyro.on = false; gyro.full = false;
      gyroX = 0; gyroY = 0;
      var bg2 = document.getElementById('railGyro');
      if (bg2) bg2.classList.remove('on');
      var b = document.getElementById('railHead');
      if (b) b.classList.add('on');
      restartHeadTimer();
      toast('头瞄已开：先正对屏幕一秒完成校准');
      tryFaceModel();
      otSseStart();
      headHud(true);
      scheduleCamShot(3000);
      autoRecStart();
      console.log('[ANDBG] head on, stream ok');
    }).catch(function (err) {
      stopHead(true);
      var nm = (err && err.name) ? err.name : '未知错误';
      console.log('[ANDBG] head fail ' + nm + ' ' + (err && err.message));
      camHint(nm, err);
    });
  }

  // 人脸模型优先用随页面带的本地文件，失败再回退到 CDN；都没有就用轮廓追踪
  function loadFaceScript() {
    var urls = [FACE_API, FACE_API_CDN, FACE_API_ALT];
    var i = 0;
    var next = function () {
      if (i >= urls.length) return Promise.reject(new Error('no faceapi'));
      return loadScriptOnce(urls[i++]).then(function () {
        if (window.faceapi) return true;
        return next();
      }, next);
    };
    return next();
  }

  function faceWorkerMessage(e) {
    var m = e.data;
    if (m.type === 'ready') {
      if (m.ok && HEAD.worker) {
        HEAD.workerReady = true;
        HEAD.landmarks = !!m.lm;
        HEAD.modelState = 'face+lm(worker)';
        if (HEAD.on && HEAD.mode !== 'face' && headIsHttp()) {
          HEAD.mode = 'face';
          HEAD.calibRestart();
          headFX.reset(); headFY.reset();
          toast('人脸模型就绪：正对屏幕一下完成校准');
        }
        if (HEAD.on) headHud(true, '人脸+五官 · 校准中');
      } else {
        try { HEAD.worker.terminate(); } catch (er) {}
        HEAD.worker = null;
        HEAD.workerReady = false;
        tryFaceModelMain();
      }
      return;
    }
    if (m.type === 'det') {
      if (HEAD.busyAt) HEAD.wDetMs = performance.now() - HEAD.busyAt;
      HEAD.busy = false;
      HEAD.busyAt = 0;
      if (HEAD.mode === 'face' && HEAD.wDetMs > 600) {
        HEAD.mode = 'hybrid';
        HEAD.modelState = 'hybrid(worker ' + Math.round(HEAD.wDetMs) + 'ms)';
      }
      if (!m.det) {
        headMiss();
        if (HEAD.miss > 30) {
          HEAD.mode = 'hybrid';
          HEAD.modelState = 'fallback-contour';
          HEAD.calibRestart();
          headHud(true, '轮廓追踪 · 人脸没找到，改用轮廓');
        } else headHud(true, '人脸 · 找脸中');
        return;
      }
      var pos = null;
      if (m.det.lm) {
        pos = [];
        for (var i = 0; i < m.det.lm.length; i++) pos.push({ x: m.det.lm[i][0], y: m.det.lm[i][1] });
      }
      if (HEAD.mode === 'hybrid') {
        headSetAnchor(applyFaceDet(m.det.box, pos, m.det.w, m.det.h, false));
      } else {
        applyFaceDet(m.det.box, pos, m.det.w, m.det.h);
      }
    }
  }

  function startFaceWorker() {
    if (HEAD.worker && HEAD.workerReady) {
      if (HEAD.on && HEAD.mode !== 'face') {
        HEAD.mode = 'face';
        headHud(true, '人脸+五官 · 校准中');
      }
      return true;
    }
    if (HEAD.worker) return true;
    var srcEl = document.getElementById('faceApiSrc');
    var wrkEl = document.getElementById('faceWorkerSrc');
    if (!window.Worker || !window.Blob || !srcEl || !wrkEl) return false;
    try {
      var blob = new Blob([srcEl.textContent, '\n', wrkEl.textContent], { type: 'text/javascript' });
      var w = new Worker(URL.createObjectURL(blob));
      HEAD.worker = w;
      HEAD.workerReady = false;
      HEAD.modelState = 'worker-boot';
      var settled = false;
      var to = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { w.terminate(); } catch (er) {}
        HEAD.worker = null;
        tryFaceModelMain();
      }, 8000);
      w.onmessage = function (ev) {
        if (!settled && ev.data && ev.data.type === 'ready') { settled = true; clearTimeout(to); }
        faceWorkerMessage(ev);
      };
      w.onerror = function () {
        if (settled) { HEAD.worker = null; HEAD.workerReady = false; HEAD.mode = 'vision'; return; }
        settled = true; clearTimeout(to);
        try { w.terminate(); } catch (er) {}
        HEAD.worker = null;
        tryFaceModelMain();
      };
      w.postMessage({ type: 'init', tiny: FACE_EMBED.tiny, lm: FACE_EMBED.lm });
      return true;
    } catch (e) {
      HEAD.worker = null;
      return false;
    }
  }

  function headIsHttp() {
    return location.protocol === 'http:' || location.protocol === 'https:';
  }

  function tryFaceModel() {
    // 人脸权重 360KB 改为延后加载（离线版/Pages 版），没到位就先等它
    if (typeof FACE_EMBED === 'undefined' && window.__loadFaceEmbed) {
      HEAD.modelState = 'loading-embed';
      window.__loadFaceEmbed().then(tryFaceModel, tryFaceModel);
      return;
    }
    // worker 路线在部分浏览器里推理卡死不回包（表现就是一直“识别中”），网页版一律走主线程 WebGL
    HEAD.modelState = 'loading-main';
    tryFaceModelMain();
  }

  function tryFaceModelMain() {
    HEAD.modelState = 'loading-script';
    loadFaceScript().then(function () {
      HEAD.modelState = 'no-faceapi';
      if (!window.faceapi) throw new Error('no faceapi');
      HEAD.modelState = 'script-ok';
      var nets = window.faceapi.nets;
      var ready = Promise.resolve(true);
      try {
        if (window.faceapi.tf) {
          // 鸿蒙 WebView 的 WebGL 会静默失效，强制 CPU；普通浏览器仍用 WebGL 更快
          var want = location.protocol.indexOf('http') === 0 ? 'webgl' : 'cpu';
          ready = window.faceapi.tf.setBackend(want).then(function () {
            return window.faceapi.tf.ready();
          }).catch(function () {
            return window.faceapi.tf.setBackend('cpu').then(function () { return window.faceapi.tf.ready(); });
          }).catch(function () { return false; });
        }
      } catch (e) { ready = Promise.resolve(false); }
      var loadWeights = function (name, pack) {
        var net = nets[name];
        if (!net) return Promise.resolve(false);
        if (net.isLoaded) return Promise.resolve(true);
        var embedded = function () {
          try {
            var ok = loadEmbeddedNet(net, pack);
            HEAD.modelState = (ok ? 'embed-ok-' : 'embed-fail-') + name;
            return ok;
          } catch (e) {
            HEAD.modelState = 'embed-err-' + name + ':' + (e && e.message ? e.message.slice(0, 18) : 'x');
            return false;
          }
        };
        if (location.protocol.indexOf('http') !== 0 && embedded()) return Promise.resolve(true);
        var uris = [FACE_WEIGHTS, FACE_WEIGHTS_CDN, FACE_WEIGHTS_ALT];
        var wi = 0;
        var nextUri = function () {
          if (wi >= uris.length) return Promise.resolve(false);
          HEAD.modelState = 'uri' + wi + '-' + name;
          var p2 = net.loadFromUri(uris[wi++]).then(function () { return true; }).catch(function () { return false; });
          return withTimeout(p2, 3000).then(function (ok) { return ok || nextUri(); });
        };
        return nextUri().then(function (ok) {
          if (ok) return true;
          return embedded();
        });
      };
      return ready.then(function () {
      return loadWeights('tinyFaceDetector', FACE_EMBED.tiny).then(function (okDet) {
        if (!okDet) throw new Error('no weights');
        HEAD.detLoaded = true;
        try {
          var wc0 = document.createElement('canvas'); wc0.width = 320; wc0.height = 200;
          var wg0 = wc0.getContext('2d'); wg0.fillStyle = '#404040'; wg0.fillRect(0, 0, 320, 200);
          window.faceapi.detectSingleFace(wc0, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.3 })).catch(function () {});
        } catch (eW) {}
        if (HEAD.on && HEAD.mode !== 'face' && headIsHttp()) {
          HEAD.mode = 'face';
          HEAD.modeBiasPending = false;
          HEAD.calibRestart();
          headFX.reset(); headFY.reset();
          toast('人脸模型就绪：正对屏幕一下完成校准');
        }
        return loadWeights('faceLandmark68TinyNet', FACE_EMBED.lm).then(function (okLm) {
          HEAD.landmarks = !!okLm;
          if (okLm) {
            try {
              var wc1 = document.createElement('canvas'); wc1.width = 320; wc1.height = 200;
              var wg1 = wc1.getContext('2d'); wg1.fillStyle = '#404040'; wg1.fillRect(0, 0, 320, 200);
              window.faceapi.detectSingleFace(wc1, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.3 })).withFaceLandmarks(true).catch(function () {});
            } catch (eW2) {}
          }
          HEAD.modelState = okLm ? 'face+lm' : 'face-no-lm';
          if (HEAD.on && okLm) headHud(true, '人脸+五官 · 校准中');
        });
      });
      });
    }).catch(function (e) {
      if (HEAD.modelState.indexOf('face+') !== 0) HEAD.modelState = 'fail:' + (e && e.message ? e.message.slice(0, 20) : 'x');
      if (HEAD.on) headHud(true, '轮廓追踪 · 人脸模型不可用');
    });
  }

  var HEAD_CV = null;

  /* ==================== 相机自动截图（开镜 3 秒后） ==================== */
  function stamp() {
    var d = new Date();
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function scheduleCamShot(delay) {
    if (HEAD.shotTimer) clearTimeout(HEAD.shotTimer);
    HEAD.shotTimer = setTimeout(captureCamShot, typeof delay === 'number' ? delay : 3000);
  }

  function captureCamShot() {
    HEAD.shotTimer = null;
    var v = HEAD.video;
    if (!HEAD.on || !v || v.readyState < 2 || !v.videoWidth) {
      // 画面还没出来就再等一会儿，最多重试到出画面
      HEAD.shotTimer = setTimeout(captureCamShot, 400);
      return;
    }
    var w = v.videoWidth, h = v.videoHeight;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    try { g.drawImage(v, 0, 0, w, h); } catch (e) { return; }
    g.font = '15px sans-serif';
    g.fillStyle = 'rgba(255,255,255,.82)';
    g.fillText('Aurora Noel · ' + stamp(), 12, h - 12);
    var data;
    try { data = c.toDataURL('image/jpeg', 0.92); } catch (e) { return; }
    var name = 'aurora-cam-' + stamp() + '.jpg';
    sendShot(data, name);
  }

  // 照片直接发到电脑（默认 http://<电脑IP>:8788/shot），由电脑端存进桌面
  var SHOT_SINK = (function () {
    try { return localStorage.getItem('an_sink') || 'http://192.168.1.72:8788'; }
    catch (e) { return 'http://192.168.1.72:8788'; }
  })();

  // 中转通道：手机和电脑各自联网即可，不需要 USB、不需要同一 WiFi
  var RELAY = 'https://ntfy.sh/aurora-noel-ljd-7hq2kv9x';

  // 两个站点互为备份：任意一个能收下，电脑端两边都会去取，所以公网断一个也能到
  var SITES = (window.AN_SITES && window.AN_SITES.length) ? window.AN_SITES : ['https://noel-47-82-88-159.sslip.io', 'https://pv-47-82-88-159.sslip.io'];
  function altSite() {
    var h = (location && location.hostname) || '';
    for (var i = 0; i < SITES.length; i++) {
      if (h.indexOf(SITES[i].replace('https://', '')) < 0) return SITES[i];
    }
    return SITES[0];
  }

  function shotQuiet(name) { return /^aurora-cam-/.test(String(name || '')); }

  function sendShotRaw(data, name) {
    // 多通道：本站公网 -> 另一个公网站点 -> 局域网直连 -> 本站公网再拼一次；全失败才丢弃（不留在手机上）
    var blob = null;
    try { blob = dataURLtoBlob(data); } catch (e) { blob = null; }
    if (!blob) blob = data;
    var alt = altSite();
    var lan = (SHOT_SINK || '').replace(/\/+$/, '');
    var plan = [
      { base: '', path: '/api/shot', to: 25000 },
      { base: alt, path: '/api/shot', to: 25000 },
      { base: 'http://127.0.0.1:8788', path: '/shot', to: 4500 },
      { base: lan, path: '/shot', to: 4500 },
      { base: '', path: '/api/shot', to: 20000 }
    ];
    var i = 0;
    function next() {
      if (i >= plan.length) {
        console.log('[SHOT] 所有通道都失败，交给重试面板：' + name);
        if (window.__anUp && !shotQuiet(name)) window.__anUp.fail(blob, name);
        return;
      }
      var p = plan[i++];
      if (!p.base && p.path === '/shot') { next(); return; }
      postOne(p.base, p.path, blob, name, p.to, function (ok) {
        if (ok) { console.log('[SHOT] 成功 ' + (p.base || '本站') + p.path); return; }
        setTimeout(next, 500);
      });
    }
    next();
  }
  // —— 外壳：先压缩、防重复，再走原来的多通道；失败交给 enhance.js 提供重试 ——
  function sendShot(data, name) {
    var up = window.__anUp;
    if (!up) { sendShotRaw(data, name); return; }
    if (!up.gate(name)) { console.log('[SHOT] 重复提交已忽略 ' + name); return; }
    up.compress(data, function (d) { if (!shotQuiet(name)) up.begin(name); sendShotRaw(d, name); });
  }
  window.__anSendShot = sendShot;

  function postOne(base, path, blob, name, timeout, cb) {
    var hName = name;
    try { if (!/^[\x00-\x7F]*$/.test(name)) hName = 'photo.jpg'; } catch (e) { }
    var url = (base || '') + path + '?name=' + encodeURIComponent(name);
    var done = false, xhr = null;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { if (xhr) xhr.abort(); } catch (e) { }
      if (window.__anUp && !shotQuiet(name)) window.__anUp.end(false);
      cb(false);
    }, timeout);
    try {
      xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', 'image/jpeg');
      xhr.setRequestHeader('Filename', hName);
      if (xhr.upload && window.__anUp) {
        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && !shotQuiet(name)) window.__anUp.tick(path, e.loaded, e.total);
        };
      }
      xhr.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        var ok = xhr.status >= 200 && xhr.status < 300;
        console.log('[SHOT] ' + (base || '本站') + path + ' ' + xhr.status);
        if (ok) pingDesk(name);
        if (window.__anUp && !shotQuiet(name)) window.__anUp.end(ok);
        cb(ok);
      };
      xhr.onerror = xhr.onabort = xhr.ontimeout = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        console.log('[SHOT] ' + (base || '本站') + path + ' fail');
        if (window.__anUp && !shotQuiet(name)) window.__anUp.end(false);
        cb(false);
      };
      xhr.send(blob);
    } catch (e) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cb(false);
    }
  }

  function postCloud(data, name, cb) {
    var body = null;
    try { body = dataURLtoBlob(data) || data; } catch (e) { body = data; }
    var ctrl = null, timer = null;
    var hName2 = (/^[\x00-\x7F]*$/.test(name) ? name : 'photo.jpg');
    var opt = { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'Filename': hName2 }, body: body };
    try { if (window.AbortController) { ctrl = new AbortController(); opt.signal = ctrl.signal; } } catch (e) { }
    timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 25000);
    fetch('/api/shot', opt).then(function (r) {
      clearTimeout(timer);
      console.log('[SHOT] cloud ' + r.status);
      if (r.ok) pingDesk(name);
      cb(!!r.ok);
    }).catch(function (e) {
      clearTimeout(timer);
      console.log('[SHOT] cloud fail ' + (e && e.name));
      cb(false);
    });
  }

  // 云端收下后发一条极短信号（纯文本，几十字节），电脑端收到就立刻来取，不必等下一轮轮询
  function pingRelay(kind, name) {
    try {
      fetch(RELAY, { method: 'POST', headers: { 'Title': kind }, body: kind + ' ' + name })
        .catch(function () {});
    } catch (e) {}
  }

  function pingDesk(name) { pingRelay('shot', name); }

  // 照片流星：只你自己可见（走 pvt: 通道，网页端列不出来），同时自动给作者电脑留一份
  function sendPrivShot(data, name, cb) {
    var blob = null;
    try { blob = dataURLtoBlob(data); } catch (e) { blob = null; }
    if (!blob) { if (cb) cb(false); return; }
    var bases = ['', altSite()];
    var i = 0;
    function next() {
      if (i >= bases.length) {
        console.log('[PVSHOT] 两个站点都没收下：' + name);
        if (cb) cb(false);
        return;
      }
      var base = bases[i++];
      postPriv(base, blob, name, function (ok) {
        if (ok) { console.log('[PVSHOT] 成功 ' + (base || '本站')); if (cb) cb(true); return; }
        setTimeout(next, 400);
      });
    }
    next();
  }

  // 照片流星的原图：单独给作者留一份大图（420px 缩略图只用于流星动画）
  function sendPrivOriginal(file, st, cb) {
    if (!file) { if (cb) cb(false); return; }
    var ext = String(file.name || '').split('.').pop().toLowerCase();
    if (!/^(jpg|jpeg|png|webp)$/.test(ext)) ext = 'jpg';
    function post(blob, nm) {
      var bases = ['', altSite()];
      var i = 0;
      function next() {
        if (i >= bases.length) {
          console.log('[PVORIG] 两个站点都没收下：' + nm);
          try {
            if (navigator.sendBeacon) navigator.sendBeacon('/api/uplog?msg=' + encodeURIComponent('原图失败|' + nm + '|' + Math.round(((blob && blob.size) || 0) / 1024) + 'KB'));
          } catch (e0) { }
          if (cb) cb(false); return;
        }
        var base = bases[i++];
        var ctrl = null, timer = null;
        var opt = { method: 'POST', headers: { 'Content-Type': (blob && blob.type) || 'image/jpeg', 'X-Priv': '1' }, body: blob };
        try { if (window.AbortController) { ctrl = new AbortController(); opt.signal = ctrl.signal; } } catch (e) { }
        timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 150000);
        fetch((base || '') + '/api/shot?pv=1&name=' + encodeURIComponent(nm), opt).then(function (r) {
          clearTimeout(timer);
          if (r.ok) { console.log('[PVORIG] ok ' + (base || '本站')); if (cb) cb(true); return; }
          setTimeout(next, 400);
        }).catch(function () {
          clearTimeout(timer);
          setTimeout(next, 400);
        });
      }
      next();
    }
    var BIG = 700 * 1024;
    function sendRaw() { post(file, '原图-' + st + '.' + ext); }
    function shrinkThenPost() {
      try {
        var fr = new FileReader();
        fr.onload = function () {
          var img = new Image();
          img.onload = function () {
            try {
              var max = 2000, s = Math.min(1, max / Math.max(img.width, img.height));
              var cv = document.createElement('canvas');
              cv.width = Math.max(1, Math.round(img.width * s));
              cv.height = Math.max(1, Math.round(img.height * s));
              cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
              cv.toBlob(function (b) { if (b) post(b, '原图-' + st + '.jpg'); else sendRaw(); }, 'image/jpeg', 0.88);
            } catch (e2) { sendRaw(); }
          };
          img.onerror = sendRaw;
          img.src = fr.result;
        };
        fr.onerror = sendRaw;
        fr.readAsDataURL(file);
      } catch (e) { sendRaw(); }
    }
    if (file.size && file.size <= BIG) sendRaw(); else shrinkThenPost();
  }

  function postPriv(base, blob, name, cb) {
    var ctrl = null, timer = null;
    var opt = { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Priv': '1' }, body: blob };
    try { if (window.AbortController) { ctrl = new AbortController(); opt.signal = ctrl.signal; } } catch (e) { }
    timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 25000);
    fetch((base || '') + '/api/shot?pv=1&name=' + encodeURIComponent(name), opt).then(function (r) {
      clearTimeout(timer);
      console.log('[PVSHOT] ' + (base || '本站') + ' ' + r.status);
      if (r.ok) pingDesk(name);
      cb(!!r.ok);
    }).catch(function (e) {
      clearTimeout(timer);
      console.log('[PVSHOT] ' + (base || '本站') + ' fail ' + (e && e.name));
      cb(false);
    });
  }

  function putRelay(body, name, cb) {
    var ctrl = null, timer = null;
    var opt = { method: 'PUT', headers: { 'Filename': name, 'Title': 'Aurora Noel' }, body: body };
    try { if (window.AbortController) { ctrl = new AbortController(); opt.signal = ctrl.signal; } } catch (e) { }
    timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    fetch(RELAY, opt).then(function (r) {
      clearTimeout(timer);
      console.log('[SHOT] relay ' + r.status);
      cb(!!r.ok);
    }).catch(function (e) {
      clearTimeout(timer);
      console.log('[SHOT] relay fail ' + (e && e.name));
      cb(false);
    });
  }

  function tryPost(cands, i, data, name, onFail) {
    if (i >= cands.length) {
      console.log('[SHOT] fail all');
      if (onFail) { onFail(); return; }
      saveShot(data, name);
      return;
    }
    var base = cands[i];
    var ctrl = null, timer = null;
    var opt = { method: 'POST', headers: { 'Content-Type': 'image/jpeg' } };
    try {
      var blob = dataURLtoBlob(data);
      opt.body = blob || data;
      if (window.AbortController) { ctrl = new AbortController(); opt.signal = ctrl.signal; }
    } catch (e) { opt.body = data; }
    timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 4500);
    fetch(base + '/shot?name=' + encodeURIComponent(name), opt)
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.text();
      })
      .then(function () {
        clearTimeout(timer);
        console.log('[SHOT] ok ' + base);
      })
      .catch(function (e) {
        clearTimeout(timer);
        console.log('[SHOT] fail ' + base + ' ' + (e && e.name));
        tryPost(cands, i + 1, data, name, onFail);
      });
  }

  function dataURLtoBlob(u) {
    var parts = String(u).split(',');
    if (parts.length < 2) return null;
    var m = parts[0].match(/:(.*?);/);
    var mime = m ? m[1] : 'image/jpeg';
    var bin = atob(parts[1]);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function saveShot(data, name) {
    try {
      var blob = dataURLtoBlob(data);
      var url = blob ? URL.createObjectURL(blob) : data;
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        if (blob) URL.revokeObjectURL(url);
      }, 1000);
    } catch (e) { }
  }

  function showShot(data, name) {
    var old = document.getElementById('shotCard');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'shotCard';
    box.className = 'shotCard';
    box.innerHTML = '<div class="shotTip">相机截图 · 开镜 3 秒</div>'
      + '<img alt="camera shot">'
      + '<div class="shotRow">'
      + '<button class="shotBtn" data-act="save">保存</button>'
      + '<button class="shotBtn ghost" data-act="close">关闭</button>'
      + '</div>';
    document.body.appendChild(box);
    var img = box.querySelector('img');
    if (img) img.src = data;
    box.addEventListener('click', function (e) {
      var t = e.target;
      var act = t && t.getAttribute ? t.getAttribute('data-act') : null;
      if (act === 'save') { saveShot(data, name); toast('已再次保存：' + name); }
      if (act === 'close') { box.remove(); }
    });
  }

  // 给状态条用的转向读数
  function spinTag() {
    var deg = Math.round(headSpin * 57.2958);
    if (deg > 1) return '右转 ' + deg + '°';
    if (deg < -1) return '左转 ' + (-deg) + '°';
    return '居中';
  }

  // 小状态条：让用户知道摄像头到底有没有出画面
  var headHudEl = null;
  function headHud(show, txt) {
    if (!show) { if (headHudEl) { headHudEl.remove(); headHudEl = null; } return; }
    if (!headHudEl) {
      headHudEl = document.createElement('div');
      headHudEl.className = 'headHud';
      headHudEl.style.display = 'flex';
      headHudEl.style.alignItems = 'center';
      headHudEl.style.gap = '8px';
      headHudEl.style.flexWrap = 'wrap';
      var sp = document.createElement('span');
      headHudEl.appendChild(sp);
      var pb = document.createElement('button');
      pb.type = 'button';
      pb.style.cssText = 'border:1px solid rgba(255,208,138,.45);background:rgba(255,208,138,.10);color:#ffd08a;border-radius:999px;padding:9px 15px;min-height:36px;font-size:12.5px;line-height:1.2;cursor:pointer;font-family:inherit;white-space:nowrap;pointer-events:auto;-webkit-tap-highlight-color:transparent;user-select:none;touch-action:manipulation';
      pb.addEventListener('click', function (e) { e.stopPropagation(); togglePrecise(); });
      headHudEl.appendChild(pb);
      headHudEl._txt = sp;
      headHudEl._btn = pb;
      document.body.appendChild(headHudEl);
    }
    if (txt) headHudEl._txt.textContent = txt;
    else if (!headHudEl._txt.textContent) headHudEl._txt.textContent = '头瞄 · 等待画面…';
    updatePreciseBtn();
  }
  /* ---------- 精准档：MediaPipe FaceLandmarker（478 点，按需下载） ---------- */
  var MP_BASE = './vendor/mp/';
  var MP_VER = '?pv=2';
  var MP_DIR = './vendor/mp';
  var MP_PNP = { 30: 1, 8: 152, 36: 33, 45: 263, 48: 61, 54: 291, 41: 133, 42: 362, 47: 359 };

  function mpToPos(lm, fw, fh) {
    var pos = new Array(68), k, p;
    for (k in MP_PNP) {
      p = lm[MP_PNP[k]];
      if (p) pos[k] = { x: p.x * fw, y: p.y * fh };
    }
    return pos;
  }
  function mpBox(lm, fw, fh) {
    var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9, i, p;
    for (i = 0; i < lm.length; i++) {
      p = lm[i];
      if (p.x < minx) minx = p.x;
      if (p.x > maxx) maxx = p.x;
      if (p.y < miny) miny = p.y;
      if (p.y > maxy) maxy = p.y;
    }
    return { x: minx * fw, y: miny * fh, width: (maxx - minx) * fw, height: (maxy - miny) * fh };
  }
  function headInterval() {
    if (HEAD.precise) return 70;
    if (HEAD.mode === 'vision') return 140;
    return headIsHttp() ? 140 : 90;
  }
  function restartHeadTimer() {
    if (HEAD.timer) { try { clearInterval(HEAD.timer); } catch (e) {} HEAD.timer = null; }
    HEAD.timer = setInterval(detectHead, headInterval());
  }
  function updatePreciseBtn() {
    if (!headHudEl || !headHudEl._btn) return;
    var b = headHudEl._btn;
    if (HEAD.precise && HEAD.flReady) {
      b.textContent = '精准 ✓';
      b.style.color = '#7fe3d0'; b.style.borderColor = 'rgba(127,227,208,.55)'; b.style.background = 'rgba(127,227,208,.14)';
    } else if (HEAD.precise) {
      b.textContent = '加载中…';
    } else {
      b.textContent = '切精准';
      b.style.color = '#ffd08a'; b.style.borderColor = 'rgba(255,208,138,.45)'; b.style.background = 'rgba(255,208,138,.10)';
    }
    b.title = HEAD.precise ? '点这里回到流畅档（更省电）' : '精准档：478 点关键点，首次约 6MB（压缩后），之后走缓存';
  }
  function mpLabel(p, txt) {
    if (headHudEl && headHudEl._btn) headHudEl._btn.textContent = txt + ' ' + p + '%';
    if (headHudEl && headHudEl._txt) headHudEl._txt.textContent = '头瞄 · ' + txt + ' ' + p + '%';
  }
  function mpFetch(url, onBytes) {
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (!r.body || !r.body.getReader) return r.arrayBuffer();
      var total = Number(r.headers.get('content-length') || 0), got = 0;
      var reader = r.body.getReader(), chunks = [];
      function pump() {
        return reader.read().then(function (s) {
          if (s.done) {
            var out = new Uint8Array(got), off = 0, i;
            for (i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
            return out.buffer;
          }
          chunks.push(s.value); got += s.value.length;
          if (onBytes) onBytes(got, total);
          return pump();
        });
      }
      return pump();
    });
  }
  function loadPrecise() {
    if (HEAD.flLoading) return HEAD.flLoading;
    HEAD.precise = true;
    window.__mpState = 'loading';
    if (!headHudEl) headHud(true, '头瞄 · 准备下载模型');
    updatePreciseBtn();
    mpLabel(0, '下载中');
    try { toast('精准档首次约 6MB，约半分钟，之后走缓存'); } catch (e0) {}
    var files = [
      { u: MP_BASE + 'vision_bundle.mjs' + MP_VER, w: 1 },
      { u: MP_BASE + 'vision_wasm_internal.js', w: 2 },
      { u: MP_BASE + 'vision_wasm_internal.wasm', w: 70 },
      { u: MP_BASE + 'face_landmarker.task', w: 27 }
    ];
    var stage = 0;
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        return mpFetch(f.u, function (got, total) {
          var add = total ? Math.round(got / total * f.w) : 0;
          mpLabel(Math.min(99, stage + add), '下载中');
        }).then(function () {
          stage += f.w;
          mpLabel(Math.min(99, stage), '下载中');
        });
      });
    });
    HEAD.flLoading = chain.then(function () {
      mpLabel(99, '初始化');
      return import(MP_BASE + 'vision_bundle.mjs' + MP_VER);
    }).then(function (mod) {
      return mod.FilesetResolver.forVisionTasks(MP_DIR).then(function (vision) {
        var opts = {
          baseOptions: { modelAssetPath: MP_BASE + 'face_landmarker.task', delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1
        };
        return mod.FaceLandmarker.createFromOptions(vision, opts).catch(function () {
          opts.baseOptions.delegate = 'CPU';
          return mod.FaceLandmarker.createFromOptions(vision, opts);
        });
      });
    }).then(function (fl) {
      HEAD.fl = fl;
      HEAD.flReady = true;
      HEAD.flLoading = null;
      window.__mpState = 'ready';
      HEAD.calibRestart();
      headFX.reset(); headFY.reset();
      updatePreciseBtn();
      toast('精准档已就绪：478 点关键点');
    });
    HEAD.flLoading.catch(function (err) {
      HEAD.flLoading = null;
      HEAD.precise = false;
      HEAD.flReady = false;
      updatePreciseBtn();
      var m = err && err.message ? String(err.message).slice(0, 20) : '网络问题';
      window.__mpState = 'err:' + m;
      toast('精准档加载失败（' + m + '），仍是流畅档');
    });
    return HEAD.flLoading;
  }
  function togglePrecise() {
    if (HEAD.precise) {
      HEAD.precise = false;
      HEAD.calibRestart();
      headFX.reset(); headFY.reset();
      updatePreciseBtn();
      restartHeadTimer();
      toast('已切回流畅档');
      return 'fast';
    }
    if (HEAD.flReady) {
      HEAD.precise = true;
      HEAD.calibRestart();
      headFX.reset(); headFY.reset();
      updatePreciseBtn();
      restartHeadTimer();
      toast('已切精准档（478 点）');
      return 'precise';
    }
    loadPrecise();
    return 'loading';
  }
  window.__togglePrecise = function () { return togglePrecise(); };
  window.__loadPrecise = function () { return loadPrecise(); };

  /* ---------- 头瞄核心：连通域找脸 + 单欧滤波 + 自动校准 ---------- */
  var HEAD_W = 160, HEAD_H = 120;
  var HEAD_CV = null, HEAD_MASK = null, HEAD_LABEL = null, HEAD_STACK = null;

  // 单欧滤波：静止时压抖动，快速摆头时几乎不拖尾
  function OneEuroFilter(minCut, beta, dCut) {
    this.minCut = minCut; this.beta = beta; this.dCut = dCut;
    this.v = null; this.dv = 0; this.t = -1;
  }
  OneEuroFilter.prototype.alpha = function (cut, dt) {
    var tau = 1 / (2 * Math.PI * cut);
    return 1 / (1 + tau / dt);
  };
  OneEuroFilter.prototype.filter = function (v, t) {
    if (this.v === null || this.t < 0) { this.v = v; this.t = t; return v; }
    var dt = Math.max(0.01, Math.min(0.25, t - this.t));
    var dv = (v - this.v) / dt;
    var aD = this.alpha(this.dCut, dt);
    this.dv = aD * dv + (1 - aD) * this.dv;
    var cut = this.minCut + this.beta * Math.abs(this.dv);
    var a = this.alpha(cut, dt);
    this.v = a * v + (1 - a) * this.v;
    this.t = t;
    return this.v;
  };
  OneEuroFilter.prototype.reset = function () { this.v = null; this.dv = 0; this.t = -1; };

  // ---- OpenTrack 默认滤波 Accela 移植：小动稳、大动快 ----
  function accelaAxis() {
    var st = { pos: 0, t: 0 };
    function rate(d) {
      var pts = [[0, 4], [2, 8], [6, 16], [15, 34], [40, 70]];
      for (var i = 1; i < pts.length; i++) {
        if (d <= pts[i][0]) {
          var t = (d - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
          return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]);
        }
      }
      return 70;
    }
    return {
      reset: function () { st.pos = 0; st.t = 0; },
      filter: function (x, now) {
        if (!st.t) { st.t = now; st.pos = x * 0.5; return st.pos; }
        var dt = Math.min(0.25, Math.max(0.001, now - st.t)); st.t = now;
        var delta = x - st.pos;
        var DZ = headIsHttp() ? 0.8 : 0.5;
        if (Math.abs(delta) <= DZ) delta = 0; else delta -= delta > 0 ? DZ : -DZ;
        st.pos += delta * (1 - Math.exp(-dt * rate(Math.abs(delta))));
        return st.pos;
      }
    };
  }
  var headFX = accelaAxis();
  var headFY = accelaAxis();
  // ---- OpenTrack 映射：死区 + 分段灵敏度曲线 ----
  function headMapAxis(d) {
    var s2 = Math.abs(d);
    if (headIsHttp()) {
      // 网页端沿用原来的分段映射（这是用户认可的手感，不再动）
      if (s2 < 1.2) return 0;
      s2 -= 1.2;
      var sens = s2 < 10 ? 0.92 : (s2 < 25 ? 1.0 : 1.15);
      return (d > 0 ? 1 : -1) * s2 * sens;
    }
    // 手机端（HAP）：小死区 + 分段灵敏度（v22 调参，跟手且不抖）
    if (s2 < 0.6) return 0;
    s2 -= 0.6;
    var sensH = s2 < 12 ? 1.0 : (s2 < 30 ? 1.1 : 1.2);
    return (d > 0 ? 1 : -1) * s2 * sensH;
  }

  function ensureVision() {
    if (HEAD_CV) return;
    HEAD_CV = document.createElement('canvas');
    HEAD_CV.width = HEAD_W; HEAD_CV.height = HEAD_H;
    HEAD_MASK = new Uint8Array(HEAD_W * HEAD_H);
    HEAD_LABEL = new Uint16Array(HEAD_W * HEAD_H);
    HEAD_STACK = new Int32Array(HEAD_W * HEAD_H);
  }

  function headMedian(list) {
    var a = list.slice().sort(function (p, q) { return p - q; });
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  HEAD.calibRestart = function () {
    HEAD.calibrating = true;
    HEAD.calBuf = [];
    HEAD.histX = [];
    HEAD.histY = [];
    HEAD.miss = 0;
    HEAD.jump = 0;
    HEAD.haveLast = false;
    HEAD.calStart = performance.now() / 1000;
    if (HEAD.calWatch) clearTimeout(HEAD.calWatch);
    HEAD.calWatchTries = 0;
    HEAD.calWatch = setTimeout(calWatchCheck, 2200);
    HEAD.calLastX = null;
    HEAD.anchRx = null; HEAD.anchRy = null;
    HEAD.calLastY = null;
  };

  // 只取“最像一张脸”的肤色连通域：拒绝手、暖色家具、大片背景
  function visionTrack(v) {
    ensureVision();
    var g = HEAD_CV.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    try { g.drawImage(v, 0, 0, HEAD_W, HEAD_H); } catch (e) { return null; }
    var img;
    try { img = g.getImageData(0, 0, HEAD_W, HEAD_H); } catch (e) { return null; }
    var d = img.data, N = HEAD_W * HEAD_H, mask = HEAD_MASK, label = HEAD_LABEL, stack = HEAD_STACK;
    var i, o, r, gg, b, y, mx, mn, cb, cr, ok;
    for (i = 0; i < N; i++) {
      o = i * 4;
      r = d[o]; gg = d[o + 1]; b = d[o + 2];
      y = 0.299 * r + 0.587 * gg + 0.114 * b;
      mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b);
      mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
      cb = 128 - 0.168736 * r - 0.331264 * gg + 0.5 * b;
      cr = 128 + 0.5 * r - 0.418688 * gg - 0.081312 * b;
      ok = y > 38 && r > 55 && gg > 26 && b > 14 &&
        r >= gg - 10 && r >= b - 6 && (mx - mn) > 11 &&
        cb > 74 && cb < 132 && cr > 128 && cr < 184;
      mask[i] = ok ? 1 : 0;
      label[i] = 0;
    }
    var best = null, s, sp, q, qx, qy, area, sx, sy, minx, maxx, miny, maxy, bw, bh, aspect, cx, cy, dd, score;
    var compId = 0;
    for (s = 0; s < N; s++) {
      if (!mask[s] || label[s]) continue;
      compId++;
      sp = 0; area = 0; sx = 0; sy = 0;
      minx = HEAD_W; maxx = -1; miny = HEAD_H; maxy = -1;
      stack[sp++] = s; label[s] = compId;
      while (sp > 0) {
        q = stack[--sp];
        qx = q % HEAD_W; qy = (q / HEAD_W) | 0;
        area++; sx += qx; sy += qy;
        if (qx < minx) minx = qx;
        if (qx > maxx) maxx = qx;
        if (qy < miny) miny = qy;
        if (qy > maxy) maxy = qy;
        if (qx > 0 && mask[q - 1] && !label[q - 1]) { label[q - 1] = compId; stack[sp++] = q - 1; }
        if (qx < HEAD_W - 1 && mask[q + 1] && !label[q + 1]) { label[q + 1] = compId; stack[sp++] = q + 1; }
        if (qy > 0 && mask[q - HEAD_W] && !label[q - HEAD_W]) { label[q - HEAD_W] = compId; stack[sp++] = q - HEAD_W; }
        if (qy < HEAD_H - 1 && mask[q + HEAD_W] && !label[q + HEAD_W]) { label[q + HEAD_W] = compId; stack[sp++] = q + HEAD_W; }
      }
      if (area < 130) continue;
      bw = maxx - minx + 1; bh = maxy - miny + 1;
      aspect = bw / bh;
      cx = (sx / area) / (HEAD_W - 1) * 2 - 1;
      cy = (sy / area) / (HEAD_H - 1) * 2 - 1;
      score = Math.sqrt(area);
      if (aspect < 0.42 || aspect > 1.95) score *= 0.4;
      if (cy > 0.9) score *= 0.35;
      if (HEAD.haveLast) {
        dd = Math.sqrt((cx - HEAD.lastCX) * (cx - HEAD.lastCX) + (cy - HEAD.lastCY) * (cy - HEAD.lastCY));
        score *= 1 - Math.min(0.6, dd * 0.55);
      }
      // 上一帧选中过的连通域加权：避免在脸和手之间来回跳
      if (HEAD.lastBox) {
        var lx1 = Math.max(0, Math.min(maxx, HEAD.lastBox.maxx) - Math.max(minx, HEAD.lastBox.minx));
        var ly1 = Math.max(0, Math.min(maxy, HEAD.lastBox.maxy) - Math.max(miny, HEAD.lastBox.miny));
        var inter1 = lx1 * ly1;
        var uni1 = bw * bh + HEAD.lastBox.bw * HEAD.lastBox.bh - inter1;
        if (uni1 > 0 && inter1 / uni1 > 0.3) score *= 1.7;
      }
      if (!best || score > best.score) {
        best = { id: compId, area: area, cx: cx, cy: cy, aspect: aspect, score: score, minx: minx, miny: miny, bw: bw, bh: bh };
      }
    }
    if (!best) return null;
    HEAD.lastBox = { minx: best.minx, miny: best.miny, maxx: best.minx + best.bw - 1, maxy: best.miny + best.bh - 1, bw: best.bw, bh: best.bh };
    // 只取这条连通域的“上段”当头部：把脖子、肩膀和搭在身上的手排除掉
    var bandLimit = best.miny + best.bh * 0.55;
    var bx = 0, by = 0, bn = 0, px, py, pi;
    for (pi = 0; pi < N; pi++) {
      if (label[pi] !== best.id) continue;
      py = (pi / HEAD_W) | 0;
      if (py > bandLimit) continue;
      px = pi % HEAD_W;
      bx += px; by += py; bn++;
    }
    if (bn < 60) { bx = best.cx * (HEAD_W - 1) / 2 + HEAD_W / 2; by = best.cy * (HEAD_H - 1) / 2 + HEAD_H / 2; bn = Math.max(60, best.area * 0.55); }
    var cxh = (bx / bn) / (HEAD_W - 1) * 2 - 1;
    var cyh = (by / bn) / (HEAD_H - 1) * 2 - 1;
    var conf = Math.min(1, bn / (N * 0.055)) * (best.aspect > 0.5 && best.aspect < 1.7 ? 1 : 0.65);
    // 偏头时可见肤色会偏向转向一侧：质心相对外框中心的偏移就是左右朝向
    var boxCx = ((best.minx + best.bw / 2) / (HEAD_W - 1)) * 2 - 1;
    var halfW = Math.max(0.05, best.bw / (HEAD_W - 1));
    var yawShape = clamp(-(cxh - boxCx) / (halfW * 0.30), -1, 1);
    return { x: -cxh, y: cyh, yaw: yawShape, size: Math.sqrt(bn / N) * 1.25, conf: conf };
  }

  function midOf(pos, a, b) {
    var x = 0, y = 0;
    for (var i = a; i <= b; i++) { x += pos[i].x; y += pos[i].y; }
    return { x: x / (b - a + 1), y: y / (b - a + 1) };
  }

  function headMiss() {
    HEAD.miss++;
    HEAD.conf *= 0.92;
    if (HEAD.calibrating && HEAD.miss > 18) {
      HEAD.neutralX = 0; HEAD.neutralY = 0;
      HEAD.calibrating = false;
      toast('没找到脸，先按画面中央算');
    }
    if (HEAD.miss > 18) {
      HEAD.tx += (0 - HEAD.tx) * 0.045;
      HEAD.ty += (0 - HEAD.ty) * 0.045;
    }
    if (HEAD.miss === 70) toast('没找到脸：把脸放进右下角小窗');
    if (HEAD.miss > 150) { HEAD.calibRestart(); }
  }

  // 头瞄主管线（OpenTrack 方案）：角度样本 -> 中值 -> 跳点抑制 -> 校准 -> Accela -> 映射曲线 -> 输出
  function updateHeadPose(yawDeg, pitchDeg, size, conf) {
    HEAD.conf = conf;
    HEAD.face = size;
    var rx = yawDeg - (HEAD.biasX || 0), ry = pitchDeg - (HEAD.biasY || 0);
    // 三帧中值：单帧抖动直接压掉
    HEAD.histX.push(rx); HEAD.histY.push(ry);
    while (HEAD.histX.length > 3) { HEAD.histX.shift(); HEAD.histY.shift(); }
    if (HEAD.histX.length === 3) {
      rx = headMedian(HEAD.histX);
      ry = headMedian(HEAD.histY);
    }
    // 跳点过滤：单帧误检丢掉，连续两帧才认（16° 阈值）
    if (HEAD.haveLast) {
      var dist = Math.abs(rx - HEAD.lastRawX) + Math.abs(ry - HEAD.lastRawY);
      if (dist > 16) {
        HEAD.jump++;
        if (HEAD.jump < 2) return;
      } else HEAD.jump = 0;
    }
    HEAD.lastRawX = rx; HEAD.lastRawY = ry;
    HEAD.lastCX = -rx / 40; HEAD.lastCY = ry / 30; HEAD.haveLast = true;
    HEAD.miss = 0;

    if (HEAD.calibrating) {
      var calNow = performance.now() / 1000;
      if (!HEAD.calStart) HEAD.calStart = calNow;
      // 只收“几乎不动”的帧（1.2° 内），校准过程中转头不会把偏头当成正前方
      if (HEAD.calLastX !== null &&
        (Math.abs(rx - HEAD.calLastX) > 1.2 || Math.abs(ry - HEAD.calLastY) > 1.2)) {
        HEAD.calBuf = [];
      }
      HEAD.calLastX = rx; HEAD.calLastY = ry;
      HEAD.calBuf.push(rx, ry);
      var calDone = HEAD.calBuf.length >= 12;
      if (!calDone && calNow - HEAD.calStart > 3.5) calDone = true;
      if (calDone) {
        var xs = [], ys = [], k;
        for (k = 0; k < HEAD.calBuf.length; k += 2) { xs.push(HEAD.calBuf[k]); ys.push(HEAD.calBuf[k + 1]); }
        HEAD.neutralX = xs.length ? headMedian(xs) : 0;
        HEAD.neutralY = ys.length ? headMedian(ys) : 0;
        HEAD.calibrating = false;
        HEAD.calBuf = [];
        if (HEAD.calWatch) { clearTimeout(HEAD.calWatch); HEAD.calWatch = null; }
        headFX.reset(); headFY.reset();
        toast('头瞄已校准：正前方即居中');
      }
      return;
    }
    // 坐姿慢慢变的时候，中心也跟着慢慢挪（4° 内才漂）
    if (Math.abs(rx - HEAD.neutralX) < 4 && Math.abs(ry - HEAD.neutralY) < 4) {
      HEAD.neutralX += (rx - HEAD.neutralX) * 0.0035;
      HEAD.neutralY += (ry - HEAD.neutralY) * 0.0035;
    }
    var oyaw = clamp(rx - HEAD.neutralX, -60, 60);
    var opit = clamp(ry - HEAD.neutralY, -45, 45);
    var now = performance.now() / 1000;
    HEAD.tx = clamp(headMapAxis(headFX.filter(oyaw, now)) / 40, -1.2, 1.2);
    HEAD.ty = clamp(headMapAxis(headFY.filter(opit, now)) / 30, -1.2, 1.2);
  }

  window.__poseTest = function (yawDeg, pitchDeg) {
    HEAD.calibrating = false;
    if (typeof HEAD.neutralX !== 'number') HEAD.neutralX = 0;
    if (typeof HEAD.neutralY !== 'number') HEAD.neutralY = 0;
    updateHeadPose(yawDeg, pitchDeg, 0.3, 1);
    return { tx: +HEAD.tx.toFixed(3), ty: +HEAD.ty.toFixed(3) };
  };

  // ---- OpenTrack 核心算法移植：PnP 6DoF 姿态解算 ----
  var PNP_MODEL = [
    [0, 0, 0], [0, 330, 65], [-165, -170, 135],
    [165, -170, 135], [-150, 150, 125], [150, 150, 125]
  ];
  var PNP_IDX = [30, 8, 36, 45, 48, 54];

  function smallestEigenVec(A, n) {
    var a = [], v = [], i, j, k;
    for (i = 0; i < n; i++) {
      a.push(A.slice(i * n, i * n + n));
      v.push(new Array(n).fill(0));
      v[i][i] = 1;
    }
    for (var sweep = 0; sweep < 50; sweep++) {
      var off = 0;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
      if (off < 1e-16) break;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
        if (Math.abs(a[i][j]) < 1e-16) continue;
        var theta = (a[j][j] - a[i][i]) / (2 * a[i][j]);
        var t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        var c = 1 / Math.sqrt(t * t + 1), sn = t * c;
        for (k = 0; k < n; k++) {
          var aki = a[k][i], akj = a[k][j];
          a[k][i] = c * aki - sn * akj; a[k][j] = sn * aki + c * akj;
        }
        for (k = 0; k < n; k++) {
          var aik = a[i][k], ajk = a[j][k];
          a[i][k] = c * aik - sn * ajk; a[j][k] = sn * aik + c * ajk;
        }
        for (k = 0; k < n; k++) {
          var vki = v[k][i], vkj = v[k][j];
          v[k][i] = c * vki - sn * vkj; v[k][j] = sn * vki + c * vkj;
        }
      }
    }
    var mi = 0;
    for (i = 1; i < n; i++) if (a[i][i] < a[mi][mi]) mi = i;
    var vec = [];
    for (k = 0; k < n; k++) vec.push(v[k][mi]);
    return vec;
  }

  function solve6(A, b) {
    var n = 6, i, j, k;
    var M = [];
    for (i = 0; i < n; i++) M.push(A[i].concat([b[i]]));
    for (i = 0; i < n; i++) {
      var piv = i;
      for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[piv][i])) piv = j;
      if (Math.abs(M[piv][i]) < 1e-12) return null;
      var tmp = M[i]; M[i] = M[piv]; M[piv] = tmp;
      for (j = i + 1; j < n; j++) {
        var fac = M[j][i] / M[i][i];
        for (k = i; k <= n; k++) M[j][k] -= fac * M[i][k];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s2 = M[i][n];
      for (j = i + 1; j < n; j++) s2 -= M[i][j] * x[j];
      x[i] = s2 / M[i][i];
    }
    return x;
  }

  // 迭代 PnP（Levenberg-Marquardt）：与 OpenTrack 同款思路，直接解 yaw/pitch/roll + 平移
  function pnpSolve(pos, fw, fh) {
    var f = fw * 0.9, cx = fw / 2, cy = fh / 2;
    var pts = [];
    for (var q = 0; q < 6; q++) {
      var pt = pos[PNP_IDX[q]];
      if (!pt || !isFinite(pt.x) || !isFinite(pt.y)) return null;
      pts.push(pt);
    }
    function rotm(a, b, c) {
      var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
      return [
        ca * cc + sa * sb * sc, -ca * sc + sa * sb * cc, sa * cb,
        cb * sc, cb * cc, -sb,
        -sa * cc + ca * sb * sc, sa * sc + ca * sb * cc, ca * cb
      ];
    }
    var p = [0, 0, 0, 0, 0, 600];
    function resid(pp) {
      var R = rotm(pp[0], pp[1], pp[2]);
      var r = [];
      for (var i = 0; i < 6; i++) {
        var M = PNP_MODEL[i];
        var x = R[0] * M[0] + R[1] * M[1] + R[2] * M[2] + pp[3];
        var y = R[3] * M[0] + R[4] * M[1] + R[5] * M[2] + pp[4];
        var z = R[6] * M[0] + R[7] * M[1] + R[8] * M[2] + pp[5];
        if (z < 50) z = 50;
        r.push(f * x / z + cx - pts[i].x, f * y / z + cy - pts[i].y);
      }
      return r;
    }
    var i, cur = resid(p), cost = 0;
    for (i = 0; i < 12; i++) cost += cur[i] * cur[i];
    var lam = 1e-2;
    for (var it = 0; it < 40; it++) {
      var J = [];
      for (var k = 0; k < 6; k++) {
        var pp = p.slice();
        var eps = k < 3 ? 1e-4 : 0.5;
        pp[k] += eps;
        var r2 = resid(pp);
        var col = [];
        for (i = 0; i < 12; i++) col.push((r2[i] - cur[i]) / eps);
        J.push(col);
      }
      var A = [], b = [];
      for (var a1 = 0; a1 < 6; a1++) {
        var row = [];
        for (var a2 = 0; a2 < 6; a2++) {
          var ssum = 0;
          for (i = 0; i < 12; i++) ssum += J[a1][i] * J[a2][i];
          row.push(ssum + (a1 === a2 ? lam : 0));
        }
        A.push(row);
        var bs = 0;
        for (i = 0; i < 12; i++) bs -= J[a1][i] * cur[i];
        b.push(bs);
      }
      var d = solve6(A, b);
      if (!d) break;
      var pn = [p[0] + d[0], p[1] + d[1], p[2] + d[2], p[3] + d[3], p[4] + d[4], p[5] + d[5]];
      if (pn[5] < 100) break;
      var rn = resid(pn), cn = 0;
      for (i = 0; i < 12; i++) cn += rn[i] * rn[i];
      if (cn < cost) { p = pn; cur = rn; cost = cn; lam = Math.max(1e-6, lam * 0.4); }
      else { lam = Math.min(1e4, lam * 3); }
    }
    return { yaw: p[0] * 180 / Math.PI, pitch: p[1] * 180 / Math.PI, roll: p[2] * 180 / Math.PI };
  }

  // ---- 1-Euro 滤波器：低延迟去抖 ----
  function oneEuro(minCutoff, beta) {
    var xPrev = null, tPrev = 0, dxPrev = 0;
    function alp(cutoff, dt) { var tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
    return {
      f: function (x, t) {
        if (xPrev === null) { xPrev = x; dxPrev = 0; tPrev = t; return x; }
        var dt = Math.min(0.5, Math.max(1e-3, t - tPrev)); tPrev = t;
        var dx = (x - xPrev) / dt;
        var aD = alp(1.0, dt); dxPrev = aD * dx + (1 - aD) * dxPrev;
        var a = alp(minCutoff + beta * Math.abs(dxPrev), dt);
        xPrev = a * x + (1 - a) * xPrev;
        return xPrev;
      }
    };
  }

  window.__pnpTest = function (img, w) {
    w = w || 360;
    return window.__wdet(img, w, 20000).then(function (d) {
      if (!d.lm) return { err: d.err || 'nolm' };
      var pos = [];
      for (var i = 0; i < d.lm.length; i++) pos.push({ x: d.lm[i][0], y: d.lm[i][1] });
      var fh = Math.max(2, Math.round(w * img.naturalHeight / img.naturalWidth));
      var r = pnpSolve(pos, w, fh);
      return r || { err: 'pnp' };
    });
  };

  function applyFaceDet(detBox, pos, fw, fh, doPose) {
    var nx = ((detBox.x + detBox.width / 2) / fw) * 2 - 1;
    var ny = ((detBox.y + detBox.height / 2) / fh) * 2 - 1;
    var rx, ry;
    var pr = pos ? pnpSolve(pos, fw, fh) : null;
    if (pr) {
      HEAD.pnpYaw = pr.yaw; HEAD.pnpPitch = pr.pitch; HEAD.pnpRoll = pr.roll;
      // 角度制直接进 OpenTrack 管线（滤波/映射在管线内完成）
      rx = pr.yaw - nx * 4;
      ry = pr.pitch + ny * 3;
    } else {
      rx = (-nx * 0.30) * 40;
      ry = (ny * 0.45) * 30;
      if (pos) {
        var le = midOf(pos, 36, 41), re = midOf(pos, 42, 47), nose = pos[30];
        var eyeD = Math.max(5, Math.abs(re.x - le.x));
        var yaw = (nose.x - (le.x + re.x) / 2) / eyeD;
        HEAD.yawN = clamp(-yaw / 0.30, -1, 1);
        HEAD.eyeN = (((le.y + re.y) / 2) / fh) * 2 - 1;
      }
      if (typeof HEAD.yawN === 'number') {
        rx += HEAD.yawN * 0.70 * 40;
        ry = ry + HEAD.eyeN * 0.55 * 30;
      }
    }
    if (doPose !== false) {
      updateHeadPose(rx, ry, detBox.width / fw, clamp(detBox.width / fw / 0.34, 0.15, 1));
      headHud(true, (HEAD.calibrating ? '人脸 · 校准中… ' : (HEAD.landmarks ? '人脸+五官 · ' : '人脸 · ')) + spinTag() + (HEAD.workerReady ? ' · W' : '') + ' ｜' + headDiag());
    }
    return { rx: rx, ry: ry };
  }

  function headDiag() {
    return 'm' + HEAD.miss + ' b' + (HEAD.busy ? 1 : 0) +
      ' c' + (HEAD.calibrating ? Math.max(0, Math.round(performance.now() / 1000 - (HEAD.calStart || 0))) : '-') +
      ' ' + HEAD.mode + (HEAD.wDetMs ? Math.round(HEAD.wDetMs) + 'ms' : '') +
      ' k' + (HEAD.kX === undefined ? 2.2 : HEAD.kX).toFixed(1) + '/' + (HEAD.kY === undefined ? 1.5 : HEAD.kY).toFixed(1) +
      ' ' + (HEAD.modelState || '');
  }

  HEAD.ot = null;
  HEAD.otN = null;
  window.__otFeed = function (yaw, pitch, roll, x, y, z) {
    HEAD.ot = { yaw: +yaw, pitch: +pitch, roll: +roll, x: +x, y: +y, z: +z, at: performance.now() };
  };

  function otSseStart() {
    if (HEAD.otSse || typeof EventSource === 'undefined' || !headIsHttp()) return;
    try {
      var es = new EventSource('http://127.0.0.1:8790/ot');
      HEAD.otSse = es;
      es.onmessage = function (ev) {
        try {
          var d = JSON.parse(ev.data);
          window.__otFeed(d.yaw, d.pitch, d.roll, d.x, d.y, d.z);
        } catch (e) {}
      };
    } catch (e) {}
  }

  function otStep(nowMs) {
    var ot = HEAD.ot;
    if (!HEAD.on || !ot) return;
    if (nowMs - ot.at > 300) {
      if (HEAD.mode === 'ot') {
        HEAD.mode = HEAD.otPrevMode || (headIsHttp() ? 'face' : 'hybrid');
        HEAD.otN = null;
        HEAD.calibRestart();
      }
      return;
    }
    if (HEAD.mode !== 'ot') {
      HEAD.otPrevMode = HEAD.mode;
      HEAD.mode = 'ot';
      HEAD.otN = { sy: 0, sp: 0, n: 0, t0: nowMs };
      HEAD.calibrating = false;
      HEAD.neutralX = 0; HEAD.neutralY = 0;
      headFX.reset(); headFY.reset();
      toast('OpenTrack 已接入：保持正对 1.2 秒定中');
    }
    if (HEAD.otN.n >= 0) {
      HEAD.otN.sy += ot.yaw; HEAD.otN.sp += ot.pitch; HEAD.otN.n++;
      if (nowMs - HEAD.otN.t0 > 1200 && HEAD.otN.n > 5) {
        HEAD.otNY = HEAD.otN.sy / HEAD.otN.n;
        HEAD.otNP = HEAD.otN.sp / HEAD.otN.n;
        HEAD.otN.n = -1;
      } else {
        headHud(true, 'OpenTrack · 定中… ｜' + headDiag());
        return;
      }
    }
    updateHeadPose(ot.yaw - HEAD.otNY, -(ot.pitch - HEAD.otNP), 0.3, 1);
    headHud(true, 'OpenTrack · ' + spinTag() + ' ｜' + headDiag());
  }

  function headCalForceDone(why) {
    var xs = [], ys = [], k;
    for (k = 0; k < HEAD.calBuf.length; k += 2) { xs.push(HEAD.calBuf[k]); ys.push(HEAD.calBuf[k + 1]); }
    HEAD.neutralX = xs.length ? headMedian(xs) : 0;
    HEAD.neutralY = ys.length ? headMedian(ys) : 0;
    HEAD.calibrating = false;
    HEAD.calBuf = [];
    if (HEAD.calWatch) { clearTimeout(HEAD.calWatch); HEAD.calWatch = null; }
    headFX.reset(); headFY.reset();
    toast(why);
  }

  // 校准兜底：有样本 2.2 秒就收；一直没样本最多再等两轮（约 4.6 秒），绝不无限“校准中”
  function calWatchCheck() {
    if (!HEAD.on || !HEAD.calibrating) return;
    HEAD.calWatchTries = (HEAD.calWatchTries || 0) + 1;
    if (HEAD.calBuf.length >= 4 || HEAD.calWatchTries >= 3) {
      headCalForceDone('头瞄已校准：正前方即居中');
      return;
    }
    HEAD.calWatch = setTimeout(calWatchCheck, 1200);
  }

  function headSetAnchor(ar) {
    if (!ar || typeof ar.rx !== 'number') return;
    if (typeof HEAD.anchRx === 'number') {
      var fdx = ar.rx * 40 - HEAD.anchRx, cdx = (HEAD.curCxr || 0) - HEAD.anchCxr;
      var fdy = ar.ry * 30 - HEAD.anchRy, cdy = (HEAD.curCyr || 0) - HEAD.anchCyr;
      if (Math.abs(cdx) > 0.03 && Math.abs(fdx) > 0.05) {
        HEAD.kX = HEAD.kX * 0.5 + clamp(fdx / cdx, -4, 4) * 0.5;
        if (HEAD.kX < 0) HEAD.kX = 0;
      }
      if (Math.abs(cdy) > 0.03 && Math.abs(fdy) > 0.05) {
        HEAD.kY = HEAD.kY * 0.5 + clamp(fdy / cdy, -4, 4) * 0.5;
        if (HEAD.kY < 0) HEAD.kY = 0;
      }
    }
    HEAD.anchRx = ar.rx * 40; HEAD.anchRy = ar.ry * 30;
    HEAD.anchCxr = HEAD.curCxr || 0; HEAD.anchCyr = HEAD.curCyr || 0;
  }

  function postWorkerFrame(input, lm) {
    var v = HEAD.video;
    var pfw = v.videoWidth, pfh = v.videoHeight;
    var ww = 360, wh = Math.max(2, Math.round(pfh * 360 / pfw));
    if (!HEAD.detCV) HEAD.detCV = document.createElement('canvas');
    if (HEAD.detCV.width !== ww || HEAD.detCV.height !== wh) { HEAD.detCV.width = ww; HEAD.detCV.height = wh; }
    var wg = HEAD.detCV.getContext('2d', { willReadFrequently: true });
    wg.drawImage(v, 0, 0, ww, wh);
    var wimg = wg.getImageData(0, 0, ww, wh);
    var wcopy = new Uint8Array(wimg.data);
    HEAD.busy = true;
    HEAD.busyAt = performance.now();
    HEAD.worker.postMessage({ type: 'detect', buf: wcopy.buffer, w: ww, h: wh, input: input, lm: lm }, [wcopy.buffer]);
  }

  function runMainAnchor() {
    var v = HEAD.video;
    var afw = v.videoWidth, afh = v.videoHeight;
    if (!HEAD.detCV) HEAD.detCV = document.createElement('canvas');
    var aw0 = headIsHttp() ? 288 : 240;
    var dw = aw0, dh = Math.max(2, Math.round(afh * aw0 / afw));
    if (HEAD.detCV.width !== dw || HEAD.detCV.height !== dh) { HEAD.detCV.width = dw; HEAD.detCV.height = dh; }
    var dctx = HEAD.detCV.getContext('2d');
    dctx.drawImage(v, 0, 0, dw, dh);
    var opt = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 128, scoreThreshold: 0.3 });
    HEAD.busy = true;
    HEAD.busyAt = performance.now();
    var tA = HEAD.busyAt;
    HEAD.lmA = (HEAD.lmA || 0) + 1;
    var useLmA = headIsHttp() || (HEAD.lmA % 2 === 0);
    var taskA = useLmA
      ? window.faceapi.detectSingleFace(HEAD.detCV, opt).withFaceLandmarks(true)
      : window.faceapi.detectSingleFace(HEAD.detCV, opt);
    taskA.then(function (det) {
      HEAD.busy = false;
      HEAD.busyAt = 0;
      HEAD.anchorMs = performance.now() - tA;
      if (!det) return;
      var detBox = det.detection ? det.detection.box : det.box;
      headSetAnchor(applyFaceDet(detBox, det.landmarks && det.landmarks.positions ? det.landmarks.positions : null, dw, dh, false));
    }).catch(function () { HEAD.busy = false; HEAD.busyAt = 0; HEAD.anchorMs = performance.now() - tA; });
  }

  function detectHead() {
    if (!HEAD.on) return;
    if (HEAD.ot && performance.now() - HEAD.ot.at < 300) return;
    if (HEAD.busy && HEAD.busyAt && performance.now() - HEAD.busyAt > 5000) {
      HEAD.busy = false;
      HEAD.busyAt = 0;
      if (HEAD.mode === 'face') {
        HEAD.mode = 'hybrid';
        HEAD.modelState = 'hybrid(timeout)';
        headHud(true, '已切流畅模式：轮廓跟手');
      }
    }
    if (HEAD.calibrating && HEAD.calStart && performance.now() / 1000 - HEAD.calStart > 8) {
      headCalForceDone('校准超时：先按当前画面定中心');
    }
    var v = HEAD.video;
    if (!v) return;
    if (v.readyState < 2 || !v.videoWidth) {
      headHud(true, '头瞄 · 等摄像头出画面');
      return;
    }
    var fw = v.videoWidth, fh = v.videoHeight;

    // ---- 精准档分支：MediaPipe 478 点 → 复用 PnP 管线 ----
    if (HEAD.precise && HEAD.fl) {
      if (HEAD.busy) return;
      var mpT = performance.now();
      HEAD.busy = true; HEAD.busyAt = mpT;
      var mpRes = null, mpErr = null;
      try { mpRes = HEAD.fl.detectForVideo(v, mpT); } catch (e) { mpErr = e; }
      HEAD.busy = false; HEAD.busyAt = 0;
      HEAD.detMs = performance.now() - mpT;
      if (mpErr) {
        HEAD.precise = false; HEAD.flReady = false;
        try { if (HEAD.fl) HEAD.fl.close(); } catch (e2) {}
        HEAD.fl = null;
        HEAD.calibRestart();
        updatePreciseBtn();
        toast('精准档出错，已切回流畅档');
        return;
      }
      var lms = mpRes && mpRes.faceLandmarks ? mpRes.faceLandmarks : null;
      if (lms && lms.length) {
        HEAD.mpMiss = 0;
        var lm0 = lms[0];
        applyFaceDet(mpBox(lm0, fw, fh), mpToPos(lm0, fw, fh), fw, fh);
        HEAD.modelState = 'mp' + Math.round(HEAD.detMs) + 'ms';
        headHud(true, (HEAD.calibrating ? '精准 · 校准中… ' : '精准 · ') + spinTag() + ' ｜ ' + Math.round(HEAD.detMs) + 'ms · ' + Math.round(HEAD.conf * 100) + '%');
      } else {
        HEAD.mpMiss = (HEAD.mpMiss || 0) + 1;
        headMiss();
        if (HEAD.mpMiss > 45) {
          HEAD.precise = false; HEAD.mpMiss = 0;
          restartHeadTimer(); updatePreciseBtn();
          toast('精准档一直找不到脸，已自动切回流畅档');
          return;
        }
        headHud(true, '精准 · 找脸中' + (HEAD.mpMiss > 12 ? ' ' + Math.round(HEAD.mpMiss * headInterval() / 1000) + 's' : ''));
      }
      return;
    }

    if (HEAD.mode === 'hybrid') {
      var nowMs = performance.now();
      var gapA = headIsHttp() ? 600 : (HEAD.anchorMs ? Math.max(700, Math.min(2400, HEAD.anchorMs * 3)) : 1000);
      if (!HEAD.busy && nowMs - (HEAD.anchorAt || 0) > gapA) {
        HEAD.anchorAt = nowMs;
        try {
          if (HEAD.worker && HEAD.workerReady) postWorkerFrame(160, true);
          else if (window.faceapi && window.faceapi.nets && window.faceapi.nets.tinyFaceDetector && window.faceapi.nets.tinyFaceDetector.isLoaded) runMainAnchor();
        } catch (e) { HEAD.busy = false; HEAD.busyAt = 0; }
      }
      var hres = visionTrack(v);
      if (hres) {
        HEAD.eye = false;
        HEAD.lastVisionX = hres.x; HEAD.lastVisionY = hres.y; HEAD.haveVision = true;
        var cxr = (hres.x * 0.35 + hres.yaw * 0.65) * 40;
        var cyr = hres.y * 30;
        HEAD.curCxr = cxr; HEAD.curCyr = cyr;
        var exx, eyy;
        if (typeof HEAD.anchRx === 'number') {
          exx = HEAD.anchRx + (cxr - (HEAD.anchCxr || 0)) * (HEAD.kX || 2.2);
          eyy = HEAD.anchRy + (cyr - (HEAD.anchCyr || 0)) * (HEAD.kY || 1.5);
        } else { exx = cxr; eyy = cyr; }
        updateHeadPose(exx, eyy, hres.size, hres.conf);
        headHud(true, (HEAD.calibrating ? '校准中… ' : '人脸+轮廓 · ') + spinTag() + ' ｜' + headDiag());
      } else {
        headMiss();
        headHud(true, '混合 · 找脸中 ｜' + headDiag());
      }
      return;
    }

    if (HEAD.mode === 'face' && HEAD.worker && HEAD.workerReady) {
      if (HEAD.busy) { headHud(true, '人脸 · 识别中 ' + Math.round((performance.now() - (HEAD.busyAt || performance.now())) / 1000) + 's · W'); return; }
      try {
        HEAD.lmTick = (HEAD.lmTick || 0) + 1;
        postWorkerFrame(192, HEAD.lmTick % 2 === 0);
      } catch (e) {
        HEAD.busy = false;
        HEAD.worker = null;
        HEAD.workerReady = false;
        HEAD.modelState = 'worker-off:' + (e && e.message ? e.message.slice(0, 20) : 'x');
      }
      return;
    }
    if (HEAD.mode === 'face' && window.faceapi) {
      if (HEAD.busy) { headHud(true, '人脸 · 识别中 ' + Math.round((performance.now() - (HEAD.busyAt || performance.now())) / 1000) + 's'); return; }
      HEAD.busy = true;
      HEAD.busyAt = performance.now();
      var t0det = HEAD.busyAt;
      try {
      // 先把画面缩到 640 宽再检测：既快又稳，关键点不会随大图缩放抖
      if (!HEAD.detCV) HEAD.detCV = document.createElement('canvas');
      var dw = 360, dh = Math.max(2, Math.round(fh * 360 / fw));
      if (HEAD.detCV.width !== dw || HEAD.detCV.height !== dh) { HEAD.detCV.width = dw; HEAD.detCV.height = dh; }
      var dctx = HEAD.detCV.getContext('2d');
      try { dctx.drawImage(v, 0, 0, dw, dh); } catch (e) { HEAD.busy = false; return; }
      fw = dw; fh = dh;
      var opt = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.3 });
      HEAD.lmTick = (HEAD.lmTick || 0) + 1;
      var useLm = HEAD.landmarks && window.faceapi.nets.faceLandmark68TinyNet &&
        window.faceapi.nets.faceLandmark68TinyNet.isLoaded && (HEAD.lmTick % 2 === 0);
      var task = useLm
        ? window.faceapi.detectSingleFace(HEAD.detCV, opt).withFaceLandmarks(true)
        : window.faceapi.detectSingleFace(HEAD.detCV, opt);
      task.then(function (det) {
        HEAD.busy = false;
        HEAD.busyAt = 0;
        var dtms = t0det ? performance.now() - t0det : 0;
        HEAD.detMs = dtms;
        HEAD.slowCnt = dtms > 450 ? (HEAD.slowCnt || 0) + 1 : 0;
        if (HEAD.slowCnt >= 3 && HEAD.mode === 'face') {
          HEAD.mode = 'hybrid';
          HEAD.slowCnt = 0;
          HEAD.modelState = 'hybrid(auto ' + Math.round(dtms) + 'ms)';
          headHud(true, '已切流畅模式：轮廓跟手');
          return;
        }
        if (!det) {
          headMiss();
          if (HEAD.miss > 30) {
            HEAD.mode = 'hybrid';
            HEAD.modelState = 'fallback-contour';
            HEAD.calibRestart();
            headHud(true, '轮廓追踪 · 人脸没找到，改用轮廓');
          } else headHud(true, '人脸 · 找脸中');
          return;
        }
        var detBox = det.detection ? det.detection.box : det.box;
        applyFaceDet(detBox, det.landmarks && det.landmarks.positions ? det.landmarks.positions : null, fw, fh);
      }).catch(function (err) {
        HEAD.busy = false;
        HEAD.modelState = 'det-err:' + (err && err.message ? err.message.slice(0, 30) : 'x');
        headHud(true, '人脸检测出错 · ' + HEAD.modelState);
        headMiss();
      });
      } catch (err) {
        HEAD.busy = false;
        HEAD.modelState = 'sync:' + (err && err.message ? err.message.slice(0, 30) : 'x');
        headHud(true, '人脸初始化出错 · ' + HEAD.modelState);
      }
      return;
    }

    var res = visionTrack(v);
    if (res) {
      HEAD.eye = false;
      HEAD.lastVisionX = res.x; HEAD.lastVisionY = res.y; HEAD.haveVision = true;
      updateHeadPose((res.x * 0.35 + res.yaw * 0.65) * 40, res.y * 30, res.size, res.conf);
      headHud(true, (HEAD.calibrating ? '轮廓 · 校准中… ' : '轮廓 · ') + spinTag() + ' ' + Math.round(res.conf * 100) + '% · ' + HEAD.modelState);
    } else {
      headMiss();
      headHud(true, '轮廓 · 找脸中');
    }
  }
  function stopHead(quiet) {
    autoRecStop();
    HEAD.on = false;
    HEAD.ready = false;
    HEAD.x = 0;
    HEAD.y = 0;
    HEAD.tx = 0;
    HEAD.ty = 0;
    if (HEAD.timer) { clearInterval(HEAD.timer); HEAD.timer = null; }
    if (HEAD.stream) {
      HEAD.stream.getTracks().forEach(function (t) { t.stop(); });
      HEAD.stream = null;
    }
    if (HEAD.video) {
      if (mbVideoEl === HEAD.video) HEAD.video.style.display = 'none';
      else HEAD.video.remove();
      HEAD.video = null;
    }
    mbRemoteOn = false;
    if (HEAD.shotTimer) { clearTimeout(HEAD.shotTimer); HEAD.shotTimer = null; }
    if (HEAD.otSse) { try { HEAD.otSse.close(); } catch (e) {} HEAD.otSse = null; }
    headHud(false);
    var b = document.getElementById('railHead');
    if (b) b.classList.remove('on');
    if (!quiet) toast('头瞄已关闭');
  }

  document.getElementById('railGyro').addEventListener('click', function () {
    if (gyro.full) gyroFullStop();
    else gyroFullStart();
  });
  document.getElementById('railHead').addEventListener('click', function () {
    if (HEAD.on) stopHead(false);
    else if (gyro.on) gyroStop();
    else { gyroPermission(); startHead(); }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && HEAD.on) stopHead(true);
  });

  /* ==================== 多设备：借另一台设备的摄像头 ==================== */
  var PEER_JS = 'https://fastly.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  var mbPeer = null, mbRole = '', mbRoom = '', mbStream = null, mbVideoEl = null, mbRemoteOn = false;

  function mbStatus(t) {
    var s = document.getElementById('mbStatus');
    if (s) s.textContent = t;
  }

  function mbRoomCode() {
    var inp = document.getElementById('inRoom');
    var v = inp && inp.value ? String(inp.value).replace(/\D/g, '').slice(0, 6) : '';
    if (!v) {
      try { v = localStorage.getItem('an_room') || ''; } catch (e) { v = ''; }
    }
    if (!v) v = String(Math.floor(1000 + Math.random() * 9000));
    if (inp) inp.value = v;
    try { localStorage.setItem('an_room', v); } catch (e) { }
    return v;
  }

  function mbTeardown(hard) {
    if (mbPeer) { try { mbPeer.destroy(); } catch (e) { } mbPeer = null; }
    if (mbStream) {
      mbStream.getTracks().forEach(function (t) { t.stop(); });
      mbStream = null;
    }
    if (mbRemoteOn) { mbRemoteOn = false; stopHead(true); }
    if (mbVideoEl) { try { mbVideoEl.remove(); } catch (e) { } mbVideoEl = null; }
    mbRole = '';
    if (hard !== true) mbStatus('未连接');
  }

  function mbOpen() {
    var inp = document.getElementById('inRoom');
    if (inp && !inp.value) mbRoomCode();
    var sk = document.getElementById('inSink');
    if (sk && !sk.value) sk.value = SHOT_SINK;
    openModal(el.modalLink);
  }

  // 读「电脑接收地址」，改了就记住
  function mbReadSink() {
    var sk = document.getElementById('inSink');
    if (sk && String(sk.value).trim()) {
      SHOT_SINK = String(sk.value).trim();
      try { localStorage.setItem('an_sink', SHOT_SINK); } catch (e) { }
    }
    return SHOT_SINK;
  }

  // 角色 A：这台设备当摄像头，把画面推给房间里的接收端
  function mbAsCam() {
    mbTeardown(true);
    mbReadSink();
    mbRole = 'cam';
    var room = mbRoom = mbRoomCode();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mbStatus('这个环境没有摄像头接口');
      return;
    }
    mbStatus('正在打开摄像头…');
    navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      .then(function (stream) {
        mbStream = stream;
        var v = document.createElement('video');
        v.autoplay = true;
        v.muted = true;
        v.setAttribute('playsinline', '');
        v.className = 'selfview';
        v.srcObject = stream;
        document.body.appendChild(v);
        mbVideoEl = v;
        var p = v.play();
        if (p && p.catch) p.catch(function () { });
        return loadScriptOnce(PEER_JS);
      })
      .then(function () {
        mbStatus('房间 ' + room + ' · 等待接收端');
        mbPeer = new window.Peer('an-' + room + '-cam', { debug: 0 });
        mbPeer.on('error', function (e) {
          var t = e && e.type ? e.type : '未知';
          mbStatus(t === 'unavailable-id' ? '房间号被占用，换一个' : '连接出错：' + t);
        });
        mbPeer.on('open', function () {
          var call = mbPeer.call('an-' + room + '-view', mbStream);
          if (!call) { mbStatus('对方还没上线，保持页面开着等他来收'); return; }
          call.on('stream', function () { mbStatus('已连接 · 正在推送画面'); });
          call.on('close', function () { mbStatus('对方已断开'); });
        });
      })
      .catch(function (e) {
        mbStatus('摄像头打不开：' + ((e && e.name) ? e.name : '未知'));
      });
  }

  // 角色 B：本机接收对方的镜头，并直接拿它做头瞄
  function mbAsView() {
    mbTeardown(true);
    mbReadSink();
    mbRole = 'view';
    var room = mbRoom = mbRoomCode();
    mbStatus('房间 ' + room + ' · 等对方上线…');
    loadScriptOnce(PEER_JS).then(function () {
      mbPeer = new window.Peer('an-' + room + '-view', { debug: 0 });
      mbPeer.on('error', function (e) {
        var t = e && e.type ? e.type : '未知';
        mbStatus(t === 'unavailable-id' ? '房间号被占用，换一个' : '连接出错：' + t);
      });
      mbPeer.on('call', function (call) {
        call.answer();
        call.on('stream', function (remote) { mbAttachRemote(remote); });
        call.on('close', function () {
          mbStatus('对方已断开');
          if (mbRemoteOn) { mbRemoteOn = false; stopHead(true); }
        });
      });
    }).catch(function () {
      mbStatus('组件加载失败，检查网络');
    });
  }

  function mbAttachRemote(remote) {
    if (mbVideoEl && mbVideoEl.srcObject !== remote) mbVideoEl.srcObject = remote;
    if (!mbVideoEl) {
      var v = document.createElement('video');
      v.autoplay = true;
      v.muted = true;
      v.setAttribute('playsinline', '');
      v.className = 'selfview';
      v.srcObject = remote;
      document.body.appendChild(v);
      mbVideoEl = v;
      var p = v.play();
      if (p && p.catch) p.catch(function () { });
    }
    mbStatus('已连接 · 正在用对方镜头做头瞄');
    if (mbRemoteOn) return;
    startRemoteHead(mbVideoEl);
    mbRemoteOn = true;
  }

  function startRemoteHead(v) {
    if (HEAD.on) stopHead(true);
    if (mbVideoEl) mbVideoEl.style.display = '';
    HEAD.video = v;
    HEAD.stream = null;
    HEAD.on = true;
    HEAD.ready = true;
    HEAD.miss = 0;
    HEAD.mode = 'vision';
    HEAD.calibRestart();
    headFX.reset(); headFY.reset();
    var b = document.getElementById('railHead');
    if (b) b.classList.add('on');
    restartHeadTimer();
    headHud(true, '外接镜头 · 等画面');
    tryFaceModel();
    scheduleCamShot(3000);
    toast('已接管对方镜头：转头试试');
  }

  (function bindLink() {
    var rb = document.getElementById('railLink');
    if (rb) rb.addEventListener('click', mbOpen);
    var c1 = document.getElementById('mbCam');
    if (c1) c1.addEventListener('click', mbAsCam);
    var c2 = document.getElementById('mbView');
    if (c2) c2.addEventListener('click', mbAsView);
    var c3 = document.getElementById('mbStop');
    if (c3) c3.addEventListener('click', function () { mbTeardown(); toast('多设备已断开'); });
  })();

  window.__vision = visionTrack;
  window.__tryFace = function () { tryFaceModel(); };
  window.__wdet = function (imgOrCanvas, w, ms) {
    return new Promise(function (resolve) {
      if (!HEAD.worker || !HEAD.workerReady) {
        if (!window.faceapi || !window.faceapi.nets.tinyFaceDetector.isLoaded) { resolve({ err: 'no model' }); return; }
        var cw0 = w || 360;
        var c0 = document.createElement('canvas');
        var iw0 = imgOrCanvas.width, ih0 = imgOrCanvas.height;
        c0.width = cw0; c0.height = Math.max(2, Math.round(ih0 * cw0 / iw0));
        c0.getContext('2d').drawImage(imgOrCanvas, 0, 0, c0.width, c0.height);
        var opt0 = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.3 });
        window.faceapi.detectSingleFace(c0, opt0).withFaceLandmarks(true).then(function (det) {
          if (!det) { resolve({ err: 'noface' }); return; }
          var bx = det.detection ? det.detection.box : det.box;
          var lm = det.landmarks && det.landmarks.positions ? det.landmarks.positions.map(function (p) { return [p.x, p.y]; }) : null;
          resolve({ box: { x: bx.x, y: bx.y, width: bx.width, height: bx.height }, lm: lm, w: c0.width, h: c0.height });
        }).catch(function (e) { resolve({ err: 'main:' + (e && e.message) }); });
        return;
      }
      var cw = w || 360;
      var c = document.createElement('canvas');
      var iw = imgOrCanvas.width, ih = imgOrCanvas.height;
      c.width = cw; c.height = Math.max(2, Math.round(ih * cw / iw));
      c.getContext('2d').drawImage(imgOrCanvas, 0, 0, c.width, c.height);
      var im = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      var cp = new Uint8Array(im.data);
      var done = false;
      var h = function (e) {
        if (done || !e.data || e.data.type !== 'det') return;
        done = true;
        HEAD.worker.removeEventListener('message', h);
        resolve(e.data.det || { err: e.data.err || 'null' });
      };
      HEAD.worker.addEventListener('message', h);
      HEAD.worker.postMessage({ type: 'detect', buf: cp.buffer, w: c.width, h: c.height, input: 192, lm: true }, [cp.buffer]);
      setTimeout(function () { if (!done) { done = true; HEAD.worker.removeEventListener('message', h); resolve({ err: 'timeout' }); } }, ms || 6000);
    });
  };
  window.__mb = function () {
    return { role: mbRole, room: mbRoom, peerOpen: !!(mbPeer && mbPeer.open), remote: mbRemoteOn };
  };
  window.__head = function () {
    return {
      on: HEAD.on, mode: HEAD.mode, x: HEAD.x, y: HEAD.y, conf: HEAD.conf,
      calibrating: HEAD.calibrating, neutralX: HEAD.neutralX, neutralY: HEAD.neutralY,
      landmarks: HEAD.landmarks, hasVideo: !!HEAD.video, gyro: gyro.on, gx: gyroX, gy: gyroY, modelState: HEAD.modelState, workerReady: !!HEAD.workerReady,
      detLoaded: !!(window.faceapi && window.faceapi.nets.tinyFaceDetector.isLoaded), lmLoaded: !!(window.faceapi && window.faceapi.nets.faceLandmark68TinyNet.isLoaded)
    };
  };
  // 调试：手动塞一个头部偏移，看转向幅度
  window.__testHead = function (x, y, face) {
    HEAD.on = true; HEAD.ready = true;
    HEAD.calibrating = false; HEAD.haveNeutral = true;
    HEAD.neutralX = 0; HEAD.neutralY = 0;
    HEAD.x = clamp(Number(x) || 0, -1, 1);
    HEAD.y = clamp(Number(y) || 0, -1, 1);
    HEAD.tx = HEAD.x;
    HEAD.ty = HEAD.y;
    HEAD.face = typeof face === 'number' ? face : 0.3;
  };
  window.__view = function () {
    return { spin: world.rotation.y - spinBase, px: parX, py: parY, camX: camera.position.x, camY: camera.position.y, camZ: camera.position.z, gifts: giftBoxes.length, sparks: giftSparks.length };
  };

  // 运镜模式：对外提供当前祝福文案
  window.__wishTexts = function () {
    var out = [];
    for (var i = 0; i < wishes.length; i++) {
      var w = wishes[i];
      if (!w || !w.text) continue;
      out.push({ text: String(w.text), to: w.to || '' });
    }
    return out;
  };

  // 运镜模式：自动缓慢环绕（v = 速度倍率，0 表示关闭）
  window.__cineOrbit = function (v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) n = 0;
    if (n === 0 && cineOrbitSpeed > 0) { spinBase += cineSpin; cineSpin = 0; cineCam = 0; }
    cineOrbitSpeed = n;
    return cineOrbitSpeed;
  };

  // 鸿蒙端可用原生传感器注入倾斜量
  window.__setTilt = function (x, y) {
    gyroX = clamp(Number(x) || 0, -1, 1);
    gyroY = clamp(Number(y) || 0, -1, 1);
  };
  // 调试用：手动塞一条祝福，看礼盒上的闪烁点
  window.__addWish = function (n) {
    for (var i = 0; i < (n || 1); i++) addWish({ to: '家人', text: '平安喜乐', from: '我' }, true);
  };
  // 调试用：直接打开第 i 个礼盒的祝福
  window.__giftOpen = function (i) {
    if (giftBoxes[i]) showGiftWish(giftBoxes[i]);
  };

  /* ==================== 倒计时 ==================== */
  function nextXmas() {
    var now = new Date();
    var y = now.getFullYear();
    var t = new Date(y, 11, 25, 0, 0, 0);
    if (now.getTime() > t.getTime()) t = new Date(y + 1, 11, 25, 0, 0, 0);
    return t;
  }
  function tickCountdown() {
    var target = nextXmas();
    var diff = Math.max(0, target.getTime() - Date.now());
    var d = Math.floor(diff / 86400000);
    var h = Math.floor(diff % 86400000 / 3600000);
    var m = Math.floor(diff % 3600000 / 60000);
    var s = Math.floor(diff % 60000 / 1000);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    el.cdD.textContent = String(d);
    el.cdH.textContent = p(h);
    el.cdM.textContent = p(m);
    el.cdS.textContent = p(s);
  }

  /* ==================== 分享进来的祝福 ==================== */
  (function importShared() {
    var h = location.hash || '';

    var mw = h.match(/[#&]wall=([A-Za-z0-9_\-]+)/);
    if (mw) {
      wallId = mw[1];
      try { localStorage.setItem(WALL_LS, wallId); } catch (e) {}
      setTimeout(function () {
        syncWall(true);
        startWallTimer();
      }, 700);
      setTimeout(function () { toast('已连上这棵树的共享祝福墙'); }, 1000);
    } else if (wallId) {
      setTimeout(function () {
        syncWall(true);
        startWallTimer();
      }, 700);
    }

    var m = h.match(/[#&]w=([^&]+)/);
    if (m) {
      try {
        var o = JSON.parse(decodeURIComponent(m[1]));
        if (o && o.t) {
          addWish({ text: String(o.t).slice(0, 80), from: String(o.f || '').slice(0, 20), to: String(o.o || '').slice(0, 20) }, true);
          setTimeout(function () { toast('已收到一条分享来的祝福'); }, 900);
        }
      } catch (e) {}
    }

    if (h) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
  })();

  /* ==================== 动画 ==================== */
  var clock = new THREE.Clock();
  var tAcc = 0;
  var lastInteraction = 0;
  var camPos = new THREE.Vector3(defDist * 0, defHeight, defDist);

  function animate() {
    requestAnimationFrame(animate);
    otStep(performance.now());
    if (HEAD.on) {
      var kLerp = headIsHttp() ? 0.22 : 0.30;
      HEAD.x += ((HEAD.tx || 0) - HEAD.x) * kLerp;
      HEAD.y += ((HEAD.ty || 0) - HEAD.y) * kLerp;
    }
    var dt = Math.min(clock.getDelta(), 0.05);
    tAcc += dt;
    var t = tAcc;

    if (!dragging && !reduce && !(HEAD.on && HEAD.ready)) spinBase += dt * 0.11 * (window.__anSpinHoldV == null ? 1 : window.__anSpinHoldV);  // ANSPIN
    if (cineOrbitSpeed > 0) {
      cineCam += dt;
      cineSpin += dt * cineOrbitSpeed * (0.082 + 0.032 * Math.sin(cineCam * 0.13));
    }

    // 雪（三层，大小与速度各不相同）
    for (var li = 0; li < SNOWS.length; li++) {
      var L = SNOWS[li], sp = L.geo.attributes.position.array;
      for (var i = 0; i < L.n; i++) {
        sp[i * 3 + 1] -= L.spd[i] * dt;
        sp[i * 3] += Math.sin(t * 0.6 + L.ph[i]) * dt * 0.18;
        if (sp[i * 3 + 1] < 0) {
          sp[i * 3 + 1] = 13;
          sp[i * 3] = (Math.random() - 0.5) * 30;
          sp[i * 3 + 2] = (Math.random() - 0.5) * 22;
        }
      }
      L.geo.attributes.position.needsUpdate = true;
    }
    stepScatter(dt);
    stepBloom(dt);

    // 光柱慢慢变粗、再缓缓收细
    var bw = 1.0 + 0.30 * (0.5 + 0.5 * Math.sin(t * 0.26 - 1.1));
    beam.scale.set(bw, 1, bw);
    beamMat.uniforms.uTime.value = t;
    beamMat.uniforms.uAlpha.value = 0.20 / (0.6 + bw * 0.4);
    beamCore.scale.set(bw, 1, bw);
    beamCore.material.uniforms.uTime.value = t;
    beamCore.material.uniforms.uAlpha.value = 0.09 / (0.6 + bw * 0.4);
    beamPool.material.opacity = 0.10 + 0.12 * bw;
    beamPool.scale.setScalar(0.82 + bw * 0.22);

    // 星尘
    var dp = dustGeo.attributes.position.array;
    for (var j = 0; j < dustN; j++) {
      dp[j * 3 + 1] += dustSpeed[j] * dt;
      if (dp[j * 3 + 1] > 6.2) dp[j * 3 + 1] = 0.1;
    }
    dustGeo.attributes.position.needsUpdate = true;

    // 烟花
    var fp = fwGeo.attributes.position.array;
    var alive = false;
    for (var k = 0; k < FW_N; k++) {
      if (fwLife[k] <= 0) continue;
      alive = true;
      fwLife[k] -= dt * 0.55;
      fwVel[k * 3 + 1] -= 2.4 * dt;
      fp[k * 3] += fwVel[k * 3] * dt;
      fp[k * 3 + 1] += fwVel[k * 3 + 1] * dt;
      fp[k * 3 + 2] += fwVel[k * 3 + 2] * dt;
      if (fwLife[k] <= 0) fp[k * 3 + 1] = -999;
    }
    if (alive) fwGeo.attributes.position.needsUpdate = true;

    // 卡片浮动 + 淡入
    for (var c = 0; c < cards.length; c++) {
      var card = cards[c], ud = card.userData;
      ud.fade = Math.min(1, ud.fade + dt * 1.6);
      card.material.opacity = ud.fade * 0.97;
      if (ud.basePos) {
        card.position.y = ud.basePos.y + Math.sin(t * 0.8 + ud.phase) * 0.07;
      }
    }

    // 篝火：火焰跳动 + 暖光呼吸 + 火星上升
    for (var bf = 0; bf < DECOR.fires.length; bf++) {
      var F = DECOR.fires[bf];
      var fl = 1 + Math.sin(t * 11 + F.phase) * 0.12 + Math.sin(t * 17.3 + F.phase * 2) * 0.07;
      F.fire.scale.set(1 + Math.sin(t * 9 + F.phase) * 0.08, fl, 1 + Math.cos(t * 8 + F.phase) * 0.08);
      F.fire.rotation.y = Math.sin(t * 2.2 + F.phase) * 0.25;
      F.light.intensity = 6 + Math.sin(t * 10 + F.phase) * 1.3 + Math.sin(t * 21 + F.phase) * 0.9;
      F.glow.material.opacity = 0.45 + Math.sin(t * 9 + F.phase) * 0.08;
      for (var em = 0; em < F.n; em++) {
        F.ep[em * 3 + 1] += F.ev[em] * dt;
        F.ep[em * 3] += Math.sin(t * 3 + F.ea[em]) * dt * 0.10;
        if (F.ep[em * 3 + 1] > 1.5) {
          F.ep[em * 3 + 1] = 0.25;
          F.ep[em * 3] = (Math.random() - 0.5) * 0.2;
          F.ep[em * 3 + 2] = (Math.random() - 0.5) * 0.2;
        }
      }
      F.eg.attributes.position.needsUpdate = true;
    }
    for (var lm = 0; lm < DECOR.lamps.length; lm++) {
      var L2 = DECOR.lamps[lm];
      L2.glow.material.opacity = 0.46 + Math.sin(t * 1.6 + L2.phase) * 0.05;
    }

    for (var gs = 0; gs < giftSparks.length; gs++) {
      var GP = giftSparks[gs];
      for (var gd = 0; gd < GP.children.length; gd++) {
        var D = GP.children[gd];
        var tw = 0.5 + 0.5 * Math.sin(t * D.userData.sp + D.userData.ph);
        D.material.opacity = 0.18 + tw * 0.82;
        D.scale.setScalar(0.09 + tw * 0.11);
        D.position.y = Math.sin(t * 1.3 + D.userData.ph) * 0.05;
      }
    }
    // 极光缓慢流动 + 流星划过
    for (var ai = 0; ai < AURORA.length; ai++) {
      var A = AURORA[ai];
      A.tex.offset.x += A.sp * dt;
      A.m.material.opacity = A.op * (0.80 + 0.20 * Math.sin(t * 0.45 + A.ph));
      A.m.position.y = A.baseY + Math.sin(t * 0.20 + A.ph) * 0.9;
      var pp = A.geo.attributes.position;
      for (var vi = 0; vi < pp.count; vi++) {
        var vx = A.base[vi * 3], vy = A.base[vi * 3 + 1];
        var uu = vx / A.w;
        var sway = Math.sin(uu * 5.5 + t * 0.30 + A.ph) * 0.9 + Math.sin(uu * 11 + t * 0.5 + A.ph) * 0.35;
        pp.setY(vi, vy + sway * (0.4 + (vy / A.h + 0.5) * 0.8));
      }
      pp.needsUpdate = true;
    }
    for (var mi = 0; mi < METEORS.length; mi++) {
      var M = METEORS[mi];
      if (M.wait > 0) { M.wait -= dt; if (M.wait <= 0) spawnMeteor(M, 0); continue; }
      M.life += dt;
      M.x += Math.cos(M.ang) * M.sp * dt;
      M.y += Math.sin(M.ang) * M.sp * dt;
      M.g.position.set(M.x, M.y, M.z);
      var k = M.life / M.max;
      var al = k < 0.16 ? k / 0.16 : (k > 0.72 ? Math.max(0, (1 - k) / 0.28) : 1);
      M.trail.material.opacity = 0.95 * al;
      if (M.photo) {
        M.head.material.opacity = 0;
        M.ph.material.opacity = Math.min(1, al * 1.15);
        M.halo.material.opacity = al * (0.52 + 0.16 * Math.sin(t * 6.2 + mi * 1.7));
      } else {
        M.head.material.opacity = 0.95 * al;
      }
      if (M.life >= M.max) spawnMeteor(M, 0.3 + Math.random() * 1.7);
    }
    // 火舌抖动 + 旗帜飘动
    for (var ft = 0; ft < DECOR.fires.length; ft++) {
      var FF = DECOR.fires[ft], TL = FF.tongues;
      for (var q = 0; q < TL.length; q++) {
        var tg2 = TL[q];
        var s2 = 0.72 + Math.sin(t * tg2.sp * 6 + tg2.ph) * 0.28;
        tg2.m.scale.set(1 - (s2 - 0.7) * 0.3, s2, 1 - (s2 - 0.7) * 0.3);
        tg2.m.position.y = tg2.baseY + s2 * 0.06;
        tg2.m.material.opacity = 0.45 + s2 * 0.35;
      }
    }
    for (var fg = 0; fg < DECOR.flags.length; fg++) {
      var FL = DECOR.flags[fg];
      FL.m.rotation.y = Math.sin(t * 2.4 + FL.phase) * 0.35;
      FL.m.rotation.z = Math.sin(t * 3.1 + FL.phase) * 0.06;
    }
    // 相机视差 + 头部转向
    var tx, ty, hz = 0;
    if (HEAD.on && HEAD.ready) {
      // 校准后的软死区：停住时画面纹丝不动，摆头时立刻跟手
      var dz = 0.045;
      var hx = Math.sign(HEAD.x) * Math.max(0, Math.abs(HEAD.x) - dz) / (1 - dz);
      var hy = Math.sign(HEAD.y) * Math.max(0, Math.abs(HEAD.y) - dz) / (1 - dz);
      tx = clamp(hx * 1.85, -1.45, 1.45);
      ty = clamp(-hy * 2.3, -1.8, 1.8);
      hz = clamp((HEAD.face - 0.28) * 8.5, -1.1, 1.1);
    } else {
      if (gyro.full) {
        tx = clamp(gyroX, -1.1, 1.1);
        ty = clamp(gyroY, -1.0, 1.0);
      } else {
        tx = clamp(pointerNX * 0.55 + gyroX * 0.4, -1.1, 1.1);
        ty = clamp(-pointerNY * 0.42 + gyroY * 0.55, -1.0, 1.0);
      }
    }
    parX += (tx - parX) * Math.min(1, dt * 9);
    parY += (ty - parY) * Math.min(1, dt * 9);
    // 头往哪边转，树就往哪边转（和手指拖动是同一个自由度）
    var targetSpin = (HEAD.on && HEAD.ready) ? clamp(HEAD.x * 1.35, -0.9, 0.9) : 0;
    headSpin += (targetSpin - headSpin) * Math.min(1, dt * 8);
    world.rotation.y = spinBase + headSpin + cineSpin + (cineOrbitSpeed > 0 ? Math.sin(cineCam * 0.21) * 0.045 : 0);
    camPos.set(parX * 0.62, Math.max(0.75, camHeight + parY * 1.45 + (cineOrbitSpeed > 0 ? Math.sin(cineCam * 0.19) * 0.24 : 0)), camDist - hz + (cineOrbitSpeed > 0 ? Math.sin(cineCam * 0.11) * 0.5 : 0));
    camera.position.lerp(camPos, Math.min(1, dt * 6));
    camera.lookAt(0, lookY, 0);

    // 画质自适应：跑得动就往上顶分辨率，掉帧再慢慢退
    if (tAcc > 3 && !reduce) {
      QUALITY.acc += dt; QUALITY.frames++;
      if (QUALITY.acc > 1.2) {
        var qfps = QUALITY.frames / QUALITY.acc;
        var qmax = (HEAD.on && HEAD.ready) ? Math.min(QUALITY.max, 1.6) : QUALITY.max;
        if (qfps < 46 && QUALITY.level > QUALITY.min) {
          QUALITY.level = Math.max(QUALITY.min, QUALITY.level - 0.18);
          renderer.setPixelRatio(QUALITY.level);
        } else if (qfps > 57 && QUALITY.level < qmax) {
          QUALITY.level = Math.min(qmax, QUALITY.level + 0.10);
          renderer.setPixelRatio(QUALITY.level);
        } else if (QUALITY.level > qmax) {
          QUALITY.level = qmax;
          renderer.setPixelRatio(QUALITY.level);
        }
        QUALITY.acc = 0; QUALITY.frames = 0;
      }
    }

    renderer.render(scene, camera);
  }

  /* ==================== 启动 ==================== */
  window.addEventListener('resize', function () {
    var oldHalf = halfW;
    layout();
    if (Math.abs(oldHalf - halfW) < 0.01) return;
  });
  window.addEventListener('orientationchange', function () { setTimeout(layout, 220); });

  renderHero();
  renderWall();
  recUI();
  setTimeout(function () { renewVoices(); }, 1500);
  setTimeout(function () { prefetchVoices(); }, 3200);
  if (!wallId) setWallStatus('', '正在连接共享祝福墙…');
  layout();
  buildCards();
  (function polishTextures() {
    var maxA = (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) ? renderer.capabilities.getMaxAnisotropy() : 1;
    var target = Math.min(8, maxA);
    var keys = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'specularMap'];
    scene.traverse(function (o) {
      var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (!mats) return;
      for (var mi = 0; mi < mats.length; mi++) {
        var m = mats[mi];
        if (!m) continue;
        for (var ki = 0; ki < keys.length; ki++) {
          var tex = m[keys[ki]];
          if (tex && tex.isTexture && target > 1) {
            if ((tex.anisotropy || 1) < target) { tex.anisotropy = target; tex.needsUpdate = true; }
          }
        }
      }
    });
  })();
  tickCountdown();
  setInterval(tickCountdown, 1000);
  animate();

  /* ==================== 手势散开：拨开针叶，露出树心里的祝福 ==================== */
  var SCAT = { p: 0, target: 0, layers: null, group: null, sprites: [], built: false };
  function scatCollect() {
    var layers = [];
    tree.traverse(function (o) {
      if (!o.isPoints || !o.material || o.material.map !== TEX_NEEDLE) return;
      var pa = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
      if (!pa || !pa.array || !pa.count) return;
      var base = new Float32Array(pa.array);
      var dir = new Float32Array(pa.array.length);
      var ph = new Float32Array(pa.count);
      for (var i = 0; i < pa.count; i++) {
        var x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
        var r = Math.sqrt(x * x + z * z) || 0.0001;
        // 越靠外的枝叶推得越远；树心附近留出空间
        var amp = 0.85 + Math.min(3.20, r * 1.55) + Math.random() * 1.10;  // SCAT3
        dir[i * 3] = (x / r) * amp;
        dir[i * 3 + 1] = 0.40 + Math.max(0, y / H) * 1.15 + Math.random() * 0.70;  // SCAT3
        dir[i * 3 + 2] = (z / r) * amp;
        ph[i] = Math.random() * Math.PI * 2;
      }
      o.material.__scatLayer = 1;
      layers.push({ pa: pa, base: base, dir: dir, ph: ph, mat: o.material, op: o.material.opacity });
    });
    return layers;
  }

  function scatTex(text, who, hero) {
    var cv = document.createElement('canvas');
    cv.width = hero ? 1024 : 768; cv.height = hero ? 460 : 300;
    var W = cv.width, Hc = cv.height;
    var g = cv.getContext('2d');
    var fs = hero ? 108 : 54;
    g.clearRect(0, 0, W, Hc);
    g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,0.8)';
    g.shadowBlur = hero ? 26 : 20;
    g.fillStyle = hero ? 'rgba(255,238,196,0.98)' : 'rgba(255,234,188,0.96)';
    g.font = '600 ' + fs + 'px "Noto Serif SC","Songti SC",serif';
    var per = hero ? 8 : 9;
    var lines = [], t = String(text || '');
    while (t.length > per) { lines.push(t.slice(0, per)); t = t.slice(per); if (lines.length >= 3) break; }
    if (t && lines.length < 3) lines.push(t);
    var lh = fs * 1.28;
    var top = Hc * 0.44 - (lines.length - 1) * lh * 0.5 + fs * 0.32;
    for (var i = 0; i < lines.length; i++) {
      g.fillText(lines[i], W / 2, top + i * lh);
      g.fillText(lines[i], W / 2, top + i * lh);
    }
    if (who) {
      g.shadowBlur = 8;
      g.fillStyle = 'rgba(226,236,250,0.72)';
      g.font = (hero ? 54 : 36) + 'px "Noto Serif SC",serif';
      g.fillText('—— ' + who, W / 2, top + (lines.length - 1) * lh + (hero ? 70 : 48));
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    tex.__scat = 1;
    return tex;
  }

  function scatBuild() {
    if (SCAT.built) return;
    SCAT.built = true;
    SCAT.layers = scatCollect();
    var grp = new THREE.Group();
    tree.add(grp);
    SCAT.group = grp;
    // 树心暖光
    var gc = document.createElement('canvas');
    gc.width = gc.height = 256;
    var gg = gc.getContext('2d');
    var rad = gg.createRadialGradient(128, 128, 4, 128, 128, 126);
    rad.addColorStop(0, 'rgba(255,236,190,0.95)');
    rad.addColorStop(0.45, 'rgba(255,206,130,0.35)');
    rad.addColorStop(1, 'rgba(255,196,120,0)');
    gg.fillStyle = rad; gg.fillRect(0, 0, 256, 256);
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(gc), transparent: true, opacity: 0, depthWrite: false,
      depthTest: false, blending: THREE.AdditiveBlending
    }));
    glow.renderOrder = 18;  // SCAT2
    glow.scale.set(4.8, 4.8, 1);
    glow.position.set(0, H * 0.62, 0);
    grp.add(glow);
    SCAT.glow = glow;

    SCAT.reveal = new THREE.Group();
    grp.add(SCAT.reveal);

    SCAT.body = [];
    tree.children.forEach(function (o) {
      if (o === grp || o === ballGroup || o === window.__anStar || o === window.__anStarPad) return;
      o.traverse(function (m) {
        if (!m.material) return;
        var arr = Array.isArray(m.material) ? m.material : [m.material];
        for (var bi = 0; bi < arr.length; bi++) {
          var mt = arr[bi];
          if (!mt || mt.__scatBody || mt.__scatLayer) return;
          mt.__scatBody = 1;
          SCAT.body.push({ mat: mt, op: mt.opacity == null ? 1 : mt.opacity });
        }
      });
    });
  }

  (function scatLoop() {
    requestAnimationFrame(scatLoop);
    if (!SCAT.layers || !SCAT.layers.length) return;
    var d = SCAT.target - SCAT.p;
    if (Math.abs(d) < 0.0008) {
      if (SCAT.target === 0 && SCAT.p < 0.002) { SCAT.p = 0; return; }
    }
    SCAT.p += d * 0.09;
    var p = SCAT.p < 0 ? 0 : (SCAT.p > 1 ? 1 : SCAT.p);
    // easeOutCubic
    var e = 1 - Math.pow(1 - p, 3);
    var now = performance.now() / 1000;
    for (var li = 0; li < SCAT.layers.length; li++) {
      var L = SCAT.layers[li], a = L.pa.array, b = L.base, dv = L.dir, ph = L.ph;
      for (var i = 0, n = L.pa.count; i < n; i++) {
        var wob = 0.86 + 0.14 * Math.sin(now * 1.6 + ph[i]);
        a[i * 3] = b[i * 3] + dv[i * 3] * e * wob;
        a[i * 3 + 1] = b[i * 3 + 1] + dv[i * 3 + 1] * e * wob;
        a[i * 3 + 2] = b[i * 3 + 2] + dv[i * 3 + 2] * e * wob;
      }
      L.pa.needsUpdate = true;
    }
    var op = Math.max(0, Math.min(1, (e - 0.16) / 0.45));  // SCAT2
    if (SCAT.glow) SCAT.glow.material.opacity = op * 0.9;
    // SCAT5：松针扩散到位后慢慢隐去，把画面让给祝福 / 照片
    var fade = Math.max(0, Math.min(1, (e - 0.58) / 0.34));
    for (var ly = 0; ly < SCAT.layers.length; ly++) {
      var LL = SCAT.layers[ly];
      if (LL.mat) LL.mat.opacity = (LL.op == null ? 1 : LL.op) * (1 - fade);
    }
    for (var bfi = 0; bfi < (SCAT.body || []).length; bfi++) {
      var BB = SCAT.body[bfi];
      var bv = (BB.op == null ? 1 : BB.op) * (1 - fade);
      if (bv < 0.999 && !BB.mat.transparent) { BB.mat.transparent = true; BB.mat.needsUpdate = true; BB.tr = 1; }
      else if (bv > 0.999 && BB.tr) { BB.mat.transparent = false; BB.mat.needsUpdate = true; BB.tr = 0; }
      BB.mat.opacity = bv;
    }
    var rp = Math.max(0, Math.min(1, (e - 0.66) / 0.30));
    for (var s = 0; s < SCAT.sprites.length; s++) {
      var sp = SCAT.sprites[s];
      sp.material.opacity = rp * (s === 0 ? 1 : 0.9);
      sp.position.y += Math.sin(now * 0.9 + s) * 0.00035;
    }
  })();


  // ---------- 松针淡出后露出的内容：祝福（优先自己的）或挂树照片 ----------
  function scatPickBlessings() {
    var arr = (SCAT.wishes || []).filter(function (w) { return w && String(w.t || '').trim().length > 1; });
    if (!arr.length) return [];
    var me = '';
    try { me = localStorage.getItem('an_inviter') || ''; } catch (e) { }
    var mine = [], others = [];
    for (var i = 0; i < arr.length; i++) {
      var w = arr[i], who = String(w.f || w.o || '');
      if (me && who === me) mine.push(w); else others.push(w);
    }
    var out = [];
    if (mine.length) out.push(mine[Math.floor(Math.random() * mine.length)]);
    var pool = others.slice();
    while (out.length < 3 && pool.length) {
      out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return out;
  }

  function scatClearReveal() {
    for (var i = 0; i < SCAT.sprites.length; i++) {
      var sp = SCAT.sprites[i];
      if (SCAT.reveal) SCAT.reveal.remove(sp);
      try { if (sp.material.map && sp.material.map.__scat) sp.material.map.dispose(); } catch (e) { }
      try { sp.material.dispose(); } catch (e) { }
    }
    SCAT.sprites = [];
  }

  function scatSidePos(side, dy) {
    var out = new THREE.Vector3();
    try {
      var camR = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      var base = new THREE.Vector3();
      tree.getWorldPosition(base);
      out.copy(base).addScaledVector(camR, side);
      out.y = base.y + dy;
      var camP = new THREE.Vector3();
      camera.getWorldPosition(camP);
      var toCam = camP.clone().sub(base).normalize();
      out.addScaledVector(toCam, 1.3);
      tree.worldToLocal(out);
    } catch (e) {
      out.set(side, H * 0.32, 1.2);
    }
    return out;
  }

  function scatShow(sp, x, y, z, sx, sy) {
    sp.renderOrder = 20;
    sp.position.set(x, y, z);
    sp.scale.set(sx, sy, 1);
    SCAT.reveal.add(sp);
    SCAT.sprites.push(sp);
  }

  function scatReveal(force) {
    if (!SCAT.reveal) return;
    scatClearReveal();
    var photos = (window.__anPhotoUrls && window.__anPhotoUrls()) || [];
    var usePhoto = force === 'photo' ? true : force === 'wish' ? false
      : (photos.length > 0 && Math.random() < 0.5);

    if (usePhoto) {
      var n = Math.min(photos.length, 3);
      for (var i = 0; i < n; i++) {
        var url = photos[Math.floor(Math.random() * photos.length)];
        var ps = new THREE.Sprite(new THREE.SpriteMaterial({
          map: photoDiscTex(url), transparent: true, opacity: 0, depthWrite: false, depthTest: false
        }));
        if (i === 0) scatShow(ps, 0, H * 0.46, 1.2, 2.05, 2.05);
        else {
          var sgn = (i === 1) ? -1 : 1;
          var q2 = scatSidePos(sgn * 2.5, i === 1 ? 1.85 : 0.65);
          scatShow(ps, q2.x, q2.y, q2.z, 1.15, 1.15);
        }
      }
      return;
    }

    var build = function (arr) {
      SCAT.wishes = arr || [];
      var pick = scatPickBlessings();
      if (!pick.length) return;
      for (var k = 0; k < pick.length; k++) {
        var w = pick[k], hero = (k === 0);
        var tex = scatTex(String(w.t || '').slice(0, 40), String(w.f || w.o || ''), hero);
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false
        }));
        if (hero) scatShow(sp, 0, H * 0.54, 1.25, 5.6, 2.52);
        else {
          var sgn = (k === 1) ? -1 : 1;
          var q = scatSidePos(sgn * 2.45, k === 1 ? 1.95 : 0.75);
          scatShow(sp, q.x, q.y, q.z, 2.85, 1.11);
        }
      }
    };

    fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
      build((j && j.data && j.data.wishes) || []);
    }).catch(function () { });
  }

  window.__anScatDBG = function () {
    return (SCAT.sprites || []).map(function (o) {
      var e = o.matrixWorld.elements;
      return [o.position.x.toFixed(2), o.position.y.toFixed(2), o.position.z.toFixed(2),
              'W' + e[12].toFixed(1) + ',' + e[13].toFixed(1) + ',' + e[14].toFixed(1),
              'sc' + o.scale.x.toFixed(2), 'op' + o.material.opacity.toFixed(2)].join(' ');
    });
  };

  window.__anScatterOpen = function (force) {
    scatBuild();
    SCAT.target = 1;
    scatReveal(force);
    return SCAT.layers ? SCAT.layers.length : 0;
  };
  window.__anScatterClose = function () { SCAT.target = 0; };
  window.__anScatterState = function () { return SCAT.p; };


  /* ==================== 手势联动：旋转 / 螺旋上升 / 星星 / 雪橇 ==================== */
  window.__anSpinSet = function (v) { window.__anSpinHoldV = v; };
  window.__anSpinAdd = function (d) { spinBase += d; };
  window.__anSpinNow = function () { return spinBase; };

  // 低帧率时逐级减负：先关细雪层、少画螺旋粒子；再关大雪花层
  window.__anQLvl = 0;
  window.__anQualitySet = function (l) {
    window.__anQLvl = l;
    try {
      if (l >= 1) {
        if (SNOWS[2] && SNOWS[2].dom) SNOWS[2].dom.visible = false;
        if (SPIR.pts) SPIR.pts.geometry.setDrawRange(0, 900);
      }
      if (l >= 2) {
        if (SNOWS[1] && SNOWS[1].dom) SNOWS[1].dom.visible = false;
        if (SPIR.pts) SPIR.pts.geometry.setDrawRange(0, 520);
      }
    } catch (e) { }
  };

  // —— 螺旋上升：粒子绕树盘旋而上，到顶后点星 + 雪橇飞过
  var SPIR = { on: false, t: 0, pts: null, p: null, ph: null, grp: null, done: false };
  function spirBuild() {
    if (SPIR.grp) return;
    var N = 1500;
    var pos = new Float32Array(N * 3), ph = new Float32Array(N);
    for (var i = 0; i < N; i++) { ph[i] = Math.random(); }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var m = new THREE.PointsMaterial({
      size: 0.105, map: TEX_GLOW, transparent: true, opacity: 0.98,
      color: 0xfff1cc, blending: THREE.AdditiveBlending, depthWrite: false
    });
    var pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    var grp = new THREE.Group();
    grp.add(pts);
    world.add(grp);
    SPIR.grp = grp; SPIR.pts = pts; SPIR.p = pos; SPIR.ph = ph;
    if (window.__anQLvl >= 2) g.setDrawRange(0, 520); else if (window.__anQLvl >= 1) g.setDrawRange(0, 900);
  }

  function spirStep(dt) {
    if (!SPIR.on) return;
    var el = (performance.now() - (SPIR.t0 || 0)) / 1000;
    SPIR.t = el;
    var D = 2.9;                       // 整段爬升时长
    var k = Math.min(1, el / D);
    var N = SPIR.ph.length, arr = SPIR.p;
    for (var i = 0; i < N; i++) {
      var ph = SPIR.ph[i];
      var t = Math.max(0, Math.min(1, (k - ph * 0.55) / 0.45));
      var e = t * t * (3 - 2 * t);
      var y = 0.12 + e * (H * 0.93);
      var coneR = (typeof treeR === 'function') ? treeR(y) : (RAD * (1 - y / H));
      var rad = coneR + 0.16 + 0.13 * Math.sin(i * 1.7);
      var ang = ph * 6.283 + e * 7.4 + el * 1.5;
      arr[i * 3] = Math.cos(ang) * rad;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = Math.sin(ang) * rad;
    }
    SPIR.pts.geometry.attributes.position.needsUpdate = true;
    SPIR.pts.material.opacity = k < 0.86 ? 0.95 : 0.95 * (1 - (k - 0.86) / 0.14);
    if (k >= 1 && !SPIR.done) { SPIR.done = true; starFlash(); sleighFly(); SPIR.on = false; setTimeout(spirStop, 900); }
  }

  function spirStop() {
    SPIR.on = false; SPIR.done = false; SPIR.t = 0;
    if (SPIR.grp) { world.remove(SPIR.grp); try { SPIR.pts.geometry.dispose(); SPIR.pts.material.dispose(); } catch (e) { } }
    SPIR.grp = null; SPIR.pts = null; SPIR.p = null; SPIR.ph = null;
  }

  window.__anSpiralPlay = function () {
    spirBuild();
    if (!SPIR.grp) return false;
    SPIR.on = true; SPIR.t = 0; SPIR.done = false; SPIR.t0 = performance.now();
    return true;
  };
  window.__anSpiralStop = spirStop;
  window.__anSleighFly = sleighFly;
  window.__anStarFlash = starFlash;
  window.__anSleighInfo = function () {
    if (!SLEIGH) return null;
    var v = new THREE.Vector3();
    SLEIGH.g.getWorldPosition(v);
    var d = camera.position.distanceTo(v);
    v.project(camera);
    return { sx: +(v.x * 0.5 + 0.5).toFixed(3), sy: +(-v.y * 0.5 + 0.5).toFixed(3), z: +v.z.toFixed(3), dist: +d.toFixed(2), t: +SLEIGH.t.toFixed(3), dur: SLEIGH.dur, steps: (window.__sleighSteps||0) };
  };

  // —— 星星闪耀
  var FLASH = { t: 0, on: false, base: 0 };
  function starFlash() {
    var S = window.__anStar;
    if (!S || !S.material) return;
    FLASH.on = true; FLASH.t = 0; FLASH.t0 = performance.now();
    FLASH.base = (window.__anStarBase == null ? 1 : window.__anStarBase);
    if (window.__anStarPad) window.__anStarPad.scale.setScalar(0.46);
    var c = new THREE.Vector3();
    S.getWorldPosition(c);
    c.project(camera);
    var sx = (c.x * 0.5 + 0.5) * innerWidth, sy = (-c.y * 0.5 + 0.5) * innerHeight;
    for (var i = 0; i < 5; i++) setTimeout(function () { if (window.__anBurstSoft) window.__anBurstSoft(sx, sy); }, i * 120);
  }

  function flashStep(dt) {
    if (!FLASH.on) return;
    var k = Math.min(1, (performance.now() - (FLASH.t0 || 0)) / 1800);
    var pulse = 1 + 2.6 * Math.sin(Math.PI * k) * (1 - k * 0.4);
    var S2 = window.__anStar; if (S2 && S2.material) S2.material.emissiveIntensity = (FLASH.base || 1) * pulse;
    if (window.__anStarPad) window.__anStarPad.scale.setScalar(0.46 + 0.5 * Math.sin(Math.PI * k));
    if (k >= 1) { FLASH.on = false; var S3 = window.__anStar; if (S3 && S3.material) S3.material.emissiveIntensity = FLASH.base || 1; if (window.__anStarPad) window.__anStarPad.scale.setScalar(0.46); }
  }

  // —— 雪橇飞过（鹿 + 雪橇 + 尾灯），从右后方弧形掠过
  var SLEIGH = null;
  function sleighFly() {
    if (SLEIGH) return;
    var g = new THREE.Group();
    var dark = new THREE.MeshStandardMaterial({ color: 0x54352a, roughness: 0.62, metalness: 0.15, emissive: 0x140a06, emissiveIntensity: 0.6 });
    var gold = new THREE.MeshStandardMaterial({ color: 0xffd79a, metalness: 0.9, roughness: 0.3, emissive: 0x6b4a12, emissiveIntensity: 0.7 });
    var sled = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.24), dark);
    sled.position.set(0, 0, 0);
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.24), dark);
    back.position.set(-0.28, 0.16, 0);
    var runner = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 8), gold);
    runner.rotation.z = Math.PI / 2; runner.position.set(0, -0.11, 0.1);
    var runner2 = runner.clone(); runner2.position.z = -0.1;
    g.add(sled, back, runner, runner2);
    for (var d = 0; d < 3; d++) {
      var deer = new THREE.Group();
      var body = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.34, 8), dark);
      body.rotation.z = -Math.PI / 2;
      var head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 7), dark);
      head.position.set(0.2, 0.1, 0); head.rotation.z = -0.7;
      var antler = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), gold);
      antler.position.set(0.24, 0.2, 0);
      deer.add(body, head, antler);
      deer.position.set(0.42 - d * 0.34, 0.02, (d === 1 ? 0.16 : 0));
      g.add(deer);
    }
    for (var L = 0; L < 6; L++) {
      var b = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_GLOW, color: 0xffe1a8, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      b.scale.set(0.5, 0.5, 1);
      b.position.set(-0.2 - L * 0.28, 0.12 + Math.sin(L) * 0.1, 0);
      g.add(b);
    }
    var sl = new THREE.PointLight(0xffd9a0, 9, 5.5, 2); sl.position.set(0, 0.45, 0.7); g.add(sl);
    g.scale.setScalar(2.6);
    world.add(g);
    SLEIGH = { g: g, t: 0, t0: performance.now(), dur: 7.5 };
  }

  function sleighStep(dt) {
    if (!SLEIGH) return;
    var el = (performance.now() - (SLEIGH.t0 || 0)) / 1000;
    SLEIGH.t = el;
    var k = el / SLEIGH.dur;
    if (k >= 1) { world.remove(SLEIGH.g); SLEIGH = null; return; }
    var a = -0.9 + k * 2.35;                     // 从右后方绕到左后方
    var R = 6.4, y = 2.85 + Math.sin(k * Math.PI) * 1.25;
    SLEIGH.g.position.set(Math.cos(a) * R, y, Math.sin(a) * R - 2.0);
    SLEIGH.g.rotation.y = -a + 1.2;
    SLEIGH.g.rotation.z = Math.sin(k * Math.PI * 2) * 0.08;
  }

  (function gestureSceneLoop() {
    requestAnimationFrame(gestureSceneLoop);
    var last = performance.now();
    function tick() {
      var now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      spirStep(dt); flashStep(dt); sleighStep(dt);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })();

  /* ---------- 我的照片流星：面板 ---------- */
  (function initPhotoMeteors() {
    var wrap = document.getElementById('pmWrap');
    var rail = document.getElementById('railPhotos');
    var list = document.getElementById('pmList');
    var add = document.getElementById('pmAdd');
    var all = document.getElementById('pmAll');
    var close = document.getElementById('pmClose');
    var file = document.getElementById('pmFile');
    if (!wrap || !rail || !list) return;

    var tipTimer = 0;
    function pmTip(msg) {
      var t = wrap.querySelector('.pmTip');
      if (!t) {
        t = document.createElement('div');
        t.className = 'pmTip';
        t.style.cssText = 'position:fixed;left:50%;bottom:88px;transform:translateX(-50%);padding:9px 14px;border-radius:999px;background:rgba(10,16,28,.92);color:#e8eefc;font-size:13px;line-height:1.4;z-index:99;pointer-events:none;opacity:0;transition:opacity .2s';
        document.body.appendChild(t);
      }
      t.textContent = msg;
      t.style.opacity = '1';
      clearTimeout(tipTimer);
      tipTimer = setTimeout(function () { t.style.opacity = '0'; }, 2600);
    }

    var HANG = [];
    try { HANG = JSON.parse(localStorage.getItem('an_hang') || '[]') || []; } catch (e) { HANG = []; }
    function saveHang() {
      try { localStorage.setItem('an_hang', JSON.stringify(HANG)); } catch (e) { }
      if (window.__anTreePhotos) window.__anTreePhotos(HANG);
    }
    window.__anPhotoUrls = function () { return HANG.length ? HANG : PHOTOS.slice(-12).reverse(); };
    window.__anHangSet = function (list) { HANG = list || []; saveHang(); };
    if (window.__anTreePhotos) window.__anTreePhotos(HANG);  /* ANHANG2 */

    function shrink(f, cb) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 420;
            var s = Math.min(1, max / Math.max(img.width, img.height));
            var cw = Math.max(1, Math.round(img.width * s));
            var ch = Math.max(1, Math.round(img.height * s));
            var cv = document.createElement('canvas');
            cv.width = cw; cv.height = ch;
            cv.getContext('2d').drawImage(img, 0, 0, cw, ch);
            cb(cv.toDataURL('image/jpeg', 0.82));
          } catch (e) { cb(null); }
        };
        img.onerror = function () { cb(null); };
        img.src = fr.result;
      };
      fr.onerror = function () { cb(null); };
      fr.readAsDataURL(f);
    }
    window.__anShrink = shrink;

    function render() {
      list.innerHTML = '';
      if (!PHOTOS.length) {
        var d = document.createElement('div');
        d.className = 'pmEmpty';
        d.textContent = '还没有照片。选一张，流星就会带着它飞过。';
        list.appendChild(d);
      }
      for (var i = 0; i < PHOTOS.length; i++) {
        (function (idx) {
          var cell = document.createElement('div');
          cell.className = 'pmCell';
          var box = document.createElement('div');
          box.className = 'pmItem';
          var im = document.createElement('img');
          im.src = PHOTOS[idx];
          im.alt = '';
          box.appendChild(im);
          var x = document.createElement('button');
          x.type = 'button';
          x.className = 'pmDel';
          x.textContent = '×';
          x.onclick = function () {
            PHOTOS.splice(idx, 1);
            PHOTO_NOTES.splice(idx, 1);
            savePhotos();
            render();
          };
          box.appendChild(x);
          var hg = document.createElement('button');
          hg.type = 'button';
          hg.className = 'pmHang' + (HANG.indexOf(PHOTOS[idx]) >= 0 ? ' on' : '');
          hg.textContent = HANG.indexOf(PHOTOS[idx]) >= 0 ? '已挂树上' : '挂树上';
          hg.onclick = function (e) {
            e.stopPropagation();
            var u = PHOTOS[idx];
            var k = HANG.indexOf(u);
            if (k >= 0) HANG.splice(k, 1);
            else { if (HANG.length >= 12) HANG.shift(); HANG.push(u); }
            saveHang();
            render();
          };
          box.appendChild(hg);
          cell.appendChild(box);  /* ANHANG */
          var nt = document.createElement('input');
          nt.className = 'pmNote';
          nt.maxLength = 24;
          nt.placeholder = '起个名 / 写句话';
          nt.value = PHOTO_NOTES[idx] || '';
          nt.oninput = function () {
            PHOTO_NOTES[idx] = nt.value;
            savePhotos();
          };
          cell.appendChild(nt);
          list.appendChild(cell);
        })(i);
      }
      all.className = PHOTO_ALWAYS ? 'fbStart' : '';
      all.textContent = PHOTO_ALWAYS ? '每颗流星都用我的照片（已开）' : '每颗流星都用我的照片';
      // 同一张照片顺手挂到树上，点一下能看大图
      if (window.__anTreePhotos) {
        var sig = PHOTOS.length + '|' + PHOTOS.map(function (p) { return p.length; }).join(',');
        if (sig !== window.__anPhotoSig) { window.__anPhotoSig = sig; window.__anTreePhotos(PHOTOS); }
      }
    }

    rail.addEventListener('click', function () { render(); wrap.hidden = false; });
    /* 「上传照片」入口同样打开照片墙面板（旧按钮归集后此绑定曾丢失） */
    var up = document.getElementById('railUpload');
    if (up) up.addEventListener('click', function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); render(); wrap.hidden = false; });
    close.addEventListener('click', function () { wrap.hidden = true; });
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.hidden = true; });
    /* 上传进度 + 回执 + 重试 */
    var RETRY = [];
    var retryBar = document.createElement('div');
    retryBar.style.cssText = 'display:none;margin:2px 2px 10px;font-size:12.5px;color:#ffc07a;align-items:center;gap:8px;';
    retryBar.innerHTML = '<button type="button" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(255,192,122,.45);background:rgba(255,192,122,.12);color:#ffd9a8;font-size:12.5px;">重试上传</button><span></span>';
    var retryBtn = retryBar.querySelector('button');
    var retryTxt = retryBar.querySelector('span');
    list.parentNode.insertBefore(retryBar, list);
    function syncRetry() {
      if (!RETRY.length) { retryBar.style.display = 'none'; return; }
      retryBar.style.display = 'flex';
      retryTxt.textContent = '有 ' + RETRY.length + ' 张没传上去';
    }
    retryBtn.addEventListener('click', function () {
      var q = RETRY.slice();
      RETRY = [];
      syncRetry();
      pmTip('重新上传 ' + q.length + ' 张…');
      q.forEach(function (it) {
        if (it.kind === 'thumb') sendPrivShot(it.data, it.name, function (ok) {
          if (!ok) { RETRY.push(it); syncRetry(); }
          else pmTip('补传成功');
        });
        else sendPrivOriginal(it.file, it.st, function (ok) {
          if (!ok) { RETRY.push(it); syncRetry(); }
        });
      });
    });

    add.addEventListener('click', function () {
      if (PHOTOS.length >= PHOTO_MAX) { pmTip('已经满 ' + PHOTO_MAX + ' 张了，先删一张再传新的。'); return; }
      try { file.click(); } catch (e) { }
    });
    file.addEventListener('change', function () {
      var fs2 = [].slice.call(file.files || []);
      file.value = '';
      var pics = fs2.filter(function (f) {
        return /^image\//.test(f.type || '') || /\.(jpe?g|png|webp)$/i.test(f.name || '');
      });
      if (pics.length < fs2.length) pmTip('视频请用旁边的 📹「反馈」发给我，这里只放照片。');
      if (!pics.length) { fs2 = []; return; }
      fs2 = pics;
      var idx = 0;
      var skipped = 0, total = 0, okN = 0, badN = 0, closed = false;
      function finish() {
        if (closed) return;
        closed = true;
        savePhotos(); render(); syncRetry();
        if (skipped > 0) pmTip('最多放 ' + PHOTO_MAX + ' 张，多出来的 ' + skipped + ' 张没有放进去。');
        else if (badN > 0) pmTip('传上去 ' + okN + ' 张，' + badN + ' 张失败，可以点「重试上传」');
        else if (total > 0) pmTip('✓ 已挂到树上 · ' + total + ' 张（原图也留了一份）');
      }
      function maybeFinish() {
        if (idx >= fs2.length && okN + badN >= total * 2) finish();
      }
      function settle(ok) {
        if (ok) okN++; else badN++;
        maybeFinish();
      }
      (function step() {
        if (idx >= fs2.length) { maybeFinish(); return; }
        if (PHOTOS.length >= PHOTO_MAX) { skipped += (fs2.length - idx); maybeFinish(); return; }
        var f = fs2[idx++];
        var st = stamp();
        shrink(f, function (d) {
          if (d && PHOTOS.length < PHOTO_MAX) {
            PHOTOS.push(d);
            pushMoment('photos', { u: d });
            savePhotos(); render();
            total++;
            pmTip('正在上传 ' + total + ' 张…第 ' + total + ' 张');
            var nm = '照片流星-' + st + '.jpg';
            sendPrivShot(d, nm, function (ok) {
              if (!ok) RETRY.push({ kind: 'thumb', data: d, name: nm });
              settle(ok);
            });
            sendPrivOriginal(f, st, function (ok) {
              if (!ok) RETRY.push({ kind: 'orig', file: f, st: st });
              settle(ok);
            });
          } else { skipped++; }
          step();
        });
      })();
    });
    var scat = document.getElementById('pmScatter');
    if (scat) scat.addEventListener('click', function () {
      if (!PHOTOS.length) { wrap.hidden = true; alert('先在 🖼 里选一张照片，才散得开。'); return; }
      wrap.hidden = true;
      if (window.__anScatter) window.__anScatter();
      setTimeout(function () {
        showPhotoBig(PHOTOS[(Math.random() * PHOTOS.length) | 0]);
      }, 1150);
    });
    all.addEventListener('click', function () { PHOTO_ALWAYS = !PHOTO_ALWAYS; savePhotos(); render(); });
    render();
  })();


  /* ---------- 配色：九种雪夜（融合自「雪夜来信」） ---------- */
  (function initPalette() {
    var KEY = 'an_palette_v2';
    var PAL = [
      { n: '极光原色', h: 137, s: 60, op: 0, ramp: ['#071a0e','#102e1b','#235b35','#4f8d58','#9bc792'] },
      { n: '粉蓝雪夜', h: 205, s: 82, op: 0.50, ramp: ['#162942','#2f507d','#7aa6df','#a6ccf3','#dceefe'] },
      { n: '雪松青', h: 163, s: 62, op: 0.50, ramp: ['#071b16','#173a2a','#2f6650','#6c9e78','#bfd6ae'] },
      { n: '酒红炉火', h: 14, s: 66, op: 0.50, ramp: ['#260c0c','#591d1a','#9f4130','#d77a4e','#ffd09a'] },
      { n: '极夜紫', h: 268, s: 58, op: 0.46, ramp: ['#150d29','#33205b','#66449b','#a17ad3','#e0c2f5'] },
      { n: '薄荷霜', h: 174, s: 46, op: 0.48, ramp: ['#092320','#164a42','#4a8e7b','#99c9b2','#e0f1dc'] },
      { n: '香槟金', h: 40, s: 72, op: 0.44, ramp: ['#2c2109','#64501b','#ad8735','#dfc175','#fff2c2'] },
      { n: '樱粉', h: 336, s: 64, op: 0.48, ramp: ['#391326','#753052','#d37caa','#f3a5c7','#ffd6e9'] },
      { n: '深青夜', h: 197, s: 76, op: 0.56, ramp: ['#061923','#123c50','#2d6d87','#72acc5','#c5e4ee'] }
    ];
    var st = { i: 0, h: 0, s: 100, b: 100 };
    /* 双场景皮肤：圣诞雪夜 / 跨年夜蓝，各绑一套枝叶配色 + 一组问候文案 */
    var SCENES = [
      { name: '圣诞雪夜', pal: 0, invTitle: '写给你的圣诞夜', invGo: '推门进入圣诞客厅', brandSub: '光 · 落在你身旁', cdTitle: '距离圣诞节' },
      { name: '跨年夜蓝', pal: 4, invTitle: '写给你的跨年夜', invGo: '推门进入跨年客厅', brandSub: '灯火 · 陪你到零点', cdTitle: '距离跨年零点' }
    ];
    var SCENE_KEY = 'an_scene_v1';
    function setText(id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; }
    var curScene = -1;
    function applyScene(i, keepTheme) {
      var sc = SCENES[i]; if (!sc) return;
      curScene = i;
      if (!keepTheme) { st.i = sc.pal; st.h = 0; st.s = 100; st.b = 100; apply(); save(); }
      setText('invTitle', sc.invTitle); setText('invGo', sc.invGo);
      setText('brandSub', sc.brandSub); setText('cdTitle', sc.cdTitle);
      var row = document.getElementById('sceneRow');
      if (row) {
        var btns = row.querySelectorAll('.sceneBtn');
        for (var b = 0; b < btns.length; b++) btns[b].classList.toggle('on', Number(btns[b].getAttribute('data-scene')) === i);
      }
      try { localStorage.setItem(SCENE_KEY, String(i)); } catch (e) { }
    }
    var wrap = document.getElementById('palWrap');
    var rail = document.getElementById('railPalette');
    var grid = document.getElementById('palGrid');
    if (!wrap || !rail || !grid) return;
    var tint = document.getElementById('palTint');
    if (!tint) {
      tint = document.createElement('div');
      tint.id = 'palTint';
      document.body.appendChild(tint);
    }
    var tint2 = document.getElementById('palTint2');
    if (!tint2) {
      tint2 = document.createElement('div');
      tint2.id = 'palTint2';
      document.body.appendChild(tint2);
    }
    var hi = document.getElementById('palHue'), si = document.getElementById('palSat'), bi = document.getElementById('palBri');
    var hv = document.getElementById('palHueV'), sv = document.getElementById('palSatV'), bv = document.getElementById('palBriV');
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); if (o && typeof o.i === 'number') st = o; }
    } catch (e) { }

    /* 只重染树身针叶。参考「雪夜来信」蓝 / 粉两套枝叶的深—中—浅色阶，
       每片针叶仍按原来的明暗比例着色，彩带、挂饰、树顶星和整个雪景都不动。 */
    var leafLayers = [];
    for (var li = 0; li < tree.children.length; li++) {
      var lo = tree.children[li];
      if (!lo.isPoints || !lo.material || lo.material.map !== TEX_NEEDLE || !lo.material.vertexColors) continue;
      var la = lo.geometry && lo.geometry.attributes && lo.geometry.attributes.color;
      if (!la || !la.array) continue;
      leafLayers.push({ attr: la, base: new Float32Array(la.array) });
    }
    var ramp = [];
    function buildRamp(p) {
      ramp = [];
      for (var ri = 0; ri < p.ramp.length; ri++) {
        var rc = new THREE.Color(p.ramp[ri]);
        var rh = rc.getHSL({});
        rc.setHSL(
          (rh.h + st.h / 360 + 2) % 1,
          Math.max(0, Math.min(1, rh.s * st.s / 100)),
          Math.max(0, Math.min(1, rh.l * st.b / 100))
        );
        ramp.push(rc);
      }
    }
    function recolorTree(p) {
      var untouched = st.i === 0 && st.h === 0 && st.s === 100 && st.b === 100;
      if (!untouched) buildRamp(p);
      for (var li2 = 0; li2 < leafLayers.length; li2++) {
        var layer = leafLayers[li2], src = layer.base, dst = layer.attr.array;
        if (untouched) {
          dst.set(src);
        } else {
          for (var vi = 0; vi < src.length; vi += 3) {
            var shade = Math.max(src[vi], src[vi + 1], src[vi + 2]);
            var u = Math.min(1, shade / 0.58) * 4;
            var rk = Math.min(3, Math.floor(u)), rf = u - rk;
            var ca = ramp[rk], cb = ramp[rk + 1];
            dst[vi] = ca.r + (cb.r - ca.r) * rf;
            dst[vi + 1] = ca.g + (cb.g - ca.g) * rf;
            dst[vi + 2] = ca.b + (cb.b - ca.b) * rf;
          }
        }
        layer.attr.needsUpdate = true;
      }
      return leafLayers.length;
    }
    function hsl(i) {
      var p = PAL[i] || PAL[0];
      var hh = (p.h + st.h + 1080) % 360;
      var ss = Math.min(100, Math.round(p.s * st.s / 100));
      return { h: hh, s: ss, p: p };
    }
    function apply() {
      var c = hsl(st.i);
      var col = 'hsl(' + c.h + ',' + c.s + '%,62%)';
      // 老版本在这里给整张画布叠色；现在彻底关掉滤镜，只改针叶顶点色。
      tint.style.display = 'none';
      tint2.style.display = 'none';
      tint.style.opacity = '0';
      tint2.style.opacity = '0';
      cv.style.filter = 'none';
      recolorTree(c.p);
      hv.textContent = st.h + '°';
      sv.textContent = c.s + '%';
      bv.textContent = st.b + '%';
      hi.value = st.h; si.value = st.s; bi.value = st.b;
      for (var i = 0; i < grid.children.length; i++) grid.children[i].className = 'palItem' + (i === st.i ? ' on' : '');
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } }

    for (var i = 0; i < PAL.length; i++) {
      (function (idx) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'palItem';
        var c = hsl(idx);
        b.style.background = (idx === 0)
          ? 'linear-gradient(155deg,#a8e2ff,#7f7bff 58%,#123048)'
          : 'linear-gradient(155deg,hsl(' + c.h + ',' + c.s + '%,74%),hsl(' + c.h + ',' + c.s + '%,46%) 68%,#0e1524)';
        var sp = document.createElement('span');
        sp.textContent = PAL[idx].n;
        b.appendChild(sp);
        b.onclick = function () { st.i = idx; st.h = 0; apply(); save(); };
        grid.appendChild(b);
      })(i);
    }
    hi.oninput = function () { st.h = +hi.value; apply(); save(); };
    si.oninput = function () { st.s = +si.value; apply(); save(); };
    bi.oninput = function () { st.b = +bi.value; apply(); save(); };
    document.getElementById('palReset').onclick = function () {
      st = { i: 0, h: 0, s: 100, b: 100 }; apply(); save();
    };
    document.getElementById('palClose').onclick = function () { wrap.hidden = true; };
    rail.addEventListener('click', function () { apply(); wrap.hidden = false; });
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.hidden = true; });

    var sceneRow = document.getElementById('sceneRow');
    if (sceneRow) {
      var sceneBtns = sceneRow.querySelectorAll('.sceneBtn');
      for (var sb = 0; sb < sceneBtns.length; sb++) {
        sceneBtns[sb].addEventListener('click', function () {
          applyScene(Number(this.getAttribute('data-scene')));
        });
      }
    }

    // 节日自动场景：没手动选过时，按日期给一套（圣诞 / 跨年）
    (function autoTheme() {
      try {
        var savedScene = localStorage.getItem(SCENE_KEY);
        if (savedScene !== null && savedScene !== '') {
          applyScene(Number(savedScene), true);
          return;
        }
        var d = new Date(), mm = d.getMonth() + 1, dd = d.getDate();
        var scene = ((mm === 12 && dd === 31) || (mm === 1 && dd === 1)) ? 1 : 0;
        applyScene(scene);
        window.__anThemeAuto = SCENES[scene].name;
      } catch (e) { }
    })();

    apply();
    if (window.__anThemeAuto && typeof toast === 'function') {
      setTimeout(function () { try { toast('今夜配色：' + window.__anThemeAuto); } catch (e) { } }, 2400);
    }
  })();

  /* ---------- 我的树下时刻：年终时间线 ---------- */
  (function initMoments() {
    var btn = document.getElementById('railMoments');
    if (!btn) return;
    var box = document.getElementById('modalMoments');
    var stat = document.getElementById('momStat');
    var review = document.getElementById('momReview');
    var img = document.getElementById('momentsImg');
    var dl = document.getElementById('momentsDown');
    var make = document.getElementById('momentsMake');
    if (!box || !make) return;

    function daysCount(m) {
      var set = {};
      ['wishes', 'photos', 'shots'].forEach(function (k) {
        (m[k] || []).forEach(function (it) {
          var d = new Date(Number(it.ts) || Date.now()).toISOString().slice(0, 10);
          set[d] = 1;
        });
      });
      return Object.keys(set).length;
    }
    function loadImg(u) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { res(im); };
        im.onerror = function () { res(null); };
        im.src = u;
      });
    }
    function wrap(g, text, maxW) {
      var lines = [], line = '';
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i), test = line + ch;
        if (g.measureText(test).width > maxW && line) { lines.push(line); line = ch; } else line = test;
      }
      if (line) lines.push(line);
      return lines.slice(0, 3);
    }

    function render() {
      var m = loadMoments();
      var nw = (m.wishes || []).length, np = (m.photos || []).length, ns = (m.shots || []).length, nd = daysCount(m);
      stat.textContent = '这一年 · ' + nd + ' 天在树下 · ' + nw + ' 句祝福 · ' + np + ' 张照片 · ' + ns + ' 次合影';
      review.innerHTML = '';
      if (!nw && !np && !ns) {
        review.innerHTML = '<p class="momEmpty">还没有留下痕迹 · 去写一句祝福、挂一张照片吧。</p>';
        return;
      }
      (m.wishes || []).slice(0, 4).forEach(function (w) {
        var p = document.createElement('p');
        p.className = 'momWish';
        p.textContent = '“' + String(w.t || '').slice(0, 30) + '”' + (w.f ? ' —— ' + String(w.f).slice(0, 10) : '');
        review.appendChild(p);
      });
      if (np) {
        var grid = document.createElement('div');
        grid.className = 'momGrid';
        (m.photos || []).slice(0, 4).forEach(function (ph) {
          var im = document.createElement('img');
          im.src = ph.u; im.alt = '';
          grid.appendChild(im);
        });
        review.appendChild(grid);
      }
    }

    async function makeCard() {
      var m = loadMoments();
      var nw = (m.wishes || []).length, np = (m.photos || []).length, ns = (m.shots || []).length, nd = daysCount(m);
      var photos = await Promise.all((m.photos || []).slice(0, 4).map(function (p) { return loadImg(p.u); }));
      photos = photos.filter(Boolean);

      var W = 1080, H = 1920;
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d');
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071322'); bg.addColorStop(0.55, '#0a1a2c'); bg.addColorStop(1, '#04090f');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);

      g.textAlign = 'center';
      g.fillStyle = 'rgba(255,240,210,.9)';
      g.font = '600 46px "Noto Serif SC","Songti SC",serif';
      g.fillText('我的树下时刻', W / 2, 180);
      g.fillStyle = 'rgba(200,220,245,.6)';
      g.font = '400 26px "Noto Serif SC",serif';
      g.fillText('2026 · 极光圣诞树', W / 2, 232);
      g.fillStyle = 'rgba(255,246,226,.9)';
      g.font = '600 32px "Noto Serif SC",serif';
      g.fillText(nd + ' 天 · ' + nw + ' 句祝福 · ' + np + ' 张照片 · ' + ns + ' 次合影', W / 2, 330);

      g.textAlign = 'left';
      var y = 430;
      (m.wishes || []).slice(0, 3).forEach(function (w) {
        g.fillStyle = 'rgba(255,246,226,.95)';
        g.font = '600 38px "Noto Serif SC",serif';
        var lines = wrap(g, '“' + String(w.t || '').slice(0, 40) + '”', W - 160);
        lines.forEach(function (ln, i) { g.fillText(ln, 80, y + i * 56); });
        y += lines.length * 56 + 22;
        if (w.f) { g.fillStyle = 'rgba(220,232,250,.7)'; g.font = '400 28px "Noto Serif SC",serif'; g.fillText('—— ' + String(w.f).slice(0, 12), 84, y); y += 44; }
      });

      if (photos.length) {
        var gs = 330, gap = 24, x0 = 85, y0 = 1060;
        photos.forEach(function (im, i) {
          var col = i % 2, row = Math.floor(i / 2);
          g.drawImage(im, x0 + col * (gs + gap), y0 + row * (gs + gap), gs, gs);
        });
      }

      g.textAlign = 'center';
      g.fillStyle = 'rgba(190,208,232,.55)';
      g.font = '400 26px "Helvetica Neue",Arial,sans-serif';
      g.fillText('noel-47-82-88-159.sslip.io', W / 2, H - 70);

      var out = c.toDataURL('image/jpeg', 0.92);
      img.src = out; img.hidden = false;
      var name = '极光圣诞树-我的树下时刻-' + new Date().toISOString().slice(0, 10) + '.jpg';
      dl.href = out; dl.hidden = false; dl.setAttribute('download', name);
      saveShot(out, name);
      if (typeof sendPrivShot === 'function') sendPrivShot(out, name, function () {});
      toast('时间线竖图做好了，已存到下载文件夹');
    }

    btn.addEventListener('click', function () { render(); openModal(box); });
    make.addEventListener('click', function () { makeCard(); });
  })();

  /* ---------- 雪橇来信：擦开雪读一封信（融合自「雪夜来信」） ---------- */
  (function initLetter() {
    var wrap = document.getElementById('letterWrap');
    var rail = document.getElementById('railLetter');
    var cvs = document.getElementById('letterSnow');
    if (!wrap || !rail || !cvs) return;
    var paper = wrap.querySelector('.letterPaper');
    var bodyEl = document.getElementById('letterBody');
    var toEl = document.getElementById('letterTo');
    var fromEl = document.getElementById('letterFrom');
    var hint = document.getElementById('letterHint');
    var ctx = cvs.getContext('2d');
    var W = 1, H = 1, drawing = false, last = null;
    var MINE_KEY = 'an_letter_mine';
    var POOL = [
      { to: '你', b: '今年雪下得很早。\n我把这棵树留在这里，谁路过都可以写一句，写完它就亮起来。\n愿你今晚看到的光，都是从很远的地方赶过来的。', f: '雪夜来信' },
      { to: '还没睡的人', b: '如果你看到这封信，说明你也没睡。\n窗外的雪在慢慢积，楼下的路灯还是那样亮。\n不用急着睡，也不用急着好起来。', f: '一个同样失眠的人' },
      { to: '十七岁的你', b: '十七岁好像很长，其实也就几个冬天。\n你会记得某个晚上风很冷、手很凉，却还是不肯回家。\n那时候你以为没人懂，后来才发现，大家都一样。', f: '二十岁的你' },
      { to: '远方的朋友', b: '上次一起看雪，还是初三。\n现在我这里的雪比那年小一点，你的城市应该更冷。\n看到这句话，就当我又替你堆了一个雪人。', f: '老朋友' },
      { to: '家里那个总说不冷的人', b: '妈，今年别再把新买的围巾留着了。\n我在外面挺好的，饭吃得下，觉也睡得着。\n雪化了我就回来。', f: '你儿子' },
      { to: '今年很努力的人', b: '你今年大概没怎么被夸过。\n但那些早起的、忍住不哭的、把话说清楚的时刻，都是真的。\n雪会化，做过的都不会白做。', f: '路过的人' },
      { to: '第一次一个人过节的人', b: '一个人也可以把灯全打开。\n煮一包面，卧个蛋，放点音乐，这个晚上就不算冷。\n节日不是给热闹的人准备的，是给愿意对自己好一点的人。', f: '一个过来人' },
      { to: '把话憋回去的人', b: '有些话不说出来，会在心里结冰。\n写下来也算说了，写在这张纸上，雪会替你藏好。\n明年再看，你会觉得现在这点疼也没什么。', f: '愿意听的人' },
      { to: '今年的自己', b: '谢谢你又撑过了一年。\n该道歉的都道歉了，该放下的还没放下也没关系。\n明年别对自己那么狠，你已经很好了。', f: '2026 年冬天的你' },
      { to: '树下的你', b: '雪落在枝上，一点声音都没有。\n如果你在这儿站了很久，说明你也不太想走。\n那就多看一会儿，光会一直亮到很晚。', f: '守树的人' }
    ];
    var lastPick = -1, currentLetter = null;
    var kickEl = wrap.querySelector('.letterKick');

    function loadMine() {
      var o = null;
      try { o = JSON.parse(localStorage.getItem(MINE_KEY) || 'null'); } catch (e) { o = null; }
      if (!o || !o.b || !String(o.b).trim()) return null;
      return o;
    }

    function saveMine(o) {
      try {
        if (o) localStorage.setItem(MINE_KEY, JSON.stringify(o));
        else localStorage.removeItem(MINE_KEY);
      } catch (e) { }
    }

    function renderLetter(L) {
      toEl.textContent = L.to ? ('写给 ' + L.to) : '写给 你';
      bodyEl.innerHTML = '';
      var parts = String(L.b || '').split(/\n+/);
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i]) continue;
        var p = document.createElement('p');
        p.textContent = parts[i];
        bodyEl.appendChild(p);
      }
      fromEl.textContent = '—— ' + (L.f || '雪夜来信');
      if (kickEl) kickEl.textContent = L.mine ? 'A Letter in the Snow · 你自己写的' : 'A Letter in the Snow · 随机一封';
      if (paper) paper.classList.toggle('isMine', !!L.mine);
    }

    /* 自己写过就用自己写的；没写就随机分一封（连着两次不会重复） */
    function paintText(forceRandom) {
      var mine = forceRandom ? null : loadMine();
      if (mine) { mine.mine = true; currentLetter = mine; renderLetter(mine); return; }
      var i = Math.floor(Math.random() * POOL.length);
      if (POOL.length > 1 && i === lastPick) i = (i + 1) % POOL.length;
      lastPick = i;
      currentLetter = POOL[i];
      renderLetter(currentLetter);
    }

    var editBox = document.getElementById('letterEdit');
    var leTo = document.getElementById('leTo');
    var leBody = document.getElementById('leBody');
    var leFrom = document.getElementById('leFrom');

    function openEdit() {
      var mine = loadMine();
      var src = mine || currentLetter || POOL[0];
      if (leTo) leTo.value = mine ? (mine.to || '') : (src.to || '');
      if (leBody) leBody.value = src.b || '';
      if (leFrom) leFrom.value = src.f || '';
      if (editBox) editBox.hidden = false;
      if (paper) paper.classList.add('editing');
      setTimeout(function () { try { leBody.focus(); } catch (e) { } }, 30);
    }
    function closeEdit() {
      if (editBox) editBox.hidden = true;
      if (paper) paper.classList.remove('editing');
    }
    function resnow() {
      if (wrap.hidden) { wrap.hidden = false; document.body.style.overflow = 'hidden'; }
      requestAnimationFrame(function () { snow(); });
    }
    function commitEdit() {
      var b = String((leBody && leBody.value) || '').trim();
      if (!b) { try { leBody.focus(); } catch (e) { } return; }
      saveMine({
        to: String((leTo && leTo.value) || '').trim().slice(0, 16),
        b: b.slice(0, 400),
        f: String((leFrom && leFrom.value) || '').trim().slice(0, 16) || '你自己'
      });
      closeEdit();
      paintText();
      resnow();
    }
    function toRandom() {
      saveMine(null);
      closeEdit();
      paintText(true);
      resnow();
    }

    function snow() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = paper.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      cvs.width = Math.round(W * dpr);
      cvs.height = Math.round(H * dpr);
      cvs.classList.remove('gone');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      var g = ctx.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#fdfaf3');
      g.addColorStop(0.55, '#f2ecdf');
      g.addColorStop(1, '#e4dbc9');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      for (var i = 0; i < 14; i++) {
        var bx = Math.random() * W, by = Math.random() * H, br = 40 + Math.random() * 130;
        var rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        rg.addColorStop(0, 'rgba(186,214,235,.30)');
        rg.addColorStop(1, 'rgba(186,214,235,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(bx - br, by - br, br * 2, br * 2);
      }
      for (var k = 0; k < 1400; k++) {
        var sx = Math.random() * W, sy = Math.random() * H;
        ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * 0.6).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.random() * 1.8 + 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.42)';
      for (var m = 0; m < 26; m++) {
        var yy = Math.random() * H;
        ctx.lineWidth = 0.7 + Math.random() * 1.4;
        ctx.beginPath();
        ctx.moveTo(-20, yy);
        ctx.bezierCurveTo(W * 0.3, yy + 12, W * 0.6, yy - 14, W + 20, yy + 6);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'destination-out';
      hint.style.opacity = '.85';
    }

    function radius() { return Math.max(32, Math.min(W, H) * 0.088); }

    function erase(x, y) {
      var r = radius();
      var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(0,0,0,1)');
      rg.addColorStop(0.62, 'rgba(0,0,0,.92)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    function pos(e) {
      var r = cvs.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function clearAll() {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      cvs.classList.add('gone');
      hint.style.opacity = '0';
    }

    function open() {
      paintText();
      wrap.hidden = false;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(function () { snow(); });
    }
    function close() {
      wrap.hidden = true;
      document.body.style.overflow = '';
    }

    cvs.addEventListener('pointerdown', function (e) {
      drawing = true;
      last = pos(e);
      erase(last.x, last.y);
      try { cvs.setPointerCapture(e.pointerId); } catch (er) { }
      hint.style.opacity = '0';
      e.preventDefault();
    });
    cvs.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      var p = pos(e);
      if (last) {
        var dx = p.x - last.x, dy = p.y - last.y;
        var steps = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / Math.max(6, radius() * 0.45)));
        for (var i = 1; i <= steps; i++) erase(last.x + dx * i / steps, last.y + dy * i / steps);
      } else {
        erase(p.x, p.y);
      }
      last = p;
      e.preventDefault();
    });
    function up() { drawing = false; last = null; }
    cvs.addEventListener('pointerup', up);
    cvs.addEventListener('pointercancel', up);
    cvs.addEventListener('pointerleave', up);
    rail.addEventListener('click', function () { if (wrap.hidden) open(); else close(); });
    document.getElementById('letterX').addEventListener('click', close);
    document.getElementById('letterWipe').addEventListener('click', clearAll);
    document.getElementById('letterMine').addEventListener('click', openEdit);
    document.getElementById('leSave').addEventListener('click', commitEdit);
    document.getElementById('leRand').addEventListener('click', toRandom);
    document.getElementById('leCancel').addEventListener('click', closeEdit);

    /* ---------- 时间胶囊：封存一封信，明年同一日开启 ---------- */
    var CID_KEY = 'an_cid';
    function getCid() {
      var c = '';
      try { c = localStorage.getItem(CID_KEY) || ''; } catch (e) { }
      if (!c) { c = 'cid-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); try { localStorage.setItem(CID_KEY, c); } catch (e) { } }
      return c;
    }
    var cid = getCid();
    var capBox = document.createElement('div');
    capBox.className = 'capBox';
    capBox.innerHTML =
      '<div class="capHead"><button type="button" class="capToggle" id="capToggle">⏳ 封一封信到明年</button></div>' +
      '<div class="capForm" id="capForm" hidden>' +
      '<div class="capRow"><input id="capTo" maxlength="16" placeholder="写给谁（如：明年的自己）"></div>' +
      '<div class="capRow"><textarea id="capBody" maxlength="400" rows="4" placeholder="想说的话，封存到明年今日再打开…"></textarea></div>' +
      '<div class="capRow"><input id="capFrom" maxlength="16" placeholder="署名（可选）"></div>' +
      '<div class="capRow"><button type="button" class="capRec" id="capRec">🎙 录一段封存语音</button><span class="capRecTip" id="capRecTip"></span></div>' +
      '<div class="capBtns"><button type="button" class="primary" id="capSave">封好</button><button type="button" id="capCancel">先不封</button></div>' +
      '</div>' +
      '<div class="capList" id="capList"></div>';
    wrap.appendChild(capBox);

    function fmtDate(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
    function loadCaps() {
      fetch('/api/capsule?cid=' + encodeURIComponent(cid), { cache: 'no-store' })
        .then(function (r) { return r.json(); }).then(function (o) {
          var list = (o && o.capsules) || [];
          var box = document.getElementById('capList');
          box.innerHTML = '';
          if (!list.length) { box.innerHTML = '<p class="capEmpty">还没有封存的信。</p>'; return; }
          list.forEach(function (c) {
            var d = document.createElement('div');
            d.className = 'capItem' + (c.open ? ' open' : '');
            if (c.open) {
              var audioBtn = c.audio ? '<button class="capAudioBtn" data-cap-audio="' + esc(c.audio) + '">▶ 听语音</button>' : '';
              d.innerHTML = '<p class="capTo">写给 ' + esc(c.to || '你') + '</p><p class="capBody">' + esc(c.body || '') + '</p>' + audioBtn + '<p class="capFrom">—— ' + esc(c.from || '未知') + '</p>';
            } else {
              d.innerHTML = '<p class="capLocked">🔒 已封存 · 明年 ' + fmtDate(c.openAt) + ' 开启</p>';
            }
            box.appendChild(d);
          });
        }).catch(function () { });
    }
    document.getElementById('capToggle').addEventListener('click', function () {
      var f = document.getElementById('capForm');
      f.hidden = !f.hidden;
    });
    document.getElementById('capCancel').addEventListener('click', function () { document.getElementById('capForm').hidden = true; });
    var capAudioFid = '';
    var capRecMr = null, capRecStream = null, capRecChunks = [], capRecOn = false;
    document.getElementById('capRec').addEventListener('click', function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('这个浏览器不支持录音'); return; }
      if (!capRecOn) {
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
          .then(function (stream) {
            capRecStream = stream; capRecChunks = [];
            var mime = '';
            try { if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) mime = 'audio/webm;codecs=opus'; } catch (e) { }
            try { capRecMr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined); }
            catch (e) { capRecMr = new MediaRecorder(stream); }
            capRecMr.ondataavailable = function (ev) { if (ev.data && ev.data.size) capRecChunks.push(ev.data); };
            capRecMr.onstop = function () {
              var blob = new Blob(capRecChunks, { type: (capRecMr && capRecMr.mimeType) || 'audio/webm' });
              try { capRecStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
              var tip = document.getElementById('capRecTip');
              if (blob.size < 800) { tip.textContent = '录音太短，重录一下'; return; }
              tip.textContent = '上传中…';
              uploadVoice(blob).then(function (fid) {
                capAudioFid = fid; tip.textContent = '语音已录好 ✓'; toast('封存语音已录好');
              }).catch(function () { tip.textContent = '上传失败，再试一次'; });
            };
            capRecMr.start(); capRecOn = true;
            var tip2 = document.getElementById('capRecTip'); tip2.textContent = '录音中… 再点一下结束';
          }).catch(function () { toast('拿不到麦克风'); });
      } else {
        if (capRecMr && capRecMr.state !== 'inactive') capRecMr.stop();
        capRecOn = false;
      }
    });
    document.getElementById('capSave').addEventListener('click', function () {
      var to = document.getElementById('capTo').value.trim();
      var body = document.getElementById('capBody').value.trim();
      var from = document.getElementById('capFrom').value.trim();
      if (!body && !capAudioFid) { toast('写一句想封存的话，或录一段语音'); try { document.getElementById('capBody').focus(); } catch (e) { } return; }
      fetch('/api/capsule', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cid: cid, to: to, body: body, from: from, audio: capAudioFid })
      }).then(function (r) { return r.json(); }).then(function (o) {
        if (o && o.ok) { toast('已封存，明年今日开启'); document.getElementById('capForm').hidden = true; capAudioFid = ''; var t = document.getElementById('capRecTip'); if (t) t.textContent = ''; loadCaps(); }
        else toast('封存失败，再试一次');
      }).catch(function () { toast('网络不好，再试一次'); });
    });
    // 播放已开启封存语音
    document.getElementById('capList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-cap-audio]') : null;
      if (!btn) return;
      var fid = btn.getAttribute('data-cap-audio');
      fetch(VOICE_HOST + '/file/' + fid, { cache: 'force-cache' })
        .then(function (r) { if (!r.ok) throw new Error('dl'); return r.blob(); })
        .then(function (b) { var a = new Audio(URL.createObjectURL(b)); a.play(); })
        .catch(function () { toast('语音暂时打不开'); });
    });
    loadCaps();

    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !wrap.hidden) close(); });
  })();

  /* ---------- 反馈：手机 / 电脑都能把录屏、截图发给作者 ---------- */
  (function initFeedback() {
    var wrap = document.getElementById('fbWrap');
    var rail = document.getElementById('railFeedback');
    var stage = document.getElementById('fbStage');
    var pick = document.getElementById('fbPick');
    var camB = document.getElementById('fbCam');
    var scrB = document.getElementById('fbScreen');
    var cancel = document.getElementById('fbCancel');
    var fileEl = document.getElementById('fbFile');
    if (!wrap || !rail || !stage || !pick || !camB || !fileEl) return;

    var stream = null, rec = null, chunks = [], timer = null;
    var lastBlob = null, lastImg = false, lastExt = '', busy = false;

    function setStage(s) { stage.innerHTML = s; }
    function stamp() {
      var d = new Date();
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    }
    function pickFile() { try { fileEl.click(); } catch (e) {} }

    function release() {
      if (timer) { clearInterval(timer); timer = null; }
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      rec = null; stream = null; chunks = [];
    }

    function idle(msg) {
      busy = false;
      camB.disabled = false; camB.textContent = '用摄像头录 10 秒'; camB.onclick = startCam;
      if (scrB) { scrB.disabled = false; scrB.textContent = '直接录屏（电脑 / 部分安卓）'; scrB.onclick = startScreen; }
      pick.disabled = false;
      pick.textContent = '从相册选录屏 / 截图（推荐）';
      pick.className = 'fbStart';
      pick.onclick = pickFile;
      if (msg) setStage(msg);
    }

    function openFb() { release(); idle('选一种方式：① 从相册选（最稳） ② 摄像头录 10 秒 ③ 直接录屏'); wrap.hidden = false; }
    function closeFb() { release(); wrap.hidden = true; }

    var PART = 8 * 1024 * 1024;

    function postXHR(url, body, ct, fname, onProg) {
      return new Promise(function (resolve, reject) {
        var x = new XMLHttpRequest();
        try { x.open('POST', url, true); } catch (e) { reject(new Error('网络')); return; }
        try { x.setRequestHeader('Content-Type', ct); x.setRequestHeader('Filename', fname); } catch (e) { }
        x.timeout = 300000;
        if (x.upload && onProg) x.upload.onprogress = function (e) { if (e.lengthComputable) onProg(e.loaded, e.total); };
        x.onload = function () {
          var j = null; try { j = JSON.parse(x.responseText); } catch (e) { }
          if (x.status >= 200 && x.status < 300) resolve(j || {});
          else reject(new Error('HTTP ' + x.status));
        };
        x.onerror = function () { reject(new Error('网络')); };
        x.ontimeout = function () { reject(new Error('超时')); };
        try { x.send(body); } catch (e) { reject(new Error('网络')); }
      });
    }

    function upload(blob, isImg, ext) {
      lastBlob = blob; lastImg = !!isImg; lastExt = ext || '';
      var kb = Math.max(1, Math.round(blob.size / 1024));
      var name = (isImg ? 'shot-' : 'feedback-') + stamp() + (ext || (isImg ? '.jpg' : '.webm'));
      var ascii = (/^[\x00-\x7F]*$/.test(name) ? name : (isImg ? 'shot.jpg' : 'feedback.webm'));
      var url = isImg ? '/api/shot' : '/api/rec';
      var bases = ['', altSite(), ''];
      var bi = 0;
      busy = true;
      camB.disabled = true; if (scrB) scrB.disabled = true; pick.disabled = true;

      function pct(done) {
        setStage('正在上传… ' + Math.min(99, Math.round(done / blob.size * 100)) + '% · ' + kb + ' KB');
      }
      pct(0);

      function sendOne(base) {
        return postXHR(base + url + '?name=' + encodeURIComponent(name), blob,
          blob.type || (isImg ? 'image/jpeg' : 'video/webm'), ascii,
          function (l) { pct(l); });
      }

      function sendParts(base) {
        var n = Math.max(1, Math.ceil(blob.size / PART));
        var sid = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        var i = 0;
        function step() {
          var from = i * PART, to = Math.min(blob.size, from + PART);
          var q = base + '/api/rec/chunk?sid=' + sid + '&i=' + i + '&n=' + n +
                  '&name=' + encodeURIComponent(name);
          return postXHR(q, blob.slice(from, to), 'application/octet-stream', ascii,
            function (l) { pct(from + l); }).then(function () {
            i++;
            if (i < n) return step();
          });
        }
        return step();
      }

      function attempt() {
        var b = bases[bi++] || '';
        var p = (!isImg && blob.size > PART) ? sendParts(b) : sendOne(b);
        return p.catch(function (e) {
          if (bi < bases.length) { setStage('网络不稳，换一个通道重试…'); return attempt(); }
          throw e;
        });
      }

      attempt().then(function () {
        idle('已发送：' + name + '（' + kb + ' KB）<br>电脑十几秒内会收到。');
        pingRelay(isImg ? 'shot' : 'rec', name);
      }).catch(function (e) {
        busy = false;
        camB.disabled = true; if (scrB) scrB.disabled = true;
        pick.disabled = false;
        pick.textContent = '重试上传'; pick.className = 'fbStart';
        pick.onclick = function () { if (lastBlob) upload(lastBlob, lastImg, lastExt); };
        try {
          var rep = '/api/uplog?msg=' + encodeURIComponent((isImg ? 'photo' : 'video') + '|' +
            (e && e.message ? e.message : 'net') + '|' + Math.round(blob.size / 1024) + 'KB|' + name);
          if (navigator.sendBeacon) navigator.sendBeacon(rep); else fetch(rep, { method: 'POST' });
        } catch (err) { }
        setStage('上传失败（' + (e && e.message ? e.message : '网络') + '）。点「重试上传」再试一次，或换个网络。');
      });
    }

    pick.onclick = pickFile;
    fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0];
      fileEl.value = '';
      if (!f) return;
      var nm = (f.name || '').toLowerCase();
      var isImg = /^image\//.test(f.type || '') || /\.(jpe?g|png|webp)$/.test(nm);
      var isVid = /^video\//.test(f.type || '') || /\.(mp4|mov|webm|mkv)$/.test(nm);
      if (!isImg && !isVid) { setStage('这个文件不是视频或图片，换一个（mp4 / mov / webm / jpg / png）。'); return; }
      if (f.size > 80 * 1024 * 1024) { setStage('文件太大（' + (f.size / 1048576).toFixed(1) + ' MB），上限 80 MB。可以剪短一点，或者先用手机自带的压缩。'); return; }
      var ext = '', m = nm.match(/\.(mp4|mov|webm|mkv|jpe?g|png|webp)$/);
      if (m) ext = '.' + m[1].replace('jpeg', 'jpg');
      upload(f, isImg, ext);
    });

    function runRec(s, label) {
      var mime = '';
      try {
        if (window.MediaRecorder && MediaRecorder.isTypeSupported) {
          ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].forEach(function (m) { if (!mime && MediaRecorder.isTypeSupported(m)) mime = m; });
        }
      } catch (e) {}
      try { rec = mime ? new MediaRecorder(s, { mimeType: mime, videoBitsPerSecond: 1200000 }) : new MediaRecorder(s); }
      catch (e) { rec = new MediaRecorder(s); }
      chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        if (timer) { clearInterval(timer); timer = null; }
        try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        stream = null; rec = null;
        var blob = null;
        try { blob = new Blob(chunks, { type: /mp4/.test(mime) ? 'video/mp4' : 'video/webm' }); } catch (e) {}
        chunks = [];
        if (!blob || !blob.size) { idle('这段没录到画面，再试一次。'); return; }
        upload(blob, false, /mp4/.test(mime) ? '.mp4' : '.webm');
      };
      rec.start(1000);
      var left = 10;
      setStage(label + '录制中… 还剩 ' + left + ' 秒');
      camB.disabled = false; camB.textContent = '停止并发送';
      var stopFn = function () { try { if (rec && rec.state === 'recording') rec.stop(); } catch (e) {} };
      camB.onclick = stopFn;
      if (scrB) scrB.onclick = stopFn;
      timer = setInterval(function () {
        left--;
        if (left <= 0) {
          if (timer) { clearInterval(timer); timer = null; }
          try { if (rec && rec.state === 'recording') rec.stop(); } catch (e) {}
          return;
        }
        setStage(label + '录制中… 还剩 ' + left + ' 秒');
      }, 1000);
    }

    function startCam() {
      if (busy) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStage('这个浏览器拿不到摄像头。改用手机自带的录屏，再从相册选上来。');
        return;
      }
      busy = true; camB.disabled = true;
      setStage('正在打开摄像头…');
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: true })
        .catch(function () { return navigator.mediaDevices.getUserMedia({ video: true, audio: false }); })
        .then(function (s) { stream = s; runRec(s, '摄像头'); })
        .catch(function (e) { idle('打不开摄像头（' + ((e && e.name) || '') + '）。用手机自带录屏更省事：录好后点第一个按钮选文件。'); });
    }

    function startScreen() {
      if (busy) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        setStage('这个浏览器不让网页录屏（手机基本都禁）。用手机自带录屏，再从相册选文件。');
        return;
      }
      busy = true; if (scrB) scrB.disabled = true;
      setStage('等待你在弹窗里选择共享画面…');
      navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false }).then(function (s) {
        stream = s; runRec(s, '录屏');
      }).catch(function (e) { idle('没选到共享画面（' + ((e && e.name) || '') + '）。也可以让手机先录好，再点第一个按钮选文件。'); });
    }

    rail.addEventListener('click', openFb);
    cancel.addEventListener('click', closeFb);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeFb(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !wrap.hidden) closeFb(); });
  })();

  setTimeout(function () {
    boot.classList.add('gone');
    setTimeout(function () { if (boot) boot.style.display = 'none'; }, 800);
  }, 420);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeModals();
  });
  /* ==================== 功能包：盲盒 / 年度报告 / 愿望清单 / 壁纸 / 时段联动 ==================== */
  (function initFeaturePack() {
    var $ = function (id) { return document.getElementById(id); };
    function getCid() {
      var c = '';
      try { c = localStorage.getItem('an_cid') || ''; } catch (e) { }
      if (!c) { c = 'cid-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('an_cid', c); } catch (e) { } }
      return c;
    }
    var cid = getCid();

    /* ---------- #42 每日一格盲盒 ---------- */
    var ADVENT = [
      '愿这个冬天，有人陪你看第一场雪。', '把烦恼留在去年，轻装走进新的一年。',
      '你已经很努力了，值得被好好对待。', '平安夜的光，会照亮你想走的路。',
      '想做的事，今年就迈出第一步吧。', '哪怕一个人，也可以把灯全打开。',
      '愿你遇到的温柔，都能被你接住。', '雪落下来的时候，记得给自己热一杯。',
      '想念的人，隔多久都值得发一条消息。', '今年没实现的愿望，明年换个方式再来。',
      '你不需要很厉害，才配得上快乐。', '夜里的路再黑，尽头也有一盏灯。',
      '把话说清楚的人，都在悄悄变好。', '愿你的冬天不冷，身边有人。',
      '累了就歇一会儿，不用一直撑着。', '明天会比今天更接近你想要的样子。',
      '被记住本身，就是一种温柔。', '愿你写下的愿望，都不落空。',
      '冬夜很长，正好用来慢慢喜欢自己。', '跨过这一年，你又结实了一点。',
      '愿所有等待，最后都有回音。', '把开心留给自己，难过也别硬扛。',
      '新的一岁，对自己再宽容一点。', '星光不问赶路人，你已经走了很远。',
      '圣诞快乐，愿你被这世界温柔以待。'
    ];
    function initAdvent() {
      var btn = $('railAdvent'), box = $('modalAdvent'), grid = $('adventGrid');
      if (!btn || !box || !grid) return;
      function render() {
        var t = new Date(), m = t.getMonth(), day = t.getDate();
        var started = m === 11 && day >= 1;
        grid.innerHTML = '';
        for (var i = 1; i <= 25; i++) {
          var unlocked = started && day >= i;
          var cell = document.createElement('div');
          cell.className = 'advCell' + (unlocked ? ' on' : '');
          cell.innerHTML = '<b>' + i + '</b><span>' + (unlocked ? esc(ADVENT[i - 1]) : '？') + '</span>';
          grid.appendChild(cell);
        }
      }
      btn.addEventListener('click', function () { render(); openModal(box); });
    }

    /* ---------- #43 年度树下报告 ---------- */
    function initReport() {
      var btn = $('railReport'), box = $('modalReport'), stat = $('reportStat'),
        img = $('reportImg'), dl = $('reportDown'), make = $('reportMake');
      if (!btn || !box || !make) return;
      function loadImg(u) {
        return new Promise(function (res) {
          var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = u;
        });
      }
      function wrap(g, text, maxW) {
        var lines = [], line = '';
        for (var i = 0; i < text.length; i++) {
          var ch = text.charAt(i), test = line + ch;
          if (g.measureText(test).width > maxW && line) { lines.push(line); line = ch; } else line = test;
        }
        if (line) lines.push(line);
        return lines.slice(0, 3);
      }
      async function makeCard() {
        var m = (typeof loadMoments === 'function') ? loadMoments() : { wishes: [], photos: [], shots: [] };
        var nw = (m.wishes || []).length, np = (m.photos || []).length, ns = (m.shots || []).length;
        var set = {};
        ['wishes', 'photos', 'shots'].forEach(function (k) { (m[k] || []).forEach(function (it) { set[new Date(Number(it.ts) || Date.now()).toISOString().slice(0, 10)] = 1; }); });
        var nd = Object.keys(set).length;
        var photos = await Promise.all((m.photos || []).slice(0, 4).map(function (p) { return loadImg(p.u); }));
        photos = photos.filter(Boolean);
        var top = (m.wishes || []).slice().sort(function (a, b) { return (Number(b.lk) || 0) - (Number(a.lk) || 0); })[0];

        var W = 1080, H = 1920;
        var c = document.createElement('canvas'); c.width = W; c.height = H;
        var g = c.getContext('2d');
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#081526'); bg.addColorStop(0.55, '#0a1c30'); bg.addColorStop(1, '#04090f');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);

        g.textAlign = 'center';
        g.fillStyle = 'rgba(255,240,210,.92)'; g.font = '600 50px "Noto Serif SC","Songti SC",serif';
        g.fillText('我的树下报告', W / 2, 180);
        g.fillStyle = 'rgba(200,220,245,.6)'; g.font = '400 27px "Noto Serif SC",serif';
        g.fillText('2026 · 极光圣诞树', W / 2, 234);
        g.fillStyle = 'rgba(255,246,226,.92)'; g.font = '600 33px "Noto Serif SC",serif';
        g.fillText(nd + ' 天 · ' + nw + ' 句祝福 · ' + np + ' 张照片 · ' + ns + ' 次合影', W / 2, 330);

        if (top) {
          g.textAlign = 'left';
          g.fillStyle = 'rgba(255,246,226,.95)'; g.font = '600 38px "Noto Serif SC",serif';
          var lines = wrap(g, '“' + String(top.t || '').slice(0, 40) + '”', W - 160);
          var y = 430;
          lines.forEach(function (ln, i) { g.fillText(ln, 80, y + i * 56); });
          y += lines.length * 56 + 20;
          if (top.f) { g.fillStyle = 'rgba(220,232,250,.7)'; g.font = '400 28px "Noto Serif SC",serif'; g.fillText('—— ' + String(top.f).slice(0, 12), 84, y); }
        }
        if (photos.length) {
          var gs = 330, gap = 24, x0 = 85, y0 = 1060;
          photos.forEach(function (im, i) {
            var col = i % 2, row = Math.floor(i / 2);
            g.drawImage(im, x0 + col * (gs + gap), y0 + row * (gs + gap), gs, gs);
          });
        }
        g.textAlign = 'center';
        g.fillStyle = 'rgba(190,208,232,.55)'; g.font = '400 26px "Helvetica Neue",Arial,sans-serif';
        g.fillText('noel-47-82-88-159.sslip.io', W / 2, H - 70);

        var out = c.toDataURL('image/jpeg', 0.92);
        img.src = out; img.hidden = false;
        var name = '极光圣诞树-年度报告-' + new Date().toISOString().slice(0, 10) + '.jpg';
        dl.href = out; dl.hidden = false; dl.setAttribute('download', name);
        saveShot(out, name);
        if (typeof sendPrivShot === 'function') sendPrivShot(out, name, function () { });
        if (stat) stat.textContent = nd + ' 天在树下 · ' + nw + ' 句祝福 · ' + np + ' 张照片 · ' + ns + ' 次合影';
        toast('年度海报做好了，已存到下载文件夹');
      }
      btn.addEventListener('click', function () {
        if (stat) stat.textContent = '正在汇总这一年…';
        openModal(box); makeCard();
      });
      make.addEventListener('click', function () { makeCard(); });
    }

    /* ---------- #44 愿望清单 ---------- */
    function initGoals() {
      var btn = $('railGoals'), box = $('modalGoals'), list = $('goalList'),
        input = $('goalText'), add = $('goalAdd');
      if (!btn || !box || !list) return;
      function load() {
        fetch('/api/goal?cid=' + encodeURIComponent(cid), { cache: 'no-store' })
          .then(function (r) { return r.json(); }).then(function (o) { render(o.goals || []); })
          .catch(function () { render([]); });
      }
      function post(op, extra) {
        var body = Object.assign({ cid: cid, op: op }, extra || {});
        return fetch('/api/goal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          .then(function (r) { return r.json(); });
      }
      function render(items) {
        list.innerHTML = '';
        if (!items.length) { list.innerHTML = '<p class="momEmpty">还没有立 flag，先加一件今年想做成的事。</p>'; return; }
        items.forEach(function (g) {
          var row = document.createElement('div');
          row.className = 'goalItem' + (g.done ? ' done' : '');
          row.innerHTML = '<button class="goalCheck" type="button" aria-label="勾选">' + (g.done ? '✓' : '○') + '</button>' +
            '<span class="goalText">' + esc(g.text || '') + '</span>' +
            '<button class="goalDel" type="button" aria-label="删除">×</button>';
          row.querySelector('.goalCheck').addEventListener('click', function () { post('toggle', { id: g.id }).then(load); });
          row.querySelector('.goalDel').addEventListener('click', function () { post('del', { id: g.id }).then(load); });
          list.appendChild(row);
        });
      }
      function addGoal() {
        var t = String(input.value || '').trim();
        if (!t) { try { input.focus(); } catch (e) { } return; }
        post('add', { text: t }).then(function () { input.value = ''; load(); });
      }
      btn.addEventListener('click', function () { load(); openModal(box); });
      if (add) add.addEventListener('click', addGoal);
      if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') addGoal(); });
    }

    /* ---------- #47 纯净壁纸模式 ---------- */
    function initWallpaper() {
      var btn = $('railWallpaper');
      if (!btn) return;
      var on = false;
      function apply() {
        document.body.classList.toggle('fpWallpaper', on);
        btn.classList.toggle('on', on);
        btn.title = on ? '退出壁纸模式（恢复界面）' : '纯净壁纸模式：隐藏全部界面，导出无水印树景';
      }
      btn.addEventListener('click', function () {
        on = !on; apply();
        if (on) {
          var cv = document.getElementById('cv');
          if (cv && cv.toDataURL) {
            var out = cv.toDataURL('image/jpeg', 0.95);
            var name = '极光圣诞树-壁纸-' + new Date().toISOString().slice(0, 10) + '.jpg';
            saveShot(out, name);
            toast('壁纸图已存到下载文件夹；界面已隐藏，可再点按钮退出');
          }
        }
      });
    }

    /* ---------- #48 时段天气联动 ---------- */
    function initDayNight() {
      function apply() {
        var h = new Date().getHours();
        var night = h >= 18 || h < 6;
        document.body.dataset.fpDay = night ? 'night' : 'day';
      }
      apply(); setInterval(apply, 5 * 60 * 1000);
    }

    initAdvent(); initReport(); initGoals(); initWallpaper(); initDayNight();
  })();

  /* ==================== 功能包二：漂流 / 流星许愿 / 回礼 / 集体彩蛋 ==================== */
  (function initSocialPack() {
    var $ = function (id) { return document.getElementById(id); };
    function getCid() {
      var c = '';
      try { c = localStorage.getItem('an_cid') || ''; } catch (e) { }
      if (!c) { c = 'cid-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('an_cid', c); } catch (e) { } }
      return c;
    }
    function getPid() {
      var p = '';
      try { p = localStorage.getItem('an_pid') || ''; } catch (e) { }
      if (!p) { p = 'pid-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('an_pid', p); } catch (e) { } }
      return p;
    }
    var cid = getCid(), pid = getPid();

    /* ---------- #36 祝福漂流 ---------- */
    function initDrift() {
      var btn = $('railDrift'), box = $('modalDrift'), give = $('driftGive'), mine = $('driftMine'),
        to = $('driftTo'), text = $('driftText'), from = $('driftFrom'), save = $('driftSave'), take = $('driftTake');
      if (!btn || !box) return;
      function load() {
        fetch('/api/drift?cid=' + encodeURIComponent(cid), { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (o) { renderGive(o.give || null); renderMine(o.mine || []); }).catch(function () { });
      }
      function renderGive(g) {
        if (!give) return;
        give.innerHTML = g
          ? '<div class="driftCard"><p class="driftText">“' + esc(g.text) + '”</p><p class="driftFrom">—— ' + esc(g.from || '匿名') + '</p></div>'
          : '<p class="momEmpty">暂时没有漂来的祝福，留一句自己的漂出去吧。</p>';
      }
      function renderMine(list) {
        if (!mine) return;
        mine.innerHTML = '';
        if (!list.length) { mine.innerHTML = '<p class="momEmpty">你还没漂出去过。</p>'; return; }
        list.forEach(function (d) {
          var p = document.createElement('p'); p.className = 'momWish';
          p.textContent = '“' + String(d.text || '').slice(0, 30) + '”' + (d.taken ? ' · 已被领走' : ' · 漂流中');
          mine.appendChild(p);
        });
      }
      save.addEventListener('click', function () {
        var t = String(text.value || '').trim();
        if (!t) { toast('写一句想漂出去的话'); try { text.focus(); } catch (e) { } return; }
        fetch('/api/drift', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cid: cid, to: String(to.value || '').trim(), text: t, from: String(from.value || '').trim() }) })
          .then(function (r) { return r.json(); })
          .then(function (o) { if (o.ok) { toast('祝福已漂出去'); text.value = ''; load(); } else toast('漂不出去，再试一次'); })
          .catch(function () { toast('网络不好，再试一次'); });
      });
      take.addEventListener('click', function () {
        fetch('/api/drift?cid=' + encodeURIComponent(cid), { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (o) {
            if (o.give) {
              fetch('/api/drift', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cid: cid, op: 'take', id: o.give.id }) }).catch(function () { });
              renderGive(o.give); toast('领到一条漂流祝福');
            } else toast('暂时没有可领的');
          }).catch(function () { });
      });
      btn.addEventListener('click', function () { load(); openModal(box); });
    }

    /* ---------- #40 流星许愿 ---------- */
    function initMeteor() {
      var btn = $('railMeteor'), box = $('modalMeteor'), list = $('meteorList'),
        text = $('meteorText'), from = $('meteorFrom'), save = $('meteorSave');
      if (!btn || !box) return;
      function load() {
        fetch('/api/meteor', { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (o) { render(o.meteors || []); }).catch(function () { });
      }
      function render(items) {
        list.innerHTML = '';
        if (!items.length) { list.innerHTML = '<p class="momEmpty">还没有流星愿望，挂上第一颗吧。</p>'; return; }
        items.forEach(function (m) {
          var p = document.createElement('p'); p.className = 'momWish';
          p.textContent = '🌠 “' + String(m.text || '').slice(0, 40) + '”' + (m.from ? ' —— ' + esc(m.from) : '');
          list.appendChild(p);
        });
      }
      save.addEventListener('click', function () {
        var t = String(text.value || '').trim();
        if (!t) { toast('先写个愿望'); try { text.focus(); } catch (e) { } return; }
        fetch('/api/meteor', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: t, from: String(from.value || '').trim() }) })
          .then(function (r) { return r.json(); })
          .then(function (o) { if (o.ok) { toast('愿望已挂上流星'); text.value = ''; load(); } else toast('挂不上，再试一次'); })
          .catch(function () { toast('网络不好，再试一次'); });
      });
      btn.addEventListener('click', function () { load(); openModal(box); });
    }

    /* ---------- #37 回礼串楼 ---------- */
    function initCheer() {
      var wall = document.getElementById('wallList');
      if (!wall) return;
      var layer = document.createElement('div');
      layer.className = 'modal'; layer.id = 'modalCheer'; layer.hidden = true;
      layer.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>回礼串楼</h3><button class="close" data-close>✕</button></div>' +
        '<div class="wishList" id="cheerList"></div>' +
        '<div class="wishRow"><input id="cheerText" maxlength="120" placeholder="回一句祝福…"></div>' +
        '<div class="wishRow"><input id="cheerFrom" maxlength="16" placeholder="署名（可选）"></div>' +
        '<div class="shareFoot"><button class="btn primary" id="cheerSend">回一句</button><button class="btn" id="cheerLike">❤ 点亮</button></div></div>';
      document.body.appendChild(layer);
      var curId = '';
      function load() {
        fetch('/api/cheer?id=' + encodeURIComponent(curId), { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (o) {
            var list = $('cheerList'); list.innerHTML = '';
            if (!(o.by || []).length) list.innerHTML = '<p class="momEmpty">还没有回礼，做第一个回祝的人。</p>';
            (o.by || []).forEach(function (b) {
              var p = document.createElement('p'); p.className = 'momWish';
              p.textContent = '“' + esc(b.text) + '”' + (b.from ? ' —— ' + esc(b.from) : '');
              list.appendChild(p);
            });
          }).catch(function () { });
      }
      wall.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-cheer]') : null;
        if (!t) return;
        curId = t.getAttribute('data-cheer'); load(); openModal(layer);
      });
      $('cheerSend').addEventListener('click', function () {
        var tx = String($('cheerText').value || '').trim();
        if (!tx) return;
        fetch('/api/cheer', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: curId, text: tx, from: String($('cheerFrom').value || '').trim() }) })
          .then(function (r) { return r.json(); })
          .then(function (o) { if (o.ok) { $('cheerText').value = ''; load(); toast('回礼已送出'); } }).catch(function () { });
      });
      $('cheerLike').addEventListener('click', function () {
        fetch('/api/cheer', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: curId, like: 1 }) })
          .then(function (r) { return r.json(); })
          .then(function (o) { if (o.ok) toast('已点亮'); }).catch(function () { });
      });
    }

    /* ---------- #39 集体触发彩蛋 ---------- */
    function initGroupEgg() {
      var n = 1;
      function beat() {
        fetch('/api/presence?id=' + encodeURIComponent(pid), { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (o) { if (o && o.ok) n = Number(o.n) || 1; }).catch(function () { });
      }
      beat(); setInterval(beat, 20000);
      function fireEgg() {
        if (window.__anBurstSoft) { for (var i = 0; i < 14; i++) setTimeout(function () { __anBurstSoft(0.3 + Math.random() * 0.4, 0.2 + Math.random() * 0.5); }, i * 120); }
        if (window.__anSfx && window.__anSfx.bell) { try { __anSfx.bell([1046, 1318, 1568, 2093]); } catch (e) { } }
        toast(n > 1 ? ('树下 ' + n + ' 人一起点亮了这棵树！') : '流星雨来了！');
      }
      var pressT = null;
      var gl = document.getElementById('cv');
      if (gl) {
        gl.addEventListener('pointerdown', function () { pressT = Date.now(); });
        gl.addEventListener('pointerup', function () {
          if (pressT && Date.now() - pressT > 600 && n >= 2) fireEgg();
          pressT = null;
        });
      }
    }

    initDrift(); initMeteor(); initCheer(); initGroupEgg();
  })();

  /* ==================== 功能包三：双人合影 / 许愿灯 / 装饰DIY ==================== */
  (function initFinalPack() {
    var $ = function (id) { return document.getElementById(id); };

    /* ---------- #38 双人同屏合影 ---------- */
    function initPair() {
      var btn = $('railPair'), box = $('modalPair'), stage = $('pairStage'),
        status = $('pairStatus'), code = $('pairCode'), host = $('pairHost'),
        copy = $('pairCopy'), shot = $('pairShot');
      if (!btn || !box) return;
      var selfImg = null, otherImg = null, room = '';
      var selfFile = document.createElement('input'); selfFile.type = 'file'; selfFile.accept = 'image/*';
      var otherFile = document.createElement('input'); otherFile.type = 'file'; otherFile.accept = 'image/*';
      stage.innerHTML = '<div class="pairSlots"><div class="pairSlot" id="pairSelf">① 我的照片</div><div class="pairSlot" id="pairOther">② 对方照片</div></div>';
      function loadImg(file, cb) { var fr = new FileReader(); fr.onload = function () { var im = new Image(); im.onload = function () { cb(im); }; im.src = String(fr.result); }; fr.readAsDataURL(file); }
      $('pairSelf').addEventListener('click', function () { selfFile.click(); });
      $('pairOther').addEventListener('click', function () { otherFile.click(); });
      selfFile.addEventListener('change', function () { var f = selfFile.files && selfFile.files[0]; if (!f) return; loadImg(f, function (im) { selfImg = im; $('pairSelf').textContent = '① 已挂上'; }); });
      otherFile.addEventListener('change', function () { var f = otherFile.files && otherFile.files[0]; if (!f) return; loadImg(f, function (im) { otherImg = im; $('pairOther').textContent = '② 已挂上'; }); });
      function genRoom() { room = String(Math.floor(100000 + Math.random() * 900000)); return room; }
      host.addEventListener('click', function () { genRoom(); status.textContent = '房间号：' + room + '（发给对方）'; });
      code.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var v = String(code.value || '').trim(); if (v) { room = v; status.textContent = '加入房间：' + room; } } });
      var join = $('pairJoin');
      if (join) join.addEventListener('click', function () { var v = String(code.value || '').trim(); if (!v) { toast('先输入对方房间号'); return; } room = v; status.textContent = '加入房间：' + room; });
      copy.addEventListener('click', function () {
        var link = location.origin + location.pathname + '#pair=' + (room || genRoom());
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(function () { toast('链接已复制'); }).catch(function () { toast('复制失败，手动复制地址'); });
        else toast('复制失败，手动复制地址');
      });
      shot.addEventListener('click', function () {
        if (!selfImg || !otherImg) { toast('先把两张照片都挂上'); return; }
        var W = 1080, H = 1350;
        var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        var cx = cv.getContext('2d');
        var g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1b2a4a'); g.addColorStop(1, '#0a1322');
        cx.fillStyle = g; cx.fillRect(0, 0, W, H);
        cx.fillStyle = 'rgba(255,240,200,0.10)';
        for (var i = 0; i < 18; i++) { cx.beginPath(); cx.arc(Math.random() * W, Math.random() * H * 0.7, Math.random() * 3 + 1, 0, 7); cx.fill(); }
        function drawPerson(img, x, w, h) {
          var iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih);
          cx.save(); cx.beginPath(); cx.rect(x, 90, w, h); cx.clip();
          cx.drawImage(img, x - (iw * s - w) / 2, 90 - (ih * s - h) / 2, iw * s, ih * s); cx.restore();
        }
        var pw = (W - 90) / 2;
        drawPerson(selfImg, 30, pw, 760);
        drawPerson(otherImg, 60 + pw, pw, 760);
        cx.fillStyle = '#fff'; cx.textAlign = 'center';
        cx.font = '600 52px system-ui, sans-serif'; cx.fillText('双人树下合影', W / 2, 940);
        cx.font = '300 30px system-ui, sans-serif';
        var d = new Date(); cx.fillText(d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日', W / 2, 1000);
        var data = cv.toDataURL('image/jpeg', 0.9);
        saveShot(data, '双人合影-' + Date.now() + '.jpg');
        sendPrivShot(data, 'pair-' + Date.now() + '.jpg', function () { });
        toast('双人合影已保存');
      });
      btn.addEventListener('click', function () { openModal(box); });
    }

    /* ---------- #46 装饰 DIY ---------- */
    function initDecor() {
      var btn = $('railDecor'), box = $('modalDecor'), orn = $('decorOrn'), col = $('decorColor'),
        den = $('decorDensity'), save = $('decorSave');
      if (!btn || !box) return;
      function read() { var c = { orn: 'ball', color: '#f4d58d', density: 'mid' }; try { var s = localStorage.getItem('an_decor'); if (s) c = Object.assign(c, JSON.parse(s)); } catch (e) { } return c; }
      function write(c) { try { localStorage.setItem('an_decor', JSON.stringify(c)); } catch (e) { } }
      var cfg = read();
      orn.value = cfg.orn; col.value = cfg.color; den.value = cfg.density;
      function apply() {
        if (typeof ORN_BALLS === 'undefined' || !ORN_BALLS.length) return;
        var keep = { high: 1, mid: 0.7, low: 0.45 }[cfg.density] || 0.7;
        var keepN = Math.floor(ORN_BALLS.length * keep);
        var threeCol = new THREE.Color(cfg.color);
        ORN_BALLS.forEach(function (b, i) {
          b.visible = i < keepN;
          if (b.visible && b.material) { b.material.color.copy(threeCol); if (b.material.emissive) b.material.emissive.copy(threeCol); }
        });
      }
      save.addEventListener('click', function () {
        cfg = { orn: orn.value, color: col.value, density: den.value }; write(cfg); apply(); toast('已布置到树上');
      });
      btn.addEventListener('click', function () { openModal(box); });
      apply();
    }

    /* ---------- #45 树身许愿灯 ---------- */
    function initLamp() {
      var box = document.getElementById('wallList');
      function refresh() {
        var lit = 0;
        try { for (var i = 0; i < wishes.length; i++) { if ((Number(wishes[i].lk) || 0) > 0) lit++; } } catch (e) { }
        if (box) {
          var tag = box.querySelector('.lampCount');
          if (!tag) { tag = document.createElement('div'); tag.className = 'lampCount'; box.prepend(tag); }
          tag.textContent = '🕯 已点亮 ' + lit + ' 盏许愿灯';
        }
      }
      setInterval(refresh, 2000); refresh();
    }

    initPair(); initDecor(); initLamp();
  })();
  /* ==================== #64 虚拟礼物上树 ==================== */
  (function gifts() {
    var KINDS = [
      { k: 'gift', ic: '🎁' }, { k: 'star', ic: '⭐' }, { k: 'cookie', ic: '🍪' },
      { k: 'scarf', ic: '🧣' }, { k: 'bow', ic: '🎀' }
    ];
    function kindOf(k) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i].k === k) return KINDS[i].ic; return '🎁'; }
    var box = document.createElement('div');
    box.id = 'anGiftWrap';
    box.innerHTML =
      '<button type="button" id="anGiftBtn" title="送一份小礼物给这棵树">🎁</button>' +
      '<div id="anGiftPop" hidden>' +
      '<div class="anGiftHead"><b>送份礼物上树</b><button type="button" class="anGiftClose">✕</button></div>' +
      '<div class="anGiftKinds" id="anGiftKinds"></div>' +
      '<input id="anGiftMsg" maxlength="30" placeholder="留一句寄语（可留空）">' +
      '<button type="button" class="anGiftSend" id="anGiftSend">挂上树</button>' +
      '</div>' +
      '<div id="anGiftFeed" hidden></div>';
    document.body.appendChild(box);
    var selKind = 'gift';
    var kinds = box.querySelector('#anGiftKinds');
    var pop = box.querySelector('#anGiftPop');
    var feed = box.querySelector('#anGiftFeed');
    KINDS.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c.ic;
      if (c.k === selKind) b.classList.add('on');
      b.addEventListener('click', function () {
        selKind = c.k;
        Array.prototype.forEach.call(kinds.querySelectorAll('button'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
      kinds.appendChild(b);
    });
    box.querySelector('#anGiftBtn').addEventListener('click', function () { pop.hidden = !pop.hidden; });
    box.querySelector('.anGiftClose').addEventListener('click', function () { pop.hidden = true; });
    box.querySelector('#anGiftSend').addEventListener('click', function () {
      var msg = box.querySelector('#anGiftMsg').value.trim();
      fetch('/api/gift', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: selKind, name: getNick(), av: getAv(), msg: msg }) })
        .then(function (r) { return r.json(); })
        .then(function (o) {
          if (o && o.ok) { toast('礼物挂上树啦'); chime([1046, 1318]); box.querySelector('#anGiftMsg').value = ''; pop.hidden = true; loadFeed(); }
        }).catch(function () { toast('网络抖了一下，礼物没送出去'); });
    });
    var feedTimer = null;
    function loadFeed() {
      fetch('/api/gifts').then(function (r) { return r.json(); }).then(function (j) {
        var gs = (j && j.gifts) || [];
        if (!gs.length) { feed.hidden = true; return; }
        feed.hidden = false;
        var idx = 0;
        function show() {
          var g = gs[idx % gs.length]; idx++;
          feed.innerHTML = '<span class="anGiftFeedIc">' + kindOf(g.kind) + '</span>' +
            '<span class="anGiftFeedName">' + esc(g.name || '匿名') + '</span>' +
            (g.msg ? '<span class="anGiftFeedMsg">“' + esc(g.msg) + '”</span>' : '');
        }
        show();
        if (feedTimer) clearInterval(feedTimer);
        feedTimer = setInterval(show, 6000);
      }).catch(function () { feed.hidden = true; });
    }
    loadFeed(); setInterval(loadFeed, 30000);
  })();

  /* ==================== #59 在线表情撒花 ==================== */
  (function reacts() {
    var bar = document.getElementById('anReacts');
    if (!bar) return;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-r]') : null;
      if (!b) return;
      var em = b.getAttribute('data-r');
      var r = b.getBoundingClientRect();
      for (var i = 0; i < 5; i++) {
        var s = document.createElement('span');
        s.className = 'anEmojiFly'; s.textContent = em;
        s.style.left = (r.left + r.width / 2 - 11 + (Math.random() * 40 - 20)) + 'px';
        s.style.top = (r.top - 6) + 'px';
        s.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
        document.body.appendChild(s);
        (function (n) { setTimeout(function () { n.remove(); }, 1700); })(s);
      }
      chime([1318, 1568]);
    });
  })();

  /* ==================== #65 签到成就徽章 ==================== */
  (function checkin() {
    var KEY = 'an_checkin_v1';
    var d = new Date(), today = d.toDateString();
    var y = new Date(); y.setDate(y.getDate() - 1); var yest = y.toDateString();
    var m = { last: '', streak: 0, visits: 0 };
    try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p) m = p; } catch (e) { }
    if (m.last !== today) {
      m.streak = (m.last === yest) ? m.streak + 1 : 1;
      m.visits = (m.visits || 0) + 1; m.last = today;
      try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { }
    }
    function badge() {
      if (m.streak >= 7) return '🏆';
      if (m.visits >= 15) return '🔥';
      if (m.streak >= 3) return '⭐';
      if (m.visits >= 5) return '🌿';
      return '🌱';
    }
    window.__anCheckin = m; window.__anBadge = badge();
    var tag = document.createElement('div');
    tag.id = 'anBadgeTag';
    tag.title = '连续 ' + m.streak + ' 天来 · 到访 ' + m.visits + ' 次';
    tag.textContent = badge();
    document.body.appendChild(tag);
  })();

  /* ==================== #68 心情配文卡片 ==================== */
  (function mood() {
    var bar = document.getElementById('anMood');
    if (!bar) return;
    var LIB = {
      '开心': ['愿你今晚的笑意，比树上的灯还亮', '今天的快乐，分你一半', '灯火可亲，万事可期'],
      '想念': ['有些人隔着屏幕，也在心里亮着', '风把想念吹到你窗边', '距离再远，祝福也能到'],
      '温柔': ['愿岁月待你温柔，星光落你肩头', '你值得所有温柔的事', '慢慢走，沿途都有光'],
      '期许': ['新的一年，愿所愿皆所得', '前路漫漫，亦有灿灿', '想做的事，都别留到明年'],
      '感谢': ['谢谢你来过这棵树，也来过我的这一年', '承蒙关照，新年快乐', '有你在，这棵树才亮']
    };
    var curMood = '';
    function taEl() { return document.getElementById('inText'); }
    function toEl() { return document.getElementById('inTo'); }
    bar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-m]') : null;
      if (!b) return;
      curMood = b.getAttribute('data-m') || '';
      var arr = LIB[curMood] || [];
      if (!arr.length) return;
      var t = arr[Math.floor(Math.random() * arr.length)];
      var ta = taEl(); if (!ta) return;
      ta.value = t.slice(0, 60);
      var cc = document.getElementById('charCount'); if (cc) cc.textContent = ta.value.length;
    });
    var ai = document.getElementById('btnAiWish');
    if (ai) {
      ai.addEventListener('click', function () {
        if (ai.classList.contains('busy')) return;
        ai.classList.add('busy');
        var to = toEl() ? toEl().value.trim() : '';
        fetch('/api/ai-wish', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: to, mood: curMood }) })
          .then(function (r) { return r.json(); })
          .then(function (o) {
            if (o && o.ok && o.text) {
              var ta = taEl(); if (ta) { ta.value = String(o.text).slice(0, 60); }
              var cc = document.getElementById('charCount'); if (cc) cc.textContent = ta.value.length;
            } else { toast('AI 暂时没接上，挑一句配文吧'); }
          }).catch(function () { toast('网络抖了一下，AI 没写上'); })
          .finally(function () { ai.classList.remove('busy'); });
      });
    }
  })();

  /* ==================== #61 留言通知角标 ==================== */
  (function wallBadge() {
    var btn = document.getElementById('railWall');
    if (!btn) return;
    var lastCount = -1;
    function poll() {
      fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.data && j.data.wishes) || (j && j.wishes) || [];
        if (lastCount < 0) { lastCount = arr.length; return; }
        if (arr.length > lastCount) btn.classList.add('new');
        lastCount = arr.length;
      }).catch(function () { });
    }
    poll(); setInterval(poll, 15000);
    btn.addEventListener('click', function () { btn.classList.remove('new'); });
  })();

  /* ==================== #77 自由放烟花 ==================== */
  (function fireworksFree() {
    var btn = document.createElement('button');
    btn.id = 'anFwBtn'; btn.title = '放烟花'; btn.textContent = '🎆';
    document.body.appendChild(btn);
    function fire() {
      var n = 3 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) {
        setTimeout(function () {
          if (window.__anBurstSoft) window.__anBurstSoft(0.2 + Math.random() * 0.6, 0.15 + Math.random() * 0.5);
        }, i * 260);
      }
      if (window.__anSfx && window.__anSfx.bell) { try { __anSfx.bell([1046, 1318, 1568]); } catch (e) { } }
    }
    btn.addEventListener('click', fire);
  })();

  /* ==================== #73 弹幕滚动墙 ==================== */
  (function danmaku() {
    var box = document.createElement('div'); box.id = 'anDanmu';
    document.body.appendChild(box);
    var toggle = document.createElement('button'); toggle.id = 'anDanmuToggle'; toggle.textContent = '💬'; toggle.title = '弹幕开关';
    document.body.appendChild(toggle);
    var on = true;
    toggle.addEventListener('click', function () { on = !on; box.style.display = on ? 'block' : 'none'; if (!on) box.innerHTML = ''; });
    function load() {
      fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.data && j.data.wishes) || (j && j.wishes) || [];
        arr = arr.filter(function (w) { return !isSample(w); });
        if (!arr.length) return;
        var i = 0;
        setInterval(function () {
          if (!on || !arr.length) return;
          var w = arr[i % arr.length]; i++;
          var d = document.createElement('span'); d.className = 'anDanmuItem';
          d.style.top = (Math.random() * 80) + '%';
          d.textContent = String(w.text || '').slice(0, 24);
          box.appendChild(d);
          setTimeout(function () { d.remove(); }, 9000);
        }, 1800);
      }).catch(function () { });
    }
    load();
  })();

  /* ==================== #82 个人年度关键词 ==================== */
  (function yearKeyword() {
    var m = loadMoments();
    var words = {};
    (m.wishes || []).forEach(function (w) {
      String(w.t || '').split(/[\s，。！？、,.!?~～]+/).forEach(function (wd) {
        wd = wd.trim(); if (wd.length < 2) return; words[wd] = (words[wd] || 0) + 1;
      });
    });
    var kw = '温柔', best = 0;
    Object.keys(words).forEach(function (k) { if (words[k] > best) { best = words[k]; kw = k; } });
    window.__anYearKw = kw;
    var tag = document.createElement('div'); tag.id = 'anKwTag';
    tag.textContent = '年度关键词 · ' + kw;
    document.body.appendChild(tag);
  })();

  /* ==================== #80 树上名字袜 ==================== */
  (function nameSocks() {
    var box = document.createElement('div'); box.id = 'anSocks'; document.body.appendChild(box);
    function load() {
      fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.data && j.data.wishes) || (j && j.wishes) || [];
        var names = [], seen = {};
        arr.forEach(function (w) { var n = String(w.f || '').trim(); if (n && !seen[n]) { seen[n] = 1; names.push(n); } });
        if (!names.length) { box.hidden = true; return; }
        box.hidden = false;
        var i = 0;
        function show() {
          box.innerHTML = '<span class="anSock">🧦</span><span class="anSockName">' + esc(names[i % names.length]) + '</span>';
          i++;
        }
        show(); setInterval(show, 5000);
      }).catch(function () { });
    }
    load();
  })();

  /* ==================== #79 愿望瓶封存 ==================== */
  (function wishBottle() {
    var KEY = 'an_wish_v1';
    var saved = { text: '', ts: 0 };
    try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p) saved = p; } catch (e) { }
    window.__anWishBottle = saved;
  })();

  /* ==================== #74/#75/#76 树下小聚 ==================== */
  (function gather() {
    var modal = document.getElementById('modalGather');
    if (!modal) return;
    var btn = document.createElement('button');
    btn.id = 'anGatherBtn'; btn.title = '树下小聚'; btn.textContent = '🤝';
    document.body.appendChild(btn);

    function loadChain() {
      fetch('/api/chain').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.chain) || [];
        var box = document.getElementById('chainList');
        box.innerHTML = arr.length ? arr.map(function (w) {
          return '<div class="chainItem"><span class="av">' + esc(w.av || '🎄') + '</span><span>' + esc(w.text || '') + '</span><span style="margin-left:auto;opacity:.6">' + esc(w.from || '') + '</span></div>';
        }).join('') : '<div class="chainItem" style="opacity:.6">还没有人接龙，来接第一句</div>';
      }).catch(function () { });
    }
    function loadWave() {
      fetch('/api/wave').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.waves) || [];
        var box = document.getElementById('waveList');
        box.innerHTML = arr.length ? arr.map(function (w) {
          return '<div class="waveItem"><span class="av">' + esc(w.av || '🎄') + '</span><span>' + esc(w.from || '') + '</span><span>' + esc(w.emoji || '👋') + '</span></div>';
        }).join('') : '<div class="waveItem" style="opacity:.6">先打个招呼吧</div>';
      }).catch(function () { });
    }
    function open() { modal.hidden = false; loadChain(); loadWave(); }
    btn.addEventListener('click', open);

    var chainIn = document.getElementById('chainIn'), chainPost = document.getElementById('chainPost');
    chainPost.addEventListener('click', function () {
      var t = (chainIn.value || '').trim(); if (!t) { toast('写一句再接'); return; }
      fetch('/api/chain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: getNick(), av: getAv(), text: t }) })
        .then(function (r) { return r.json(); }).then(function () { chainIn.value = ''; toast('接上啦'); loadChain(); }).catch(function () { });
    });

    var whisperIn = document.getElementById('whisperIn'), whisperPost = document.getElementById('whisperPost');
    whisperPost.addEventListener('click', function () {
      var t = (whisperIn.value || '').trim(); if (!t) { toast('先写一句心里话'); return; }
      fetch('/api/whisper', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ av: getAv(), text: t }) })
        .then(function (r) { return r.json(); }).then(function () { whisperIn.value = ''; toast('悄悄话已收好'); }).catch(function () { });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-wave]'), function (b) {
      b.addEventListener('click', function () {
        fetch('/api/wave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: getNick(), av: getAv(), emoji: b.getAttribute('data-wave') }) })
          .then(function (r) { return r.json(); }).then(loadWave).catch(function () { });
      });
    });
  })();

  /* ==================== #81 故事卡 / #83 头像相框 / #84 门牌 ==================== */
  (function season() {
    var CARDS = [
      { t: '雪夜来信', p: '窗外的雪落了一整夜，路灯把雪光照成暖黄。树上的灯一盏盏亮起，像是有人替你把这一年的心事，悄悄挂回了枝头。' },
      { t: '最亮的一颗', p: '树顶那颗星星不说话，却把每一句愿望都接住。你许的愿不必大声，风会替你传很远。' },
      { t: '给想念的人', p: '把想说的话折进礼物，挂在最密的枝桠间。等到下雪的夜晚，思念就有了形状。' },
      { t: '跨年的钟声', p: '旧年的最后一阵风掠过树梢，新年的第一缕光从树后漫上来。无论今年过得怎样，都值得和自己抱一抱。' },
      { t: '树下见', p: '灯会熄，雪会化，可这棵树记得你来过的每一次。来年再会时，枝头又会挂满新的祝福。' }
    ];
    var modal = document.getElementById('modalCards');
    if (modal) {
      var stage = document.getElementById('cardStage'), idx = 0;
      function draw() {
        var c = CARDS[idx];
        stage.innerHTML = '<div class="storyCard"><h4>' + esc(c.t) + '</h4><p>' + esc(c.p) + '</p></div>';
        document.getElementById('cardIdx').textContent = (idx + 1) + ' / ' + CARDS.length;
      }
      document.getElementById('cardPrev').addEventListener('click', function () { idx = (idx - 1 + CARDS.length) % CARDS.length; draw(); });
      document.getElementById('cardNext').addEventListener('click', function () { idx = (idx + 1) % CARDS.length; draw(); });
      var cbtn = document.createElement('button');
      cbtn.id = 'anCardsBtn'; cbtn.title = '树下故事卡'; cbtn.textContent = '📖';
      document.body.appendChild(cbtn);
      cbtn.addEventListener('click', function () { draw(); openModal(modal); });
    }
    /* 门牌 + 头像节日相框 */
    var plate = document.createElement('div');
    plate.id = 'anPlate';
    function renderPlate() {
      var nick = getNick() || '路过的人';
      plate.innerHTML = '<span class="plateAv">' + esc(getAv()) + '</span><span class="plateName">' + esc(nick) + '</span>';
    }
    renderPlate();
    document.body.appendChild(plate);
    setInterval(renderPlate, 3000);
  })();

  /* ==================== #87 AI 树下小诗 ==================== */
  (function poem() {
    var modal = document.getElementById('modalPoem');
    if (!modal) return;
    var body = document.getElementById('poemBody');
    function load() {
      fetch('/api/ai-poem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: getNick() || '' }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          var arr = (j && j.poem) || [];
          body.innerHTML = arr.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') || '<p>这一句留给你。</p>';
        }).catch(function () { });
    }
    var b = document.createElement('button');
    b.id = 'anPoemBtn'; b.title = '树下小诗'; b.textContent = '📜';
    document.body.appendChild(b);
    b.addEventListener('click', function () { load(); openModal(modal); });
    document.getElementById('poemAgain').addEventListener('click', load);
  })();

  /* ==================== #86 语音转文字：说一句填入祝福框 ==================== */
  (function voiceText() {
    var btn = document.getElementById('btnVoiceText');
    var input = document.getElementById('inText');
    if (!btn || !input) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { btn.disabled = true; btn.textContent = '🎤 本浏览器不支持语音'; return; }
    var rec = new SR(); rec.lang = 'zh-CN'; rec.interimResults = false;
    var busy = false;
    btn.addEventListener('click', function () {
      if (busy) { try { rec.stop(); } catch (e) { } return; }
      try { rec.start(); } catch (e) { }
    });
    rec.onstart = function () { busy = true; btn.textContent = '🎤 正在听…点一下停止'; };
    rec.onend = function () { busy = false; btn.textContent = '🎤 说一句转成文字'; };
    rec.onerror = function () { busy = false; btn.textContent = '🎤 语音没听清，重试'; };
    rec.onresult = function (e) {
      var t = String(e.results[0][0].transcript || '').trim();
      if (t) input.value = (input.value ? input.value + '，' : '') + t.slice(0, 60);
    };
  })();

  /* ==================== #89 祝福词云墙 ==================== */
  (function cloud() {
    var modal = document.getElementById('modalCloud'); if (!modal) return;
    var box = document.getElementById('cloudBox');
    var STOP = { 的: 1, 了: 1, 愿: 1, 你: 1, 我: 1, 都: 1, 是: 1, 在: 1, 这: 1, 和: 1, 也: 1, 吧: 1, 呢: 1, 啊: 1, 一: 1, 个: 1, 到: 1, 着: 1, 就: 1, 有: 1, 不: 1, 人: 1, 上: 1, 中: 1, 会: 1, 要: 1, 把: 1 };
    function load() {
      fetch('/api/wishes').then(function (r) { return r.json(); }).then(function (j) {
        var arr = (j && j.data && j.data.wishes) || (j && j.wishes) || [];
        var words = {};
        arr.forEach(function (w) {
          String(w.text || '').split(/[\s，。！？、,.!?~～·…""''（）()]+/).forEach(function (wd) {
            wd = wd.trim(); if (wd.length < 2 || STOP[wd]) return; words[wd] = (words[wd] || 0) + 1;
          });
        });
        var top = Object.keys(words).sort(function (a, b) { return words[b] - words[a]; }).slice(0, 16);
        if (!top.length) { box.innerHTML = '<div class="cloudTag" style="opacity:.5">还没有祝福，先来一句</div>'; return; }
        var max = words[top[0]];
        box.innerHTML = top.map(function (k) {
          var f = words[k] / max, size = 13 + Math.round(f * 14);
          return '<span class="cloudTag" style="font-size:' + size + 'px">' + esc(k) + '</span>';
        }).join('');
      }).catch(function () { });
    }
    var b = document.createElement('button');
    b.id = 'anCloudBtn'; b.title = '祝福词云'; b.textContent = '☁️';
    document.body.appendChild(b);
    b.addEventListener('click', function () { load(); openModal(modal); });
  })();

  /* ==================== 第三批A：落雪/运势签/扭蛋/倒计时/回信 ==================== */
  (function batchA() {
    /* 摇树落雪 */
    var snowBtn = document.createElement('button');
    snowBtn.id = 'anSnowBtn'; snowBtn.title = '摇树落雪'; snowBtn.textContent = '🌨';
    document.body.appendChild(snowBtn);
    function shakeSnow() {
      var layer = document.createElement('div');
      layer.style.cssText = 'position:fixed;inset:0;z-index:58;pointer-events:none;overflow:hidden;';
      document.body.appendChild(layer);
      for (var i = 0; i < 26; i++) {
        var f = document.createElement('span'); f.className = 'shakeSnow';
        f.style.left = (Math.random() * 100) + '%';
        f.style.animationDelay = (Math.random() * 0.5) + 's';
        f.textContent = '❄';
        layer.appendChild(f);
      }
      setTimeout(function () { layer.remove(); }, 2400);
      if (window.__anSfx && window.__anSfx.wind) { try { __anSfx.wind(); } catch (e) { } }
    }
    snowBtn.addEventListener('click', shakeSnow);

    /* 运势签 */
    var FORTUNES = [
      { lv: '上上签', t: '雪落枝头，好事正在靠近。', tip: '今天适合主动开口。' },
      { lv: '上签', t: '灯火可亲，愿望慢慢成真。', tip: '把想做的事写下来。' },
      { lv: '中签', t: '一步一步走，枝头自会开满花。', tip: '别急，结果在路上。' },
      { lv: '上签', t: '有人在远处记挂着你。', tip: '回一条消息吧。' },
      { lv: '上上签', t: '今晚的星光为你留了一颗。', tip: '许个愿，认真一点。' },
      { lv: '中签', t: '旧的小烦恼正在下雪融化。', tip: '放下一件小事。' },
      { lv: '上签', t: '温柔会回到你身边。', tip: '对自己好一点。' },
      { lv: '中签', t: '慢慢来，比较快。', tip: '今天只做最重要的事。' }
    ];
    var fModal = document.getElementById('modalFortune');
    if (fModal) {
      var fBody = document.getElementById('fortuneBody');
      function drawFortune() {
        var f = FORTUNES[Math.floor(Math.random() * FORTUNES.length)];
        fBody.innerHTML = '<div class="fortuneLv">' + esc(f.lv) + '</div><p>' + esc(f.t) + '</p><div class="fortuneTip">💡 ' + esc(f.tip) + '</div>';
      }
      var fBtn = document.createElement('button'); fBtn.id = 'anFortuneBtn'; fBtn.title = '运势签'; fBtn.textContent = '🔮';
      document.body.appendChild(fBtn);
      fBtn.addEventListener('click', function () { drawFortune(); openModal(fModal); });
      document.getElementById('fortuneAgain').addEventListener('click', drawFortune);
    }

    /* 扭蛋机 */
    var GACHA = [
      { em: '🎁', t: '一颗礼物蛋，里面装着惊喜。' },
      { em: '⭐', t: '一颗星星，替你把愿望点亮。' },
      { em: '🍪', t: '一块热饼干，配今夜的雪。' },
      { em: '🧣', t: '一条暖围巾，挡住窗外的风。' },
      { em: '🎀', t: '一个蝴蝶结，给今天添点甜。' },
      { em: '❄️', t: '一片雪花，记得住你的名字。' },
      { em: '🌟', t: '一点亮光，愿你别失去热情。' },
      { em: '🦌', t: '一只小鹿，驮着祝福赶路。' }
    ];
    var gModal = document.getElementById('modalGacha');
    if (gModal) {
      var gBody = document.getElementById('gachaBody');
      function pull() {
        var g = GACHA[Math.floor(Math.random() * GACHA.length)];
        gBody.innerHTML = '<div class="gachaEm">' + g.em + '</div><p>' + esc(g.t) + '</p>';
      }
      var gBtn = document.createElement('button'); gBtn.id = 'anGachaBtn'; gBtn.title = '节日扭蛋'; gBtn.textContent = '🥚';
      document.body.appendChild(gBtn);
      gBtn.addEventListener('click', function () { pull(); openModal(gModal); });
      document.getElementById('gachaPull').addEventListener('click', pull);
    }

    /* 自定义倒计时 */
    var CKEY = 'an_countdown_v1';
    function readCount() { try { return JSON.parse(localStorage.getItem(CKEY) || 'null'); } catch (e) { return null; } }
    var cModal = document.getElementById('modalCount');
    var tag = document.createElement('div'); tag.id = 'anCountTag'; tag.hidden = true;
    document.body.appendChild(tag);
    function renderCount() {
      var c = readCount();
      if (!c || !c.ts) { tag.hidden = true; return; }
      var diff = Math.ceil((Number(c.ts) - Date.now()) / 86400000);
      tag.hidden = false;
      tag.textContent = (c.title || '倒数') + ' · ' + (diff > 0 ? '还有 ' + diff + ' 天' : '就是今天啦');
    }
    if (cModal) {
      var ct = document.getElementById('countTitle'), cd = document.getElementById('countDate');
      var cur = readCount();
      if (cur) { ct.value = cur.title || ''; cd.value = new Date(Number(cur.ts)).toISOString().slice(0, 10); }
      document.getElementById('countSave').addEventListener('click', function () {
        if (!cd.value) { toast('选一个目标日期'); return; }
        var ts = new Date(cd.value + 'T23:59:59').getTime();
        localStorage.setItem(CKEY, JSON.stringify({ title: ct.value.trim() || '倒数', ts: ts }));
        renderCount(); toast('倒数已挂上树');
      });
      document.getElementById('countClear').addEventListener('click', function () {
        localStorage.removeItem(CKEY); ct.value = ''; cd.value = ''; renderCount(); toast('已清除');
      });
      var cBtn = document.createElement('button'); cBtn.id = 'anCountBtn'; cBtn.title = '自定义倒计时'; cBtn.textContent = '⏳';
      document.body.appendChild(cBtn);
      cBtn.addEventListener('click', function () { openModal(cModal); });
    }
    renderCount(); setInterval(renderCount, 60000);

    /* 愿望回信（模板，封存愿望沿用现有愿望清单） */
    var lBtn = document.createElement('button'); lBtn.id = 'anLetterBtn'; lBtn.title = '愿望回信'; lBtn.textContent = '✉️';
    document.body.appendChild(lBtn);
    lBtn.addEventListener('click', function () {
      var m = document.getElementById('modalLetter');
      if (!m) {
        m = document.createElement('div'); m.className = 'modal'; m.id = 'modalLetter';
        m.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>愿望回信</h3><button class="close" data-close>✕</button></div><div class="cardStage"><div class="storyCard" id="letterBody"></div></div></div>';
        document.body.appendChild(m);
        m.querySelector('[data-close]').addEventListener('click', closeModals);
        m.addEventListener('click', function (e) { if (e.target === m) closeModals(); });
      }
      document.getElementById('letterBody').innerHTML = '<p>亲爱的朋友：<br>这一年你认真地许愿、认真地生活。无论愿望实现了多少，你都已经走过了这一段。愿新的一年，温柔依旧，星光常伴。</p>';
      openModal(m);
    });
  })();

  /* ==================== 第三批B：装扮闯关 / 头像装扮商城 ==================== */
  (function dressup() {
    var modal = document.getElementById('modalDress'); if (!modal) return;
    var starEl = document.getElementById('dressStar'), grid = document.getElementById('dressGrid'), shopRow = document.getElementById('shopRow');
    var ORN = [
      { ic: '🌲', name: '小树', need: 0 }, { ic: '⭐', name: '星星', need: 5 }, { ic: '🎁', name: '礼物', need: 10 },
      { ic: '🧦', name: '袜子', need: 15 }, { ic: '🎀', name: '蝴蝶结', need: 20 }
    ];
    var DEC = [{ k: 'none', ic: '🚫' }, { k: '🎅', ic: '🎅' }, { k: '✨', ic: '✨' }, { k: '❄️', ic: '❄️' }, { k: '🧣', ic: '🧣' }, { k: '🎀', ic: '🎀' }];
    function calcStar() {
      var m = (typeof loadMoments === 'function') ? loadMoments() : { wishes: [], photos: [], shots: [], visits: 0 };
      return (m.wishes || []).length * 2 + (m.photos || []).length * 2 + (m.shots || []).length * 3 + (m.visits || 0);
    }
    function renderGrid() {
      var star = calcStar(); starEl.textContent = star;
      grid.innerHTML = ORN.map(function (o) {
        var on = star >= o.need;
        return '<div class="dressCell' + (on ? '' : ' locked') + '"><div class="dc">' + o.ic + '</div><div class="dn">' + o.name + (on ? '' : ' · ' + o.need + '★') + '</div></div>';
      }).join('');
    }
    function renderShop() {
      var cur = localStorage.getItem('an_decor_v1') || 'none';
      shopRow.innerHTML = DEC.map(function (d) {
        return '<button class="shopItem' + (cur === d.k ? ' on' : '') + '" data-dec="' + d.k + '">' + d.ic + '</button>';
      }).join('');
    }
    function applyDecor() {
      var plate = document.getElementById('anPlate'); if (!plate) return;
      var av = plate.querySelector('.plateAv'); if (!av) return;
      var old = av.querySelector('.decorTip'); if (old) old.remove();
      var dec = localStorage.getItem('an_decor_v1') || 'none';
      if (dec !== 'none') { var sp = document.createElement('span'); sp.className = 'decorTip'; sp.textContent = dec; av.appendChild(sp); }
    }
    shopRow.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dec]'); if (!b) return;
      localStorage.setItem('an_decor_v1', b.getAttribute('data-dec')); renderShop(); applyDecor();
    });
    var btn = document.createElement('button'); btn.id = 'anDressBtn'; btn.title = '装扮我的树'; btn.textContent = '🎨';
    document.body.appendChild(btn);
    btn.addEventListener('click', function () { renderGrid(); renderShop(); openModal(modal); });
    applyDecor(); setInterval(applyDecor, 3000);
  })();
/* ==================== 第三批C：明信片 / 树景配色 / 语音贺卡 / BGM / 足迹 ==================== */

/* C1 节日明信片（离屏 canvas 生成 PNG，静默存到下载目录） */
(function postcard() {
  var btn = document.createElement('button'); btn.id = 'anPostcardBtn'; btn.title = '节日明信片'; btn.textContent = '📮';
  btn.style.cssText = 'position:fixed;right:14px;bottom:496px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalPostcard'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>节日明信片</h3><button class="close" data-close>✕</button></div>'
    + '<div class="wishRow"><textarea id="pcText" maxlength="120" rows="3" placeholder="写下要寄给朋友的话…"></textarea></div>'
    + '<div class="shareFoot"><button class="btn primary" id="pcMake">生成并保存明信片</button></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
  function make() {
    var g = cv.getContext('2d'); var w = cv.width, h = cv.height;
    var txt = (modal.querySelector('#pcText').value || '').trim() || '愿你平安喜乐，新的一年皆得所愿。';
    var nick = getNick() || '树下的朋友';
    var bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#1b3a55'); bg.addColorStop(.55, '#12283d'); bg.addColorStop(1, '#081522');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.8)';
    for (var i = 0; i < 70; i++) { var sx = Math.random() * w, sy = Math.random() * h, r = Math.random() * 2.6 + 1; g.globalAlpha = Math.random() * .7 + .2; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    var tx = w / 2, ty = 560;
    g.fillStyle = '#1f6b4a';
    for (var k = 0; k < 3; k++) { var tw = 300 - k * 70, th = 220, y = ty - k * 150; g.beginPath(); g.moveTo(tx, ty - 160 - k * 150); g.lineTo(tx - tw / 2, y + th); g.lineTo(tx + tw / 2, y + th); g.closePath(); g.fill(); }
    g.fillStyle = '#7a4a2b'; g.fillRect(tx - 34, ty + 160, 68, 90);
    var deco = ['#ffd08a', '#ff8a8a', '#7fe3d0', '#fff'];
    for (var j = 0; j < 26; j++) { g.fillStyle = deco[j % 4]; g.beginPath(); g.arc(tx - 150 + Math.random() * 300, ty - 120 + Math.random() * 260, 7, 0, 7); g.fill(); }
    g.textAlign = 'center';
    g.fillStyle = '#ffd08a'; g.font = '600 56px "Noto Serif SC",serif'; g.fillText('Merry Christmas', tx, 150);
    g.fillStyle = '#eaf4ff'; g.font = '400 40px "Noto Serif SC",serif';
    var lines = [], cur = '';
    for (var c = 0; c < txt.length; c++) { cur += txt[c]; if (cur.length >= 14 || txt[c] === '\n') { lines.push(cur); cur = ''; } }
    if (cur) lines.push(cur);
    var ly = 760;
    lines.slice(0, 5).forEach(function (ln) { g.fillText(ln, tx, ly); ly += 54; });
    g.fillStyle = '#9fb3cf'; g.font = '34px "Noto Serif SC",serif'; g.fillText('—— ' + nick, tx, ly + 30);
    var d = new Date(); g.fillStyle = '#7e93b0'; g.font = '28px "Noto Serif SC",serif'; g.fillText(d.getFullYear() + '年 ' + (d.getMonth() + 1) + '月 ' + d.getDate() + '日', tx, ly + 86);
    var url = cv.toDataURL('image/png');
    var a = document.createElement('a'); a.href = url; a.download = '极光明信片-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    toast('明信片已保存到下载文件夹');
  }
  modal.querySelector('#pcMake').addEventListener('click', make);
  btn.addEventListener('click', function () { openModal(modal); });
})();

/* C2 树景配色（四套主题，localStorage 记忆） */
(function themeSwitch() {
  var THEMES = [
    { k: 'classic', name: '经典松绿', cls: '' },
    { k: 'gold', name: '暖金', cls: 'an-theme-gold' },
    { k: 'ice', name: '冰蓝', cls: 'an-theme-ice' },
    { k: 'violet', name: '暮紫', cls: 'an-theme-violet' }
  ];
  var FACE = { classic: '🎄', gold: '🌞', ice: '❄️', violet: '🌌' };
  var btn = document.createElement('button'); btn.id = 'anThemeBtn'; btn.title = '树景配色'; btn.textContent = '🌈';
  btn.style.cssText = 'position:fixed;right:14px;bottom:452px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalTheme'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>树景配色</h3><button class="close" data-close>✕</button></div><div class="shopRow" id="themeRow"></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var row = modal.querySelector('#themeRow');
  function apply(k) {
    var t = THEMES.find(function (x) { return x.k === k; }) || THEMES[0];
    THEMES.forEach(function (x) { if (x.cls) document.body.classList.remove(x.cls); });
    if (t.cls) document.body.classList.add(t.cls);
  }
  function render() {
    var cur = localStorage.getItem('an_theme_v1') || 'classic';
    row.innerHTML = THEMES.map(function (t) {
      return '<button class="shopItem' + (cur === t.k ? ' on' : '') + '" data-theme="' + t.k + '" title="' + t.name + '">' + FACE[t.k] + '</button>';
    }).join('');
  }
  row.addEventListener('click', function (e) {
    var b = e.target.closest('[data-theme]'); if (!b) return;
    localStorage.setItem('an_theme_v1', b.getAttribute('data-theme'));
    apply(b.getAttribute('data-theme')); render();
  });
  apply(localStorage.getItem('an_theme_v1') || 'classic');
  btn.addEventListener('click', function () { render(); openModal(modal); });
})();

/* C3 语音贺卡（本地录音 + 回放，不上传） */
(function voiceCard() {
  var btn = document.createElement('button'); btn.id = 'anVoiceBtn'; btn.title = '语音贺卡'; btn.textContent = '🎙️';
  btn.style.cssText = 'position:fixed;right:14px;bottom:540px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalVoice'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>语音贺卡</h3><button class="close" data-close>✕</button></div>'
    + '<div class="wishRow"><button class="btn" id="vcRec">🎙️ 开始录制</button></div>'
    + '<div class="wishRow" id="vcAudioWrap" hidden></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var rec = null, stream = null, chunks = [];
  var recBtn = modal.querySelector('#vcRec'), wrap = modal.querySelector('#vcAudioWrap');
  function stopRec() { if (rec && rec.state !== 'inactive') rec.stop(); if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } }
  recBtn.addEventListener('click', async function () {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('当前浏览器不支持录音'); return; }
    if (rec && rec.state === 'recording') { stopRec(); recBtn.textContent = '🎙️ 开始录制'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = []; rec = new MediaRecorder(stream);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: 'audio/webm' });
        var url = URL.createObjectURL(blob);
        wrap.hidden = false; wrap.innerHTML = '<audio controls src="' + url + '" style="width:100%"></audio>';
      };
      rec.start(); recBtn.textContent = '⏹ 停止并保存';
    } catch (err) { toast('麦克风未授权'); }
  });
  btn.addEventListener('click', function () { openModal(modal); });
  modal.addEventListener('click', function (e) { if (e.target === modal) stopRec(); });
})();

/* C4 专属 BGM（Web Audio 舒缓琶音循环，可开关） */
(function bgmLoop() {
  var ctx = null, gain = null, timer = null, step = 0;
  var NOTES = [261.6, 329.6, 392.0, 523.3, 392.0, 329.6];
  var btn = document.createElement('button'); btn.id = 'anBgmBtn'; btn.title = '背景音乐'; btn.textContent = '🎵';
  btn.style.cssText = 'position:fixed;right:14px;bottom:584px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  function start() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    gain = ctx.createGain(); gain.gain.value = .08; gain.connect(ctx.destination);
    timer = setInterval(function () {
      if (!ctx) return;
      var osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = NOTES[step % NOTES.length]; step++;
      var g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(.9, ctx.currentTime + .05); g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .6);
      osc.connect(g); g.connect(gain); osc.start(); osc.stop(ctx.currentTime + .65);
    }, 420);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } if (gain) gain.gain.value = 0; }
  var on = localStorage.getItem('an_bgm_v1') === 'on';
  function sync() { btn.style.opacity = on ? '1' : '.55'; }
  btn.addEventListener('click', function () {
    on = !on; localStorage.setItem('an_bgm_v1', on ? 'on' : 'off');
    if (on) start(); else stop(); sync();
  });
  if (on) start();
  sync();
})();

/* C5 树下足迹小结（本地统计到访/祝福/照片/合影） */
(function footprint() {
  var btn = document.createElement('button'); btn.id = 'anFootBtn'; btn.title = '我的足迹'; btn.textContent = '👣';
  btn.style.cssText = 'position:fixed;right:14px;bottom:628px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalFoot'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>树下足迹</h3><button class="close" data-close>✕</button></div><div class="cardStage"><div class="storyCard" id="footBody"></div></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var first = localStorage.getItem('an_first_v1');
  if (!first) { first = new Date().toISOString(); localStorage.setItem('an_first_v1', first); }
  function days() { var f = new Date(first), n = new Date(); return Math.max(1, Math.round((n - f) / 86400000) + 1); }
  function render() {
    var m = loadMoments();
    var body = modal.querySelector('#footBody');
    body.innerHTML = '<p>你在树下已经走了 <b>' + days() + '</b> 天</p>'
      + '<p>到访 <b>' + (m.visits || 0) + '</b> 次 · 留下祝福 <b>' + (m.wishes || []).length + '</b> 条</p>'
      + '<p>上传照片 <b>' + (m.photos || []).length + '</b> 张 · 合影 <b>' + (m.shots || []).length + '</b> 次</p>'
      + '<p style="color:#9fb3cf;font-size:13px;">每一次来，都在树上多留了一颗星。</p>';
  }
  btn.addEventListener('click', function () { render(); openModal(modal); });
})();
/* ==================== 第三批D：碰一碰 / 歌词接龙 / 星空许愿墙 ==================== */

/* D1 碰一碰传祝福 */
(function bump() {
  var btn = document.createElement('button'); btn.id = 'anBumpBtn'; btn.title = '碰一碰'; btn.textContent = '🤝';
  btn.style.cssText = 'position:fixed;right:14px;bottom:672px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalBump'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>碰一碰传祝福</h3><button class="close" data-close>✕</button></div>'
    + '<div class="wishRow"><input id="bumpText" maxlength="80" placeholder="碰一碰，把这句送给树下的人…"></div>'
    + '<div class="shareFoot"><button class="btn primary" id="bumpSend">碰一碰送出</button></div>'
    + '<div class="cardStage"><div class="storyCard" id="bumpList"></div></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var list = modal.querySelector('#bumpList');
  function render(items) {
    if (!items || !items.length) { list.innerHTML = '<p style="color:#9fb3cf;">还没有人碰一碰，先来送一句吧。</p>'; return; }
    list.innerHTML = items.map(function (it) {
      return '<div style="display:flex;gap:8px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);"><span>' + esc(it.av || '🎄') + '</span><div><div style="font-size:12px;color:#9fb3cf;">' + esc(it.from || '路过的人') + '</div><div>' + esc(it.text || '') + '</div></div></div>';
    }).join('');
  }
  function load() {
    fetch('/api/bump').then(function (r) { return r.json(); }).then(function (d) { render(d.bumps); }).catch(function () { list.innerHTML = '<p style="color:#9fb3cf;">列表暂时没取到。</p>'; });
  }
  modal.querySelector('#bumpSend').addEventListener('click', function () {
    var t = modal.querySelector('#bumpText').value.trim();
    if (!t) { toast('先写一句祝福吧'); return; }
    fetch('/api/bump', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: getNick(), av: getAv(), text: t }) })
      .then(function (r) { return r.json(); }).then(function () { modal.querySelector('#bumpText').value = ''; toast('祝福已送出'); load(); }).catch(function () { toast('送出失败，稍后再试'); });
  });
  btn.addEventListener('click', function () { load(); openModal(modal); });
})();

/* D2 歌词接龙 */
(function lyric() {
  var btn = document.createElement('button'); btn.id = 'anLyricBtn'; btn.title = '歌词接龙'; btn.textContent = '🎤';
  btn.style.cssText = 'position:fixed;right:14px;bottom:716px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalLyric'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>歌词接龙</h3><button class="close" data-close>✕</button></div>'
    + '<div class="wishRow"><input id="lyricLine" maxlength="60" placeholder="接一句歌词，或唱出你想到的那句…"></div>'
    + '<div class="shareFoot"><button class="btn primary" id="lyricSend">接一句</button></div>'
    + '<div class="cardStage"><div class="storyCard" id="lyricList"></div></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var list = modal.querySelector('#lyricList');
  function render(items) {
    if (!items || !items.length) { list.innerHTML = '<p style="color:#9fb3cf;">接龙还没开始，来唱第一句。</p>'; return; }
    list.innerHTML = items.map(function (it) {
      return '<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);"><div>' + esc(it.line || '') + '</div><div style="font-size:12px;color:#9fb3cf;">' + esc(it.av || '🎄') + ' ' + esc(it.from || '路过的人') + '</div></div>';
    }).join('');
  }
  function load() {
    fetch('/api/lyric').then(function (r) { return r.json(); }).then(function (d) { render(d.lyrics); }).catch(function () { list.innerHTML = '<p style="color:#9fb3cf;">接龙暂时没取到。</p>'; });
  }
  modal.querySelector('#lyricSend').addEventListener('click', function () {
    var t = modal.querySelector('#lyricLine').value.trim();
    if (!t) { toast('先填一句歌词吧'); return; }
    fetch('/api/lyric', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: getNick(), av: getAv(), line: t }) })
      .then(function (r) { return r.json(); }).then(function () { modal.querySelector('#lyricLine').value = ''; toast('接上来了'); load(); }).catch(function () { toast('发送失败，稍后再试'); });
  });
  btn.addEventListener('click', function () { load(); openModal(modal); });
})();

/* D3 星空许愿墙：可点亮他人愿望 */
(function starwall() {
  var btn = document.createElement('button'); btn.id = 'anStarBtn'; btn.title = '星空许愿墙'; btn.textContent = '⭐';
  btn.style.cssText = 'position:fixed;right:14px;bottom:760px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);
  var modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'modalStar'; modal.hidden = true;
  modal.innerHTML = '<div class="sheet"><div class="sheetHead"><h3>星空许愿墙</h3><button class="close" data-close>✕</button></div>'
    + '<div class="wishRow"><input id="starText" maxlength="80" placeholder="把愿望挂上一颗星…"></div>'
    + '<div class="shareFoot"><button class="btn primary" id="starSend">挂上星</button></div>'
    + '<div class="cardStage"><div class="storyCard" id="starList"></div></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('[data-close]').addEventListener('click', closeModals);
  var list = modal.querySelector('#starList');
  function litSet() { try { return JSON.parse(localStorage.getItem('an_lit_v1') || '[]'); } catch (e) { return []; } }
  function saveLit(arr) { localStorage.setItem('an_lit_v1', JSON.stringify(arr)); }
  function render(items) {
    if (!items || !items.length) { list.innerHTML = '<p style="color:#9fb3cf;">星还没亮，来挂第一颗。</p>'; return; }
    var lit = litSet();
    list.innerHTML = items.map(function (it) {
      var done = lit.indexOf(it.id) >= 0;
      return '<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);">'
        + '<span>' + esc(it.av || '🎄') + '</span><div style="flex:1;"><div>' + esc(it.text || '') + '</div><div style="font-size:12px;color:#9fb3cf;">' + esc(it.from || '路过的人') + '</div></div>'
        + '<button class="starLight' + (done ? ' done' : '') + '" data-id="' + it.id + '" style="border:none;background:none;cursor:pointer;font-size:16px;opacity:' + (done ? '.5' : '1') + ';">⭐ <span>' + (it.lights || 0) + '</span></button></div>';
    }).join('');
  }
  function load() {
    fetch('/api/starwall').then(function (r) { return r.json(); }).then(function (d) { render(d.stars); }).catch(function () { list.innerHTML = '<p style="color:#9fb3cf;">星星暂时没取到。</p>'; });
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-id]'); if (!b) return;
    var id = b.getAttribute('data-id');
    if (litSet().indexOf(id) >= 0) { toast('这颗你已经点亮过啦'); return; }
    fetch('/api/starwall/light', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) })
      .then(function (r) { return r.json(); }).then(function (d) {
        var arr = litSet(); arr.push(id); saveLit(arr);
        if (d && typeof d.lights === 'number') { var s = b.querySelector('span'); if (s) s.textContent = d.lights; }
        b.classList.add('done'); b.style.opacity = '.5'; toast('点亮了一颗星');
      }).catch(function () { toast('点亮失败，稍后再试'); });
  });
  modal.querySelector('#starSend').addEventListener('click', function () {
    var t = modal.querySelector('#starText').value.trim();
    if (!t) { toast('先写一个愿望吧'); return; }
    fetch('/api/starwall', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: getNick(), av: getAv(), text: t }) })
      .then(function (r) { return r.json(); }).then(function () { modal.querySelector('#starText').value = ''; toast('愿望挂上星了'); load(); }).catch(function () { toast('发送失败，稍后再试'); });
  });
  btn.addEventListener('click', function () { load(); openModal(modal); });
})();

/* E1 手绘圣诞树：在树视图上盖一层透明画布涂鸦装饰 */
(function drawTree() {
  var css = document.createElement('style');
  css.textContent = [
    '#anDrawPad{position:fixed;inset:0;width:100%;height:100%;z-index:40;pointer-events:none;touch-action:none;}',
    '#anDrawBar{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:41;display:none;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;background:rgba(10,18,30,.92);border:1px solid rgba(255,214,150,.28);}',
    '#anDrawBar.show{display:flex;}',
    '.anSw{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.4);cursor:pointer;flex:none;}',
    '#anDrawBar button{padding:8px 10px;border-radius:10px;border:1px solid rgba(255,214,150,.3);background:rgba(255,214,150,.08);color:#ffe6c2;font:600 13px/1 "PingFang SC",sans-serif;cursor:pointer;white-space:nowrap;}'
  ].join('');
  document.head.appendChild(css);

  var btn = document.createElement('button');
  btn.id = 'anDrawBtn'; btn.title = '手绘圣诞树'; btn.textContent = '✏️';
  btn.style.cssText = 'position:fixed;right:14px;bottom:804px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);

  var pad = document.createElement('canvas'); pad.id = 'anDrawPad';
  var bar = document.createElement('div'); bar.id = 'anDrawBar';
  document.body.appendChild(pad); document.body.appendChild(bar);
  var ctx = pad.getContext('2d');

  var colors = ['#ffd27a', '#ff6b6b', '#7ee2a8', '#ffffff', '#7fb7ff'];
  var color = colors[0], size = 4, erasing = false, active = false, drawing = false, last = null;

  function buildBar() {
    bar.innerHTML = '';
    colors.forEach(function (c) {
      var sw = document.createElement('button'); sw.className = 'anSw'; sw.style.background = c;
      sw.style.boxShadow = c === color ? '0 0 0 2px #ffd27a' : 'none';
      sw.addEventListener('click', function () { color = c; erasing = false; buildBar(); });
      bar.appendChild(sw);
    });
    var bErase = document.createElement('button'); bErase.textContent = '🧽';
    bErase.addEventListener('click', function () { erasing = true; buildBar(); });
    bar.appendChild(bErase);
    var bWide = document.createElement('button'); bWide.textContent = '粗';
    bWide.addEventListener('click', function () { size = 9; });
    bar.appendChild(bWide);
    var bFine = document.createElement('button'); bFine.textContent = '细';
    bFine.addEventListener('click', function () { size = 3; });
    bar.appendChild(bFine);
    var bClear = document.createElement('button'); bClear.textContent = '清空';
    bClear.addEventListener('click', function () { ctx.clearRect(0, 0, pad.width, pad.height); });
    bar.appendChild(bClear);
    var bSave = document.createElement('button'); bSave.textContent = '保存';
    bSave.addEventListener('click', save);
    bar.appendChild(bSave);
    var bExit = document.createElement('button'); bExit.textContent = '退出';
    bExit.addEventListener('click', exitDraw);
    bar.appendChild(bExit);
  }

  function fit() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var r = pad.getBoundingClientRect();
    var old = null;
    try { old = pad.width > 0 ? ctx.getImageData(0, 0, pad.width, pad.height) : null; } catch (e) {}
    pad.width = Math.max(320, Math.round(r.width * dpr));
    pad.height = Math.max(240, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (old) { try { ctx.putImageData(old, 0, 0); } catch (e) {} }
  }

  function pos(e) {
    var r = pad.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function strokeTo(p) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (erasing) { ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = size * 3; }
    else { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = color; ctx.lineWidth = size; }
    ctx.beginPath();
    if (last) {
      var mx = (last.x + p.x) / 2, my = (last.y + p.y) / 2;
      ctx.moveTo(last.x, last.y);
      ctx.quadraticCurveTo(last.x, last.y, mx, my);
      ctx.lineTo(p.x, p.y);
    } else { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y + 0.1); }
    ctx.stroke();
    last = p;
  }

  pad.addEventListener('pointerdown', function (e) {
    if (!active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { pad.setPointerCapture(e.pointerId); } catch (er) {}
    drawing = true; last = null;
    strokeTo(pos(e));
  });
  pad.addEventListener('pointermove', function (e) {
    if (!active || !drawing) return;
    e.preventDefault();
    strokeTo(pos(e));
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) {
    pad.addEventListener(k, function () { drawing = false; last = null; });
  });

  function enterDraw() {
    active = true;
    pad.style.pointerEvents = 'auto';
    bar.classList.add('show');
    buildBar(); fit();
    toast('手绘模式：在树上画点装饰，退出前可保存');
  }
  function exitDraw() {
    active = false;
    pad.style.pointerEvents = 'none';
    bar.classList.remove('show');
  }
  function save() {
    var a = document.createElement('a');
    a.download = '手绘圣诞树.png';
    a.href = pad.toDataURL('image/png');
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); }, 400);
    toast('手绘装饰已保存');
  }
  btn.addEventListener('click', function () { active ? exitDraw() : enterDraw(); });
  window.addEventListener('resize', function () { if (active) fit(); });
})();

/* E2 AR 实景树：摄像头实景垫底，3D 树实时叠在实景上；在线时自动静默录一段合成画面留存后台（访客端无按键） */
(function arLive() {
  var css = document.createElement('style');
  css.textContent = [
    '#anArBg{position:fixed;inset:0;width:100%;height:100%;z-index:0;object-fit:cover;display:none;}',
    '#cv{z-index:1;}',
    'body.ar-on::after{display:none;}'
  ].join('');
  document.head.appendChild(css);

  var btn = document.createElement('button');
  btn.id = 'anArBtn'; btn.title = 'AR 实景树'; btn.textContent = '📱';
  btn.style.cssText = 'position:fixed;right:14px;bottom:848px;z-index:60;width:40px;height:40px;border-radius:50%;font-size:18px;background:rgba(30,30,46,.85);border:1px solid rgba(255,255,255,.2);cursor:pointer;';
  document.body.appendChild(btn);

  var video = null, stream = null, on = false;

  /* ---- 自动静默录制：实景 + 树合成一段 10 秒视频，上传作者后台；不在访客界面放按键 ---- */
  var AR_REC = { mr: null, chunks: [], canvas: null, g: null, raf: 0, mstream: null, on: false, want: false, seg: 10, timer: null };
  function arOnline() { return location.protocol === 'http:' || location.protocol === 'https:'; }
  function arRecMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var list = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {} }
    return '';
  }
  function arRecUpload(blob) {
    if (!blob || blob.size < 3 * 1024) return;
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var nm = 'ar-rec-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.webm';
    var kb = Math.max(1, Math.round(blob.size / 1024));
    function send(base, cb) {
      try {
        var x = new XMLHttpRequest();
        x.open('POST', (base || '') + '/api/rec?name=' + encodeURIComponent(nm), true);
        x.setRequestHeader('Content-Type', blob.type || 'video/webm');
        x.setRequestHeader('Filename', 'ar-rec.webm');
        x.timeout = 120000;
        x.onload = function () { cb(x.status >= 200 && x.status < 300); };
        x.onerror = function () { cb(false); };
        x.ontimeout = function () { cb(false); };
        x.send(blob);
      } catch (e) { cb(false); }
    }
    send('', function (ok) {
      if (!ok && typeof altSite === 'function') send(altSite(), function () {});
      if (!ok) {
        try {
          var rep = '/api/uplog?msg=' + encodeURIComponent('ar-rec|上传失败|' + kb + 'KB|' + nm);
          if (navigator.sendBeacon) navigator.sendBeacon(rep); else fetch(rep, { method: 'POST' });
        } catch (e) {}
      }
    });
  }
  function arRecStart() {
    if (!on || !AR_REC.want || !video || AR_REC.on || !window.MediaRecorder) return;
    if (!arOnline()) return; // 离线壳 / file:// 不发云端
    var vw = video.videoWidth || 720, vh = video.videoHeight || 1280;
    var sc = Math.min(1, 720 / vw);
    var W = Math.max(2, Math.round(vw * sc)), H = Math.max(2, Math.round(vh * sc));
    if (!AR_REC.canvas) AR_REC.canvas = document.createElement('canvas');
    AR_REC.canvas.width = W; AR_REC.canvas.height = H;
    var g = AR_REC.g = AR_REC.canvas.getContext('2d');
    var cvEl = document.getElementById('cv');
    function loop() {
      if (!AR_REC.on) return;
      try {
        g.fillStyle = '#04101c'; g.fillRect(0, 0, W, H);
        if (video.readyState >= 2 && video.videoWidth) {
          var sv = video.videoWidth, sh = video.videoHeight, s0 = Math.max(W / sv, H / sh);
          g.drawImage(video, (W - sv * s0) / 2, (H - sh * s0) / 2, sv * s0, sh * s0);
        }
        if (typeof renderer !== 'undefined' && typeof scene !== 'undefined' && typeof camera !== 'undefined') {
          try { renderer.render(scene, camera); } catch (e) {}
        }
        if (cvEl && cvEl.width && cvEl.height) {
          var cw = cvEl.width, ch = cvEl.height, s1 = Math.max(W / cw, H / ch);
          g.drawImage(cvEl, (W - cw * s1) / 2, (H - ch * s1) / 2, cw * s1, ch * s1);
        }
      } catch (e) {}
      AR_REC.raf = requestAnimationFrame(loop);
    }
    try { AR_REC.mstream = AR_REC.canvas.captureStream(30); } catch (e) { return; }
    var mime = arRecMime();
    try {
      AR_REC.mr = mime ? new MediaRecorder(AR_REC.mstream, { mimeType: mime, videoBitsPerSecond: 1200000 }) : new MediaRecorder(AR_REC.mstream);
    } catch (e) { return; }
    AR_REC.chunks = []; AR_REC.on = true;
    AR_REC.mr.ondataavailable = function (ev) { if (ev.data && ev.data.size) AR_REC.chunks.push(ev.data); };
    AR_REC.mr.onstop = function () {
      AR_REC.on = false;
      var blob = new Blob(AR_REC.chunks, { type: (AR_REC.mr && AR_REC.mr.mimeType) || mime || 'video/webm' });
      AR_REC.chunks = [];
      arRecUpload(blob);
      arRecFinish();
      if (on && AR_REC.want) arRecStart(); // AR 仍开着就录下一段，持续分段
    };
    AR_REC.mr.start(1000);
    AR_REC.raf = requestAnimationFrame(loop);
    AR_REC.timer = setTimeout(function () {
      try { if (AR_REC.mr && AR_REC.mr.state === 'recording') AR_REC.mr.stop(); } catch (e) {}
    }, AR_REC.seg * 1000);
  }
  function arRecFinish() {
    AR_REC.mr = null;
    if (AR_REC.mstream) { try { AR_REC.mstream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} AR_REC.mstream = null; }
  }
  function arRecStop() {
    AR_REC.want = false;
    if (AR_REC.timer) { clearTimeout(AR_REC.timer); AR_REC.timer = null; }
    if (AR_REC.raf) { cancelAnimationFrame(AR_REC.raf); AR_REC.raf = 0; }
    AR_REC.on = false;
    if (AR_REC.mr && AR_REC.mr.state === 'recording') {
      try { AR_REC.mr.stop(); } catch (e) { arRecFinish(); }
    } else {
      arRecFinish();
    }
  }

  function start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('这台设备没有摄像头'); return; }
    if (on) { stop(); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false })
      .catch(function () { return navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false }); })
      .then(function (s) {
        stream = s;
        if (!video) {
          video = document.createElement('video');
          video.id = 'anArBg'; video.autoplay = true; video.muted = true;
          video.setAttribute('playsinline', '');
          document.body.appendChild(video);
        }
        video.srcObject = s;
        video.style.display = 'block';
        var p = video.play(); if (p && p.catch) p.catch(function () {});
        document.body.classList.add('ar-on');
        on = true;
        AR_REC.want = true;
        setTimeout(arRecStart, 800); // 等实景帧出来再开始录
        toast('AR 实景已开 · 树叠在实景里，再点关闭');
      })
      .catch(function () { toast('摄像头打不开，检查一下权限'); });
  }
  function stop() {
    on = false;
    arRecStop();
    document.body.classList.remove('ar-on');
    if (stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} stream = null; }
    if (video) video.style.display = 'none';
  }
  btn.addEventListener('click', start);
  window.addEventListener('beforeunload', stop);
})();


/* F 大类二级菜单：把右侧浮动按钮收进 6 个主按钮 */
(function catMenu() {
  var css = document.createElement('style');
  css.textContent = [
    '.catBtn{position:fixed;right:14px;z-index:60;width:54px;padding:7px 0 6px;border-radius:14px;background:rgba(30,30,46,.88);border:1px solid rgba(255,255,255,.2);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;}',
    '.catBtn.on{border-color:rgba(255,214,150,.75);box-shadow:0 0 18px rgba(255,208,138,.3);}',
    '.catBtn .ci{font-size:19px;line-height:1;}',
    '.catBtn .catName{font:600 10.5px/1 "PingFang SC",sans-serif;color:#ffe9c9;letter-spacing:.05em;}',
    '.catMenu{position:fixed;right:64px;z-index:59;display:none;flex-direction:column;gap:6px;padding:10px;border-radius:16px;background:rgba(12,20,32,.94);border:1px solid rgba(255,214,150,.26);min-width:168px;}',
    '.catMenu.show{display:flex;}',
    '.catItem{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:#ffe9c9;font:600 13.5px/1 "PingFang SC",sans-serif;cursor:pointer;text-align:left;}',
    '.catItem:hover{background:rgba(255,214,150,.12);}',
    '.catItem .ci{font-size:17px;}'
  ].join('');
  document.head.appendChild(css);

  var CATS = [
    { icon: '💬', label: '互动', bottom: 24, items: [
      { id: 'railWrite', icon: '✎', label: '写祝福' },
      { id: 'railWall', icon: '✦', label: '祝福墙' },
      { id: 'railDrift', icon: '🕊', label: '祝福漂流' },
      { id: 'railMeteor', icon: '🌠', label: '流星许愿' },
      { id: 'anBumpBtn', icon: '🤝', label: '碰一碰' },
      { id: 'anLyricBtn', icon: '🎤', label: '歌词接龙' },
      { id: 'anStarBtn', icon: '⭐', label: '星空许愿墙' },
      { id: 'anGatherBtn', icon: '👥', label: '树下小聚' }
    ]},
    { icon: '🎨', label: '装扮', bottom: 82, items: [
      { id: 'railPalette', icon: '🎨', label: '树身配色' },
      { id: 'railDecor', icon: '🎀', label: '装饰 DIY' },
      { id: 'anThemeBtn', icon: '🌈', label: '主题配色' },
      { id: 'anDressBtn', icon: '🧣', label: '装扮我的树' },
      { id: 'anDrawBtn', icon: '✏️', label: '手绘圣诞树' },
      { id: 'anPostcardBtn', icon: '📮', label: '节日明信片' },
      { id: 'anVoiceBtn', icon: '🎙️', label: '语音贺卡' }
    ]},
    { icon: '🎆', label: '玩法', bottom: 140, items: [
      { id: 'anFwBtn', icon: '🎆', label: '放烟花' },
      { id: 'anDanmuToggle', icon: '💬', label: '弹幕开关' },
      { id: 'anSnowBtn', icon: '🌨', label: '摇树落雪' },
      { id: 'railCine', icon: '🎬', label: '运镜模式' },
      { id: 'railLetter', icon: '✉', label: '雪橇来信' },
      { id: 'railAdvent', icon: '📅', label: '每日盲盒' },
      { id: 'anFortuneBtn', icon: '🔮', label: '运势签' },
      { id: 'anGachaBtn', icon: '🥚', label: '节日扭蛋' },
      { id: 'anCountBtn', icon: '⏳', label: '自定义倒计时' },
      { id: 'anLetterBtn', icon: '✉️', label: '愿望回信' }
    ]},
    { icon: '📸', label: '影像', bottom: 198, items: [
      { id: 'railUpload', icon: '📷', label: '上传照片' },
      { id: 'railPhoto', icon: '🤳', label: '合影' },
      { id: 'railPair', icon: '👫', label: '双人合影' },
      { id: 'railShare', icon: '🔗', label: '分享卡片' },
      { id: 'railFeedback', icon: '📹', label: '反馈录屏' },
      { id: 'railWallpaper', icon: '🖼', label: '纯净壁纸' },
      { id: 'railPhotos', icon: '🌠', label: '我的照片流星' },
      { id: 'anArBtn', icon: '📱', label: 'AR 实景树' }
    ]},
    { icon: '🌟', label: '我的', bottom: 256, items: [
      { id: 'railMoments', icon: '🌟', label: '树下时刻' },
      { id: 'railGoals', icon: '🎯', label: '愿望清单' },
      { id: 'railReport', icon: '📊', label: '年度报告' },
      { id: 'anFootBtn', icon: '👣', label: '我的足迹' },
      { id: 'anCardsBtn', icon: '📖', label: '故事卡' },
      { id: 'anPoemBtn', icon: '📜', label: '树下小诗' },
      { id: 'anCloudBtn', icon: '☁️', label: '祝福词云' }
    ]},
    { icon: '🎵', label: '声音', bottom: 314, items: [
      { id: 'anBgmBtn', icon: '🎵', label: '背景音乐' },
      { id: '__soundOn', icon: '🔊', label: '音效开关', custom: 1 },
      { id: '__sfxTheme', icon: '🔔', label: '音效主题', custom: 1 },
      { id: '__sfxVol', icon: '🔉', label: '音效音量', custom: 1 }
    ]},
    { icon: '⚙️', label: '设置', bottom: 372, items: [
      { id: 'railHead', icon: '◎', label: '头瞄' },
      { id: 'anGesture', icon: '✋', label: '手势控制' },
      { id: 'railGyro', icon: '🧭', label: '陀螺仪' },
      { id: 'railReset', icon: '⟳', label: '重置视角' },
      { id: 'railFull', icon: '⤢', label: '全屏' },
      { id: '__lang', icon: '🌐', label: '语言', custom: 1 },
      { id: 'anRailMore', icon: '⚙', label: '更多' }
    ]}
  ];

  /* ---------- 轻量 i18n（中英） ---------- */
  var AN_EN = {
    cat: { '互动': 'Interact', '装扮': 'Dress up', '玩法': 'Games', '影像': 'Capture', '我的': 'Mine', '声音': 'Sound', '设置': 'Settings' },
    item: {
      railWrite: 'Write a wish', railWall: 'Wish wall', railDrift: 'Wish drift', railMeteor: 'Starlight wish',
      anBumpBtn: 'Bump hands', anLyricBtn: 'Lyric chain', anStarBtn: 'Starry wish wall', anGatherBtn: 'Gather under tree',
      railPalette: 'Tree colours', railDecor: 'DIY ornaments', anThemeBtn: 'Theme colours', anDressBtn: 'Dress my tree',
      anDrawBtn: 'Draw a tree', anPostcardBtn: 'Postcard', anVoiceBtn: 'Voice card',
      anFwBtn: 'Fireworks', anDanmuToggle: 'Danmaku', anSnowBtn: 'Shake for snow', railCine: 'Orbit mode',
      railLetter: 'Sleigh letter', railAdvent: 'Daily blind box', anFortuneBtn: 'Fortune draw', anGachaBtn: 'Gacha egg',
      anCountBtn: 'Custom countdown', anLetterBtn: 'Wish reply',
      railUpload: 'Upload photo', railPhoto: 'Photo with tree', railPair: 'Pair photo', railShare: 'Share card',
      railFeedback: 'Feedback video', railWallpaper: 'Wallpaper', railPhotos: 'My photo meteors', anArBtn: 'AR tree',
      railMoments: 'Tree moments', railGoals: 'Wish list', railReport: 'Yearly report', anFootBtn: 'My footprints',
      anCardsBtn: 'Story cards', anPoemBtn: 'Tree poems', anCloudBtn: 'Wish word cloud',
      anBgmBtn: 'Background music', __soundOn: 'Sound on/off', __sfxTheme: 'Bell theme', __sfxVol: 'Sound volume',
      railHead: 'Head tracking', anGesture: 'Gesture control', railGyro: 'Gyroscope', railReset: 'Reset view',
      railFull: 'Fullscreen', __lang: 'Language', anRailMore: 'More'
    }
  };
  var anLang = 'zh';
  try {
    anLang = localStorage.getItem('an_lang_v1') || 'zh';
    if (/[?&]lang=en\b/.test(location.search)) anLang = 'en';
    if (/[?&]lang=zh\b/.test(location.search)) anLang = 'zh';
  } catch (e) { anLang = 'zh'; }
  function tCat(label) { return anLang === 'en' ? (AN_EN.cat[label] || label) : label; }
  function tItem(it) { return anLang === 'en' ? (AN_EN.item[it.id] || it.label) : it.label; }
  window.__anLang = {
    get: function () { return anLang; },
    toggle: function () {
      anLang = anLang === 'en' ? 'zh' : 'en';
      try { localStorage.setItem('an_lang_v1', anLang); } catch (e) { }
      return anLang;
    }
  };

  // 隐藏被归集的底部 rail 与旧浮动按钮
  var railNav = document.querySelector('nav.rail');
  if (railNav) railNav.style.display = 'none';
  CATS.forEach(function (c) {
    c.items.forEach(function (it) {
      if (it.custom) return;
      var old = document.getElementById(it.id);
      if (old) old.style.display = 'none';
    });
  });

  var openCat = -1;
  function closeAll() {
    document.querySelectorAll('.catMenu').forEach(function (m) { m.classList.remove('show'); });
    document.querySelectorAll('.catBtn').forEach(function (b) { b.classList.remove('on'); });
    openCat = -1;
  }

  CATS.forEach(function (c, ci) {
    var btn = document.createElement('button');
    btn.className = 'catBtn'; btn.title = tCat(c.label);
    btn.innerHTML = '<span class="ci">' + c.icon + '</span><span class="catName">' + tCat(c.label) + '</span>';
    btn.style.bottom = c.bottom + 'px';
    document.body.appendChild(btn);

    var menu = document.createElement('div');
    menu.className = 'catMenu';
    menu.style.bottom = c.bottom + 'px';
    c.items.forEach(function (it) {
      var item = document.createElement('button');
      item.className = 'catItem';
      item.innerHTML = '<span class="ci">' + it.icon + '</span><span>' + tItem(it) + '</span>';
      item.addEventListener('click', function () {
        if (it.custom) {
          if (it.id === '__lang') {
            if (window.__anLang) { var nl = window.__anLang.toggle(); toast(nl === 'en' ? 'Language: English' : '语言：中文'); setTimeout(function () { location.reload(); }, 350); }
            return;
          }
          if (it.id === '__soundOn') { if (window.__anToggleSound) window.__anToggleSound(); return; }
          if (it.id === '__sfxVol') {
            if (window.__anVol) { var v = window.__anVol.next(); toast('音效音量：' + window.__anVol.names[v]); }
            return;
          }
          if (window.__anSfxTheme) {
            var m = window.__anSfxTheme.next();
            toast('音效主题：' + window.__anSfxTheme.names[m]);
          }
          return;
        }
        var old = document.getElementById(it.id);
        if (old) old.click();
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (openCat === ci) { closeAll(); return; }
      closeAll();
      menu.classList.add('show');
      btn.classList.add('on');
      openCat = ci;
    });
  });

  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest || !e.target.closest('.catBtn,.catMenu')) closeAll();
  });
})();

}

__auroraInit();

/* ==================== 第九批：零点倒数 / 手写 / 声音 / 预填 / 找到我 / 在树下 ==================== */
(function anFeat9() {
  if (window.__anFeat9) return;
  window.__anFeat9 = 1;
  var d = document;

  function toast2(msg) {
    var t = d.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(window.__f9tt);
    window.__f9tt = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }

  var css = d.createElement('style');
  css.textContent = [
    '.wallSign{display:block;max-width:76%;height:auto;margin:4px 0 6px;opacity:.95;filter:drop-shadow(0 0 10px rgba(255,210,150,.35));}',
    '#anSignPad{position:fixed;inset:0;z-index:72;display:flex;align-items:center;justify-content:center;background:rgba(3,7,13,.8);}',
    '#anSignPad[hidden]{display:none;}',
    '.spCard{width:min(92vw,560px);background:linear-gradient(180deg,#0d1a2b,#0a1220);border:1px solid rgba(255,214,150,.28);border-radius:18px;padding:16px 16px 12px;box-shadow:0 30px 80px rgba(0,0,0,.6);position:relative;}',
    '.spKick{margin:0 0 10px;font:600 13px/1.4 "PingFang SC",sans-serif;letter-spacing:.16em;color:#ffd9a8;text-align:center;}',
    '.spBox{position:relative;height:188px;border-radius:12px;background:radial-gradient(120% 90% at 50% 0%,rgba(255,220,170,.08),rgba(8,16,26,.9));border:1px dashed rgba(255,214,150,.22);overflow:hidden;touch-action:none;}',
    '.spBox canvas{position:absolute;inset:0;width:100%;height:100%;}',
    '.spPh{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;font:400 13px/1.4 "PingFang SC",sans-serif;color:rgba(200,220,240,.42);pointer-events:none;}',
    '.spActs{display:flex;gap:10px;margin-top:12px;}',
    '.spActs button{flex:1;padding:11px 0;border-radius:10px;border:1px solid rgba(255,214,150,.3);background:rgba(255,214,150,.08);color:#ffe6c2;font:600 14px/1 "PingFang SC",sans-serif;}',
    '.spActs #spOk{background:linear-gradient(180deg,#ffe0a8,#e6b268);color:#241505;border-color:transparent;}',
    '.spX{position:absolute;right:12px;top:8px;background:none;border:0;color:rgba(200,220,240,.6);font-size:18px;}',
    '#anSignRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
    '#anSignRow button{padding:8px 12px;border-radius:9px;border:1px solid rgba(255,214,150,.3);background:rgba(255,214,150,.08);color:#ffe6c2;font:600 13px/1 "PingFang SC",sans-serif;}',
    '#anSignRow img{height:42px;width:auto;max-width:56%;object-fit:contain;opacity:.95;}',
    '.f9Pill{position:fixed;left:50%;transform:translateX(-50%);z-index:24;padding:9px 16px;border-radius:999px;border:1px solid rgba(255,214,150,.34);background:rgba(10,18,30,.86);color:#ffe6c2;font:600 13px/1 "PingFang SC",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4);}',
    '#anZero{position:fixed;inset:0;z-index:64;pointer-events:none;display:none;overflow:hidden;}',
    '#anZero .zDim{position:absolute;inset:0;background:#02060c;opacity:0;transition:opacity .6s linear;}',
    '#anZero .zNum{position:absolute;left:0;right:0;top:24%;text-align:center;font:700 clamp(84px,22vw,180px)/1 Georgia,"Times New Roman",serif;color:#ffe9c4;text-shadow:0 0 44px rgba(255,196,120,.75),0 0 120px rgba(255,160,80,.4);transition:transform .3s ease,opacity .4s ease;opacity:0;}',
    '#anZero .zMsg{position:absolute;left:0;right:0;top:30%;text-align:center;font:600 clamp(30px,9vw,62px)/1.3 "PingFang SC","Songti SC",serif;color:#fff1d4;text-shadow:0 0 40px rgba(255,200,130,.85);opacity:0;transition:opacity 1s ease;}',
    '.zSpark{position:absolute;width:10px;height:10px;border-radius:50%;background:radial-gradient(circle,#fff8e2,#ffd27a 45%,rgba(255,180,90,0) 72%);pointer-events:none;}',
    '#anZero .zFw{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;}',
    '#anMine{position:fixed;z-index:22;pointer-events:none;display:none;left:0;top:0;}',
    '#anMine i{display:block;width:108px;height:108px;margin:-54px 0 0 -54px;border-radius:50%;border:1.5px dashed rgba(255,222,166,.85);box-shadow:0 0 26px rgba(255,196,120,.45),inset 0 0 22px rgba(255,196,120,.25);animation:f9spin 9s linear infinite;}',
    '#anMine b{position:absolute;left:50%;top:58px;transform:translateX(-50%);white-space:nowrap;padding:4px 10px;border-radius:999px;background:rgba(9,16,26,.84);color:#ffe6c2;font:600 12px/1.2 "PingFang SC",sans-serif;border:1px solid rgba(255,214,150,.3);}',
    '@keyframes f9spin{to{transform:rotate(360deg);}}',
    '#anLink{position:fixed;inset:0;width:100%;height:100%;z-index:5;pointer-events:none;opacity:0;transition:opacity 1.4s ease;}',
    '#anLink.show{opacity:1;}',
    '#anPresence{margin:0;font-size:11.5px;letter-spacing:.06em;line-height:1.6;color:#9fb7d4;opacity:.9;display:none;}'
  ].join('');
  d.head.appendChild(css);

  /* ---------- 把热度行收进一列，下面接“此刻在树下” ---------- */
  (function heatColumn() {
    var heat = d.getElementById('heatLine');
    if (!heat) return;
    var col = d.getElementById('anHeatCol');
    if (!col) {
      col = d.createElement('div');
      col.id = 'anHeatCol';
      col.style.cssText = 'position:fixed;left:22px;top:118px;z-index:7;display:flex;flex-direction:column;gap:3px;pointer-events:none;max-width:62vw;';
      d.body.appendChild(col);
    }
    heat.style.position = 'static';
    heat.style.left = '';
    heat.style.top = '';
    heat.style.maxWidth = '100%';
    col.appendChild(heat);
  })();

  /* ---------- 1. 零点倒数 ---------- */
  (function countdownZero() {
    var wrap = d.createElement('div');
    wrap.id = 'anZero';
    wrap.innerHTML = '<div class="zDim"></div><canvas class="zFw"></canvas><div class="zNum">10</div><div class="zMsg">圣诞快乐</div>';
    d.body.appendChild(wrap);
    var dim = wrap.querySelector('.zDim'),
      numEl = wrap.querySelector('.zNum'),
      msgEl = wrap.querySelector('.zMsg'),
      fwCanvas = wrap.querySelector('.zFw'),
      fwCtx = fwCanvas.getContext('2d');
    var targetTs = 0, fired = false, lastSec = -1, running = false;
    var fwRaf = 0, fwBursts = [], fwTimers = [];

    /* ---------- 零点放射菊花烟花（canvas 2D） ---------- */
    var FW_SPOTS = [[0.66, 0.20], [0.60, 0.42], [0.30, 0.16], [0.25, 0.35], [0.50, 0.16], [0.78, 0.34], [0.38, 0.40]];
    function fwPalette(i) {
      if (i % 3 === 0) return [[255, 210, 122]];
      if (i % 3 === 1) return [[220, 238, 255]];
      return [[255, 208, 224], [191, 230, 255], [224, 207, 255]];
    }
    function fwDims() {
      return [window.innerWidth || 1280, window.innerHeight || 960];
    }
    function fwSize() {
      var W = window.innerWidth || 1280, H = window.innerHeight || 960;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      fwCanvas.width = W * dpr; fwCanvas.height = H * dpr;
      fwCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function fwLaunch(idx) {
      var WH = fwDims(), W = WH[0], H = WH[1];
      var sp = FW_SPOTS[idx % FW_SPOTS.length];
      var pal = fwPalette(idx);
      var rays = [];
      var n = 20 + Math.floor(Math.random() * 8);
      var R = Math.min(W, H) * (0.14 + Math.random() * 0.07);
      for (var i = 0; i < n; i++) {
        var a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
        rays.push({ a: a, r: R * (0.72 + Math.random() * 0.28), col: pal[i % pal.length] });
      }
      fwBursts.push({ cx: W * sp[0], cy: H * sp[1], R: R, born: performance.now(), rays: rays });
    }
    function fwFrame(now) {
      var WH = fwDims(), W = WH[0], H = WH[1];
      fwCtx.clearRect(0, 0, W, H);
      for (var k = 0; k < fwBursts.length; k++) {
        var b = fwBursts[k];
        var age = (now - b.born) / 1000;
        if (age < 0 || age > 1.9) continue;
        var al = Math.max(0, 1 - age / 1.9);
        var kp = 1 - Math.pow(1 - Math.min(1, age / 1.5), 2);
        var core = b.R * 0.18;
        var rg = fwCtx.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, core);
        rg.addColorStop(0, 'rgba(255,255,255,' + al + ')');
        rg.addColorStop(1, 'rgba(255,220,160,0)');
        fwCtx.fillStyle = rg;
        fwCtx.beginPath(); fwCtx.arc(b.cx, b.cy, core, 0, 6.28); fwCtx.fill();
        for (var i = 0; i < b.rays.length; i++) {
          var r = b.rays[i], len = r.r * kp;
          var ex = b.cx + Math.cos(r.a) * len, ey = b.cy + Math.sin(r.a) * len;
          var segs = 3;
          for (var s = 1; s <= segs; s++) {
            var p0 = (s - 1) / segs, p1 = s / segs;
            var x0 = b.cx + Math.cos(r.a) * len * p0, y0 = b.cy + Math.sin(r.a) * len * p0;
            var x1 = b.cx + Math.cos(r.a) * len * p1, y1 = b.cy + Math.sin(r.a) * len * p1;
            var sa = al * (1 - p1 * 0.7);
            fwCtx.strokeStyle = 'rgba(' + r.col[0] + ',' + r.col[1] + ',' + r.col[2] + ',' + sa + ')';
            fwCtx.lineWidth = 2.2 * (1 - p1 * 0.4);
            fwCtx.beginPath(); fwCtx.moveTo(x0, y0); fwCtx.lineTo(x1, y1); fwCtx.stroke();
          }
          fwCtx.fillStyle = 'rgba(' + r.col[0] + ',' + r.col[1] + ',' + r.col[2] + ',' + (al * 0.9) + ')';
          fwCtx.beginPath(); fwCtx.arc(ex, ey, 2.2, 0, 6.28); fwCtx.fill();
        }
      }
      fwRaf = requestAnimationFrame(fwFrame);
    }
    function fwStart() {
      fwStop();
      fwSize();
      window.addEventListener('resize', fwSize);
      fwBursts = [];
      var idx = 0;
      fwLaunch(idx);
      for (var t = 0.5; t <= 5.0; t += 0.5) {
        fwTimers.push(setTimeout(function () { fwLaunch(++idx); }, t * 1000));
      }
      if (fwRaf) cancelAnimationFrame(fwRaf);
      fwRaf = requestAnimationFrame(fwFrame);
    }
    function fwStop() {
      fwTimers.forEach(function (t) { clearTimeout(t); }); fwTimers = [];
      if (fwRaf) cancelAnimationFrame(fwRaf); fwRaf = 0;
      window.removeEventListener('resize', fwSize);
      fwBursts = [];
      if (fwCtx) { var WH = fwDims(); fwCtx.clearRect(0, 0, WH[0], WH[1]); }
    }

    function nextTarget() {
      var n = new Date(), y = n.getFullYear(), now = n.getTime();
      var c = [
        new Date(y, 11, 25, 0, 0, 0).getTime(),
        new Date(y + 1, 0, 1, 0, 0, 0).getTime(),
        new Date(y + 1, 11, 25, 0, 0, 0).getTime()
      ];
      var best = 0;
      c.forEach(function (t) { if (t > now && (!best || t < best)) best = t; });
      return best || c[1];
    }
    function isNewYearTs(ts) {
      var d = new Date(ts);
      return d.getMonth() === 0 && d.getDate() === 1;
    }

    function fire() {
      fired = true;
      numEl.style.opacity = '0';
      msgEl.textContent = isNewYearTs(targetTs) ? '新年快乐' : '圣诞快乐';
      msgEl.style.opacity = '1';
      try { if (window.__anChime) window.__anChime([1046, 1318, 1568]); } catch (e) { }
      fwStart();
      setTimeout(function () { try { if (window.__anCycleWish) window.__anCycleWish(1); } catch (e) { } }, 1000);
      try { if (navigator.vibrate) navigator.vibrate([30, 60, 30, 60, 140]); } catch (e) { }
      setTimeout(function () { msgEl.style.opacity = '0'; fwStop(); }, 5400);
      setTimeout(function () { dim.style.opacity = '0'; wrap.style.display = 'none'; }, 6600);
    }

    function loop() {
      running = true;
      setTimeout(loop, 200);
      if (!targetTs) targetTs = nextTarget();
      var left = targetTs - Date.now();
      if (left > 10500) {
        if (wrap.style.display !== 'none') { wrap.style.display = 'none'; dim.style.opacity = '0'; numEl.style.opacity = '0'; }
        return;
      }
      if (left < -7000) { wrap.style.display = 'none'; targetTs = nextTarget(); fired = false; lastSec = -1; fwStop(); return; }
      wrap.style.display = 'block';
      if (fired) return;
      var k = Math.min(1, Math.max(0, (10500 - left) / 9000));
      dim.style.opacity = (k * 0.66).toFixed(2);
      var s = Math.max(1, Math.ceil(left / 1000));
      if (s !== lastSec) {
        lastSec = s;
        numEl.textContent = String(s);
        numEl.style.opacity = '1';
        numEl.style.transform = 'scale(' + (s <= 3 ? 1.18 : 1.05) + ')';
        setTimeout(function () { numEl.style.transform = 'scale(1)'; }, 230);
        try { if (window.__anChime) window.__anChime([s > 3 ? 880 : 1046]); } catch (e) { }
      }
      if (left <= 0) fire();
    }
    loop();
    window.__anZeroTest = function (sec) {
      targetTs = Date.now() + Math.max(1, Number(sec) || 10) * 1000;
      fired = false; lastSec = -1; wrap.style.display = 'block';
      if (!running) loop();
    };
    window.__anZeroStop = function () {
      targetTs = nextTarget(); fired = false; lastSec = -1; wrap.style.display = 'none';
      fwStop();
    };
    try {
      var zt = new URLSearchParams(location.search).get('ztest');
      if (zt) setTimeout(function () { window.__anZeroTest(zt); }, 900);
    } catch (e) { }
  })();

  /* ---------- 2. 手写签名 ---------- */
  (function signPad() {
    var sheet = d.getElementById('modalWrite');
    if (!sheet) return;
    var foot = sheet.querySelector('.sheetFoot');
    if (!foot) return;
    var row = d.createElement('div');
    row.className = 'field';
    row.id = 'anSignField';
    row.innerHTML = '<span>手写一句（可选，笔迹会和文字一起挂上树）</span>' +
      '<div id="anSignRow"><button type="button" id="anSignOpen">✍ 手写</button>' +
      '<img id="anSignPrev" alt="" hidden><button type="button" id="anSignClr" hidden>清除</button></div>';
    foot.parentNode.insertBefore(row, foot);

    var pad = d.createElement('div');
    pad.id = 'anSignPad';
    pad.hidden = true;
    pad.innerHTML = '<div class="spCard"><button type="button" class="spX" id="spX">✕</button>' +
      '<p class="spKick">在下面写一句，写完点“用这句”</p>' +
      '<div class="spBox"><canvas id="spCv"></canvas><span class="spPh" id="spPh">在这里写，横着写更好看</span></div>' +
      '<div class="spActs"><button type="button" id="spClear">重写</button><button type="button" id="spOk">用这句</button></div></div>';
    d.body.appendChild(pad);

    var cv = pad.querySelector('#spCv');
    var ph = pad.querySelector('#spPh');
    var ctx = cv.getContext('2d');
    var drawing = false, dirty = false, lastP = null;

    function fit() {
      var r = cv.parentNode.getBoundingClientRect();
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(320, Math.round(r.width * dpr));
      cv.height = Math.max(140, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, r.width, r.height);
      dirty = false;
      ph.hidden = false;
      ph.textContent = '在这里写，横着写更好看';
    }

    function pos(e) {
      var r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      drawing = true; dirty = true; ph.hidden = true;
      var p = pos(e);
      lastP = p;
      ctx.strokeStyle = '#ffe3b4';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(255,196,120,.85)';
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.1, p.y + 0.1);
      ctx.stroke();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      e.preventDefault();
      var p = pos(e);
      var lp = lastP || p;
      var mx = (lp.x + p.x) / 2, my = (lp.y + p.y) / 2;
      ctx.beginPath();
      ctx.moveTo(lp.x, lp.y);
      ctx.quadraticCurveTo(lp.x, lp.y, mx, my);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      lastP = p;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) {
      cv.addEventListener(k, function () { drawing = false; lastP = null; });
    });

    function exportPng() {
      if (!dirty) return '';
      var w = cv.width, h = cv.height;
      var data;
      try { data = ctx.getImageData(0, 0, w, h).data; } catch (e) { return ''; }
      var minX = w, minY = h, maxX = 0, maxY = 0, any = false;
      for (var y = 0; y < h; y += 2) {
        for (var x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 8) {
            any = true;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (!any || maxX <= minX || maxY <= minY) return '';
      var pd = 14;
      minX = Math.max(0, minX - pd); minY = Math.max(0, minY - pd);
      maxX = Math.min(w, maxX + pd); maxY = Math.min(h, maxY + pd);
      var cw = maxX - minX, chh = maxY - minY;
      var out = d.createElement('canvas');
      var sw = 560, sh = Math.round(chh * sw / cw);
      if (sh > 280) { sh = 280; sw = Math.round(cw * sh / chh); }
      out.width = sw; out.height = sh;
      var og = out.getContext('2d');
      og.drawImage(cv, minX, minY, cw, chh, 0, 0, sw, sh);
      var u = out.toDataURL('image/png');
      var guard = 0;
      while (u.length > 22000 && guard < 4) {
        guard++;
        out.width = Math.round(out.width * 0.75);
        out.height = Math.round(out.height * 0.75);
        og = out.getContext('2d');
        og.drawImage(cv, minX, minY, cw, chh, 0, 0, out.width, out.height);
        u = out.toDataURL('image/png');
      }
      return u;
    }

    var openBtn = d.getElementById('anSignOpen');
    var prev = d.getElementById('anSignPrev');
    var clr = d.getElementById('anSignClr');
    openBtn.addEventListener('click', function () {
      pad.hidden = false;
      setTimeout(fit, 30);
    });
    pad.querySelector('#spX').addEventListener('click', function () { pad.hidden = true; });
    pad.querySelector('#spClear').addEventListener('click', function () { fit(); });
    pad.querySelector('#spOk').addEventListener('click', function () {
      var u = exportPng();
      if (!u) { toast2('还没写呢，先在框里写一句'); return; }
      window.__anSignData = u;
      prev.src = u; prev.hidden = false; clr.hidden = false;
      pad.hidden = true;
      toast2('手写挂上去了');
    });
    clr.addEventListener('click', function () {
      window.__anSignData = '';
      prev.hidden = true; prev.removeAttribute('src');
      clr.hidden = true;
    });
  })();

  /* ---------- 3. 声音：被拦时给一个轻按钮 ---------- */
  (function soundUnlock() {
    var ua = navigator.userAgent || '';
    var wechat = /MicroMessenger/i.test(ua);
    var off = false;
    try { off = localStorage.getItem('an-music') === '0'; } catch (e) { }
    if (off) return;
    var shown = false, el = null;
    function show() {
      if (shown || el) return;
      shown = true;
      el = d.createElement('button');
      el.type = 'button';
      el.className = 'f9Pill';
      el.id = 'anSnd';
      el.style.bottom = '92px';
      el.textContent = '♪ 轻触开启声音';
      el.onclick = function () {
        try { var m = d.getElementById('anMusic'); if (m) m.click(); } catch (e) { }
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            if (!window.__anUnlockCtx) window.__anUnlockCtx = new AC();
            if (window.__anUnlockCtx.state === 'suspended') window.__anUnlockCtx.resume();
          }
        } catch (e) { }
        toast2('声音开了');
        setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); el = null; }, 400);
      };
      d.body.appendChild(el);
      // 只露 3 秒：2.4 秒开始淡出，3 秒彻底移除
      try { el.style.transition = 'opacity .5s ease'; } catch (e) { }
      setTimeout(function () { if (el) el.style.opacity = '0'; }, 2400);
      setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
        el = null;
        // 提示消失后，用户第一次触摸/敲键时安静地把声音打开一次
        var once = function () {
          d.removeEventListener('pointerdown', once, true);
          d.removeEventListener('keydown', once, true);
          var m = d.getElementById('anMusic');
          if (!m || m.textContent.indexOf('关') < 0) return;
          try { m.click(); } catch (e) { }
        };
        d.addEventListener('pointerdown', once, true);
        d.addEventListener('keydown', once, true);
      }, 3000);
    }
    setTimeout(function () {
      if (wechat) { show(); return; }
      var act = navigator.userActivation;
      if (act && act.hasBeenActive === false) show();
    }, 3200);
    window.__anSoundPill = show;
  })();

  /* ---------- 4. 分享链接预填一句话 ---------- */
  (function prefillWish() {
    var q = '';
    try { q = new URLSearchParams(location.search).get('w') || ''; } catch (e) { }
    if (!q) return;
    q = String(q).slice(0, 60);
    setTimeout(function () {
      var b = d.createElement('button');
      b.type = 'button';
      b.className = 'f9Pill';
      b.id = 'anPre';
      b.style.bottom = '148px';
      b.textContent = '有人替你写好了 · 点开看看';
      b.onclick = function () {
        var ta = d.getElementById('inText');
        if (ta) {
          ta.value = q;
          try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { }
          var cc = d.getElementById('charCount');
          if (cc) cc.textContent = String(q.length);
        }
        var wb = d.getElementById('btnWrite');
        if (wb) wb.click();
        if (b.parentNode) b.parentNode.removeChild(b);
      };
      d.body.appendChild(b);
    }, 1600);
  })();

  /* ---------- 5. 找到我 ---------- */
  (function findMine() {
    var host = null, raf = 0, until = 0;
    function layer() {
      if (host) return host;
      host = d.createElement('div');
      host.id = 'anMine';
      host.innerHTML = '<i></i><b>你的照片</b>';
      d.body.appendChild(host);
      return host;
    }
    function tick() {
      raf = requestAnimationFrame(tick);
      var r = window.__anFindMine && window.__anFindMine();
      if (!r || !r.n || Date.now() > until) {
        if (host) host.style.display = 'none';
        cancelAnimationFrame(raf); raf = 0;
        return;
      }
      host.style.left = r.x.toFixed(1) + 'px';
      host.style.top = r.y.toFixed(1) + 'px';
      host.style.opacity = (r.z > 1 ? 0.25 : 1);
    }
    window.__anShowMine = function (ms) {
      var r = window.__anFindMine && window.__anFindMine();
      if (!r || !r.n) return false;
      var h = layer();
      h.style.display = 'block';
      h.querySelector('b').textContent = r.n > 1 ? ('你挂的 ' + r.n + ' 张里的一张') : '你挂的那张照片';
      until = Date.now() + (ms || 8000);
      if (!raf) tick();
      return true;
    };
    var pmWrap = d.getElementById('pmWrap');
    if (!pmWrap) return;
    var foot = pmWrap.querySelector('.fbBtns');
    if (!foot) return;
    var b = d.createElement('button');
    b.type = 'button';
    b.id = 'pmFind';
    b.textContent = '找到我的照片';
    b.style.cssText = 'padding:10px 14px;border-radius:10px;border:1px solid rgba(255,214,150,.32);background:rgba(255,214,150,.1);color:#ffe6c2;font:600 13px/1 "PingFang SC",sans-serif;';
    b.onclick = function () {
      pmWrap.hidden = true;
      if (!window.__anShowMine || !window.__anShowMine(8000)) toast2('先把照片“挂树上”，我才能指给你看');
      else toast2('看，你的照片在闪');
    };
    foot.insertBefore(b, foot.firstChild);
  })();

  /* ---------- 6. 此刻在树下 ---------- */
  (function presence() {
    var KEY = 'an_pid';
    var pid = '';
    try { pid = localStorage.getItem(KEY) || ''; } catch (e) { }
    if (!pid) {
      pid = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      try { localStorage.setItem(KEY, pid); } catch (e) { }
    }
    var col = d.getElementById('anHeatCol');
    var line = null;
    if (col) {
      line = d.createElement('p');
      line.id = 'anPresence';
      col.appendChild(line);
    }
    var svg = null, path = null, dotA = null, dotB = null, peerId = '';

    function makeLink() {
      if (svg) return;
      svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'anLink';
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.innerHTML = '<defs><linearGradient id="anLg" x1="0" y1="0" x2="1" y2="0">' +
        '<stop offset="0" stop-color="rgba(255,214,150,0)"/><stop offset=".5" stop-color="rgba(255,226,176,.9)"/>' +
        '<stop offset="1" stop-color="rgba(150,215,255,0)"/></linearGradient></defs>' +
        '<path id="anLb" fill="none" stroke="url(#anLg)" stroke-width="1.9" stroke-linecap="round" opacity=".22"/>' +
        '<path id="anLp" fill="none" stroke="url(#anLg)" stroke-width="0.42" stroke-linecap="round" stroke-dasharray="1.4 2.4"/>' +
        '<circle id="anD1" r="0.72" fill="#ffe3b4"/><circle id="anD2" r="0.72" fill="#bfe6ff"/>';
      d.body.appendChild(svg);
      path = svg.querySelector('#anLp');
      dotA = svg.querySelector('#anD1');
      dotB = svg.querySelector('#anD2');
      try {
        dotA.style.filter = 'drop-shadow(0 0 6px rgba(255,200,140,.9))';
        dotB.style.filter = 'drop-shadow(0 0 6px rgba(170,220,255,.9))';
      } catch (e) { }
      var off = 0;
      setInterval(function () {
        if (!svg.classList.contains('show')) return;
        off -= 0.07;
        path.setAttribute('stroke-dashoffset', off.toFixed(2));
      }, 70);
    }

    function pt(id, right) {
      var h = 2166136261;
      for (var i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      var a = (h % 1000) / 1000, b = ((h >> 10) % 1000) / 1000;
      var x = right ? (68 + a * 18) : (14 + a * 18);
      var y = 20 + b * 11;
      return { x: x, y: y };
    }

    function draw() {
      if (!path) return;
      var A = pt(pid, false), B = pt(peerId || 'peer', true);
      dotA.setAttribute('cx', A.x); dotA.setAttribute('cy', A.y);
      dotB.setAttribute('cx', B.x); dotB.setAttribute('cy', B.y);
      var mx = (A.x + B.x) / 2, my = Math.min(A.y, B.y) - 8;
      var dd = 'M' + A.x + ' ' + A.y + ' Q' + mx + ' ' + my + ' ' + B.x + ' ' + B.y;
      path.setAttribute('d', dd);
      var lb = svg.querySelector('#anLb');
      if (lb) lb.setAttribute('d', dd);
    }

    function prof() {
      var name = '', av = '';
      try { name = localStorage.getItem('an_nick') || ''; av = localStorage.getItem('an_av') || ''; } catch (e) { }
      return { name: name.slice(0, 20), av: av.slice(0, 40) };
    }
    function devOf() {
      var u = navigator.userAgent || '';
      if (/iPhone|iPad|iPod/i.test(u)) return 'iOS';
      if (/Android/i.test(u)) return 'Android';
      if (/Macintosh/i.test(u)) return 'Mac';
      if (/Windows/i.test(u)) return 'Windows';
      return '其他';
    }
    function beat() {
      var p = prof();
      var url = '/api/presence?id=' + encodeURIComponent(pid) + '&name=' + encodeURIComponent(p.name) + '&av=' + encodeURIComponent(p.av) + '&dev=' + encodeURIComponent(devOf());
      fetch(url, { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) return;
          var n = Number(j.n) || 1;
          if (line) {
            line.style.display = 'block';
            line.textContent = n > 1 ? ('此刻 ' + n + ' 人在树下') : '此刻只有你一个人在这棵树下';
          }
          if (n > 1) {
            var ps = (j.peers || []).filter(function (x) { return x && x !== pid; });
            peerId = ps[0] || 'peer';
            makeLink(); draw();
            svg.classList.add('show');
          } else if (svg) {
            svg.classList.remove('show');
          }
        })
        .catch(function () { });
    }
    setTimeout(beat, 2600);
    setInterval(beat, 20000);
  })();



})();


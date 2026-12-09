/* 산리오 달고나 — 판정·그리기·입력·화면 흐름.
 * 판정은 논리 좌표(600×600)에서만 한다. 조작: PC는 마우스를 누른 채 움직이기, 모바일은 손가락을 대고 끌기.
 * 바늘은 포인터를 '따라오는' 방식이라(긁는 중엔 속도 제한) 순간이동하듯 선을 건너뛸 수 없다. */
(function () {
  'use strict';

  // ---------- 설정 ----------
  var W = 600, CX = 300, CY = 300, DISC_R = 262;
  var C = {
    ON: 9,              // 바늘끝↔선 거리가 이 안이면 '선 위'
    EXIT: 13,           // 이 밖으로 나가면 선 이탈 1회
    MARK_R: 10,         // 바늘끝 주변 이 반경의 선 조각이 긁힘 처리
    STEP: 3,            // 경로 점 간격
    SPEED_FREE: 6000,   // 안 긁을 때 바늘이 포인터를 따라가는 속도(u/s) — 사실상 바로 따라감
    SPEED_SCRATCH: 2400, // 긁는 동안 최고 속도(u/s). 지나간 길은 1.5u 간격으로 모두 판정하므로 선을 건너뛸 수는 없다
    CATCH: 6,           // 누른 뒤 바늘이 포인터에 이만큼 가까워져야 긁기 시작
    TOUCH_OFFSET: 64,   // 모바일: 바늘끝을 손가락보다 이만큼(CSS px) 위에 둔다(손가락에 가려지지 않게)
    READY: 0.93,        // 이 진행률이면 [뽑기] 가능
    AUTO: 0.995,        // 이만큼 긁으면 자동으로 뽑기
    FAIL: 100,
    SEED_RADIUS: 15,
    END_MS: 1700
  };

  var CHARS = [
    { id: 'kitty',       name: '헬로키티',   color: '#ef4b5c' },
    { id: 'my_melody',   name: '마이멜로디', color: '#f58fb0' },
    { id: 'kuromi',      name: '쿠로미',     color: '#7a5aa8' },
    { id: 'cinnamoroll', name: '시나모롤',   color: '#62b9ec' },
    { id: 'pompompurin', name: '폼폼푸린',   color: '#e9b23c' },
    { id: 'pochacco',    name: '포차코',     color: '#4a4a4a' },
    { id: 'keroppi',     name: '케로피',     color: '#8cc63f' },
    { id: 'badtz_maru',  name: '배드바츠마루', color: '#f2c230' },
    { id: 'hangyodon',   name: '한교동',     color: '#3fb8b0' }
  ];
  // 배틀 난이도: 제한 시간 = 도안 길이 ÷ k (초), dmg = 선 밖으로 나갔을 때 금 가는 속도 배율
  var LEVELS = {
    easy:   { name: '하', k: 40, dmg: 1.0 },
    normal: { name: '중', k: 58, dmg: 1.15 },
    hard:   { name: '상', k: 82, dmg: 1.35 }
  };
  function limitFor(id, level) { return Math.max(8, Math.round(SHAPES[id].length / LEVELS[level].k)); }
  var LINES = {
    start: ['천천히~ 선만 따라가!', '숨 참고… 살살!', '할 수 있어!'],
    crack: ['앗, 금 가고 있어!', '조심조심!!', '선 밖이야, 선 밖!'],
    ready: ['이제 뽑아도 돼!', '거의 다 왔어!'],
    won: ['뽑았다! 최고야!', '역시 너밖에 없어!'],
    lost: ['으앙… 깨졌어', '다음엔 꼭 뽑자!'],
    hurry: ['빨리빨리!', '시간이 없어!!', '땀 나… 서둘러!'],
    timeout: ['으아 시간 끝!', '아깝다… 조금만 더!']
  };
  var GRADES = [
    { min: 90, title: '달고나 장인', sub: '산리오 친구들이 모두 박수쳐요' },
    { min: 75, title: '깔끔하게 뽑았어요', sub: '친구들이 엄지척!' },
    { min: 50, title: '아슬아슬 성공', sub: '조금만 더 살살 해 볼까요?' },
    { min: 0,  title: '겨우 건졌어요', sub: '그래도 뽑았으니 성공!' }
  ];

  // ---------- 모양 ----------
  function resample(raw, step) {
    var m = raw.length, cum = [0], L = 0, i;
    for (i = 0; i < m; i++) { var a = raw[i], b = raw[(i + 1) % m]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
    var n = Math.max(12, Math.round(L / step)), out = [], e = 0;
    for (i = 0; i < n; i++) {
      var s = L * i / n;
      while (cum[e + 1] < s) e++;
      var a2 = raw[e], b2 = raw[(e + 1) % m], t = (s - cum[e]) / ((cum[e + 1] - cum[e]) || 1);
      out.push([a2[0] + (b2[0] - a2[0]) * t, a2[1] + (b2[1] - a2[1]) * t]);
    }
    return out;
  }
  function fit(pts) {                                      // bbox 중심 = 달고나 중심, 최대변 ≤ 370, 가장 먼 점 ≤ 222
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, i;
    for (i = 0; i < pts.length; i++) { x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]); y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]); }
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rmax = 1;
    for (i = 0; i < pts.length; i++) rmax = Math.max(rmax, Math.hypot(pts[i][0] - cx, pts[i][1] - cy));
    var k = Math.min(370 / Math.max(x1 - x0, y1 - y0), 222 / rmax);
    return pts.map(function (p) { return [CX + (p[0] - cx) * k, CY + (p[1] - cy) * k]; });
  }
  var SHAPES = {};
  CHARS.forEach(function (ch) {
    var pts = resample(fit(resample(window.SD_TRACED[ch.id], 0.8)), C.STEP);
    var top = 0; for (var i = 1; i < pts.length; i++) if (pts[i][1] < pts[top][1]) top = i;   // 맨 위 점이 시작점
    pts = pts.slice(top).concat(pts.slice(0, top));
    var n = pts.length, px = new Float32Array(n), py = new Float32Array(n), len = 0, area = 0;
    for (var j = 0; j < n; j++) {
      var q = pts[(j + 1) % n]; px[j] = pts[j][0]; py[j] = pts[j][1];
      len += Math.hypot(q[0] - pts[j][0], q[1] - pts[j][1]); area += pts[j][0] * q[1] - q[0] * pts[j][1];
    }
    SHAPES[ch.id] = { id: ch.id, n: n, px: px, py: py, length: len, ref: Math.round(len / 38), complexity: len * len / Math.abs(area / 2) };
  });
  CHARS.slice().sort(function (a, b) { return SHAPES[a.id].complexity - SHAPES[b.id].complexity; })
    .forEach(function (ch, i, arr) { ch.stars = i < 2 ? 1 : (i < arr.length - 2 ? 2 : 3); });
  function charById(id) { for (var i = 0; i < CHARS.length; i++) if (CHARS[i].id === id) return CHARS[i]; return CHARS[0]; }

  // ---------- 판정 엔진 ----------
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function nearest(g, x, y) {
    var best = 1e18, k = 0;
    for (var i = 0; i < g.n; i++) { var dx = g.px[i] - x, dy = g.py[i] - y, d = dx * dx + dy * dy; if (d < best) { best = d; k = i; } }
    return { d: Math.sqrt(best), k: k };
  }
  function inside(g, x, y) {
    var c = false;
    for (var i = 0, j = g.n - 1; i < g.n; j = i++) {
      if ((g.py[i] > y) !== (g.py[j] > y) && x < (g.px[j] - g.px[i]) * (y - g.py[i]) / (g.py[j] - g.py[i]) + g.px[i]) c = !c;
    }
    return c;
  }
  function create(id) {
    var sh = SHAPES[id], seed = (Math.random() * 1e9) | 0;
    return {
      shape: sh, id: id, n: sh.n, px: sh.px, py: sh.py,
      marked: new Uint8Array(sh.n), markedCount: 0, trail: [], seeds: [],
      tip: { x: sh.px[0], y: sh.py[0] - 40 }, target: { x: sh.px[0], y: sh.py[0] - 40 },
      down: false, armed: false, scratching: false, started: false, time: 0,
      onLen: 0, offLen: 0, exits: 0, everOn: false, offFlag: false,
      damage: 0, failAt: null, ver: 0, battle: false, limit: 0, timeLeft: 0, timeout: false, dmgMul: 1, phase: 'play', result: null, rand: mulberry(seed), lastCrackT: 0, crackPulse: 0
    };
  }
  function mark(g, k) {
    var r2 = C.MARK_R * C.MARK_R, n = g.n, i, c;
    function hit(idx) {
      var dx = g.px[idx] - g.tip.x, dy = g.py[idx] - g.tip.y;
      if (dx * dx + dy * dy > r2) return false;
      if (!g.marked[idx]) { g.marked[idx] = 1; g.markedCount++; g.ver++; }
      return true;
    }
    hit(k);
    for (i = 1; i < n; i++) { c = (k + i) % n; if (!hit(c)) break; }
    for (i = 1; i < n; i++) { c = (k - i + n) % n; if (!hit(c)) break; }
  }
  function dmgRate(d, ins) {
    if (d <= C.ON) return 0;
    var f = d <= 26 ? 0.12 + (d - C.ON) / (26 - C.ON) * 0.9 : 1 + Math.min(0.6, (d - 26) / 60);
    return (ins ? f * 1.25 : f) * 0.7;                     // 도형 안쪽을 긁으면 더 위험 · 마우스·터치용으로 조금 너그럽게
  }
  function addCrack(g, s, f) {
    var x = g.tip.x, y = g.tip.y, best = null, bd = C.SEED_RADIUS * C.SEED_RADIUS, i, mult = 1;
    for (i = 0; i < g.seeds.length; i++) { var sd = g.seeds[i], d2 = (sd.x - x) * (sd.x - x) + (sd.y - y) * (sd.y - y); if (d2 < bd) { bd = d2; best = sd; } }
    if (!best) {
      best = { x: x, y: y, e: 0, br: [] };
      var nb = 3 + Math.floor(g.rand() * 2), a0 = g.rand() * 6.283;
      for (i = 0; i < nb; i++) {
        var jit = []; for (var j = 0; j < 7; j++) jit.push((g.rand() - 0.5) * 2);
        best.br.push({ a: a0 + i * (6.283 / nb) + (g.rand() - 0.5) * 0.8, jit: jit, k: 0.7 + g.rand() * 0.6 });
      }
      if (g.seeds.length >= 40) g.seeds.shift();
      g.seeds.push(best);
    } else if (best.e > 6) mult = 1.35;
    var add = s * f * mult * (g.dmgMul || 1);
    best.e += add; g.damage += add; g.crackPulse = 1; g.ver++;
    if (g.damage >= C.FAIL) { g.damage = C.FAIL; g.phase = 'lost'; g.failAt = { x: x, y: y }; }
  }
  function scratchAt(g, s, px, py) {
    var r = nearest(g, g.tip.x, g.tip.y);
    if (r.d <= C.ON) { g.onLen += s; g.everOn = true; g.offFlag = false; mark(g, r.k); }
    else {
      g.offLen += s;
      if (r.d > C.EXIT && !g.offFlag) { if (g.everOn) g.exits++; g.offFlag = true; }
      var last = g.trail[g.trail.length - 1];              // 이어지는 긁힘은 한 줄로 이어 붙인다(그릴 양을 줄임)
      if (last && last[last.length - 2] === px && last[last.length - 1] === py) { if (last.length < 4000) last.push(g.tip.x, g.tip.y); }
      else if (g.trail.length < 300) g.trail.push([px, py, g.tip.x, g.tip.y]);
      g.ver++;
      addCrack(g, s, dmgRate(r.d, inside(g, g.tip.x, g.tip.y)));
    }
  }
  function step(g, dt) {
    if (g.phase !== 'play') return;
    var dx = g.target.x - g.tip.x, dy = g.target.y - g.tip.y, dist = Math.hypot(dx, dy);
    if (g.down && g.armed && !g.scratching && dist <= C.CATCH) { g.scratching = true; g.started = true; }   // 바늘이 포인터에 닿은 순간부터 긁기
    if (g.started) g.time += dt;
    g.crackPulse = Math.max(0, g.crackPulse - dt * 3);
    var max = (g.scratching ? C.SPEED_SCRATCH : C.SPEED_FREE) * dt;
    if (dist < 0.01) return;
    var move = Math.min(dist, max), steps = Math.max(1, Math.ceil(move / 1.5)), s = move / steps, ux = dx / dist, uy = dy / dist, lim = DISC_R - 10;
    for (var i = 0; i < steps && g.phase === 'play'; i++) {
      var ox = g.tip.x, oy = g.tip.y, nx = ox + ux * s, ny = oy + uy * s;
      var rx = nx - CX, ry = ny - CY, rd = Math.hypot(rx, ry);
      if (rd > lim) { nx = CX + rx / rd * lim; ny = CY + ry / rd * lim; }
      g.tip.x = nx; g.tip.y = ny;
      if (g.scratching) scratchAt(g, Math.hypot(nx - ox, ny - oy), ox, oy);
    }
    if (g.down && g.armed && !g.scratching && Math.hypot(g.target.x - g.tip.x, g.target.y - g.tip.y) <= C.CATCH) { g.scratching = true; g.started = true; }   // 따라잡은 뒤 다음 움직임부터 긁기
  }
  function progress(g) { return g.markedCount / g.n; }
  function ready(g) { return g.phase === 'play' && progress(g) >= C.READY; }
  function finish(g, won) {
    var prog = progress(g), tot = g.onLen + g.offLen, acc = tot > 0 ? g.onLen / tot : 0;
    var ref = g.shape.ref, t = g.time, timeF = t <= ref ? 1 : Math.max(0, 1 - (t - ref) / (ref * 1.5));
    var covF = Math.max(0, Math.min(1, (prog - 0.9) / 0.1));
    var raw = g.battle                                      // 배틀은 남은 시간이 많을수록 점수가 높다
      ? 100 * (0.35 * acc + 0.2 * (1 - g.damage / C.FAIL) + 0.3 * Math.max(0, g.timeLeft / g.limit) * 1.6 + 0.15 * covF) - Math.min(10, g.exits)
      : 100 * (0.45 * acc + 0.2 * (1 - g.damage / C.FAIL) + 0.15 * timeF + 0.2 * covF) - Math.min(10, g.exits);
    var score = won ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
    var gr = GRADES[GRADES.length - 1]; for (var i = 0; i < GRADES.length; i++) if (score >= GRADES[i].min) { gr = GRADES[i]; break; }
    g.result = { won: won, score: score, title: won ? gr.title : (g.timeout ? '시간 초과!' : '와장창…'), sub: won ? gr.sub : (g.timeout ? '조금만 더 빨랐다면…' : '설탕 가루가 됐어요'), left: Math.max(0, Math.round(g.timeLeft * 10) / 10), accuracy: Math.round(acc * 100), damage: Math.round(g.damage), time: Math.round(t), exits: g.exits };
  }

  // ---------- 그리기 ----------
  function pathShape(ctx, sh, keep) { if (!keep) ctx.beginPath(); ctx.moveTo(sh.px[0], sh.py[0]); for (var i = 1; i < sh.n; i++) ctx.lineTo(sh.px[i], sh.py[i]); ctx.closePath(); }
  var texCache = {};
  function candyTexture(px) {                               // 달고나 원판(무늬 포함)을 px 크기로 한 번만 그려 둔다
    if (texCache[px]) return texCache[px];
    var cv = document.createElement('canvas'); cv.width = cv.height = px;
    var ctx = cv.getContext('2d'), k = px / W, rnd = mulberry(7);
    ctx.scale(k, k);
    var g = ctx.createRadialGradient(CX - 40, CY - 50, 30, CX, CY, DISC_R);
    g.addColorStop(0, '#f2bd5c'); g.addColorStop(0.6, '#e2a043'); g.addColorStop(0.92, '#c9822f'); g.addColorStop(1, '#a8661f');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, DISC_R, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, DISC_R - 2, 0, Math.PI * 2); ctx.clip();
    for (var i = 0; i < 900; i++) {                         // 설탕 기포·얼룩
      var a = rnd() * 6.283, r = Math.sqrt(rnd()) * DISC_R, x = CX + Math.cos(a) * r, y = CY + Math.sin(a) * r, s = 0.6 + rnd() * 2.6;
      ctx.fillStyle = rnd() < 0.55 ? 'rgba(120,62,12,' + (0.08 + rnd() * 0.18) + ')' : 'rgba(255,226,160,' + (0.12 + rnd() * 0.25) + ')';
      ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(150,84,24,.55)'; ctx.beginPath(); ctx.arc(CX, CY, DISC_R - 3, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,230,170,.45)'; ctx.beginPath(); ctx.arc(CX - 2, CY - 2, DISC_R - 14, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke();
    texCache[px] = cv; return cv;
  }
  function drawEngrave(ctx, sh) {                           // 눌러 찍은 도안 홈
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.translate(1.2, 1.6); pathShape(ctx, sh); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,224,160,.55)'; ctx.stroke();
    ctx.translate(-1.2, -1.6); pathShape(ctx, sh); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(122,62,14,.62)'; ctx.stroke();
    ctx.restore();
  }
  function drawScratched(ctx, g) {
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    for (var i = 0; i < g.n; i++) { var j = (i + 1) % g.n; if (g.marked[i] && g.marked[j]) { ctx.moveTo(g.px[i], g.py[i]); ctx.lineTo(g.px[j], g.py[j]); } }
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(92,44,8,.55)'; ctx.stroke();      // 파인 홈(어두운 그림자)
    ctx.lineWidth = 4.5; ctx.strokeStyle = '#fbe3ad'; ctx.stroke();             // 설탕 가루
    ctx.restore();
  }
  function drawTrail(ctx, g) {
    if (!g.trail.length) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    for (var i = 0; i < g.trail.length; i++) { var t = g.trail[i]; ctx.moveTo(t[0], t[1]); for (var j = 2; j < t.length; j += 2) ctx.lineTo(t[j], t[j + 1]); }
    ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(110,52,10,.4)'; ctx.stroke();
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,232,182,.85)'; ctx.stroke();
    ctx.restore();
  }
  function drawCracks(ctx, g, extra) {
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var i = 0; i < g.seeds.length; i++) {
      var sd = g.seeds[i], L = Math.min(90, 4 + sd.e * 2.4) * (extra || 1);
      if (L < 3) continue;
      for (var b = 0; b < sd.br.length; b++) {
        var br = sd.br[b], len = L * br.k, x = sd.x, y = sd.y, seg = br.jit.length;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (var s = 0; s < seg; s++) { var a = br.a + br.jit[s] * 0.5; x += Math.cos(a) * len / seg; y += Math.sin(a) * len / seg; ctx.lineTo(x, y); }
        ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(255,230,180,.5)'; ctx.stroke();
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(70,30,4,.85)'; ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawNeedle(ctx, x, y, pressing, color) {
    var ang = -Math.PI / 4, len = 190, ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
    var hx = x + ux * len, hy = y + uy * len, lift = pressing ? 3 : 12;
    ctx.save();
    ctx.fillStyle = 'rgba(60,20,10,.22)';                   // 그림자: 누르면 바늘에 붙고, 떼면 멀어진다
    ctx.beginPath(); ctx.moveTo(x + lift * 0.3, y + lift * 0.5); ctx.lineTo(hx + nx * 3 + lift, hy + ny * 3 + lift * 1.4); ctx.lineTo(hx - nx * 3 + lift, hy - ny * 3 + lift * 1.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 9 * ux + lift, hy + 9 * uy + lift * 1.4, 11, 0, Math.PI * 2); ctx.fill();
    var gr = ctx.createLinearGradient(x + nx * 3, y + ny * 3, x - nx * 3, y - ny * 3);
    gr.addColorStop(0, '#f8f9fb'); gr.addColorStop(0.5, '#9ea5ad'); gr.addColorStop(1, '#5d646b');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hx + nx * 3, hy + ny * 3); ctx.lineTo(hx - nx * 3, hy - ny * 3); ctx.closePath(); ctx.fill();
    var bx = hx + 9 * ux, by = hy + 9 * uy, bg = ctx.createRadialGradient(bx - 4, by - 4, 1, bx, by, 12);   // 캐릭터 색 구슬 머리
    bg.addColorStop(0, '#fff'); bg.addColorStop(0.35, color); bg.addColorStop(1, shade(color, -0.35));
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function m(v) { return Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))); }
    return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')';
  }
  function setupCanvas(cv) {                                // 캔버스 픽셀 크기를 화면 크기에 맞추고 논리 좌표 배율을 건다
    var r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.max(1, Math.round(r.width * dpr));
    if (cv.width !== px || cv.height !== px) { cv.width = px; cv.height = px; }
    var ctx = cv.getContext('2d'); ctx.setTransform(px / W, 0, 0, px / W, 0, 0);
    return { ctx: ctx, px: px };
  }
  var baseCache = {}, layer = { cv: null, key: '', g: null, ver: -1 };
  function baseFor(px, sh) {                                // 원판 + 도안 홈: 크기·모양별로 한 번만 그린다
    var key = px + '|' + sh.id;
    if (baseCache[key]) return baseCache[key];
    var cv = document.createElement('canvas'); cv.width = cv.height = px;
    var c = cv.getContext('2d'); c.scale(px / W, px / W);
    c.drawImage(candyTexture(px), 0, 0, W, W); drawEngrave(c, sh);
    baseCache[key] = cv; return cv;
  }
  function drawCandy(ctx, px, g, sh) {                      // 원판 + 도안 + (게임 중이면) 긁은 자국·균열 — 바뀐 게 있을 때만 다시 그린다
    if (!g) { ctx.drawImage(baseFor(px, sh), 0, 0, W, W); return; }
    var key = px + '|' + sh.id;
    if (!layer.cv || layer.key !== key || layer.g !== g || layer.ver !== g.ver) {
      if (!layer.cv || layer.cv.width !== px) { layer.cv = document.createElement('canvas'); layer.cv.width = layer.cv.height = px; }
      var c = layer.cv.getContext('2d'); c.setTransform(px / W, 0, 0, px / W, 0, 0); c.clearRect(0, 0, W, W);
      c.drawImage(baseFor(px, sh), 0, 0, W, W); drawTrail(c, g); drawScratched(c, g); drawCracks(c, g);
      layer.key = key; layer.g = g; layer.ver = g.ver;
    }
    ctx.drawImage(layer.cv, 0, 0, W, W);
  }
  function previewDisc(cv, id) { var s = setupCanvas(cv); s.ctx.clearRect(0, 0, W, W); drawCandy(s.ctx, s.px, null, SHAPES[id]); }

  // ---------- 끝 연출 ----------
  var end = null;
  function beginEnd(g, px) {
    var snap = document.createElement('canvas'); snap.width = snap.height = px;
    var sc = snap.getContext('2d'); sc.scale(px / W, px / W); drawCandy(sc, px, g, g.shape);
    var e = { t: 0, won: g.phase === 'won', snap: snap, crumbs: [] };
    if (!e.won) {                                           // 깨진 곳을 지나는 선으로 두 조각
      var f = g.failAt || { x: CX, y: CY }; e.fx = f.x; e.fy = f.y; e.ang = Math.atan2(f.y - CY, f.x - CX) + Math.PI / 2 + (g.rand() - 0.5) * 0.6;
      for (var i = 0; i < 26; i++) e.crumbs.push({ x: f.x, y: f.y, vx: (g.rand() - 0.5) * 260, vy: -60 - g.rand() * 200, r: 2 + g.rand() * 5 });
    }
    end = e;
  }
  function ease(t) { return 1 - Math.pow(1 - Math.min(1, t), 3); }
  function renderEnd(ctx, g, dt, pieceOnly) {
    var e = end; e.t += dt * 1000;
    if (pieceOnly) { ctx.save(); ctx.translate(0, 26); }
    var p = ease(e.t / 900);
    if (e.won) {
      if (!pieceOnly) {                                     // 남은 바깥 판(도안 자리는 비운다)
        ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, DISC_R + 2, 0, Math.PI * 2); pathShape(ctx, g.shape, true); ctx.clip('evenodd');
        ctx.drawImage(e.snap, 0, 0, W, W); ctx.fillStyle = 'rgba(70,30,0,' + (0.25 * p) + ')'; ctx.fillRect(0, 0, W, W); ctx.restore();
      }
      var lift = 26 * p, sc = 1 + 0.05 * p;
      ctx.save(); ctx.fillStyle = 'rgba(60,24,0,' + (0.35 * p) + ')'; ctx.translate(6 * p, 10 * p); pathShape(ctx, g.shape); ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(CX, CY - lift); ctx.scale(sc, sc); ctx.translate(-CX, -CY);
      pathShape(ctx, g.shape); ctx.clip(); ctx.drawImage(e.snap, 0, 0, W, W);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,240,200,.8)'; pathShape(ctx, g.shape); ctx.stroke(); ctx.restore();
      for (var i = 0; i < 8; i++) {                         // 반짝이
        var a = i / 8 * 6.283 + e.t / 700, r = 210 + 20 * Math.sin(e.t / 200 + i), s = 6 + 4 * Math.sin(e.t / 150 + i * 2);
        star(ctx, CX + Math.cos(a) * r, CY - lift + Math.sin(a) * r, s * p, '#fff6c8');
      }
    } else {
      var shake = e.t < 300 ? (1 - e.t / 300) * 6 : 0, sep = 18 * p, nx = Math.cos(e.ang + Math.PI / 2), ny = Math.sin(e.ang + Math.PI / 2);
      for (var side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.translate(nx * sep * side + (Math.random() - 0.5) * shake, ny * sep * side + (Math.random() - 0.5) * shake);
        ctx.translate(e.fx, e.fy); ctx.rotate(side * 0.05 * p); ctx.translate(-e.fx, -e.fy);
        ctx.beginPath();                                    // 반평면 클립
        var dx = Math.cos(e.ang), dy = Math.sin(e.ang), B = 2000;
        ctx.moveTo(e.fx - dx * B, e.fy - dy * B); ctx.lineTo(e.fx + dx * B, e.fy + dy * B);
        ctx.lineTo(e.fx + dx * B + nx * B * side, e.fy + dy * B + ny * B * side); ctx.lineTo(e.fx - dx * B + nx * B * side, e.fy - dy * B + ny * B * side); ctx.closePath(); ctx.clip();
        ctx.drawImage(e.snap, 0, 0, W, W); ctx.restore();
      }
      ctx.fillStyle = '#d99a43';
      e.crumbs.forEach(function (c) { c.vy += 600 * dt; c.x += c.vx * dt; c.y += c.vy * dt; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill(); });
    }
    if (pieceOnly) ctx.restore();
    return e.t >= C.END_MS;
  }
  function star(ctx, x, y, r, col) {
    if (r <= 0.5) return;
    ctx.save(); ctx.fillStyle = col; ctx.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, rr = i % 2 ? r * 0.3 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // ---------- 소리(작은 합성음) ----------
  var audio = { ctx: null, on: true, noise: null, gain: null };
  try { audio.on = localStorage.getItem('sd_sound') !== '0'; } catch (e) { /* 무시 */ }
  function audioInit() {
    if (audio.ctx || !audio.on) return;
    try {
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var ac = new A(), len = ac.sampleRate, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.8;
      var gn = ac.createGain(); gn.gain.value = 0;
      src.connect(bp); bp.connect(gn); gn.connect(ac.destination); src.start();
      audio.ctx = ac; audio.gain = gn; audio.bp = bp;
    } catch (e) { audio.ctx = null; }
  }
  function scratchSound(level, off) {
    if (!audio.ctx) return;
    var t = audio.ctx.currentTime;
    audio.gain.gain.setTargetAtTime(audio.on ? level : 0, t, 0.03);
    audio.bp.frequency.setTargetAtTime(off ? 1300 : 2600, t, 0.05);
  }
  function blip(freqs, dur, type) {
    if (!audio.ctx || !audio.on) return;
    var ac = audio.ctx, t = ac.currentTime;
    freqs.forEach(function (f, i) {
      var o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * dur); g.gain.exponentialRampToValueAtTime(0.18, t + i * dur + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * dur + dur * 1.6);
      o.connect(g); g.connect(ac.destination); o.start(t + i * dur); o.stop(t + i * dur + dur * 1.8);
    });
  }
  function crunch() {
    if (!audio.ctx || !audio.on) return;
    var ac = audio.ctx, len = ac.sampleRate * 0.5, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * (Math.random() < 0.08 ? 1 : 0.35);
    var s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.5; s.buffer = buf; s.connect(g); g.connect(ac.destination); s.start();
  }

  // ---------- 화면 흐름 ----------
  var $ = function (id) { return document.getElementById(id); };
  var app = { mode: 'practice', level: 'normal', count: 0, char: 'kitty', g: null, screen: 'select', raf: 0, last: 0, isTouch: false, bubbleT: 0, lastLine: '', lastDamageStep: 0 };
  try { app.char = localStorage.getItem('sd_char') || 'kitty'; if (!SHAPES[app.char]) app.char = 'kitty'; } catch (e) { /* 무시 */ }
  try { app.mode = localStorage.getItem('sd_mode') === 'battle' ? 'battle' : 'practice'; var lv = localStorage.getItem('sd_level'); if (LEVELS[lv]) app.level = lv; } catch (e) { /* 무시 */ }
  function bestKey(id) { return app.mode === 'battle' ? id + '_' + app.level : id; }
  try { app.isTouch = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* 무시 */ }

  function best(id) { try { return +localStorage.getItem('sd_best_' + id) || 0; } catch (e) { return 0; } }
  function saveBest(id, v) { try { if (v > best(id)) localStorage.setItem('sd_best_' + id, String(v)); } catch (e) { /* 무시 */ } }
  function imgSrc(id) { return 'assets/characters/' + id + '.png'; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function show(name) {
    app.screen = name;
    var all = document.querySelectorAll('.screen');
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i].id === 'screen-' + name);
    if (name !== 'play') scratchSound(0);
    if (name === 'select') requestAnimationFrame(drawSelect);
  }
  function howText() { return '마우스를 누른 채 움직이면 바늘이 선을 긁어요'; }   // 모바일(터치)은 보류 — 입력 코드는 남겨 둠

  function buildSelect() {
    var grid = $('char-grid'); grid.innerHTML = '';
    CHARS.forEach(function (ch) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'char-btn'; b.dataset.id = ch.id;
      b.innerHTML = '<img alt="" src="' + imgSrc(ch.id) + '"><span>' + ch.name + '</span>';
      b.addEventListener('click', function () { app.char = ch.id; try { localStorage.setItem('sd_char', ch.id); } catch (e) { /* 무시 */ } drawSelect(); });
      grid.appendChild(b);
    });
    function seg(id, attr, set) {
      var btns = document.querySelectorAll('#' + id + ' button');
      for (var i = 0; i < btns.length; i++) btns[i].addEventListener('click', function (e) { set(e.currentTarget.dataset[attr]); drawSelect(); });
    }
    seg('mode-seg', 'mode', function (v) { app.mode = v; try { localStorage.setItem('sd_mode', v); } catch (e) { /* 무시 */ } });
    seg('level-seg', 'level', function (v) { app.level = v; try { localStorage.setItem('sd_level', v); } catch (e) { /* 무시 */ } });
  }
  function drawSelect() {
    if (app.screen !== 'select') return;
    var ch = charById(app.char);
    document.documentElement.style.setProperty('--accent', ch.color);
    var cells = document.querySelectorAll('.char-btn');
    for (var i = 0; i < cells.length; i++) cells[i].classList.toggle('is-selected', cells[i].dataset.id === app.char);
    $('pick-name').textContent = ch.name;
    $('pick-stars').textContent = '★★★'.slice(0, ch.stars) + '☆☆☆'.slice(0, 3 - ch.stars);
    var b = best(bestKey(ch.id)); $('pick-best').textContent = b ? '최고 ' + b + '점' : '';
    var mb = document.querySelectorAll('#mode-seg button'), lb = document.querySelectorAll('#level-seg button'), k;
    for (k = 0; k < mb.length; k++) mb[k].classList.toggle('on', mb[k].dataset.mode === app.mode);
    for (k = 0; k < lb.length; k++) lb[k].classList.toggle('on', lb[k].dataset.level === app.level);
    $('level-seg').classList.toggle('off', app.mode !== 'battle');
    $('limit-info').innerHTML = app.mode === 'battle' ? '배틀 ' + LEVELS[app.level].name + ' · 제한 시간 <b>' + limitFor(ch.id, app.level) + '초</b> 안에 뽑아요!' : '시간 제한 없이 천천히 연습해요';
    $('btn-start').textContent = app.mode === 'battle' ? '배틀 시작' : '시작하기';
    $('preview-char').src = imgSrc(ch.id);
    $('how-text').textContent = howText();
    previewDisc($('preview-canvas'), ch.id);
  }

  function say(line, force) {
    var now = performance.now();
    if (!force && (now - app.bubbleT < 1800 || line === app.lastLine)) return;
    app.bubbleT = now; app.lastLine = line;
    var bb = $('bubble'); bb.textContent = line; bb.classList.add('show');
    clearTimeout(say.t); say.t = setTimeout(function () { bb.classList.remove('show'); }, 1600);
  }
  function startGame() {
    var ch = charById(app.char);
    document.documentElement.style.setProperty('--accent', ch.color);
    end = null; ptr.id = null;
    app.g = create(app.char); app.lastDamageStep = 0; app.lastLine = ''; app.lastTick = -1; app.hurrySaid = false;
    var g = app.g;
    if (app.mode === 'battle') { g.battle = true; g.limit = limitFor(app.char, app.level); g.timeLeft = g.limit; g.dmgMul = LEVELS[app.level].dmg; }
    $('buddy').src = imgSrc(ch.id); $('buddy').className = 'buddy'; $('buddy-wrap').className = 'buddy-wrap';
    $('timer').hidden = !g.battle; $('timer').className = 'timer'; shown.tc = ''; shown.bw = 'buddy-wrap';
    show('play'); setHud(true); setTimer(); audioInit();
    app.count = g.battle ? 3 : 0; app.countShown = 0; $('count').textContent = ''; $('count').className = 'count';
    say(g.battle ? '배틀 ' + LEVELS[app.level].name + '! ' + g.limit + '초 안에!' : pick(LINES.start), true);
    cancelAnimationFrame(app.raf); app.last = 0; app.raf = requestAnimationFrame(loop);
  }
  var shown = {};
  function setHud(force) {
    var g = app.g, p = Math.min(100, Math.floor(progress(g) * 100)), c = Math.round(g.damage), rdy = ready(g);
    if (force || shown.p !== p) { shown.p = p; $('hud-prog').textContent = p + '%'; $('bar-prog').style.width = p + '%'; }
    if (force || shown.c !== c) { shown.c = c; $('hud-crack').textContent = c + '%'; $('bar-crack').style.width = c + '%'; }
    if (force || shown.r !== rdy) {
      shown.r = rdy; var pull = $('btn-pull'); pull.disabled = !rdy; pull.classList.toggle('is-ready', rdy);
      $('hint').textContent = rdy ? '뽑기 가능! [뽑기]를 눌러요' : howText(); $('hint').classList.toggle('is-ready', rdy);
      if (rdy) say(pick(LINES.ready), true);
    }
  }
  function setTimer() {
    var g = app.g; if (!g.battle) return;
    var f = Math.max(0, g.timeLeft / g.limit), cls = f <= 0.2 ? 'danger' : (f <= 0.4 ? 'warn' : '');
    $('timer-num').textContent = Math.max(0, g.timeLeft).toFixed(1);
    $('timer-fill').style.width = (f * 100) + '%';
    if (shown.tc !== cls) { shown.tc = cls; $('timer').className = 'timer ' + cls; }
    var bw = cls === 'danger' ? 'buddy-wrap sweat panic' : (cls === 'warn' ? 'buddy-wrap sweat' : 'buddy-wrap');   // 시간에 쫓기면 땀이 난다
    if (g.phase === 'play' && shown.bw !== bw) { shown.bw = bw; $('buddy-wrap').className = bw; if (cls && !app.hurrySaid) { app.hurrySaid = true; say(pick(LINES.hurry), true); } }
  }
  function tickCountdown(dt) {                              // 배틀 시작 전 3·2·1
    app.count -= dt;
    var n = app.count > 0 ? Math.ceil(app.count) : 0, el = $('count');
    if (n !== app.countShown) {
      app.countShown = n; el.textContent = n > 0 ? String(n) : '시작!';
      el.className = 'count'; void el.offsetWidth; el.className = 'count pop';
      blip(n > 0 ? [520] : [880, 1175], n > 0 ? 0.08 : 0.07);
    }
  }
  function doPull() { var g = app.g; if (app.screen === 'play' && g && ready(g) && !end) { g.phase = 'won'; finish(g, true); } }
  function loop(ts) {
    if (app.screen !== 'play') return;
    var dt = app.last ? Math.min(0.033, (ts - app.last) / 1000) : 0.016; app.last = ts;
    var g = app.g, s = setupCanvas($('stage-canvas')), ctx = s.ctx;
    var counting = g.battle && app.count > 0;
    if (counting) tickCountdown(dt);
    if (g.phase === 'play' && !counting) {
      if (g.battle) {
        g.timeLeft -= dt;
        var sec = Math.ceil(g.timeLeft);
        if (g.timeLeft <= 5 && sec !== app.lastTick && sec > 0) { app.lastTick = sec; blip([sec <= 2 ? 1320 : 990], 0.04, 'square'); }   // 5초부터 똑딱
        if (g.timeLeft <= 0) { g.timeLeft = 0; g.timeout = true; g.phase = 'lost'; g.failAt = { x: g.tip.x, y: g.tip.y }; }
        setTimer();
      }
    }
    if (g.phase === 'play' && !counting) {
      var before = g.damage;
      step(g, dt);
      if (progress(g) >= C.AUTO && g.phase === 'play') doPull();
      setHud(false);
      var crackingNow = g.damage > before;
      scratchSound(g.scratching && Math.hypot(g.target.x - g.tip.x, g.target.y - g.tip.y) > 0.5 ? (crackingNow ? 0.10 : 0.05) : 0, crackingNow);
      var dstep = Math.floor(g.damage / 20);
      if (dstep > app.lastDamageStep) { app.lastDamageStep = dstep; say(pick(LINES.crack), true); var bd = $('buddy'); bd.classList.remove('wobble'); void bd.offsetWidth; bd.classList.add('wobble'); blip([180], 0.06, 'square'); }
    }
    if (g.phase !== 'play' && !end) {
      $('buddy-wrap').className = g.timeout ? 'buddy-wrap sweat' : 'buddy-wrap';
      if (g.phase === 'lost') { finish(g, false); crunch(); say(pick(g.timeout ? LINES.timeout : LINES.lost), true); }
      else { blip([660, 880, 1175], 0.09); say(pick(LINES.won), true); $('buddy').className = 'buddy cheer'; }
      scratchSound(0); beginEnd(g, s.px); $('btn-pull').disabled = true; $('btn-pull').classList.remove('is-ready');
      $('hint').textContent = g.phase === 'won' ? '뽑았다!' : (g.timeout ? '시간 초과!' : '와장창…');
    }
    ctx.clearRect(0, 0, W, W);
    if (end) {
      if (renderEnd(ctx, g, dt)) { showResult(); return; }
    } else {
      drawCandy(ctx, s.px, g, g.shape);
      drawNeedle(ctx, g.tip.x, g.tip.y, g.scratching, charById(g.id).color);
    }
    app.raf = requestAnimationFrame(loop);
  }

  function showResult() {
    var g = app.g, r = g.result, ch = charById(g.id);
    if (r.won) saveBest(bestKey(g.id), r.score);
    show('result');
    $('result-char').src = imgSrc(ch.id);
    $('result-grade').textContent = r.title;
    $('result-score').innerHTML = r.score + '<small>점</small>';
    $('result-sub').textContent = r.sub;
    var tag = g.battle ? '배틀 ' + LEVELS[app.level].name + ' · ' : '';
    $('result-detail').textContent = tag + (r.won ? (g.battle ? '남은 시간 ' + r.left + '초 · ' : '') + '정확도 ' + r.accuracy + '% · 균열 ' + r.damage + '%' + (g.battle ? '' : ' · ' + r.time + '초') : '긁은 정도 ' + Math.floor(progress(g) * 100) + '%' + (g.battle ? ' · 제한 시간 ' + g.limit + '초' : ' · ' + r.time + '초'));
    requestAnimationFrame(function () {
      var s = setupCanvas($('result-canvas')), ctx = s.ctx; ctx.clearRect(0, 0, W, W);
      if (end) { end.t = C.END_MS; renderEnd(ctx, g, 0, g.phase === 'won'); }
    });
    if (r.won && r.score >= 50) confetti(ch.color);
  }
  function confetti(color) {
    var box = $('confetti'); box.innerHTML = '';
    var cols = [color, '#ff6f9c', '#ffd34d', '#7ec8f2', '#ffffff'];
    for (var i = 0; i < 60; i++) {
      var p = document.createElement('i');
      p.style.left = (Math.random() * 100) + '%'; p.style.background = cols[i % cols.length];
      p.style.animationDuration = (1.8 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * 0.6) + 's';
      p.style.transform = 'rotate(' + (Math.random() * 360) + 'deg)';
      box.appendChild(p);
    }
    setTimeout(function () { box.innerHTML = ''; }, 4500);
  }

  // ---------- 입력: 마우스 / 터치 ----------
  var ptr = { id: null };
  function toLogical(e, cv, touch) {
    var r = cv.getBoundingClientRect(), k = W / r.width;
    var x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
    if (touch) y -= C.TOUCH_OFFSET * k;                     // 손끝 위쪽을 바늘끝으로
    return { x: x, y: y };
  }
  function bindInput() {
    var cv = $('stage-canvas');
    cv.addEventListener('pointerdown', function (e) {
      var g = app.g; if (!g || g.phase !== 'play' || end || app.count > 0) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); audioInit();
      if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
      if (ptr.id !== null && ptr.id !== e.pointerId) return;  // 두 번째 손가락은 무시
      ptr.id = e.pointerId; ptr.touch = e.pointerType !== 'mouse';
      if (ptr.touch !== app.isTouch) { app.isTouch = ptr.touch; shown.r = null; setHud(false); }
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
      var p = toLogical(e, cv, ptr.touch); g.target.x = p.x; g.target.y = p.y;
      g.down = true; g.armed = true;
      g.scratching = Math.hypot(p.x - g.tip.x, p.y - g.tip.y) <= C.CATCH;   // 마우스: 바늘이 이미 커서에 있으면 누르는 즉시 긁기
      if (g.scratching) g.started = true;
    });
    cv.addEventListener('pointermove', function (e) {
      var g = app.g; if (!g || g.phase !== 'play') return;
      if (ptr.id === null && e.pointerType === 'mouse') {   // 마우스: 누르지 않아도 바늘이 커서를 따라다닌다(긁지는 않음)
        var h = toLogical(e, cv, false); g.target.x = h.x; g.target.y = h.y; return;
      }
      if (e.pointerId !== ptr.id) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e], last = evs[evs.length - 1] || e;
      var p = toLogical(last, cv, ptr.touch); g.target.x = p.x; g.target.y = p.y;
    });
    function up(e) {
      if (e.pointerId !== ptr.id) return;
      ptr.id = null;
      var g = app.g; if (!g) return;
      g.down = false; g.armed = false; g.scratching = false; g.offFlag = false;
      if (e.pointerType !== 'mouse') { g.target.x = g.tip.x; g.target.y = g.tip.y; }   // 손을 떼면 바늘은 그 자리에
    }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { cv.addEventListener(t, up); });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    $('stage').addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });   // iOS 스크롤·확대 막기
    window.addEventListener('keydown', function (e) {
      if (app.screen === 'play' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); doPull(); }
      if (app.screen === 'play' && (e.key === 'r' || e.key === 'R')) startGame();
    });
  }

  function init() {
    buildSelect(); bindInput();
    $('btn-start').addEventListener('click', function () { audioInit(); startGame(); });
    $('btn-pull').addEventListener('click', doPull);
    $('btn-restart').addEventListener('click', function (e) { e.currentTarget.blur(); startGame(); });
    $('btn-back').addEventListener('click', function () { cancelAnimationFrame(app.raf); show('select'); });
    $('btn-again').addEventListener('click', startGame);
    $('btn-change').addEventListener('click', function () { show('select'); });
    var sb = $('btn-sound'); sb.classList.toggle('off', !audio.on);
    sb.addEventListener('click', function () { audio.on = !audio.on; sb.classList.toggle('off', !audio.on); try { localStorage.setItem('sd_sound', audio.on ? '1' : '0'); } catch (e) { /* 무시 */ } if (audio.on) audioInit(); else scratchSound(0); });
    window.addEventListener('resize', function () { texCache = {}; baseCache = {}; layer.cv = null; drawSelect(); });
    window.SD_APP = app; window.SD_SHAPES = SHAPES;           // 점검용
    show('select');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

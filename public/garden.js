// 꽃밭 화면을 그리는 파일이에요. 그림은 art 폴더에 있어요.
//   const g = new Garden(canvas);  g.setTotal(120);  g.setTotal(121) → 한 송이가 톡 피어요
(function () {
  'use strict';
  // ▼ 여기 숫자를 바꾸면 언제 무엇이 나타나는지 달라져요 (한 마을에서 핀 꽃 수)
  const VILLAGE = 1200;
  const STEPS = [[3, '오두막'], [20, '분수'], [80, '풍차'], [180, '오리 연못'], [350, '열기구'], [550, '무지개'], [850, '대관람차'], [1200, '꽃 축제']];
  // 마을을 다 채우면 다음 배경으로 넘어가요. art 폴더에 summer.webp 같은 그림을 넣고 여기에 이름을 더하면 돼요
  const BACKS = ['spring'];
  const FLOWERS = ['tulip', 'daisy', 'sunflower', 'lavender', 'poppy', 'cosmos', 'gerbera', 'narcissus'];
  const TALL = [0.95, 0.92, 1.06, 1.08, 0.9, 1, 0.93, 0.92];      // 꽃마다 키가 달라요
  // 건물: 언제(k), 가로 자리(u), 바닥 자리(y), 높이(h), 꽃을 비워 둘 넓이(rx, ry)
  const THINGS = [
    { k: 3, art: 'cottage', u: 0.135, y: 0.645, h: 235, rx: 0.085, ry: 0.05 },
    { k: 20, art: 'fountain', u: 0.265, y: 0.815, h: 215, rx: 0.075, ry: 0.075 },
    { k: 80, art: 'mill', u: 0.875, y: 0.63, h: 250, rx: 0.065, ry: 0.05 },
    { k: 180, art: 'pond', u: 0.795, y: 0.875, h: 165, rx: 0.112, ry: 0.085 },
    { k: 850, art: 'wheel', u: 0.69, y: 0.60, h: 265, rx: 0.065, ry: 0.035 }
  ];
  const TOP = 0.535, WH = 900, TAU = Math.PI * 2;
  // 배경 그림에서 길이 있는 자리 (y 0.52부터 1까지 24칸, 왼쪽 끝과 오른쪽 끝)
  const PATH = [[.46, .489], [.5, .532], [.537, .587], [.517, .564], [.448, .512], [.409, .481], [.389, .469], [.396, .488], [.423, .527], [.469, .582], [.499, .623], [.52, .646], [.527, .654], [.524, .661], [.507, .669], [.487, .656], [.462, .634], [.41, .624], [.39, .602], [.369, .576], [.322, .556], [.301, .544], [.284, .531], [.262, .511]];
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const depth = y => lerp(0.3, 1, clamp((y - 0.5) / 0.48, 0, 1));   // 멀리 있으면 작게
  function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function pathAt(y) { const f = clamp((y - 0.52) / 0.48 * 23, 0, 23), i = Math.min(22, Math.floor(f)), t = f - i; return [lerp(PATH[i][0], PATH[i + 1][0], t), lerp(PATH[i][1], PATH[i + 1][1], t)]; }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function ell(g, x, y, rx, ry, f, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); g.fillStyle = f; g.fill(); }

  const ART = {}, BASE = window.GARDEN_ART || {};
  function load(name) { return ART[name] || (ART[name] = new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = BASE[name] || 'art/' + name + '.webp'; })); }

  class Garden {
    constructor(cv) {
      this.cv = cv; this.g = cv.getContext('2d'); this.total = 0; this.n = 0; this.pops = []; this.bits = []; this.live = []; this.t0 = performance.now(); this.unlock = null; this.im = {};
      this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
      const names = FLOWERS.concat(THINGS.map(t => t.art), ['balloon', 'spring']);
      this.ready = Promise.all(names.map(n => load(n).then(im => { this.im[n] = im; }))).then(() => { this.ok = true; this.resize(); });
      new ResizeObserver(() => this.resize()).observe(cv); this.resize();
      const loop = () => { if (!document.hidden && cv.isConnected && this.ok) this.frame(this.now()); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    }
    now() { return (performance.now() - this.t0) / 1000; }
    resize() {
      const w = this.cv.clientWidth || 800, h = this.cv.clientHeight || 450, d = Math.min(devicePixelRatio || 1, 2);
      this.cv.width = w * d; this.cv.height = h * d; this.k = h * d / WH; this.W = this.cv.width / this.k; this.obj = clamp(this.W / 1600, 0.5, 1);
      this.spr = null; this.mid = null; this.spots = this.makeSpots(); this.dirty = true;
    }
    imgU(u) { return this.W >= 1600 ? u : 0.5 + (u - 0.5) * this.W / 1600; }           // 화면 자리 → 배경 그림 자리
    /* 꽃 심을 자리: 길과 건물을 피해서 골고루 섞어요. 같은 크기 화면이면 늘 같은 자리예요 */
    makeSpots() {
      const o = this.obj, wide = Math.min(1, this.W / 1600), W = this.W, r0 = rng(31), beds = [];
      // 같은 꽃끼리 무리 지어 피게 꽃밭을 구역으로 나눠요
      for (let i = 0; i < 34; i++) beds.push([(i * 0.7548776662 + r0() * 0.06) % 1, TOP + (0.99 - TOP) * ((i * 0.5698402910 + r0() * 0.06) % 1), i % 8]);
      let out = [];
      for (let gap = 46; gap > 8; gap *= 0.94) {
        const r = rng(77), cell = 46, map = new Map(); out = []; this.gap = gap;
        for (let k = 1; out.length < VILLAGE && k < 9000; k++) {
          const u = clamp((k * 0.7548776662) % 1 + (r() - 0.5) * 0.03, 0.004, 0.996), y = TOP + (0.985 - TOP) * clamp(Math.pow((k * 0.5698402910) % 1, 1.15) + (r() - 0.5) * 0.04, 0, 1);
          const mix = r(), other = Math.floor(r() * 8), s = 0.86 + r() * 0.28, ph = r() * TAU, flip = r() < 0.5, p = pathAt(y), iu = this.imgU(u);
          if (iu > p[0] - 0.012 && iu < p[1] + 0.012) continue;
          if (THINGS.some(t => ((u - t.u) / (t.rx * o / wide)) ** 2 + ((y - t.y + (t.art === 'pond' ? 0.07 : -t.ry * 0.35) * o) / (t.ry * o * 1.15)) ** 2 < 1)) continue;
          const x = u * W, Y = y * WH, need = gap * depth(y), cx = Math.floor(x / cell), cy = Math.floor(Y / cell); let hit = false;
          for (let a = cx - 1; a <= cx + 1 && !hit; a++) for (let b = cy - 1; b <= cy + 1 && !hit; b++) for (const q of map.get(a * 1000 + b) || []) if ((q[0] - x) ** 2 + ((q[1] - Y) * 1.5) ** 2 < need * need) { hit = true; break; }
          if (hit) continue;
          const id = cx * 1000 + cy; map.has(id) ? map.get(id).push([x, Y]) : map.set(id, [[x, Y]]);
          let best = 9, kind = 0; for (const b of beds) { const d = (u - b[0]) ** 2 * 1.4 + (y - b[1]) ** 2 * 5; if (d < best) { best = d; kind = b[2]; } }
          out.push({ u, y, kind: mix < 0.14 ? other : kind, s, ph, flip });
        }
        if (out.length >= VILLAGE) break;
      }
      const r = rng(9); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
      const near = out.filter(p => p.y > 0.7 && p.y < 0.95 && p.u > 0.06 && p.u < 0.94).slice(0, 40), set = new Set(near);
      return near.concat(out.filter(p => !set.has(p)));
    }
    get village() { return Math.floor(Math.max(0, this.total - 1) / VILLAGE) + 1; }
    get season() { return (this.village - 1) % BACKS.length; }
    info() { const n = this.total ? (this.total - 1) % VILLAGE + 1 : 0, next = STEPS.find(s => s[0] > n); return { n, village: this.village, next: next && { left: next[0] - n, name: next[1] } }; }
    setTotal(total, quiet) {
      if (total === this.total) return;
      const oldV = this.total ? this.village : 1, oldN = this.n; this.total = total; this.n = this.info().n;
      if (this.village !== oldV) { this.pops = []; this.unlock = null; if (!quiet) this.fire(); }
      else if (!quiet && this.n > oldN) {
        const t = this.now(), add = Math.min(this.n - oldN, 60);
        for (let i = 0; i < add; i++) this.pops.push({ i: this.n - 1 - i, t: t + i * 0.04 });
        STEPS.forEach(s => { if (s[0] > oldN && s[0] <= this.n) { this.unlock = { at: t, k: s[0], name: s[1] }; this.fire(); if (this.onunlock) this.onunlock(s[1]); } });
      }
      this.dirty = true;
    }
    has(k) { return this.n >= k; }
    ease(x) { return x >= 1 ? 1 : 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2); }
    grown(k) { const u = this.unlock; return u && u.k === k ? Math.max(0.01, this.ease(clamp((this.now() - u.at) / 0.9, 0, 1))) : 1; }
    size(p) { return p.s * TALL[p.kind] * depth(p.y) * this.gap * lerp(5.2, 2.15, clamp(Math.sqrt(this.n / 600), 0, 1)); }
    fire() {
      if (this.calm) return; const t = this.now(), c = ['#FFD84D', '#FF8FB1', '#8FD3F5', '#A9E08F', '#C9A6FF', '#FFFFFF'];
      for (let b = 0; b < 5; b++) { const x = this.W * (0.15 + Math.random() * 0.7), y = 90 + Math.random() * 220; for (let i = 0; i < 34; i++) { const a = i / 34 * TAU, s = 120 + Math.random() * 140; this.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: t + b * 0.28, life: 1.6, c: c[(b + i % 2) % 6], r: 6, g: 70 }); } }
    }
    flower(g, p, h, sway) {
      const s = this.spr[p.kind], w = h * s.width / s.height, x = p.u * this.W, y = p.y * WH;
      g.globalAlpha = 0.2; ell(g, x + h * 0.03, y - h * 0.01, h * 0.2, h * 0.045, '#23451A'); g.globalAlpha = 1;
      g.save(); g.translate(x, y); g.transform(p.flip ? -1 : 1, 0, sway, 1, 0, 0); g.drawImage(s, -w * 0.5, -h, w, h); g.restore();
    }
    thing(g, t) {
      const im = this.im[t.art]; if (!im) return; const q = this.grown(t.k), h = t.h * lerp(this.obj, 1, 0.25), w = h * im.width / im.height, x = t.u * this.W, y = t.y * WH;
      const flat = t.art === 'pond';
      if (!flat) { g.globalAlpha = 0.25 * Math.min(1, q); ell(g, x + w * 0.05, y - h * 0.035, w * 0.53, h * 0.085, '#23451A'); g.globalAlpha = 1; }
      g.drawImage(im, x - w * lerp(1, q, 0.4) / 2, y - h * q, w * lerp(1, q, 0.4), h * q);
    }
    /* 움직이지 않는 것은 한 장으로 그려 두고 다시 써요 */
    paint() {
      const W = this.W, cw = this.cv.width, ch = this.cv.height;
      if (!this.spr) this.spr = FLOWERS.map(n => { const im = this.im[n], h = Math.min(im.height, 215 * this.k), c = canvas(h * im.width / im.height, h), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; });
      const name = BACKS[this.season];
      if (!(name in this.im)) { this.im[name] = null; load(name).then(im => { this.im[name] = im; this.mid = null; this.dirty = true; }); }
      if (!this.mid) this.mid = canvas(cw, ch);
      const g = this.mid.getContext('2d'); g.setTransform(this.k, 0, 0, this.k, 0, 0); g.clearRect(0, 0, W, WH);
      const hid = new Set(this.pops.map(p => p.i)), list = []; for (let i = 0; i < Math.min(this.n, this.spots.length); i++) if (!hid.has(i)) list.push({ y: this.spots[i].y, p: this.spots[i] });
      THINGS.forEach(t => { if (this.has(t.k)) list.push({ y: t.y - (t.art === 'pond' ? t.ry * 0.6 : 0), t }); }); list.sort((a, b) => a.y - b.y);
      let cut = list.length; while (cut > 0 && list.length - cut < 60 && list[cut - 1].p) cut--;
      for (let i = 0; i < cut; i++) { const o = list[i]; if (o.p) this.flower(g, o.p, this.size(o.p), 0); else this.thing(g, o.t); }
      this.live = list.slice(cut).map(o => o.p); this.dirty = !!(this.unlock && this.now() - this.unlock.at < 1);
    }
    frame(t) {
      if (this.dirty) this.paint();
      const g = this.g, W = this.W, mv = this.calm ? 0 : t, back = this.im[BACKS[this.season]] || this.im.spring;
      g.setTransform(this.k, 0, 0, this.k, 0, 0); g.imageSmoothingQuality = 'high'; const bw = Math.max(W, 1600); g.drawImage(back, (W - bw) / 2, 0, bw, WH);
      if (this.has(550)) {
        const q = clamp(this.unlock && this.unlock.k === 550 ? (t - this.unlock.at) / 2 : 1, 0, 1); if (!this.bow) { this.bow = canvas(1100, 600); const c = this.bow.getContext('2d'); c.filter = 'blur(3px)'; ['#FF8A8A', '#FFB46B', '#FFE07A', '#A5DF97', '#8CCBF3', '#B3A3F0'].forEach((x, i) => { c.beginPath(); c.ellipse(550, 590, 520 - i * 17, 540 - i * 17, 0, Math.PI, TAU); c.lineWidth = 18; c.strokeStyle = x; c.stroke(); }); c.filter = 'none'; c.globalCompositeOperation = 'destination-out'; const l = c.createLinearGradient(0, 330, 0, 590); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, '#000'); c.fillStyle = l; c.fillRect(0, 330, 1100, 270); }
        g.globalAlpha = 0.55 * q; const w = Math.min(W * 0.62, 1000); g.drawImage(this.bow, W * 0.45 - w / 2, WH * 0.52 - w * 0.47, w, w * 0.545); g.globalAlpha = 1;
      }
      if (this.has(350)) { this.balloon(g, W * (0.3 + Math.sin(mv * 0.06) * 0.08), 60 + Math.sin(mv * 0.5) * 10, 270, 0); if (this.has(550)) this.balloon(g, W * (0.6 + Math.sin(mv * 0.05 + 2) * 0.07), 70 + Math.sin(mv * 0.42 + 1) * 9, 165, 1); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.mid, 0, 0); g.setTransform(this.k, 0, 0, this.k, 0, 0);
      if (this.has(20)) this.water(g, mv);
      this.live.forEach(p => this.flower(g, p, this.size(p), Math.sin(mv * 1.4 + p.ph + p.u * 6) * 0.045));
      this.pops = this.pops.filter(q => { const a = (t - q.t) / 0.65, p = this.spots[q.i]; if (!p || a >= 1) { this.dirty = true; return false; } if (a > 0) { if (!q.b) { q.b = 1; this.burst(p, t); } this.flower(g, p, this.size(p) * Math.max(0.02, this.ease(a)) * (1 + 0.3 * (1 - a)), 0); } return true; });
      this.bits = this.bits.filter(b => { const a = t - b.t; if (a < 0) return true; if (a > b.life) return false; g.globalAlpha = 1 - a / b.life; ell(g, b.x + b.vx * a, b.y + b.vy * a + b.g * a * a, b.r, b.r * 0.65, b.c, a * 5); g.globalAlpha = 1; return true; });
      if (BACKS[this.season] === 'spring' && this.n > 60) for (let i = 0; i < 18; i++) { const x = (i * 211 + mv * (20 + i % 4 * 6)) % (W + 40) - 20, y = (i * 77 + mv * (22 + i % 3 * 8)) % WH; ell(g, x, y, 6.5, 4, 'rgba(255,196,212,.9)', mv + i); }
      if (BACKS[this.season] === 'winter') for (let i = 0; i < 80; i++) { const x = (i * 137.5 + Math.sin(mv * 0.6 + i) * 30) % W, y = (i * 91 + mv * (28 + i % 5 * 9)) % WH; ell(g, x, y, 2 + i % 3, 2 + i % 3, 'rgba(255,255,255,.9)'); }
    }
    balloon(g, x, y, h, v) {
      let im = this.im.balloon; if (!im) return; if (v) { if (!this.alt) { this.alt = canvas(im.width, im.height); const c = this.alt.getContext('2d'); c.filter = 'hue-rotate(200deg) saturate(.8)'; c.drawImage(im, 0, 0); } im = this.alt; }
      const q = this.grown(v ? 550 : 350), s = lerp(this.obj, 1, 0.3), w = h * s * im.width / im.height; g.save(); g.translate(x, y + (1 - q) * 500); g.drawImage(im, -w / 2, 0, w, h * s); g.restore();
    }
    burst(p, t) { if (this.calm) return; const h = this.size(p), x = p.u * this.W, y = p.y * WH - h * 0.7; for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; this.bits.push({ x, y, vx: Math.cos(a) * h * 0.9, vy: Math.sin(a) * h * 0.8 - 40, t, life: 0.7, c: i % 2 ? '#FFF3B8' : '#FFC1D3', r: h * 0.045, g: 120 }); } }
    water(g, t) { const o = THINGS[1], h = o.h * lerp(this.obj, 1, 0.25) * this.grown(20), x = o.u * this.W, y = o.y * WH; for (let i = 0; i < 26; i++) { const a = (t * 0.9 + i * 0.618) % 1, d = (i % 9 - 4) / 4, px = x + d * h * 0.16 * a, py = y - h * 0.9 - h * 0.34 * a * (1 - a) * 1.6 + h * 0.18 * a * a; g.globalAlpha = 0.85 * (1 - a * 0.6); ell(g, px, py, h * 0.012, h * 0.018, i % 3 ? '#F2FCFF' : '#B9E6F7'); } g.globalAlpha = 1; }
  }
  Garden.STEPS = STEPS; Garden.VILLAGE = VILLAGE; window.Garden = Garden;
})();

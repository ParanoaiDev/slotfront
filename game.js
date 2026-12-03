/* Слот-фронт — тестовая версия. Рендер, интерфейс, звук. Правила — в logic.js */
(function () {
  'use strict';
  const L = window.Logic;
  const tg = (window.Telegram && window.Telegram.WebApp) || null;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const SAVE = 'slotfront_v2';
  const rnd = Math.random;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? few : many; };
  const RAR = ['стартовый', 'обычный', 'редкий', 'эпический', 'легендарный'];
  const ICON = (k) => 'assets/icons/' + k + '.png';

  const el = {
    app: $('#app'), loading: $('#loading'), ldfill: $('#ldfill'), hud: $('#hud'), stages: $('#stages'), lives: $('#lives'),
    canvas: $('#field'), stagetitle: $('#stagetitle'), banner: $('#banner'), speed: $('#speed'), toast: $('#toast'),
    info: $('#info'), enemies: $('#enemies'), army: $('#army'), slot: $('#slot'), pityfill: $('#pityfill'), gold: $('#gold'),
    reels: $$('.reel'), main: $('#main'), mainT: $('#mainT'), mainN: $('#mainN'), pitytext: $('#pitytext'),
    buyspin: $('#buyspin'), reroll: $('#reroll'), oddsbtn: $('#oddsbtn'), sound: $('#sound'), soundicon: $('#soundicon'),
    modal: $('#modal'), box: $('#modalbox'), menubtn: $('#menubtn'), menuicon: $('#menuicon'), gemicon: $('#gemicon'), crateicon: $('#crateicon'),
  };
  // мир рисуется в 320×240, на экран — через камеру (зум, тряска) в 640×480
  el.canvas.width = 640; el.canvas.height = 480;
  const sctx = el.canvas.getContext('2d');
  const wc = document.createElement('canvas'); wc.width = 320; wc.height = 240;
  const ctx = wc.getContext('2d');

  let meta = null, run = null, mode = 'spin', busy = false, spinHeld = null;
  let battle = null, preview = null, demo = null, overAt = 0, acc = 0, T = 0, lastNow = 0, aliveFoes = -1;
  let FT = 0, vbt = 0, fade = 0, fadeTo = 0, hitstop = 0;
  const cam = { z: 1, cx: 160, slow: 0, fx: 160, fy: 180, bars: 0 };
  let modalClosable = false, modalOnClose = null;
  const shown = ['rifle', 'coins', 'mg'];
  const nb = [['mg', 'rpg'], ['rifle', 'medic'], ['coins', 'sniper']];

  // ---------- Telegram ----------
  const tgv = (v) => { try { return !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(v)); } catch (e) { return false; } };
  function tgInit() {
    if (!tg) return;
    try { tg.ready(); tg.expand(); } catch (e) { /* вне Telegram */ }
    if (tgv('6.1')) {
      try { tg.setHeaderColor('#20271a'); tg.setBackgroundColor('#11150d'); } catch (e) { /* старый клиент */ }
      try { tg.BackButton.onClick(() => { if (modalClosable) closeTop(); }); } catch (e) { /* нет кнопки */ }
    }
    if (tgv('7.7')) { try { tg.disableVerticalSwipes(); } catch (e) { /* нет метода */ } }
    try { tg.onEvent('viewportChanged', fit); } catch (e) { /* нет событий */ }
  }
  function syncBack() {
    if (!tgv('6.1')) return;
    try { if (!el.modal.hidden && modalClosable) tg.BackButton.show(); else tg.BackButton.hide(); } catch (e) { /* нет кнопки */ }
  }
  function haptic(kind, style) {
    if (!tgv('6.1')) return;
    try {
      const h = tg.HapticFeedback;
      if (kind === 'impact') h.impactOccurred(style || 'light');
      else if (kind === 'notify') h.notificationOccurred(style || 'success');
      else h.selectionChanged();
    } catch (e) { /* нет вибро */ }
  }

  // ---------- сохранение ----------
  function fixMeta(m) {
    const d = L.newMeta();
    if (!m || m.v !== 2) m = d;
    m.up = m.up || {};
    m.skins = m.skins && Array.isArray(m.skins.owned) ? m.skins : d.skins;
    if (!m.skins.owned.includes('blue')) m.skins.owned.unshift('blue');
    if (!m.skins.owned.includes(m.skins.on)) m.skins.on = 'blue';
    m.stats = Object.assign(d.stats, m.stats || {});
    if (typeof m.sound !== 'boolean') m.sound = true;
    m.medals = Math.max(0, m.medals | 0); m.rev = m.rev | 0; m.spd = clamp(m.spd | 0 || 1, 1, 3);
    return m;
  }
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) { s = null; }
    meta = fixMeta(s && s.meta);
    run = s && s.run && s.run.v === 2 && Array.isArray(s.run.army) ? s.run : null;
  }
  let cloudT = 0;
  function save(metaChanged) {
    if (metaChanged) meta.rev = (meta.rev | 0) + 1;
    try { localStorage.setItem(SAVE, JSON.stringify({ meta, run })); } catch (e) { /* нет места */ }
    if (metaChanged && tgv('6.9')) {
      clearTimeout(cloudT);
      cloudT = setTimeout(() => { try { tg.CloudStorage.setItem('meta', JSON.stringify(meta), () => {}); } catch (e) { /* без облака */ } }, 700);
    }
  }
  function cloudLoad() {
    if (!tgv('6.9')) return;
    try {
      tg.CloudStorage.getItem('meta', (err, val) => {
        if (err || !val) return;
        try {
          const m = fixMeta(JSON.parse(val));
          if ((m.rev | 0) > (meta.rev | 0)) { meta = m; save(false); applySkin(); renderAll(); }
        } catch (e) { /* битые данные */ }
      });
    } catch (e) { /* без облака */ }
  }

  // ---------- ассеты ----------
  const A = { spr: {}, ico: {}, bg: {}, man: null };
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(src)); i.src = src; });
  async function loadAssets(progress) {
    const r = await fetch('assets/assets.json?v=3');
    if (!r.ok) throw new Error('assets.json');
    A.man = await r.json();
    const jobs = [];
    Object.keys(A.man.sprites).forEach((k) => jobs.push(['spr', k, 'assets/sprites/' + k + '.png']));
    Object.keys(A.man.icons).forEach((k) => jobs.push(['ico', k, ICON(k)]));
    Object.keys(A.man.bg).forEach((k) => jobs.push(['bg', k, 'assets/bg/' + k + '.png']));
    let done = 0;
    await Promise.all(jobs.map(([g, k, src]) => loadImg(src).then((img) => { A[g][k] = img; progress(++done / (jobs.length + 1)); })));
    try { await Promise.race([document.fonts.load('16px Pixel'), new Promise((r2) => setTimeout(r2, 2500))]); } catch (e) { /* без шрифта */ }
    progress(1);
  }

  // ---------- обработка спрайтов ----------
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const cloneC = (img) => { const c = mk(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return c; };
  function pixels(src, fn) {
    const c = cloneC(src), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height);
    fn(d.data); x.putImageData(d, 0, 0); return c;
  }
  function flipC(src) { const c = mk(src.width, src.height), x = c.getContext('2d'); x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0); return c; }
  const whiteC = (src) => pixels(src, (p) => { for (let i = 0; i < p.length; i += 4) if (p[i + 3]) { p[i] = 255; p[i + 1] = 250; p[i + 2] = 235; } });
  const wreckC = (src) => pixels(src, (p) => {
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 0.3 + p[i + 1] * 0.5 + p[i + 2] * 0.2) * 0.4; p[i] = g + 14; p[i + 1] = g + 9; p[i + 2] = g + 4; }
  });
  function outlineC(src, hex) {
    const sw = src.width, sh = src.height, s = cloneC(src).getContext('2d').getImageData(0, 0, sw, sh).data;
    const c = mk(sw + 2, sh + 2), x = c.getContext('2d'), out = x.createImageData(sw + 2, sh + 2), o = out.data;
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    const op = (X, Y) => X >= 0 && Y >= 0 && X < sw && Y < sh && s[(Y * sw + X) * 4 + 3] > 90;
    for (let y = 0; y < sh + 2; y++) {
      for (let X = 0; X < sw + 2; X++) {
        const sx = X - 1, sy = y - 1;
        if (op(sx, sy)) continue;
        if (op(sx - 1, sy) || op(sx + 1, sy) || op(sx, sy - 1) || op(sx, sy + 1)) { const i = (y * (sw + 2) + X) * 4; o[i] = r; o[i + 1] = g; o[i + 2] = b; o[i + 3] = 255; }
      }
    }
    x.putImageData(out, 0, 0); return c;
  }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
  }
  // перекраска синей формы в камуфляж
  function skinC(src, skin) {
    if (!skin || skin.h === undefined) return cloneC(src);
    return pixels(src, (p) => {
      for (let i = 0; i < p.length; i += 4) {
        if (!p[i + 3]) continue;
        const [h, s, l] = rgb2hsl(p[i], p[i + 1], p[i + 2]);
        if (h >= 188 && h <= 252 && s >= 0.2) {
          const c = hsl2rgb(skin.h, clamp((s * skin.s) / 0.55, 0, 1), clamp(l + skin.l, 0, 1));
          p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2];
        }
      }
    });
  }
  // ---------- кадры анимации из одного спрайта ----------
  const HIP = 0.7;
  // шаг: ниже колена одна нога уходит вперёд и чуть вверх, опорная — назад
  function legsC(src, lead, face) {
    const w = src.width, h = src.height, hip = Math.round(h * HIP), knee = Math.min(h - 1, hip + 3);
    const d = src.getContext('2d').getImageData(0, hip, w, h - hip).data;
    let mn = w, mx = -1;
    for (let y = 0; y < h - hip; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 40) { if (i < mn) mn = i; if (i > mx) mx = i; }
    const c = mk(w, h), x = c.getContext('2d');
    if (mx < 0) { x.drawImage(src, 0, 0); return c; }
    const mid = Math.round((mn + mx + 1) / 2), half = [[0, mid], [mid, w]];
    const front = face > 0 ? 1 : 0, step = lead ? 1 - front : front;
    const leg = (pi, dx, dy) => {
      const a = half[pi][0], pw = half[pi][1] - a;
      if (pw <= 0) return;
      x.drawImage(src, a, hip, pw, knee - hip, a, hip + dy, pw, knee - hip);
      x.drawImage(src, a, knee, pw, h - knee, a + dx, knee + dy, pw, h - knee);
    };
    leg(1 - step, -face, 0);
    leg(step, face, -1);
    x.drawImage(src, 0, 0, w, hip, 0, 0, w, hip);
    return c;
  }
  // вдох: корпус на пиксель ниже, ноги на месте
  function breathC(src) {
    const w = src.width, h = src.height, hip = Math.round(h * HIP), c = mk(w, h), x = c.getContext('2d');
    x.drawImage(src, 0, hip, w, h - hip, 0, hip, w, h - hip);
    x.drawImage(src, 0, 0, w, hip, 0, 1, w, hip);
    return c;
  }
  const darkC = (src) => pixels(src, (p) => { for (let i = 0; i < p.length; i += 4) { p[i] = p[i] * 0.6 + 12; p[i + 1] = p[i + 1] * 0.58 + 10; p[i + 2] = p[i + 2] * 0.55 + 8; } });
  const SPR = [{}, {}];
  let thumbs = [{}, {}];
  const skinPv = {};
  const OLC = [['#ffe066', '#ff9f1a'], ['#ff8a65', '#ff3d3d']];
  const curSkin = () => L.SKINS.find((s) => s.id === meta.skins.on) || L.SKINS[0];
  function buildTeam(team) {
    const man = A.man.sprites, skin = curSkin();
    thumbs[team] = {};
    Object.keys(L.UNITS).forEach((t) => {
      const own = team === 0 ? t : 'e_' + t, alt = team === 0 ? 'e_' + t : t;
      let img, tip;
      if (A.spr[own]) { img = cloneC(A.spr[own]); tip = man[own].tip; }
      else if (A.spr[alt]) { img = flipC(A.spr[alt]); tip = [man[alt].w - 1 - man[alt].tip[0], man[alt].tip[1]]; }
      else return;
      if (team === 0) img = skinC(img, skin);
      const veh = !!L.UNITS[t].vehicle, face = team === 0 ? 1 : -1;
      const fr = (c) => ({ img: c, white: whiteC(c), ol2: outlineC(c, OLC[team][0]), ol3: outlineC(c, OLC[team][1]) });
      const S = { img, w: img.width, h: img.height, tip, base: fr(img), wreck: veh ? wreckC(img) : null };
      if (!veh) { S.run = [fr(legsC(img, 0, face)), fr(legsC(img, 1, face))]; S.breath = fr(breathC(img)); S.dark = darkC(img); }
      SPR[team][t] = S;
    });
  }
  const thumb = (team, t) => thumbs[team][t] || (thumbs[team][t] = SPR[team][t] ? SPR[team][t].img.toDataURL() : '');
  const skinPreview = (s) => skinPv[s.id] || (skinPv[s.id] = skinC(cloneC(A.spr.rifle), s).toDataURL());
  function applySkin() { buildTeam(0); refreshPreview(false); renderChips(); }

  // ---------- пиксельные иконки интерфейса ----------
  const PAL = { k: '#0b0e07', r: '#e8382c', d: '#9e2118', w: '#ffffff', y: '#ffd84a', o: '#c98d10', g: '#3b4232', b: '#3d7bd9', l: '#dfe5cc', G: '#7ee06f' };
  const PIX = {
    heart: ['.kk.kk.', 'krrkrrk', 'krwrrrk', 'krrrrdk', '.krrdk.', '..kdk..', '...k...'],
    heart0: ['.kk.kk.', 'kggkggk', 'kgggggk', 'kgggggk', '.kgggk.', '..kgk..', '...k...'],
    star: ['....k....', '...kyk...', '...kyk...', 'kkkyyykkk', 'kyyyyyyyk', '.kyyyyyk.', '..kyyyk..', '.kyykyyk.', '.kkk.kkk.'],
    medal: ['kbbkrrk', 'kbbkrrk', '.kbkrk.', '..kyk..', '.kyyyk.', 'kyywyyk', 'kyyyyyk', '.kyyyk.', '..kkk..'],
    lock: ['..kkk..', '.k...k.', '.k...k.', 'kkkkkkk', 'kyyyyyk', 'kyykyyk', 'kyykyyk', 'kyyyyyk', 'kkkkkkk'],
    menu: ['llllllll', 'llllllll', '........', 'llllllll', 'llllllll', '........', 'llllllll', 'llllllll'],
    sndOn: ['...l.....', '..ll..l..', 'llll...l.', 'llll.l.l.', 'llll.l.l.', 'llll...l.', '..ll..l..', '...l.....'],
    sndOff: ['...l.....', '..ll.....', 'llll.r.r.', 'llll..r..', 'llll.r.r.', 'llll.....', '..ll.....', '...l.....'],
    s5: ['..y..', '.yyy.', 'yyyyy', '.yyy.', '.y.y.'],
    check: ['.....G', '....GG', 'G..GG.', 'GGGG..', '.GG...'],
  };
  const UI = {};
  let STAR = null;
  function pixC(rows, over) {
    const h = rows.length, w = rows[0].length, c = mk(w, h), x = c.getContext('2d');
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const ch = rows[y][i]; if (ch === '.') continue; x.fillStyle = (over && over[ch]) || PAL[ch]; x.fillRect(i, y, 1, 1); }
    return c;
  }
  function crateC() {
    const c = mk(22, 18), x = c.getContext('2d');
    const R = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    R('#0b0e07', 0, 2, 22, 16); R('#56653a', 1, 6, 20, 11); R('#76884a', 1, 3, 20, 3); R('#98ab60', 1, 3, 20, 1);
    R('#0b0e07', 1, 6, 20, 1); R('#435030', 1, 15, 20, 2); R('#4b5933', 6, 7, 1, 8); R('#4b5933', 15, 7, 1, 8);
    [[1, 3], [18, 3], [1, 14], [18, 14]].forEach(([a, b]) => R('#a7aba2', a, b, 3, 3));
    R('#0b0e07', 8, 0, 6, 3); R('#5c5f58', 9, 1, 4, 2);
    PIX.s5.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'y') R('#e6c229', 9 + i, 8 + j, 1, 1); }));
    return c;
  }
  function buildUi() {
    Object.keys(PIX).forEach((k) => { UI[k] = pixC(PIX[k]).toDataURL(); });
    UI.s5e = pixC(PIX.s5, { y: '#ff6a4a' }).toDataURL();
    UI.crate = crateC().toDataURL();
    STAR = [pixC(PIX.s5), pixC(PIX.s5, { y: '#ff6a4a' })];
    STAR.sh = pixC(PIX.s5, { y: '#0b0e07' });
    COV.bags = [0, 1, 2].map(bagsC); COV.block = [0, 1, 2].map(blockC);
  }
  const starsHtml = (lv, team) => (lv > 1 ? '<span class="stars">' + ('<img class="s px" src="' + (team ? UI.s5e : UI.s5) + '" alt="">').repeat(lv - 1) + '</span>' : '');
  const img = (src, cls) => `<img class="px ${cls || ''}" src="${src}" alt="">`;

  // ---------- звук (синтез WebAudio) ----------
  let AC = null, master = null, NB = null;
  function ensureAudio() {
    if (!meta || !meta.sound) return;
    try {
      if (!AC) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        AC = new C();
        const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(AC.destination);
        master = AC.createGain(); master.gain.value = 0.6; master.connect(comp);
        NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
        const d = NB.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  function tone(type, f0, f1, dur, vol, when) {
    const t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol, ftype, f0, f1, q, when, attack) {
    const t = AC.currentTime + (when || 0), s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = NB; s.loop = true;
    f.type = ftype; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  }
  const notes = (type, fs, step, dur, vol, when) => fs.forEach((f, i) => tone(type, f, f, dur, vol, (when || 0) + i * step));
  const SFX = {
    tick: () => tone('square', 1800, 1400, 0.02, 0.03),
    thunk: () => { tone('sine', 170, 55, 0.14, 0.4); noise(0.06, 0.12, 'lowpass', 1200, 300, 1); },
    lever: () => { noise(0.18, 0.1, 'bandpass', 500, 2500, 2); tone('square', 200, 420, 0.1, 0.05); },
    click: () => tone('square', 760, 620, 0.035, 0.05),
    lock: () => tone('square', 520, 780, 0.06, 0.06),
    deny: () => tone('square', 170, 120, 0.14, 0.07),
    tease: () => { tone('triangle', 300, 950, 0.75, 0.07); notes('square', [880, 880, 880, 880], 0.18, 0.04, 0.03); },
    rifle: () => { noise(0.09, 0.22, 'bandpass', 2200, 500, 0.8); tone('square', 240, 70, 0.05, 0.04); },
    mg: () => noise(0.05, 0.15, 'bandpass', 2600, 900, 1.1),
    car: () => noise(0.06, 0.17, 'bandpass', 1700, 600, 1),
    sniper: () => { noise(0.28, 0.34, 'lowpass', 6000, 250, 0.7); tone('sine', 140, 40, 0.2, 0.22); },
    rocket: () => noise(0.5, 0.16, 'bandpass', 500, 2600, 2.5, 0, 0.05),
    cannon: () => { noise(0.55, 0.42, 'lowpass', 1800, 100, 0.8); tone('sine', 95, 30, 0.45, 0.4); },
    boom: () => { noise(0.75, 0.42, 'lowpass', 1400, 70, 0.7); tone('sine', 85, 28, 0.5, 0.42); },
    bigboom: () => { noise(1.2, 0.6, 'lowpass', 1600, 55, 0.6); tone('sine', 72, 22, 0.9, 0.55); },
    jet: () => { noise(2.0, 0.22, 'bandpass', 350, 1900, 1.4, 0, 0.7); noise(2.0, 0.1, 'highpass', 3000, 6000, 0.7, 0, 0.6); },
    whistle: () => tone('sine', 1600, 450, 0.45, 0.08),
    heal: () => { tone('sine', 880, 880, 0.12, 0.05); tone('sine', 1320, 1320, 0.18, 0.04, 0.07); },
    coin: () => { tone('square', 988, 988, 0.06, 0.06); tone('square', 1319, 1319, 0.14, 0.06, 0.06); },
    pair: () => notes('square', [523, 659, 784], 0.07, 0.12, 0.06),
    merge: () => notes('triangle', [392, 523, 659, 1047], 0.06, 0.14, 0.09),
    jackpot: () => { notes('square', [523, 659, 784, 1047, 1319, 1568, 2093], 0.065, 0.16, 0.06); notes('triangle', [262, 330, 392, 523], 0.11, 0.3, 0.08, 0.05); },
    win: () => { notes('square', [523, 659, 784], 0.11, 0.14, 0.07); tone('square', 1047, 1047, 0.5, 0.07, 0.33); notes('triangle', [262, 330, 392, 523], 0.11, 0.2, 0.08); },
    lose: () => notes('triangle', [392, 330, 262, 196], 0.16, 0.26, 0.11),
    horn: () => { tone('sawtooth', 220, 220, 0.18, 0.05); tone('sawtooth', 294, 294, 0.32, 0.05, 0.16); },
    die: () => noise(0.12, 0.08, 'lowpass', 800, 200, 1),
    crate: () => { for (let i = 0; i < 7; i++) noise(0.07, 0.12, 'bandpass', 900 + i * 120, 500, 3, i * 0.19); },
    thud: () => { tone('sine', 110, 45, 0.12, 0.16); noise(0.08, 0.07, 'lowpass', 500, 150, 1); },
    ping: () => tone('sine', 2600 + Math.random() * 900, 1500, 0.14, 0.03),
    crit: () => { tone('square', 1500, 2200, 0.05, 0.035); noise(0.06, 0.07, 'highpass', 3000, 5000, 1); },
    slow: () => { tone('sine', 160, 38, 1.1, 0.3); noise(1.0, 0.12, 'lowpass', 900, 80, 0.7, 0, 0.05); },
    reveal: () => { notes('square', [784, 988, 1175, 1568], 0.06, 0.2, 0.06); noise(0.4, 0.08, 'highpass', 4000, 8000, 0.7); },
  };
  const THR = { tick: 0.035, rifle: 0.045, mg: 0.07, car: 0.08, sniper: 0.08, boom: 0.07, bigboom: 0.1, die: 0.08, heal: 0.3, coin: 0.08, rocket: 0.1, cannon: 0.1, whistle: 0.15, thud: 0.06, ping: 0.09, crit: 0.06 };
  const lastS = {};
  function sfx(n) {
    if (!meta || !meta.sound || !AC || AC.state !== 'running' || !SFX[n]) return;
    const now = AC.currentTime;
    if (THR[n] && lastS[n] && now - lastS[n] < THR[n]) return;
    lastS[n] = now;
    try { SFX[n](); } catch (e) { /* звук не критичен */ }
  }

  // ---------- частицы и эффекты ----------
  const parts = [], bullets = [], projs = [], bombs = [], emitters = [], flashes = [];
  let jet = null, shake = 0, flash = 0;
  const decal = mk(320, 240), dctx = decal.getContext('2d');
  const discs = {};
  function disc(r, col) {
    const k = r + col;
    if (discs[k]) return discs[k];
    const d = r * 2 + 1, c = mk(d, d), x = c.getContext('2d');
    x.fillStyle = col;
    for (let y = 0; y < d; y++) for (let i = 0; i < d; i++) { const dx = i - r, dy = y - r; if (dx * dx + dy * dy <= r * r + r * 0.6) x.fillRect(i, y, 1, 1); }
    return (discs[k] = c);
  }
  function part(type, x, y, vx, vy, life, size, o) {
    if (parts.length > 900) return null;
    const p = { type, x, y, vx, vy, life, max: life, size: size || 1, floor: 999, wait: 0, col: null, a: 0.55, grow: 1.3 };
    if (o) Object.assign(p, o);
    parts.push(p);
    return p;
  }
  function resetFx() {
    parts.length = 0; bullets.length = 0; projs.length = 0; bombs.length = 0; emitters.length = 0; flashes.length = 0;
    jet = null; shake = 0; flash = 0; dctx.clearRect(0, 0, 320, 240);
    pops.length = 0; cam.slow = 0; hitstop = 0;
  }
  const sprOf = (u) => SPR[u.team][u.t];
  function tipOf(u) { const S = sprOf(u); return { x: Math.round(u.x - S.w / 2) + S.tip[0], y: Math.round(u.y - S.h) + S.tip[1] }; }
  function bodyOf(u) { const S = sprOf(u); return { x: u.x, y: u.y - S.h * 0.45 }; }
  function sparks(x, y, n) { for (let i = 0; i < n; i++) part('spark', x, y, (rnd() - 0.5) * 60, -rnd() * 40, 0.12 + rnd() * 0.12, 1); }
  function flashAt(x, y, r) { flashes.push({ x, y, r: Math.min(10, Math.max(2, r)), t: 0 }); }
  function scorch(x, y, r) {
    const rx = Math.round(r * 0.45), ry = Math.max(2, Math.round(r * 0.18));
    dctx.fillStyle = '#1a1410';
    dctx.globalAlpha = 0.3; dctx.beginPath(); dctx.ellipse(Math.round(x), Math.round(y), rx, ry, 0, 0, Math.PI * 2); dctx.fill();
    dctx.globalAlpha = 0.25; dctx.beginPath(); dctx.ellipse(Math.round(x), Math.round(y), Math.max(1, Math.round(rx * 0.55)), Math.max(1, Math.round(ry * 0.55)), 0, 0, Math.PI * 2); dctx.fill();
    dctx.globalAlpha = 1;
  }
  function explode(x, y, r, big, shell) {
    const n = big ? 26 : shell ? 16 : 12;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, s = 15 + rnd() * (big ? 70 : 45);
      part('fire', x + Math.cos(a) * 2, y + Math.sin(a) * 2, Math.cos(a) * s, Math.sin(a) * s * 0.6 - 10, 0.18 + rnd() * 0.3, 1 + ((rnd() * 2) | 0));
    }
    const balls = big ? 6 : shell ? 4 : 3, br = Math.max(3, Math.round(r * (big ? 0.2 : 0.17)));
    for (let i = 0; i < balls; i++) part('ball', x + (rnd() - 0.5) * r * 0.5, y + (rnd() - 0.5) * r * 0.22 - i, (rnd() - 0.5) * 10, -6 - rnd() * 10, 0.42 + rnd() * 0.25, br, { wait: i * 0.03 });
    for (let i = 0; i < n * 0.8; i++) part('smoke', x + (rnd() - 0.5) * r * 0.6, y + (rnd() - 0.5) * r * 0.3, (rnd() - 0.5) * 16, -8 - rnd() * 14, 0.9 + rnd() * 1.2, (big ? 3 : 2) + ((rnd() * 3) | 0), { a: 0.62, col: '#86837c', wait: 0.12 });
    for (let i = 0; i < (big ? 14 : 7); i++) { const a = -Math.PI * rnd(), s = 30 + rnd() * 70; part('debris', x, y, Math.cos(a) * s, Math.sin(a) * s, 0.6 + rnd() * 0.5, 1, { floor: y + 4 + rnd() * 8 }); }
    flashAt(x, y, r * 0.6);
    scorch(x, y + 4, r);
    shake = Math.max(shake, big ? 0.45 : shell ? 0.22 : 0.12);
    if (big) { flash = Math.max(flash, 0.16); haptic('impact', 'heavy'); }
    sfx(big ? 'bigboom' : 'boom');
  }
  function casing(u) {
    const t = tipOf(u);
    part('casing', t.x - u.face * 5, t.y + 1, -u.face * (10 + rnd() * 20), -35 - rnd() * 30, 0.9, 1, { floor: u.y - 1 + rnd() * 2 });
  }
  function spawnPuff(u, delay, gold) {
    for (let i = 0; i < 7; i++) part('dust', u.x + (rnd() - 0.5) * 10, u.y - 1, (rnd() - 0.5) * 26, -rnd() * 8, 0.5 + rnd() * 0.3, 1 + ((rnd() * 2) | 0), { wait: delay });
    if (gold) for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; part('gold', u.x, u.y - 14, Math.cos(a) * 30, Math.sin(a) * 30, 0.5, 1, { wait: delay }); }
  }
  function fxJackpot() {
    const cols = ['#ffd84a', '#ff5d4a', '#52d266', '#6ec3ff', '#ffffff'];
    for (let i = 0; i < 80; i++) part('confetti', rnd() * 320, -5 - rnd() * 40, (rnd() - 0.5) * 30, 10 + rnd() * 30, 2.5 + rnd() * 1.5, 1, { col: cols[i % cols.length] });
    flash = Math.max(flash, 0.25);
  }
  function wreckEmitter(x, y, big) {
    emitters.push({ left: 9, acc: 0, every: 0.12, fn: (e) => {
      part('smoke', x + (rnd() - 0.5) * (big ? 14 : 8), y, 3 + rnd() * 4, -10 - rnd() * 8, 1.4 + rnd() * 0.8, 2 + ((rnd() * 2) | 0), { col: '#3c3a37', a: 0.5 });
      if (e.left > 4) part('fire', x + (rnd() - 0.5) * (big ? 12 : 6), y + 3, (rnd() - 0.5) * 6, -12 - rnd() * 10, 0.25 + rnd() * 0.2, 1);
    } });
  }
  // ---------- состояние бойца для отрисовки (логика его не читает) ----------
  const fxOf = (u) => u.fx || (u.fx = { hitT: -9, kdir: 0, kbig: false, die: null, inB: null, pop: null, run: null, exit: -1, cheer: -1, exh: 0 });
  function unitX(u) {
    const F = u.fx;
    let x = u.x;
    if (!F) return x;
    if (F.run) { const k = (FT - F.run.t0) / F.run.dur; if (k < 1) x = lerp(F.run.x0, u.x, Math.max(0, k)); }
    if (F.exit >= 0 && FT > F.exit) x += (FT - F.exit) * 90;
    return x;
  }
  // последний павший в команде — замедление и наезд камеры
  function lastStand(u) {
    if (mode !== 'battle' || !battle) return;
    const left = battle.units.some((o) => o !== u && o.team === u.team && !(o.fx && o.fx.die) && (o.alive || (o.fx && o.fx.inB)) && (u.team === 1 || !o.medic));
    if (left) return;
    cam.slow = 1.05; cam.fx = u.x; cam.fy = u.y - 12;
    sfx('slow'); haptic('impact', 'heavy');
  }
  function startDeath(u, blast, bl) {
    const F = fxOf(u);
    if (F.die) return;
    const S = sprOf(u);
    F.inB = null;
    if (u.vehicle) {
      const by = bodyOf(u).y;
      F.die = { t0: FT, veh: true };
      explode(u.x, by, u.t === 'tank' ? 40 : 28, u.t === 'tank', true);
      wreckEmitter(u.x, by - 4, u.t === 'tank');
      for (let i = 0; i < 4; i++) part('debris', u.x + (rnd() - 0.5) * 10, by, (rnd() - 0.5) * 130, -70 - rnd() * 90, 1.3, 2, { floor: u.y + rnd() * 6, col: i % 2 ? '#2a2d26' : '#4b5240' });
      emitters.push({ left: 0.55, acc: 0, every: 0.26, fn: () => explode(u.x + (rnd() - 0.5) * S.w * 0.5, by - 2, 12, false, false) });
      hitstop = Math.max(hitstop, 0.07);
    } else if (blast) {
      // взрыв подбрасывает и крутит
      const dir = Math.sign(u.x - blast.x) || -u.face;
      F.die = { mode: 'fly', t0: FT, cx: u.x, cy: u.y - S.h / 2, vx: dir * (30 + rnd() * 45), vy: -(85 + rnd() * 70), ang: 0, spin: dir * (8 + rnd() * 7), hits: 0, landed: false, gy: u.y };
      sfx('die');
    } else {
      // пуля: падает навзничь по ходу выстрела
      const dir = bl ? Math.sign(bl.x1 - bl.x0) || -u.face : -u.face;
      F.die = { mode: 'fall', t0: FT, px: u.x, py: u.y, ang: 0, dir, push: bl && bl.crit ? 6 : 2, landed: false, gy: u.y };
      if (bl && bl.crit) hitstop = Math.max(hitstop, 0.04);
      sfx('die');
    }
    lastStand(u);
  }
  function land(u, d, S) {
    d.landed = true; d.tl = FT;
    const side = d.mode === 'fall' ? d.dir : Math.sin(d.ang) >= 0 ? 1 : -1;
    if (d.mode === 'fall') d.cx = d.px + side * (S.h / 2);
    d.ang = side * (Math.PI / 2);
    d.cy = d.gy - Math.round(S.w * 0.27);
    dctx.globalAlpha = 0.12; dctx.fillStyle = '#2a2018'; dctx.fillRect(Math.round(d.cx - S.h * 0.3), Math.round(d.gy - 1), Math.round(S.h * 0.6), 2); dctx.globalAlpha = 1;
    for (let i = 0; i < 5; i++) part('dust', d.cx + (rnd() - 0.5) * S.h * 0.8, d.gy - 1, (rnd() - 0.5) * 26, -rnd() * 6, 0.45 + rnd() * 0.3, 1 + ((rnd() * 2) | 0));
    sfx('thud');
  }
  function updateUnitsFx(dt) {
    const b = mode !== 'spin' && battle ? battle : preview;
    if (!b) return;
    for (const u of b.units) {
      const S = sprOf(u);
      if (!S) continue;
      const F = u.fx;
      if (u.vehicle && !(F && F.die)) {
        const G = fxOf(u);
        const mv = (mode === 'battle' && u.moving && u.alive) || (G.run && FT < G.run.t0 + G.run.dur) || (G.exit >= 0 && FT > G.exit);
        G.exh += dt;
        if (G.exh > (mv ? 0.08 : 0.45)) { G.exh = 0; part('smoke', unitX(u) - u.face * S.w * 0.46, u.y - 6, -u.face * (5 + rnd() * 8), -4 - rnd() * 5, 0.6 + rnd() * 0.4, 1, { a: 0.32, col: '#6d6a64' }); }
      }
      const d = F && F.die;
      if (!d || d.landed || d.veh) continue;
      if (d.mode === 'fall') {
        const k = Math.min(1, (FT - d.t0) / 0.32);
        d.ang = d.dir * (Math.PI / 2) * k * k;
        d.px = u.x + d.dir * d.push * k;
        d.py = d.gy - Math.round(S.w * 0.27) * k;
        if (k >= 1) land(u, d, S);
      } else {
        d.vy += 430 * dt; d.cx += d.vx * dt; d.cy += d.vy * dt; d.ang += d.spin * dt;
        const ca = Math.abs(Math.cos(d.ang)), sa = Math.abs(Math.sin(d.ang));
        const floor = d.gy - (ca * S.h * 0.5 + sa * S.w * 0.27);
        if (d.cy >= floor && d.vy > 0) {
          d.cy = floor; d.hits++;
          if (d.hits >= 2 || d.vy < 70) land(u, d, S);
          else { d.vy *= -0.3; d.vx *= 0.5; d.spin *= 0.45; part('dust', d.cx, d.gy - 1, 0, -3, 0.4, 2); }
        }
      }
    }
  }

  // ---------- укрытия ----------
  const COV = {};
  function bagsC(st) {
    const c = mk(25, 12), x = c.getContext('2d');
    const bag = (a, b) => {
      x.fillStyle = '#4a3b22'; x.fillRect(a + 1, b, 5, 4); x.fillRect(a, b + 1, 7, 2);
      x.fillStyle = '#b89a5e'; x.fillRect(a + 1, b + 1, 5, 2);
      x.fillStyle = '#dcc48c'; x.fillRect(a + 2, b + 1, 3, 1);
      x.fillStyle = '#8a7142'; x.fillRect(a + 1, b + 2, 5, 1);
    };
    if (st === 2) { bag(1, 8); bag(9, 8); bag(16, 9); x.fillStyle = '#8a7142'; x.fillRect(0, 11, 25, 1); return c; }
    [0, 6, 12, 18].forEach((a) => bag(a, 8));
    if (st === 0) { [3, 9, 15].forEach((a) => bag(a, 5)); bag(6, 2); bag(12, 2); }
    else { bag(3, 5); bag(9, 5); x.fillStyle = '#b89a5e'; x.fillRect(16, 7, 2, 1); x.fillRect(19, 6, 1, 1); }
    return c;
  }
  function blockC(st) {
    const c = mk(22, 13), x = c.getContext('2d');
    const R = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    if (st === 2) { R('#2e2e2a', 1, 9, 20, 4); R('#8d8d86', 2, 10, 7, 2); R('#a3a39a', 12, 10, 6, 2); R('#6d6d66', 3, 12, 15, 1); return c; }
    R('#2e2e2a', 3, 0, 16, 13); R('#2e2e2a', 0, 5, 22, 8);
    R('#a3a39a', 4, 1, 14, 11); R('#a3a39a', 1, 6, 20, 6);
    R('#c9c9bf', 4, 1, 14, 1); R('#77776f', 1, 11, 20, 1);
    for (let i = 0; i < 7; i++) R(i % 2 ? '#1f1f1c' : '#e8c229', 4 + i * 2, 3, 2, 2);
    if (st === 1) { x.clearRect(14, 0, 8, 4); R('#2e2e2a', 14, 4, 4, 1); R('#5d5d57', 7, 7, 1, 3); R('#5d5d57', 8, 9, 1, 2); R('#5d5d57', 15, 8, 2, 1); }
    return c;
  }
  function drawCover(c) {
    const set = COV[c.kind];
    if (!set) return;
    const im = set[c.hp <= 0 ? 2 : c.hp < c.maxHp * 0.5 ? 1 : 0];
    ctx.drawImage(im, Math.round(c.x - im.width / 2), Math.round(c.y - im.height));
  }
  function coverFx(c, dead) {
    const col = c.kind === 'block' ? '#a3a39a' : '#b89a5e';
    for (let i = 0; i < (dead ? 16 : 5); i++) {
      const a = -Math.PI * rnd(), s = 20 + rnd() * (dead ? 75 : 40);
      part('debris', c.x + (rnd() - 0.5) * 16, c.y - 6, Math.cos(a) * s, Math.sin(a) * s - 10, 0.8 + rnd() * 0.6, dead && i % 3 === 0 ? 2 : 1, { floor: c.y - 1 + rnd() * 6, col });
    }
    for (let i = 0; i < (dead ? 9 : 3); i++) part('dust', c.x + (rnd() - 0.5) * 14, c.y - 4, (rnd() - 0.5) * 30, -rnd() * 14, 0.6 + rnd() * 0.5, 2);
    if (dead) sfx('thud');
  }

  // ---------- цифры урона (пиксельный шрифт 3×5) ----------
  const GL = {
    '0': ['111', '101', '101', '101', '111'], '1': ['110', '010', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
    '3': ['111', '001', '011', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
    '9': ['111', '101', '111', '001', '111'], '+': ['000', '010', '111', '010', '000'], '!': ['010', '010', '010', '000', '010'],
  };
  const txtCache = new Map();
  function txtC(s, col) {
    const k = s + col;
    let c = txtCache.get(k);
    if (c) return c;
    if (txtCache.size > 400) txtCache.clear();
    c = mk(s.length * 4 + 2, 8);
    const x = c.getContext('2d');
    const put = (ox, oy, fill) => {
      x.fillStyle = fill;
      for (let i = 0; i < s.length; i++) {
        const g = GL[s[i]];
        if (!g) continue;
        for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r][q] === '1') x.fillRect(1 + i * 4 + q + ox, 1 + r + oy, 1, 1);
      }
    };
    [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]].forEach(([a, b]) => put(a, b, '#0b0e07'));
    put(0, 0, col);
    txtCache.set(k, c);
    return c;
  }
  const pops = [];
  // d — урон врагу, h — урон нам, c — крит, b — крупный взрыв, g — лечение
  const POP = { d: ['#fff3d6', 1], h: ['#ff9a8a', 1], c: ['#ffd84a', 2], b: ['#ffb43a', 2], g: ['#8ef07c', 1] };
  function popNum(u, val, kind) {
    if (!(val >= 0.5)) return;
    const S = sprOf(u);
    if (!S) return;
    const F = fxOf(u), p0 = F.pop;
    // частые попадания по одной цели складываются в одно растущее число
    if (p0 && p0.kind === kind && FT - p0.born < 0.3 && pops.indexOf(p0) >= 0) { p0.val += val; p0.born = FT; if (p0.t > 0.1) p0.t = 0.1; return; }
    const big = kind === 'b';
    const p = { x: unitX(u) + (rnd() - 0.5) * (big ? 22 : 6), y: u.y - S.h - 2 - (big ? rnd() * 12 : 0), val, kind, t: 0, born: FT, life: POP[kind][1] > 1 ? 0.9 : 0.7 };
    pops.push(p); F.pop = p;
    if (pops.length > 70) pops.shift();
  }
  function drawPops() {
    for (const p of pops) {
      const cfg = POP[p.kind], v = Math.round(p.val);
      const im = txtC((p.kind === 'g' ? '+' : '') + v + (p.kind === 'c' ? '!' : ''), cfg[0]);
      const sc = cfg[1], rise = p.t < 0.1 ? p.t * 70 : 7 + (p.t - 0.1) * 9;
      ctx.globalAlpha = p.t > p.life - 0.2 ? Math.max(0, (p.life - p.t) / 0.2) : 1;
      ctx.drawImage(im, Math.round(p.x - (im.width * sc) / 2), Math.round(p.y - rise - im.height * sc), im.width * sc, im.height * sc);
    }
    ctx.globalAlpha = 1;
  }
  const shadows = {};
  function shadowC(w) {
    w = Math.max(4, Math.round(w));
    if (shadows[w]) return shadows[w];
    const c = mk(w, 3), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(1, 0, w - 2, 3); x.fillRect(0, 1, w, 1);
    return (shadows[w] = c);
  }
  function drawShadow(u) {
    const S = sprOf(u);
    if (!S) return;
    const d = u.fx && u.fx.die;
    if (d && d.landed) return;
    let x = unitX(u), w = u.vehicle ? S.w * 0.82 : S.w * 0.56;
    if (d && d.mode === 'fly') { x = d.cx; w *= clamp(1 - (d.gy - d.cy) / 90, 0.35, 1); }
    else if (d && d.mode === 'fall') x = d.px;
    const im = shadowC(w);
    ctx.drawImage(im, Math.round(x - im.width / 2), Math.round(u.y - 2));
  }
  function onEvent(e) {
    switch (e.k) {
      case 'shot': {
        const a = tipOf(e.u);
        let x1, y1;
        if (e.cv) { x1 = e.cv.x + (rnd() - 0.5) * 8; y1 = e.cv.y - 6 - rnd() * 3; }
        else { const b = bodyOf(e.t); x1 = b.x + (rnd() - 0.5) * 4; y1 = b.y + (rnd() - 0.5) * 6; }
        const bl = { x0: a.x, y0: a.y, x1, y1, t: 0, dur: Math.max(0.04, Math.hypot(x1 - a.x, y1 - a.y) / 520), big: e.u.t === 'sniper', crit: !!e.crit, tgt: e.t, dmg: e.dmg || 0, cv: e.cv || null, kill: false };
        bullets.push(bl);
        fxOf(e.t).inB = bl;
        if (!e.u.vehicle) casing(e.u);
        if (!e.u.vehicle && rnd() < 0.5) part('smoke', a.x + e.u.face * 2, a.y, e.u.face * 8, -5, 0.3 + rnd() * 0.2, 1, { a: 0.28, grow: 1.6 });
        if (e.u.t === 'sniper') part('smoke', a.x, a.y, e.u.face * 6, -4, 0.5, 1, { a: 0.4 });
        sfx(e.u.t === 'mg' ? 'mg' : e.u.t === 'sniper' ? 'sniper' : e.u.t === 'car' ? 'car' : 'rifle');
        break;
      }
      case 'rocket': case 'shell': {
        const a = tipOf(e.u), b = bodyOf(e.t);
        projs.push({ kind: e.k, x0: a.x, y0: a.y, tgt: e.t, tx: b.x, ty: b.y, t: 0, dur: e.eta, x: a.x, y: a.y, dx: e.u.face, trail: 0 });
        if (e.k === 'shell') {
          for (let i = 0; i < 6; i++) part('smoke', a.x + e.u.face * 3, a.y, e.u.face * (10 + rnd() * 20), (rnd() - 0.5) * 10, 0.7 + rnd() * 0.4, 2);
          for (let i = 0; i < 5; i++) part('dust', e.u.x + e.u.face * (8 + rnd() * 14), e.u.y - 1, e.u.face * (10 + rnd() * 20), -rnd() * 6, 0.5 + rnd() * 0.3, 2);
          flashAt(a.x + e.u.face * 3, a.y, 5); shake = Math.max(shake, 0.12); sfx('cannon');
        } else {
          for (let i = 0; i < 4; i++) part('smoke', a.x - e.u.face * 14, a.y + 1, -e.u.face * (14 + rnd() * 16), (rnd() - 0.5) * 8, 0.6, 1, { a: 0.45 });
          sfx('rocket');
        }
        break;
      }
      case 'boom': explode(e.x, e.y - 4, e.r, !!e.big, !!e.shell); break;
      case 'hurt': {
        const F = fxOf(e.u);
        F.hitT = FT; F.flashA = 0.8; F.kdir = Math.sign(e.u.x - e.x) || 1; F.kbig = true;
        popNum(e.u, e.dmg, e.u.team === 1 ? (e.dmg >= 40 ? 'b' : 'd') : 'h');
        break;
      }
      case 'heal': part('plus', e.t.x + (rnd() - 0.5) * 6, e.t.y - sprOf(e.t).h + 4, 0, -14, 0.7, 1); popNum(e.t, e.amt || 0, 'g'); sfx('heal'); break;
      case 'die': {
        const F = fxOf(e.u);
        // смерть от пули показываем, когда пуля долетит
        if (!e.blast && F.inB && bullets.indexOf(F.inB) >= 0) F.inB.kill = true;
        else startDeath(e.u, e.blast);
        break;
      }
      case 'coverhit': coverFx(e.c, false); break;
      case 'coverdie': coverFx(e.c, true); break;
      case 'jet': jet = { t: 0, dur: 1.7, tr: 0 }; sfx('jet'); break;
      case 'bombfall': bombs.push({ x: e.x, y: e.y, t: 0, dur: e.eta }); sfx('whistle'); break;
      default: break;
    }
  }
  const jetPos = () => { const k = jet.t / jet.dur; return { x: lerp(-40, 360, k), y: 34 - Math.sin(k * Math.PI) * 6 }; };
  const AMB = { town: [[189, 46]], industry: [[161, 44], [173, 41], [223, 19], [238, 29]], base: [] };
  let ambAcc = 0, moteAcc = 0;
  function ambient(dt) {
    const key = bgKey();
    ambAcc += dt;
    if (ambAcc > 0.22) {
      ambAcc = 0;
      (AMB[key] || []).forEach(([x, y]) => part('smoke', x + (rnd() - 0.5) * 2, y, 2 + rnd() * 3, -6 - rnd() * 4, 2.6 + rnd(), 2, { a: 0.26, col: key === 'industry' ? '#8a8780' : '#9a958c', grow: 2.2 }));
    }
    moteAcc += dt;
    if (moteAcc > 0.35) { moteAcc = 0; part('mote', -2, 60 + rnd() * 170, 10 + rnd() * 14, (rnd() - 0.5) * 3, 30, 1, { a: 0.35, col: '#e9dfc4' }); }
  }
  function updateFx(dt) {
    if (dt <= 0) return;
    let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.wait > 0) { p.wait -= dt; parts[w++] = p; continue; }
      p.life -= dt;
      if (p.life <= 0) continue;
      switch (p.type) {
        case 'smoke': p.vx = p.vx * (1 - 0.9 * dt) + 5 * dt; p.vy = p.vy * (1 - 0.7 * dt) - 4 * dt; break;
        case 'fire': p.vx *= 1 - 3 * dt; p.vy = p.vy * (1 - 3 * dt) - 26 * dt; break;
        case 'ball': p.vx *= 1 - 2 * dt; p.vy = p.vy * (1 - 1.5 * dt) - 6 * dt; break;
        case 'debris': case 'casing': p.vy += 230 * dt; break;
        case 'spark': p.vy += 140 * dt; break;
        case 'dust': p.vx *= 1 - 2.5 * dt; p.vy = p.vy * (1 - 2.5 * dt) - 2 * dt; break;
        case 'confetti': p.vy = Math.min(p.vy + 70 * dt, 40); p.vx *= 1 - 0.8 * dt; break;
        default: break;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if ((p.type === 'debris' || p.type === 'casing') && p.y > p.floor) {
        p.y = p.floor;
        if (p.vy > 0) { p.vy *= -0.35; p.vx *= 0.5; }
        if (Math.abs(p.vy) < 12) p.vy = 0;
      }
      if (p.x < -20 || p.x > 340) continue;
      parts[w++] = p;
    }
    parts.length = w;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.t += dt;
      if (b.t < b.dur) continue;
      bullets.splice(i, 1);
      if (b.cv) {
        for (let j = 0; j < 3; j++) part('debris', b.x1, b.y1, -Math.sign(b.x1 - b.x0) * (8 + rnd() * 22), -10 - rnd() * 30, 0.5 + rnd() * 0.3, 1, { floor: b.cv.y - 1, col: b.cv.kind === 'block' ? '#c9c9bf' : '#dcc48c' });
        part('dust', b.x1, b.y1, (rnd() - 0.5) * 10, -6, 0.4, 1);
        sfx('ping');
      } else sparks(b.x1, b.y1, b.crit ? 5 : 2);
      const u = b.tgt;
      if (!u) continue;
      const F = fxOf(u);
      if (F.inB === b) F.inB = null;
      if (FT - F.hitT > 0.09) { F.hitT = FT; F.flashA = clamp(b.dmg / (u.maxHp * 0.12), 0.3, 0.8); }
      F.kdir = Math.sign(b.x1 - b.x0) || 1; F.kbig = b.crit;
      popNum(u, b.dmg, b.crit ? 'c' : u.team === 1 ? 'd' : 'h');
      if (b.crit) sfx('crit');
      if (b.kill) startDeath(u, null, b);
    }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > pops[i].life) pops.splice(i, 1); }
    updateUnitsFx(dt);
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      p.t += dt;
      if (p.tgt && p.tgt.alive) { const bo = bodyOf(p.tgt); p.tx = bo.x; p.ty = bo.y; }
      const k = clamp(p.t / p.dur, 0, 1);
      const nx = lerp(p.x0, p.tx, k), ny = lerp(p.y0, p.ty, k) - (p.kind === 'rocket' ? Math.sin(k * Math.PI) * 6 : 0);
      p.dx = nx - p.x || p.dx; p.x = nx; p.y = ny;
      if (p.kind === 'rocket') {
        p.trail += dt;
        while (p.trail > 0.018) { p.trail -= 0.018; part('smoke', p.x, p.y, (rnd() - 0.5) * 6, (rnd() - 0.5) * 6, 0.45 + rnd() * 0.3, 1, { a: 0.5 }); }
      }
      if (k >= 1) projs.splice(i, 1);
    }
    for (let i = bombs.length - 1; i >= 0; i--) { bombs[i].t += dt; if (bombs[i].t >= bombs[i].dur + 0.05) bombs.splice(i, 1); }
    if (jet) {
      jet.t += dt;
      if (jet.t > jet.dur) jet = null;
      else { jet.tr += dt; while (jet.tr > 0.03) { jet.tr -= 0.03; const jp = jetPos(); part('smoke', jp.x - 14, jp.y + 2, -10, 0, 0.5, 1, { a: 0.35, col: '#d9d9d2' }); } }
    }
    for (let i = emitters.length - 1; i >= 0; i--) {
      const e = emitters[i];
      e.left -= dt;
      if (e.left <= 0) { emitters.splice(i, 1); continue; }
      e.acc += dt;
      while (e.acc > e.every) { e.acc -= e.every; e.fn(e); }
    }
    ambient(dt);
    if (shake > 0) shake = Math.max(0, shake - dt);
    if (flash > 0) flash = Math.max(0, flash - dt * 4);
    for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t > 0.12) flashes.splice(i, 1); }
  }

  // ---------- отрисовка поля ----------
  function bgKey() {
    const s = run && run.phase !== 'over' && run.phase !== 'won' ? run.stage : 0;
    return L.STAGES[clamp(s, 0, L.STAGES.length - 1)].bg;
  }
  function muzzle(x, y, u) {
    const s = u.t === 'tank' ? 3 : u.t === 'sniper' || u.t === 'rpg' || u.t === 'car' ? 2 : 1;
    const cx = x + u.face * 2 * s, cy = y;
    ctx.fillStyle = '#ff9d2a';
    ctx.fillRect(cx - 2 * s, cy - s + 1, 4 * s + 1, 2 * s - 1);
    ctx.fillRect(cx - s + 1, cy - 2 * s, 2 * s - 1, 4 * s + 1);
    ctx.fillStyle = '#fffbe0';
    ctx.fillRect(cx - s, cy, 2 * s + 1, 1);
    ctx.fillRect(cx, cy - s, 1, 2 * s + 1);
  }
  function drawDead(u, S, F) {
    const d = F.die;
    if (d.veh) {
      const k = FT - d.t0, hop = k < 0.42 ? Math.round(Math.sin((k / 0.42) * Math.PI) * 7) : 0;
      ctx.drawImage(S.wreck, Math.round(u.x - S.w / 2), Math.round(u.y - S.h) - hop);
      return;
    }
    ctx.save();
    if (d.landed) {
      const age = FT - d.tl;
      if (age > 2) { ctx.restore(); return; }
      ctx.globalAlpha = age < 1.2 ? 1 : 1 - (age - 1.2) / 0.8;
      ctx.translate(Math.round(d.cx), Math.round(d.cy)); ctx.rotate(d.ang);
      ctx.drawImage(S.dark, -Math.round(S.w / 2), -Math.round(S.h / 2));
    } else if (d.mode === 'fall') {
      ctx.translate(Math.round(d.px), Math.round(d.py)); ctx.rotate(d.ang);
      ctx.drawImage(S.base.img, -Math.round(S.w / 2), -S.h);
    } else {
      ctx.translate(Math.round(d.cx), Math.round(d.cy)); ctx.rotate(d.ang);
      ctx.drawImage(S.base.img, -Math.round(S.w / 2), -Math.round(S.h / 2));
    }
    ctx.restore();
  }
  function drawUnit(u, tt, live) {
    const S = sprOf(u);
    if (!S) return;
    const F = fxOf(u);
    if (F.die) { drawDead(u, S, F); return; }
    const fight = live && mode === 'battle';
    let moving = fight && u.alive && u.moving;
    if (F.run) {
      if (FT < F.run.t0 + F.run.dur) moving = true;
      else if (!F.run.done) { F.run.done = true; spawnPuff(u, 0, F.run.gold); }
    }
    if (F.exit >= 0 && FT > F.exit) moving = true;
    let fr = S.base, ox = 0, oy = 0;
    const ph = tt + u.id * 0.37;
    if (u.vehicle) { if (moving) oy = Math.floor(ph * 12) % 2 ? -1 : 0; }
    else if (moving) {
      const f = Math.floor(ph * (fight ? 8 : 11)) % 4;
      fr = f === 0 ? S.run[0] : f === 2 ? S.run[1] : S.base;
      if (f % 2) oy = -1;
    } else if (F.cheer >= 0 && FT >= F.cheer) {
      const k = FT - F.cheer;
      oy = -Math.round(Math.abs(Math.sin(k * 9)) * 4);
      if (oy < -1) fr = S.run[Math.floor(k * 3) % 2];
    } else if ((tt * 0.7 + u.id * 0.29) % 1 < 0.4) fr = S.breath;
    if (fight && tt - u.shotAt < 0.07 && !u.medic) ox = -u.face * (u.t === 'tank' ? 2 : 1);
    if (FT - F.hitT < 0.1) ox += F.kdir * (F.kbig ? 2 : 1);
    const x = Math.round(unitX(u) - S.w / 2) + ox, y = Math.round(u.y - S.h) + oy;
    if (u.lv >= 2) ctx.drawImage(u.lv >= 3 ? fr.ol3 : fr.ol2, x - 1, y - 1);
    ctx.drawImage(fr.img, x, y);
    if (FT - F.hitT < 0.07) { ctx.globalAlpha = F.flashA || 0.75; ctx.drawImage(fr.white, x, y); ctx.globalAlpha = 1; }
    if (fight && !u.medic && tt - u.shotAt < (u.proj ? 0.08 : 0.055)) muzzle(x + S.tip[0], y + S.tip[1], u);
  }
  function drawMarks(u) {
    const S = sprOf(u);
    if (!S) return;
    const F = u.fx;
    if (F && F.run && FT < F.run.t0 + F.run.dur) return;
    if (F && F.exit >= 0 && FT > F.exit) return;
    const ux = unitX(u), top = Math.round(u.y - S.h) - 2;
    // начало штурма: враги замечают атаку
    if (u.team === 1 && mode === 'battle' && battle && vbt < 0.9) {
      if (battle.fx0 === undefined) battle.fx0 = Math.min.apply(null, battle.units.filter((o) => o.team === 1).map((o) => o.x));
      const k = u.x > battle.fx0 + 14 ? -1 : vbt - (u.y - 150) * 0.004;
      if (k > 0 && k < 0.7) { const im = txtC('!', '#ff5d4a'), j = k < 0.12 ? Math.round((0.12 - k) * 40) : 0; ctx.drawImage(im, Math.round(ux - im.width), top - 22 - j, im.width * 2, im.height * 2); }
    }
    if (u.lv >= 2) {
      const n = u.lv - 1, w = n * 6 - 1, x0 = Math.round(ux - w / 2);
      for (let i = 0; i < n; i++) { ctx.drawImage(STAR.sh, x0 + i * 6 + 1, top - 4); ctx.drawImage(STAR[u.team], x0 + i * 6, top - 5); }
    }
    if (u.alive && u.hp < u.maxHp) {
      const w = u.vehicle ? (u.t === 'tank' ? 30 : 20) : 12, x0 = Math.round(ux - w / 2), y0 = top - (u.lv >= 2 ? 8 : 1);
      ctx.fillStyle = '#0b0e07'; ctx.fillRect(x0 - 1, y0 - 1, w + 2, 3);
      ctx.fillStyle = u.team ? '#e2483a' : '#5fd35a'; ctx.fillRect(x0, y0, Math.max(1, Math.round((w * u.hp) / u.maxHp)), 1);
    }
  }
  function drawBullets() {
    for (const b of bullets) {
      const k = clamp(b.t / b.dur, 0, 1), x = lerp(b.x0, b.x1, k), y = lerp(b.y0, b.y1, k);
      const dx = b.x1 - b.x0, dy = b.y1 - b.y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      ctx.fillStyle = b.big || b.crit ? '#fff6d0' : '#ffe27a';
      for (let i = 0; i < (b.big ? 7 : b.crit ? 5 : 3); i++) ctx.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1);
    }
  }
  function drawProjs() {
    for (const p of projs) {
      const x = Math.round(p.x), y = Math.round(p.y), dir = p.dx >= 0 ? 1 : -1;
      if (p.kind === 'rocket') {
        ctx.fillStyle = '#3d4a2a'; for (let i = 0; i < 4; i++) ctx.fillRect(x - dir * i, y, 1, 1);
        ctx.fillStyle = '#c8d0b0'; ctx.fillRect(x + dir, y, 1, 1);
        ctx.fillStyle = Math.floor(T * 30) % 2 ? '#ffb43a' : '#fff3b0'; ctx.fillRect(x - dir * 4, y, 1, 1);
      } else {
        ctx.fillStyle = '#ffb43a'; ctx.fillRect(x - dir * 3, y, 2, 1);
        ctx.fillStyle = '#fff3b0'; ctx.fillRect(x - 1, y, 3, 1);
      }
    }
  }
  function drawFlashes() {
    for (const f of flashes) {
      const k = 1 - f.t / 0.12, r = Math.max(1, Math.round(f.r * (0.6 + 0.4 * k)));
      ctx.globalAlpha = 0.85 * k; ctx.drawImage(disc(r, '#fff1b8'), Math.round(f.x) - r, Math.round(f.y) - r);
    }
    ctx.globalAlpha = 1;
  }
  function drawParts() {
    for (const p of parts) {
      if (p.wait > 0) continue;
      const k = p.life / p.max, x = Math.round(p.x), y = Math.round(p.y);
      switch (p.type) {
        case 'smoke': {
          const r = Math.max(1, Math.round(p.size * (1 + (1 - k) * p.grow)));
          ctx.globalAlpha = p.a * Math.min(1, k * 1.6); ctx.drawImage(disc(r, p.col || '#77756e'), x - r, y - r); break;
        }
        case 'dust': { const r = Math.max(1, Math.round(p.size * (2 - k))); ctx.globalAlpha = 0.5 * k; ctx.drawImage(disc(r, '#b9a88b'), x - r, y - r); break; }
        case 'ball': {
          const r = Math.max(1, Math.round(p.size * (0.7 + (1 - k) * 0.8)));
          const col = k > 0.9 ? '#fff3b0' : k > 0.66 ? '#ffc93a' : k > 0.42 ? '#ff8a1e' : k > 0.26 ? '#c8441b' : '#5f5a54';
          ctx.globalAlpha = k > 0.26 ? 1 : k * 3.2;
          ctx.drawImage(disc(r, col), x - r, y - r);
          if (k > 0.45) { const r2 = Math.max(1, Math.round(r * 0.55)); ctx.drawImage(disc(r2, k > 0.7 ? '#fffbe0' : '#ffd84a'), x - r2, y - r2 - 1); }
          break;
        }
        case 'fire': ctx.globalAlpha = 1; ctx.fillStyle = k > 0.75 ? '#fff3b0' : k > 0.5 ? '#ffd34d' : k > 0.25 ? '#ff8c1a' : '#d8441b'; ctx.fillRect(x, y, p.size, p.size); break;
        case 'debris': ctx.globalAlpha = Math.min(1, k * 3); ctx.fillStyle = p.col || '#3b3228'; ctx.fillRect(x, y, p.size, p.size); break;
        case 'casing': ctx.globalAlpha = Math.min(1, k * 3); ctx.fillStyle = '#e8b840'; ctx.fillRect(x, y, 1, 1); break;
        case 'spark': ctx.globalAlpha = 1; ctx.fillStyle = k > 0.5 ? '#fff6c0' : '#ffb43a'; ctx.fillRect(x, y, 1, 1); break;
        case 'gold': ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = k > 0.5 ? '#fff3a0' : '#ffc61a'; ctx.fillRect(x, y, 1, 1); break;
        case 'confetti': ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = p.col; ctx.fillRect(x, y, 2, 1 + (Math.floor(p.life * 8) % 2)); break;
        case 'mote': ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(p.life * 3)); ctx.fillStyle = p.col; ctx.fillRect(x, y, 1, 1); break;
        case 'plus':
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.fillStyle = '#0b0e07'; ctx.fillRect(x - 2, y - 1, 5, 3); ctx.fillRect(x - 1, y - 2, 3, 5);
          ctx.fillStyle = '#7ee06f'; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3);
          break;
        default: break;
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawBombs() {
    for (const b of bombs) {
      const k = clamp(b.t / b.dur, 0, 1), bx = Math.round(b.x), by = Math.round(b.y);
      if (Math.floor(b.t * 12) % 2 === 0) { ctx.fillStyle = '#ff3d2e'; for (let i = -2; i <= 2; i++) { ctx.fillRect(bx + i, by + i, 1, 1); ctx.fillRect(bx + i, by - i, 1, 1); } }
      if (k >= 1) continue;
      const y = Math.round(lerp(-12, b.y - 6, k * k));
      ctx.fillStyle = '#0b0e07'; ctx.fillRect(bx - 1, y - 3, 3, 6); ctx.fillRect(bx - 2, y - 5, 5, 2);
      ctx.fillStyle = '#5a6352'; ctx.fillRect(bx, y - 2, 1, 4);
    }
  }
  function drawJet() {
    if (!jet || !A.ico.air) return;
    const p = jetPos(), im = A.ico.air;
    ctx.globalAlpha = 0.2; ctx.fillStyle = '#000';
    ctx.fillRect(Math.round(p.x - 12), 213, 24, 2); ctx.fillRect(Math.round(p.x - 7), 212, 14, 4);
    ctx.globalAlpha = 1;
    ctx.drawImage(im, Math.round(p.x - im.width / 2), Math.round(p.y - im.height / 2));
  }
  function depthOf(it) {
    if (it.kind) return it.y;
    const d = it.fx && it.fx.die;
    return d && (d.landed || d.veh) ? it.y - 1000 : it.y;
  }
  const items = [];
  function draw() {
    const live = mode !== 'spin' && !!battle;
    const b = live ? battle : preview, tt = live ? vbt : T;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b0e07'; ctx.fillRect(0, 0, 320, 240);
    const bg = A.bg[bgKey()];
    if (bg) ctx.drawImage(bg, 0, 0);
    ctx.drawImage(decal, 0, 0);
    if (b) {
      const cov = b.cover || [];
      ctx.globalAlpha = 0.26;
      for (const u of b.units) drawShadow(u);
      for (const c of cov) if (c.hp > 0) ctx.drawImage(shadowC(22), Math.round(c.x - 11), c.y - 2);
      ctx.globalAlpha = 1;
      items.length = 0;
      for (const u of b.units) items.push(u);
      for (const c of cov) items.push(c);
      items.sort((p, q) => depthOf(p) - depthOf(q));
      for (const it of items) { if (it.kind) drawCover(it); else drawUnit(it, tt, live); }
      for (const u of b.units) if (!(u.fx && u.fx.die)) drawMarks(u);
    }
    drawBullets(); drawProjs(); drawFlashes(); drawParts(); drawBombs(); drawJet(); drawPops();
    blit();
  }
  // камера: в бою сама приближается к линии огня, на последнем убийстве — наезд и замедление
  function updateCam(rdt) {
    let tz = 1, tcx = 160;
    if (mode !== 'spin' && battle && !jet && !bombs.length) {
      let mn = 1e9, mx = -1e9;
      const pass = (backToo) => {
        for (const u of battle.units) {
          if (u.back && !backToo) continue;
          const d = u.fx && u.fx.die;
          if (d && (d.landed || d.veh)) continue;
          if (!d && !u.alive && !(u.fx && u.fx.inB)) continue;
          const x = d && d.mode === 'fly' ? d.cx : u.x;
          if (x < mn) mn = x;
          if (x > mx) mx = x;
        }
      };
      pass(false);
      if (mx < mn) pass(true);
      if (mx >= mn) { tz = clamp(330 / (mx - mn + 120), 1, 1.4); tcx = (mn + mx) / 2; }
    }
    if (cam.slow > 0) { cam.slow -= rdt; tz = 1.75; tcx = cam.fx; }
    const k = 1 - Math.exp(-rdt * (cam.slow > 0 ? 7 : 1.7));
    cam.z += (tz - cam.z) * k; cam.cx += (tcx - cam.cx) * k;
    cam.bars += ((cam.slow > 0 ? 1 : 0) - cam.bars) * (1 - Math.exp(-rdt * 10));
  }
  function blit() {
    const z = cam.z, vw = 320 / z, vh = 240 / z;
    let vx = clamp(cam.cx - vw / 2, 0, 320 - vw), vy = 240 - vh;
    if (shake > 0) { const m = Math.min(3, Math.ceil(shake * 8)); vx += (rnd() * 2 - 1) * m; vy += (rnd() * 2 - 1) * m * 0.6; }
    vx = Math.round(vx * 2) / 2; vy = Math.round(vy * 2) / 2;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.imageSmoothingEnabled = false;
    sctx.globalAlpha = 1;
    sctx.fillStyle = '#0b0e07'; sctx.fillRect(0, 0, 640, 480);
    sctx.drawImage(wc, vx, vy, vw, vh, 0, 0, 640, 480);
    if (flash > 0) { sctx.globalAlpha = Math.min(1, flash); sctx.fillStyle = '#fff6dc'; sctx.fillRect(0, 0, 640, 480); }
    if (cam.bars > 0.01) { sctx.globalAlpha = 1; sctx.fillStyle = '#0b0e07'; const h = Math.round(cam.bars * 34); sctx.fillRect(0, 0, 640, h); sctx.fillRect(0, 480 - h, 640, h); }
    if (fade > 0.01) { sctx.globalAlpha = fade; sctx.fillStyle = '#0b0e07'; sctx.fillRect(0, 0, 640, 480); }
    sctx.globalAlpha = 1;
  }

  // ---------- раскладка ----------
  function fit() {
    const H = window.innerHeight || document.documentElement.clientHeight;
    const W = el.app.clientWidth || 360;
    if (!busy) el.reels.forEach((r) => { r.style.height = ''; });
    const used = el.hud.offsetHeight + el.info.offsetHeight + el.slot.offsetHeight + 14;
    const fw = Math.max(200, Math.min(W, Math.floor((Math.max(150, H - used) * 4) / 3)));
    const fh = Math.round((fw * 3) / 4);
    el.canvas.style.width = fw + 'px';
    el.canvas.style.height = fh + 'px';
    if (busy) return;
    const spare = H - used - fh;
    if (spare > 8) {
      const nh = el.reels[0].offsetHeight + Math.min(36, Math.floor(spare * 0.6));
      el.reels.forEach((r) => { r.style.height = nh + 'px'; });
    }
    shown.forEach((s, i) => setReel(i, s));
  }

  // ---------- интерфейс ----------
  function toast(lines) {
    el.toast.innerHTML = '';
    lines.forEach((h, i) => { const d = document.createElement('div'); d.className = 'tl'; d.innerHTML = h; d.style.animationDelay = i * 0.12 + 's'; el.toast.appendChild(d); });
  }
  let bannerT = 0;
  function banner(text, cls, ms) {
    el.banner.textContent = text;
    el.banner.className = '';
    void el.banner.offsetWidth;
    el.banner.className = 'show ' + (cls || '');
    clearTimeout(bannerT);
    bannerT = setTimeout(() => { el.banner.className = cls || ''; }, ms || 1200);
  }
  let goldShown = 0, goldRaf = 0;
  function setGold(v) {
    if (v === goldShown) { el.gold.textContent = v; return; }
    const from = goldShown, t0 = performance.now();
    goldShown = v; cancelAnimationFrame(goldRaf);
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 450);
      el.gold.textContent = Math.round(lerp(from, v, 1 - Math.pow(1 - p, 3)));
      if (p < 1) goldRaf = requestAnimationFrame(step);
    };
    goldRaf = requestAnimationFrame(step);
  }
  function setStageTitle() {
    if (!run || run.phase === 'over' || run.phase === 'won') { el.stagetitle.textContent = ''; return; }
    const st = L.STAGES[clamp(run.stage, 0, L.STAGES.length - 1)];
    if (mode === 'battle' && battle) {
      el.stagetitle.textContent = 'Штурм · ' + st.name + ' · врагов: ' + battle.units.filter((u) => u.alive && u.team === 1).length;
    } else el.stagetitle.textContent = 'Этап ' + (run.stage + 1) + '/' + L.STAGES.length + ' · ' + st.name + (st.boss ? ' · БОСС' : '');
  }
  function renderHud() {
    const active = run && run.phase !== 'over';
    const st = run ? run.stage : -1, won = run && run.phase === 'won';
    el.stages.innerHTML = L.STAGES.map((s, i) => {
      const done = active && (i < st || won), cur = active && i === st && !won;
      const cls = 'st' + (done ? ' done' : '') + (cur ? ' cur' : '') + (s.boss ? ' boss' : '');
      return '<div class="' + cls + '">' + (cur ? i + 1 + ' · ' + s.name : done ? img(UI.check) : i + 1) + '</div>';
    }).join('');
    const ml = run ? run.maxLives || 2 : 2 + L.upgradeLevel(meta, 'field'), lv = run ? run.lives : ml;
    el.lives.innerHTML = Array.from({ length: ml }, (_, i) => img(i < lv ? UI.heart : UI.heart0)).join('');
  }
  const ORDER = ['tank', 'car', 'mg', 'rifle', 'rpg', 'sniper', 'medic'];
  function groupUnits(list) {
    const m = new Map();
    for (const u of list) { const k = u.t + ':' + u.lv; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].map(([k, n]) => { const [t, lv] = k.split(':'); return { t, lv: +lv, n }; })
      .sort((a, b) => ORDER.indexOf(a.t) - ORDER.indexOf(b.t) || b.lv - a.lv);
  }
  function chipHtml(g, team, isNew) {
    const veh = L.UNITS[g.t].vehicle;
    return '<span class="chip' + (team ? ' enemy' : '') + (isNew ? ' new' : '') + '" title="' + L.UNIT_NAME[g.t] + '">' +
      img(thumb(team, g.t), 'u' + (veh ? ' veh' : '')) + starsHtml(g.lv, team) + (g.n > 1 ? '×' + g.n : '') + '</span>';
  }
  function renderChips(newKeys) {
    const r = run && run.phase !== 'over' && run.phase !== 'won' ? run : null;
    if (!r) { el.enemies.innerHTML = ''; el.army.innerHTML = ''; return; }
    el.enemies.innerHTML = groupUnits(L.enemyList(clamp(r.stage, 0, L.STAGES.length - 1))).map((g) => chipHtml(g, 1)).join('');
    const air = r.air ? '<span class="chip air">' + img(ICON('air'), 'i') + '×' + r.air + '</span>' : '';
    el.army.innerHTML = air + groupUnits(r.army).map((g) => chipHtml(g, 0, newKeys && newKeys.has(g.t + ':' + g.lv))).join('');
  }
  function hintText() {
    if (!run || run.phase === 'over' || run.phase === 'won') return 'Меню — новый забег';
    if (mode === 'battle') return 'Штурм идёт сам';
    if (run.phase !== 'spin') return '';
    if (busy) return 'Крутим…';
    if (run.spinsLeft <= 0) return run.gold >= run.spinPrice ? 'Спины всё. В БОЙ или докупи спин' : 'Спины всё — жми В БОЙ!';
    const c = {};
    run.reels.forEach((s) => { c[s] = (c[s] || 0) + 1; });
    const pair = Object.keys(c).some((s) => c[s] === 2);
    const left = L.pityMax(run) - run.pity;
    if (pair && !run.holds.some(Boolean) && run.stats.spins > 0) return 'Пара! Тапни по ним — удержишь';
    if (left <= 1) return '<b class="rare-t">Следующий спин — точно редкий!</b>';
    return 'Редкий через ' + left + ' ' + plural(left, 'спин', 'спина', 'спинов') + ' — гарантия';
  }
  function renderSlot() {
    const live = !!run && mode === 'spin' && run.phase === 'spin';
    el.slot.classList.toggle('off', !live);
    const pm = run ? L.pityMax(run) : 6, pity = run ? run.pity : 0, left = pm - pity;
    el.pityfill.style.width = 100 * clamp(pity / Math.max(1, pm - 1), 0, 1) + '%';
    el.pityfill.classList.toggle('full', !!run && left <= 1);
    setGold(run ? run.gold : 0);
    const holds = busy && spinHeld ? spinHeld : run ? run.holds : [false, false, false];
    el.reels.forEach((r, i) => r.classList.toggle('held', !!holds[i]));
    let cls = 'off', t = 'КРУТИ', n = '';
    if (live && run.spinsLeft > 0) { cls = 'spin'; n = '×' + run.spinsLeft; }
    else if (live && !busy) { cls = 'fight'; t = 'В БОЙ'; }
    else if (mode === 'battle') { t = 'ШТУРМ'; n = '…'; }
    el.main.className = 'arcade ' + cls;
    el.mainT.textContent = t; el.mainN.textContent = n;
    el.main.disabled = !(live && !busy);
    el.buyspin.innerHTML = '+1 СПИН ' + img(ICON('coins')) + (run ? run.spinPrice : 20);
    el.buyspin.disabled = !(live && !busy && run.gold >= run.spinPrice);
    el.reroll.innerHTML = img(UI.star) + 'ПЕРЕКРУТ';
    el.reroll.disabled = !(live && !busy && L.canReroll(run));
    el.soundicon.src = meta.sound ? UI.sndOn : UI.sndOff;
    el.pitytext.innerHTML = hintText();
  }
  function renderAll(newKeys) { renderHud(); renderChips(newKeys); renderSlot(); setStageTitle(); }
  function clearReelFx() { el.reels.forEach((r) => r.classList.remove('match', 'jack', 'rare', 'tease', 'stop')); }

  // ---------- барабаны ----------
  const CELL = 64;
  const randSym = () => L.SYMBOL_ORDER[Math.floor(rnd() * L.SYMBOL_ORDER.length)];
  const cellHtml = (s) => '<div class="cell"><img class="px" src="' + ICON(s) + '" alt=""></div>';
  const reelOff = (i) => Math.round((el.reels[i].clientHeight - CELL) / 2);
  function setReel(i, s) {
    const strip = el.reels[i].querySelector('.strip');
    shown[i] = s;
    strip.innerHTML = cellHtml(nb[i][0]) + cellHtml(s) + cellHtml(nb[i][1]);
    strip.style.transform = 'translateY(' + (reelOff(i) - CELL) + 'px)';
  }
  function spinReel(i, fin, dur, tease) {
    return new Promise((resolve) => {
      const reel = el.reels[i], strip = reel.querySelector('.strip');
      const n = 12 + i * 4 + (tease ? 10 : 0);
      const list = [randSym(), fin];
      for (let k = 0; k < n; k++) list.push(randSym());
      list.push(nb[i][0], shown[i], nb[i][1]);
      strip.innerHTML = list.map(cellHtml).join('');
      const off = reelOff(i), y0 = off - (list.length - 2) * CELL, y1 = off - CELL, over = 10;
      strip.style.transform = 'translateY(' + y0 + 'px)';
      const t0 = performance.now();
      let lastCell = 0, teaseOn = false;
      reel.classList.remove('stop', 'match', 'jack', 'rare');
      reel.classList.add('blur');
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        let y;
        if (t < 0.88) { const p = t / 0.88; y = y0 + (y1 + over - y0) * (1 - Math.pow(1 - p, 3)); }
        else { const p = (t - 0.88) / 0.12; y = y1 + over * Math.pow(1 - p, 2); }
        strip.style.transform = 'translateY(' + y + 'px)';
        const c = Math.floor((y - y0) / CELL);
        if (c !== lastCell) { lastCell = c; if (t < 0.9) sfx('tick'); }
        if (t > 0.62) reel.classList.remove('blur');
        if (tease && !teaseOn && now - t0 > dur - 1050) { teaseOn = true; reel.classList.add('tease'); sfx('tease'); }
        if (t < 1) { requestAnimationFrame(step); return; }
        nb[i] = [list[0], list[2]]; shown[i] = fin;
        strip.innerHTML = cellHtml(list[0]) + cellHtml(fin) + cellHtml(list[2]);
        strip.style.transform = 'translateY(' + y1 + 'px)';
        reel.classList.remove('tease', 'blur');
        void reel.offsetWidth;
        reel.classList.add('stop');
        sfx('thunk'); haptic('select');
        resolve();
      };
      requestAnimationFrame(step);
    });
  }
  async function doSpin(kind) {
    if (!run || busy || mode !== 'spin' || run.phase !== 'spin') return;
    const r = kind === 'reroll' ? L.reroll(run, rnd) : L.spin(run, rnd);
    if (!r) return;
    busy = true; spinHeld = r.held.slice();
    save(false);
    clearReelFx(); renderSlot();
    sfx('lever'); haptic('impact', 'medium');
    const spinning = [0, 1, 2].filter((i) => !r.held[i]);
    const last = spinning[spinning.length - 1];
    const oth = [0, 1, 2].filter((i) => i !== last);
    const tease = r.res[oth[0]] === r.res[oth[1]];
    const D = {};
    spinning.forEach((i, k) => { D[i] = 600 + k * 260; });
    if (tease) D[last] += 900;
    await Promise.all(spinning.map((i) => spinReel(i, r.res[i], D[i], i === last && tease)));
    spinHeld = null; busy = false;
    afterSpin(r, kind === 'reroll');
  }
  function afterSpin(r, wasReroll) {
    const c = r.counts;
    el.reels.forEach((reel, i) => {
      const s = r.res[i];
      reel.classList.toggle('jack', c[s] === 3);
      reel.classList.toggle('match', c[s] === 2);
      reel.classList.toggle('rare', !!L.SYMBOLS[s].rare);
    });
    const parts2 = [];
    for (const g of r.gains) {
      if (g.type === 'unit') parts2.push(img(thumb(0, g.t), 'u' + (L.UNITS[g.t].vehicle ? ' veh' : '')) + starsHtml(g.lv, 0) + L.UNIT_NAME[g.t]);
      else if (g.type === 'gold') parts2.push(img(ICON('coins'), 'i') + '+' + g.n);
      else if (g.type === 'air') parts2.push(img(ICON('air'), 'i') + '+' + g.n + ' ' + plural(g.n, 'авиаудар', 'авиаудара', 'авиаударов'));
    }
    const lines = [];
    if (wasReroll) lines.push(img(UI.star, 'i') + 'Перекрут!');
    if (r.jackpot) lines.push('<span class="goldt">ДЖЕКПОТ!</span>');
    lines.push(parts2.join(' &nbsp;'));
    for (const m of r.merges) lines.push(img(thumb(0, m.t), 'u' + (L.UNITS[m.t].vehicle ? ' veh' : '')) + '3 → ' + starsHtml(m.to, 0) + ' слияние!');
    if (r.forced >= 0) lines.push(img(ICON('gem'), 'i') + 'Гарантия сработала');
    toast(lines);
    if (r.jackpot) {
      sfx('jackpot'); haptic('notify', 'success'); banner('ДЖЕКПОТ!', 'gold', 1300); fxJackpot();
      el.slot.classList.remove('shake'); void el.slot.offsetWidth; el.slot.classList.add('shake');
    } else if (r.pair) { sfx('pair'); haptic('impact', 'light'); }
    if (r.gains.some((g) => g.type === 'gold')) setTimeout(() => sfx('coin'), 140);
    if (r.merges.length) setTimeout(() => { sfx('merge'); haptic('impact', 'medium'); }, 320);
    const newKeys = new Set(r.gains.filter((g) => g.type === 'unit').map((g) => g.t + ':' + g.lv).concat(r.merges.map((m) => m.t + ':' + m.to)));
    refreshPreview(true);
    renderAll(newKeys);
    save(false);
  }
  function onHold(i) {
    if (!run || busy || mode !== 'spin' || run.phase !== 'spin') return;
    ensureAudio();
    const r = L.toggleHold(run, i);
    if (!r.ok) {
      sfx('deny');
      toast([r.reason === 'max' ? 'Удержать можно только 2 барабана' : 'Спинов нет — жми «В БОЙ»']);
      return;
    }
    sfx(r.held ? 'lock' : 'click'); haptic('select');
    clearReelFx(); renderSlot(); save(false);
  }
  function onBuySpin() {
    if (!run || busy || mode !== 'spin') return;
    if (!L.buySpin(run)) { sfx('deny'); return; }
    sfx('coin'); haptic('impact', 'light');
    toast(['+1 спин']);
    renderSlot(); save(false);
  }
  function onReroll() {
    if (!run || busy || mode !== 'spin' || !L.canReroll(run)) return;
    sfx('click');
    buyStars('Перекрут', L.REROLL_PRICE, 'Отменяет последний спин и крутит его заново. Один раз за этап.', () => { closeModal(); doSpin('reroll'); }, closeModal);
  }

  // ---------- превью и бой ----------
  function demoRun() { if (!demo) demo = L.newRun(meta); return demo; }
  function refreshPreview(animate) {
    const old = preview;
    preview = L.makeBattle(run && run.phase !== 'over' && run.phase !== 'won' ? run : demoRun(), { quiet: true });
    if (!animate || (animate !== 'all' && !old)) return;
    const oc = {}, seen = {};
    if (animate !== 'all') old.units.forEach((u) => { if (u.team === 0) { const k = u.t + ':' + u.lv; oc[k] = (oc[k] || 0) + 1; } });
    // подкрепление выбегает из-за левого края
    let n = 0;
    preview.units.filter((u) => u.team === 0).sort((a, c) => c.x - a.x).forEach((u) => {
      const k = u.t + ':' + u.lv;
      seen[k] = (seen[k] || 0) + 1;
      if (animate !== 'all' && seen[k] <= (oc[k] || 0)) return;
      const x0 = -14 - (n % 4) * 7;
      fxOf(u).run = { x0, t0: FT + n * 0.07, dur: (u.x - x0) / (u.vehicle ? 125 : 105), gold: u.lv > 1 && animate !== 'all', done: false };
      n++;
    });
  }
  function startBattle() {
    if (!run || mode !== 'spin' || busy || run.phase !== 'spin' || run.spinsLeft > 0) return;
    ensureAudio();
    mode = 'battle';
    battle = L.makeBattle(run);
    resetFx(); acc = 0; overAt = 0; aliveFoes = -1; vbt = 0; fadeTo = 0;
    el.toast.innerHTML = '';
    el.speed.hidden = false; el.speed.textContent = '×' + meta.spd;
    clearReelFx();
    banner(L.STAGES[run.stage].boss ? 'БОСС!' : 'ШТУРМ!', L.STAGES[run.stage].boss ? 'red' : '', 900);
    sfx('horn'); haptic('impact', 'heavy');
    renderAll();
  }
  function endBattle() {
    const b = battle, stageName = L.STAGES[run.stage].name;
    const res = L.finishBattle(run, b, rnd);
    if (res.win) run.lastReward = res.reward;
    save(false);
    mode = 'result';
    el.speed.hidden = true;
    // победители радуются; после захвата наши уходят вправо, к следующей точке
    let i = 0;
    for (const u of b.units) {
      if (!u.alive) continue;
      const F = fxOf(u);
      if ((u.team === 0) === res.win && !u.vehicle) F.cheer = FT + (i++ % 6) * 0.06;
      if (res.win && !res.final && u.team === 0) F.exit = FT + 0.85 + rnd() * 0.2;
    }
    if (res.win && !res.final) setTimeout(() => { fadeTo = 1; }, 1050);
    if (res.win) { banner(res.final ? 'ПОБЕДА!' : 'ЗАХВАЧЕНО!', 'gold', 1500); sfx('win'); haptic('notify', 'success'); }
    else { banner('ОТБИТО…', 'red', 1500); sfx('lose'); haptic('notify', 'error'); }
    renderSlot();
    setTimeout(() => {
      battle = null; resetFx(); mode = 'spin';
      refreshPreview(false); renderAll();
      if (res.final) showRunEnd();
      else if (res.win) showPerks(stageName);
      else showRegroup();
    }, 1500);
  }
  const STEP = 1 / 60;
  function frame(now) {
    const rdt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0);
    lastNow = now;
    const paused = !el.modal.hidden;
    T += rdt;
    let vdt = rdt;
    if (mode === 'battle' && battle) {
      vdt = paused ? 0 : rdt * (cam.slow > 0 ? 0.3 : meta.spd);
      if (hitstop > 0 && !paused) { hitstop = Math.max(0, hitstop - rdt); vdt = 0; }
      if (!battle.over) {
        acc += vdt;
        let n = 0;
        while (acc >= STEP && n < 12 && !battle.over) {
          L.step(battle, STEP); acc -= STEP; n++;
          const evs = battle.events;
          if (evs.length) { battle.events = []; for (const e of evs) onEvent(e); }
        }
        if (n >= 12) acc = 0;
        if (battle.over) overAt = T;
        const af = battle.units.reduce((s, u) => s + (u.alive && u.team === 1 ? 1 : 0), 0);
        if (af !== aliveFoes) { aliveFoes = af; setStageTitle(); }
      } else if (!paused && overAt && cam.slow <= 0 && T - overAt > 0.6) { overAt = 0; endBattle(); }
    }
    FT += vdt;
    if (battle) vbt = battle.over ? vbt + vdt : battle.time;
    if (!(paused && mode === 'battle')) updateCam(rdt);
    fade += (fadeTo - fade) * (1 - Math.exp(-rdt * 6));
    updateFx(vdt);
    draw();
    requestAnimationFrame(frame);
  }

  // ---------- окна ----------
  function openModal(html, closable, onClose) {
    el.box.innerHTML = html;
    el.modal.hidden = false; el.box.scrollTop = 0;
    modalClosable = !!closable; modalOnClose = onClose || null;
    el.box.style.animation = 'none'; void el.box.offsetWidth; el.box.style.animation = '';
    syncBack();
  }
  function closeModal() { el.modal.hidden = true; modalClosable = false; modalOnClose = null; syncBack(); }
  function closeTop() { const f = modalOnClose; if (f) f(); else closeModal(); }
  const on = (sel, fn) => { const n = $(sel); if (n) n.onclick = (e) => { ensureAudio(); fn(e); }; };
  const medalsLine = () => '<div class="medals">' + img(UI.medal) + meta.medals + '</div>';

  function buyStars(title, price, desc, ok, cancel) {
    openModal('<h2>ПОКУПКА</h2><p class="c"><b>' + title + '</b></p><p class="c sub">' + desc + '</p>' +
      '<div class="medals">' + img(UI.star) + price + '</div>' +
      '<p class="c sub">Тестовая версия: оплата Telegram Stars подключится позже, сейчас бесплатно</p>' +
      '<div class="twocol"><button class="mbtn d" id="paycancel">ОТМЕНА</button><button class="mbtn g" id="payok">КУПИТЬ</button></div>', true, cancel);
    on('#payok', () => { sfx('coin'); haptic('notify', 'success'); ok(); });
    on('#paycancel', () => { sfx('click'); cancel(); });
  }
  function confirmBox(title, text, yes, no) {
    openModal('<h2>' + title + '</h2><p class="c">' + text + '</p><div class="twocol"><button class="mbtn d" id="cno">НЕТ</button><button class="mbtn" id="cyes">ДА</button></div>', true, no);
    on('#cyes', () => { sfx('click'); yes(); });
    on('#cno', () => { sfx('click'); no(); });
  }
  function runActive() { return !!run && run.phase !== 'over' && run.phase !== 'won'; }
  function grantMedals() {
    if (run && (run.phase === 'over' || run.phase === 'won') && !run.medalsGiven) { L.applyRunEnd(meta, run); save(true); }
  }
  function startNewRun() {
    grantMedals();
    run = L.newRun(meta); mode = 'spin'; battle = null; busy = false; fadeTo = 0;
    resetFx(); clearReelFx();
    run.reels.forEach((s, i) => setReel(i, s));
    refreshPreview('all'); closeModal(); renderAll(); save(false);
    banner('ЭТАП 1', '', 1000); sfx('horn');
  }
  function abandonRun(then) {
    run.phase = 'over'; run.revived = true;
    grantMedals(); renderAll(); then();
  }
  function showMainMenu() {
    const active = runActive();
    openModal('<div class="logo"><b>СЛОТ-ФРОНТ</b><small>тестовая версия</small></div>' + medalsLine() +
      (active ? '<button class="mbtn g" id="cont">ПРОДОЛЖИТЬ <small>· этап ' + (run.stage + 1) + '</small></button>' : '') +
      '<button class="mbtn' + (active ? ' d' : '') + '" id="newrun">НОВЫЙ ЗАБЕГ</button>' +
      '<div class="twocol"><button class="mbtn d" id="hq">' + img(UI.medal) + 'ШТАБ</button><button class="mbtn d" id="shop">' + img(UI.star) + 'МАГАЗИН</button></div>' +
      '<button class="mbtn d" id="how">КАК ИГРАТЬ</button>' +
      '<p class="statline">Забегов: ' + meta.stats.runs + ' · Побед: ' + meta.stats.wins + ' · Джекпотов: ' + meta.stats.jackpots + '</p>', active, active ? closeModal : null);
    on('#cont', () => { sfx('click'); closeModal(); });
    on('#newrun', () => {
      sfx('click');
      const go = () => (meta.seenHow ? startNewRun() : showHow(startNewRun));
      if (active) confirmBox('ЗАНОВО?', 'Текущий забег закончится. Медали за захваченные точки начислятся.', () => abandonRun(go), showMainMenu);
      else go();
    });
    on('#hq', () => { sfx('click'); showHq(showMainMenu); });
    on('#shop', () => { sfx('click'); showShop(showMainMenu); });
    on('#how', () => { sfx('click'); showHow(null, showMainMenu); });
  }
  function showHow(after, back) {
    const ic = (k) => img(ICON(k), 'inl');
    openModal('<h2>КАК ИГРАТЬ</h2><ol class="how">' +
      '<li>Крути слот ' + ic('rifle') + ic('mg') + ic('rpg') + ' — выпадают бойцы. <b>Пара</b> даёт бойца ★2, <b>три одинаковых</b> — ★3, это джекпот.</li>' +
      '<li>Три одинаковых бойца сами сливаются в одного — на звезду сильнее.</li>' +
      '<li>' + ic('coins') + ' — золото на доп. спины, ' + ic('air') + ' — авиаудар в начале штурма, ' + ic('car') + ' — броневик.</li>' +
      '<li>Нажми на барабан, чтобы <b>удержать</b> его (до двух), и добивай тройку.</li>' +
      '<li>' + ic('gem') + ' Шкала кристалла — гарантия: редкий символ выпадет обязательно.</li>' +
      '<li>Спины кончились — жми <b>В БОЙ</b>. Бой идёт сам. Победил — выбери приказ.</li>' +
      '<li>5 точек до базы врага. Проиграл штурм — минус ' + img(UI.heart, 'inl') + ', но дают 2 спина.</li>' +
      '<li>Медали за забег тратятся в <b>Штабе</b> на улучшения навсегда.</li>' +
      '</ol><button class="mbtn g" id="howok">ПОНЯТНО</button>', !after, after ? null : back || null);
    on('#howok', () => { meta.seenHow = true; save(true); sfx('click'); if (after) after(); else if (back) back(); else closeModal(); });
  }
  function showPause() {
    const canQuit = runActive() && mode !== 'battle';
    openModal('<h2>МЕНЮ</h2><button class="mbtn g" id="resume">ПРОДОЛЖИТЬ</button>' +
      '<div class="twocol"><button class="mbtn d" id="hq">' + img(UI.medal) + 'ШТАБ</button><button class="mbtn d" id="shop">' + img(UI.star) + 'МАГАЗИН</button></div>' +
      '<div class="twocol"><button class="mbtn d" id="how">КАК ИГРАТЬ</button><button class="mbtn d" id="odds2">ШАНСЫ</button></div>' +
      (canQuit ? '<button class="mbtn d" id="giveup">СДАТЬСЯ</button>' : '') +
      (!runActive() ? '<button class="mbtn" id="newrun">НОВЫЙ ЗАБЕГ</button>' : ''), true);
    on('#resume', () => { sfx('click'); closeModal(); });
    on('#hq', () => { sfx('click'); showHq(showPause); });
    on('#shop', () => { sfx('click'); showShop(showPause); });
    on('#how', () => { sfx('click'); showHow(null, showPause); });
    on('#odds2', () => { sfx('click'); showOdds(showPause); });
    on('#newrun', () => { sfx('click'); meta.seenHow ? startNewRun() : showHow(startNewRun); });
    on('#giveup', () => { sfx('click'); confirmBox('СДАТЬСЯ?', 'Забег закончится. Медали за захваченные точки начислятся.', () => abandonRun(showRunEnd), showPause); });
  }
  function showOdds(back) {
    const r = run || demoRun(), pm = L.pityMax(r);
    const rows = L.odds(r).map(({ k, p }) => '<tr><td>' + img(ICON(k)) + L.SYMBOLS[k].name + (L.SYMBOLS[k].rare ? ' <span class="rare-t">редкий</span>' : '') + '</td><td>' + (p * 100).toFixed(1) + '%</td></tr>').join('');
    openModal('<h2>ШАНСЫ</h2><table class="odds">' + rows + '</table>' +
      '<p class="sub">Шанс для каждого барабана. Пара — боец ★2, 20 золота или 3 авиаудара. Три одинаковых — боец ★3, 45 золота или 5 авиаударов.</p>' +
      '<p class="sub">Гарантия: если ' + (pm - 1) + ' ' + plural(pm - 1, 'спин', 'спина', 'спинов') + ' подряд без редкого символа, следующий спин даст его точно.</p>' +
      '<button class="mbtn d" id="back">ЗАКРЫТЬ</button>', true, back || null);
    on('#back', () => { sfx('click'); back ? back() : closeModal(); });
  }
  function showHq(back) {
    const cards = L.UPGRADES.map((u) => {
      const lv = L.upgradeLevel(meta, u.id), max = u.cost.length, cost = L.upgradeCost(meta, u.id);
      const pips = '<span class="pips">' + Array.from({ length: max }, (_, i) => '<i class="' + (i < lv ? 'on' : '') + '"></i>').join('') + '</span>';
      const price = cost === null ? '<span class="price">МАКС</span>' : '<span class="price">' + img(UI.medal) + cost + '</span>';
      return '<button class="card up" data-id="' + u.id + '"' + (cost === null || meta.medals < cost ? ' disabled' : '') + '>' + img(ICON(u.icon), 'ic') +
        '<div><b>' + u.name + pips + '</b><span>' + u.desc + '</span></div>' + price + '</button>';
    }).join('');
    openModal('<h2>ШТАБ</h2>' + medalsLine() + '<p class="c sub">Улучшения навсегда. Действуют со следующего забега.</p>' + cards +
      '<button class="mbtn d" id="back">НАЗАД</button>', true, back || null);
    $$('.up').forEach((b) => { b.onclick = () => {
      if (L.buyUpgrade(meta, b.dataset.id)) { sfx('coin'); haptic('impact', 'medium'); save(true); demo = null; renderHud(); showHq(back); }
      else sfx('deny');
    }; });
    on('#back', () => { sfx('click'); back ? back() : closeModal(); });
  }
  function crateOdds() {
    const total = L.CRATE.drops.reduce((s, d) => s + d[1], 0);
    return 'Шансы: ' + L.CRATE.drops.map(([id, w]) => L.SKINS.find((s) => s.id === id).name + ' ' + Math.round((100 * w) / total) + '%').join(' · ');
  }
  function showShop(back) {
    const skins = L.SKINS.map((s) => {
      const own = meta.skins.owned.includes(s.id), cur = meta.skins.on === s.id;
      const tag = cur ? 'НАДЕТ' : own ? 'НАДЕТЬ' : img(UI.star) + s.price;
      return '<button class="skin' + (cur ? ' on' : '') + '" data-id="' + s.id + '">' + img(skinPreview(s), 'pv') + '<span>' + s.name + '</span><span class="rar r' + s.rar + '">' + RAR[s.rar] + '</span><span class="tag">' + tag + '</span></button>';
    }).join('');
    openModal('<h2>МАГАЗИН</h2><p class="c sub">Тестовая версия: звёзды не списываются</p>' +
      '<button class="card" id="crate">' + img(UI.crate, 'ic') + '<div><b>Армейский ящик</b><span>Случайный камуфляж. Повтор — +' + L.CRATE.dup + ' медали</span></div><span class="price">' + img(UI.star) + L.CRATE.price + '</span></button>' +
      '<p class="sub c">' + crateOdds() + '</p>' +
      '<h3>Камуфляж отряда</h3><div class="skins">' + skins + '</div>' +
      '<p class="sub c">Камуфляж меняет только внешний вид бойцов</p>' +
      '<button class="mbtn d" id="back">НАЗАД</button>', true, back || null);
    on('#crate', () => { sfx('click'); openCrateFlow(back); });
    $$('.skin').forEach((b) => { b.onclick = () => {
      ensureAudio();
      const id = b.dataset.id, s = L.SKINS.find((k) => k.id === id);
      if (meta.skins.owned.includes(id)) {
        if (meta.skins.on !== id) { L.equipSkin(meta, id); save(true); applySkin(); sfx('lock'); }
        showShop(back); return;
      }
      sfx('click');
      buyStars('Камуфляж «' + s.name + '»', s.price, 'Только внешний вид, на силу не влияет.', () => { L.buySkin(meta, id); save(true); applySkin(); sfx('reveal'); showShop(back); }, () => showShop(back));
    }; });
    on('#back', () => { sfx('click'); back ? back() : closeModal(); });
  }
  function openCrateFlow(back) {
    buyStars('Армейский ящик', L.CRATE.price, 'Внутри случайный камуфляж. Если такой уже есть — +' + L.CRATE.dup + ' медали.', () => {
      const r = L.openCrate(meta, rnd);
      save(true);
      const s = L.SKINS.find((k) => k.id === r.id);
      openModal('<h2>ЯЩИК</h2><div class="crate-stage"><img id="cimg" class="px crate-big shake" src="' + UI.crate + '" alt=""></div><p class="c" id="cres">Вскрываем…</p><button class="mbtn d" id="cok" disabled>…</button>', false);
      sfx('crate'); haptic('impact', 'medium');
      setTimeout(() => {
        const im = $('#cimg');
        if (!im) return;
        im.src = skinPreview(s); im.className = 'px crate-big reveal r' + s.rar;
        $('#cres').innerHTML = '<span class="rar r' + s.rar + '">' + RAR[s.rar].toUpperCase() + '</span><br><b>' + s.name + '</b>' + (r.dup ? '<br><span class="sub">Уже есть — +' + L.CRATE.dup + ' медали</span>' : '');
        sfx(s.rar >= 3 ? 'jackpot' : 'reveal'); haptic('notify', 'success');
        if (s.rar >= 3) fxJackpot();
        const b = $('#cok');
        b.disabled = false; b.className = 'mbtn g'; b.textContent = r.dup ? 'ОК' : 'НАДЕТЬ';
        b.onclick = () => { ensureAudio(); sfx('click'); if (!r.dup) { L.equipSkin(meta, r.id); save(true); applySkin(); } showShop(back); };
      }, 1500);
    }, () => showShop(back));
  }
  function showPerks(stageName) {
    const offer = run.perkOffer || [];
    openModal('<h2>ЗАХВАЧЕНО!</h2><p class="c">' + (stageName || L.STAGES[run.stage].name) + ' — наш. Трофеи: <b class="goldt">' + img(ICON('coins'), 'inl') + '+' + (run.lastReward || 0) + '</b></p>' +
      '<h3 class="c">Выбери приказ</h3>' +
      offer.map((id) => {
        const p = L.PERKS.find((q) => q.id === id), lv = run.perks[id] || 0;
        return '<button class="card perk" data-id="' + id + '">' + img(ICON(p.icon), 'ic') + '<div><b>' + p.name + (lv ? ' <small>ур. ' + (lv + 1) + '</small>' : '') + '</b><span>' + p.desc + '</span></div></button>';
      }).join(''), false);
    $$('.perk').forEach((b) => { b.onclick = () => {
      ensureAudio();
      const r = L.choosePerk(run, b.dataset.id, rnd);
      if (!r) return;
      sfx('click'); haptic('impact', 'medium');
      closeModal(); save(false); onNewStage(r);
    }; });
  }
  function onNewStage(r) {
    mode = 'spin'; battle = null; resetFx(); fadeTo = 0;
    refreshPreview('all'); renderAll();
    const st = L.STAGES[run.stage];
    banner(st.boss ? 'БОСС!' : 'ЭТАП ' + (run.stage + 1), st.boss ? 'red' : '', 1100);
    sfx('horn');
    const lines = [];
    if (r && r.id === 'airsup') lines.push(img(ICON('air'), 'i') + '+2 авиаудара на штурм');
    if (r && r.id === 'radio') lines.push('+1 спин перед каждым штурмом');
    if (r && r.info) lines.push(img(thumb(0, r.info), 'u') + 'Ветеран: ' + L.UNIT_NAME[r.info] + ' теперь ★2');
    if (lines.length) toast(lines);
  }
  function showRegroup() {
    openModal('<h2>ШТУРМ ОТБИТ</h2><p class="c">Минус жизнь. Осталось: ' + Array.from({ length: run.lives }, () => img(UI.heart, 'inl')).join('') + '</p>' +
      '<p class="c">Перегруппировка: <b>' + run.spinsLeft + ' ' + plural(run.spinsLeft, 'спин', 'спина', 'спинов') + '</b>. Враг на точке тот же — добери силы.</p>' +
      '<button class="mbtn g" id="regroup">ПЕРЕГРУППИРОВАТЬСЯ</button>', false);
    on('#regroup', () => { sfx('click'); closeModal(); renderAll(); });
  }
  function showRunEnd() {
    const won = run.phase === 'won', cap = L.captured(run), med = L.runMedals(run);
    const canRevive = !won && !run.revived && !run.medalsGiven;
    openModal('<h2>' + (won ? 'ПОБЕДА!' : 'ЗАБЕГ ОКОНЧЕН') + '</h2>' +
      '<p class="c">' + (won ? 'База врага взята. Фронт наш!' : 'Захвачено точек: ' + cap + ' из ' + L.STAGES.length) + '</p>' +
      '<div class="medals">' + img(UI.medal) + '+' + med + '</div><p class="c sub">Медали — в Штабе на улучшения навсегда</p>' +
      (canRevive ? '<div class="offer"><button class="mbtn g" id="revive">' + img(UI.star) + 'ВТОРОЙ ШАНС · ' + L.REVIVE_PRICE + '</button><p class="c sub">+1 жизнь и 2 спина — продолжить с этой точки</p></div>' : '') +
      '<button class="mbtn" id="again">НОВЫЙ ЗАБЕГ</button>' +
      '<div class="twocol"><button class="mbtn d" id="tohq">' + img(UI.medal) + 'ШТАБ</button><button class="mbtn d" id="tomenu">МЕНЮ</button></div>', false);
    on('#revive', () => {
      sfx('click');
      buyStars('Второй шанс', L.REVIVE_PRICE, '+1 жизнь и 2 спина. Один раз за забег.', () => {
        if (!L.revive(run)) { showRunEnd(); return; }
        save(false); closeModal(); mode = 'spin'; fadeTo = 0; refreshPreview('all'); renderAll(); banner('ЕЩЁ РАЗ!', 'gold', 1100);
      }, showRunEnd);
    });
    on('#again', () => { sfx('click'); startNewRun(); });
    on('#tohq', () => { sfx('click'); grantMedals(); renderAll(); showHq(showMainMenu); });
    on('#tomenu', () => { sfx('click'); grantMedals(); renderAll(); showMainMenu(); });
  }

  // ---------- запуск ----------
  async function boot() {
    tgInit();
    load();
    try {
      await loadAssets((p) => { el.ldfill.style.width = Math.round(p * 100) + '%'; });
    } catch (e) {
      el.loading.querySelector('.ld-t').textContent = 'Не загрузилось: ' + e.message;
      return;
    }
    buildUi(); buildTeam(0); buildTeam(1);
    el.menuicon.src = UI.menu; el.gemicon.src = ICON('gem'); el.crateicon.src = ICON('coins');
    $$('.reel .lock').forEach((n) => { n.src = UI.lock; });
    (run ? run.reels : shown).forEach((s, i) => setReel(i, s));
    el.main.onclick = () => { ensureAudio(); if (!run || busy || mode !== 'spin') return; if (run.spinsLeft > 0) doSpin('spin'); else startBattle(); };
    el.reels.forEach((r, i) => { r.onclick = () => onHold(i); });
    el.buyspin.onclick = () => { ensureAudio(); onBuySpin(); };
    el.reroll.onclick = () => { ensureAudio(); onReroll(); };
    el.oddsbtn.onclick = () => { ensureAudio(); sfx('click'); showOdds(); };
    el.sound.onclick = () => { meta.sound = !meta.sound; save(true); if (meta.sound) { ensureAudio(); setTimeout(() => sfx('click'), 30); } else if (AC) AC.suspend(); renderSlot(); };
    el.speed.onclick = () => { meta.spd = meta.spd >= 3 ? 1 : meta.spd + 1; el.speed.textContent = '×' + meta.spd; sfx('click'); save(false); };
    el.menubtn.onclick = () => { ensureAudio(); sfx('click'); if (runActive()) showPause(); else showMainMenu(); };
    el.modal.addEventListener('click', (e) => { if (e.target === el.modal && modalClosable) closeTop(); });
    document.addEventListener('pointerdown', ensureAudio, { passive: true });
    document.addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'Enter') && el.modal.hidden && document.activeElement === document.body) { e.preventDefault(); el.main.click(); } });
    document.addEventListener('visibilitychange', () => { if (!AC) return; try { if (document.hidden) AC.suspend(); else if (meta.sound) AC.resume(); } catch (e) { /* звук */ } });
    window.addEventListener('resize', fit);
    refreshPreview(false); renderAll(); fit();
    requestAnimationFrame(() => { fit(); el.loading.classList.add('hide'); });
    requestAnimationFrame(frame);
    cloudLoad();
    if (run && (run.phase === 'over' || run.phase === 'won') && !run.medalsGiven) showRunEnd();
    else if (run && run.phase === 'perk') showPerks();
    else showMainMenu();
  }

  window.__game = {
    get run() { return run; }, get meta() { return meta; }, get mode() { return mode; }, get busy() { return busy; },
    get battle() { return battle; }, get fx() { return { parts: parts.length, bullets: bullets.length, projs: projs.length, pops: pops.length }; },
    get cam() { return cam; }, get fade() { return fade; },
  };
  boot();
})();

/* Логика «Слот-фронта»: слот, армия, бой, штаб. Без DOM — работает и в браузере, и в node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SYMBOLS = {
    rifle:  { name: 'Стрелок',    kind: 'unit',  w: 28 },
    mg:     { name: 'Пулемётчик', kind: 'unit',  w: 13 },
    sniper: { name: 'Снайпер',    kind: 'unit',  w: 9 },
    rpg:    { name: 'Гранатомёт', kind: 'unit',  w: 10 },
    medic:  { name: 'Медик',      kind: 'unit',  w: 9 },
    car:    { name: 'Броневик',   kind: 'unit',  w: 5, rare: true },
    coins:  { name: 'Снабжение',  kind: 'coins', w: 18 },
    air:    { name: 'Авиаудар',   kind: 'air',   w: 4, rare: true },
  };
  const SYMBOL_ORDER = ['rifle', 'mg', 'sniper', 'rpg', 'medic', 'car', 'coins', 'air'];

  const UNITS = {
    rifle:  { hp: 40,  dmg: 6,  cd: 0.8,  range: 90,  speed: 30, r: 6 },
    mg:     { hp: 45,  dmg: 3,  cd: 0.25, range: 80,  speed: 24, r: 6 },
    sniper: { hp: 24,  dmg: 22, cd: 2.0,  range: 230, speed: 18, r: 6, back: true, sniper: true },
    rpg:    { hp: 34,  dmg: 16, cd: 2.2,  range: 115, speed: 24, r: 6, back: true, splash: 26, antiArmor: 2, proj: 'rocket' },
    medic:  { hp: 34,  heal: 7, cd: 1.0,  range: 70,  speed: 28, r: 6, back: true, medic: true },
    car:    { hp: 190, dmg: 8,  cd: 0.6,  range: 100, speed: 22, r: 12, vehicle: true },
    tank:   { hp: 900, dmg: 34, cd: 2.6,  range: 150, speed: 10, r: 18, vehicle: true, splash: 30, proj: 'shell' },
  };
  const UNIT_NAME = { rifle: 'Стрелок', mg: 'Пулемётчик', sniper: 'Снайпер', rpg: 'Гранатомёт', medic: 'Медик', car: 'Броневик', tank: 'Танк' };
  const LVL = (lv) => Math.pow(1.9, lv - 1);
  const PROJ_SPEED = { rocket: 190, shell: 420 };

  const STAGES = [
    { name: 'Блокпост', bg: 'town',     mult: 1.0,  cover: 2, enemies: [['rifle', 1, 5]] },
    { name: 'Посёлок',  bg: 'town',     mult: 1.3,  cover: 3, enemies: [['rifle', 2, 4], ['rifle', 1, 4], ['mg', 2, 1], ['mg', 1, 3]] },
    { name: 'Заправка', bg: 'industry', mult: 1.3,  cover: 3, enemies: [['rifle', 2, 6], ['rifle', 1, 4], ['mg', 2, 2], ['mg', 1, 1], ['rpg', 1, 3], ['sniper', 1, 2]] },
    { name: 'Завод',    bg: 'industry', mult: 1.35, cover: 4, enemies: [['rifle', 3, 2], ['rifle', 2, 5], ['rifle', 1, 3], ['mg', 2, 3], ['mg', 1, 2], ['rpg', 2, 2], ['rpg', 1, 1], ['car', 2, 1], ['car', 1, 1]] },
    { name: 'База',     bg: 'base',     mult: 1.3,  cover: 4, enemies: [['tank', 2, 1], ['rifle', 3, 1], ['rifle', 2, 6], ['mg', 2, 4], ['rpg', 2, 2], ['sniper', 1, 3]], boss: true },
  ];

  const PERKS = [
    { id: 'fire',      icon: 'mg',     name: 'Плотный огонь',     desc: '+25% урона стрелкам и пулемётчикам' },
    { id: 'vests',     icon: 'rifle',  name: 'Бронежилеты',       desc: '+30% здоровья пехоте' },
    { id: 'radio',     icon: 'gem',    name: 'Связист',           desc: '+1 спин перед каждым штурмом' },
    { id: 'supply',    icon: 'coins',  name: 'Снабжение',         desc: 'Ящики на барабанах дают вдвое больше' },
    { id: 'lucky',     icon: 'gem',    name: 'Счастливый кейс',   desc: 'Редкие символы выпадают в 1,5 раза чаще' },
    { id: 'hospital',  icon: 'medic',  name: 'Полевой госпиталь', desc: 'Медики лечат вдвое сильнее' },
    { id: 'heat',      icon: 'rpg',    name: 'Кумулятив',         desc: '+40% урона гранатомётам' },
    { id: 'airsup',    icon: 'air',    name: 'Авиаподдержка',     desc: '+2 авиаудара в следующий штурм' },
    { id: 'armor',     icon: 'car',    name: 'Навесная броня',    desc: '+35% здоровья технике' },
    { id: 'loot',      icon: 'coins',  name: 'Мародёры',          desc: '+50% золота за каждый захват' },
    { id: 'guarantee', icon: 'gem',    name: 'Гарант',            desc: 'Гарантия редкого на 2 спина раньше', once: true },
    { id: 'veteran',   icon: 'rifle',  name: 'Ветеран',           desc: 'Случайный боец без звезды получает ★' },
  ];

  const UPGRADES = [
    { id: 'treasury', icon: 'coins', name: 'Казна',          desc: '+10 золота в начале забега', cost: [3, 6, 10] },
    { id: 'training', icon: 'rifle', name: 'Учебка',         desc: '+1 стрелок в начале забега', cost: [2, 5, 9] },
    { id: 'radio',    icon: 'gem',   name: 'Радиостанция',   desc: '+1 спин перед первым штурмом', cost: [4, 8] },
    { id: 'intel',    icon: 'sniper',name: 'Разведка',       desc: 'Гарантия редкого на 1 спин раньше', cost: [6] },
    { id: 'field',    icon: 'medic', name: 'Полевой лазарет',desc: '+1 жизнь в каждом забеге', cost: [12] },
  ];

  const SKINS = [
    { id: 'blue',   name: 'Миротворцы', price: 0,   rar: 0 },
    { id: 'forest', name: 'Лес',        price: 49,  rar: 1, h: 95,  s: 0.42, l: -0.02 },
    { id: 'desert', name: 'Пустыня',    price: 49,  rar: 1, h: 38,  s: 0.45, l: 0.06 },
    { id: 'urban',  name: 'Город',      price: 79,  rar: 2, h: 210, s: 0.06, l: 0.02 },
    { id: 'night',  name: 'Ночь',       price: 99,  rar: 3, h: 262, s: 0.32, l: -0.1 },
    { id: 'gold',   name: 'Золото',     price: 199, rar: 4, h: 46,  s: 0.85, l: 0.08 },
  ];
  // Армейский ящик: случайный камуфляж, повтор превращается в медали.
  const CRATE = { price: 25, dup: 3, drops: [['forest', 30], ['desert', 30], ['urban', 20], ['night', 14], ['gold', 6]] };
  const REVIVE_PRICE = 15;
  const REROLL_PRICE = 5;

  const FIELD = { w: 320, h: 240, top: 150, bottom: 228 };
  // Укрытия обороны: пули по бойцу за укрытием наносят долю урона, взрывы их разрушают.
  const COVER = { k: 0.5, hp: 45 };
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- штаб (между забегами) ----------
  function newMeta() {
    return { v: 2, medals: 0, up: {}, skins: { owned: ['blue'], on: 'blue' }, sound: true,
      stats: { runs: 0, wins: 0, best: 0, jackpots: 0, spins: 0 } };
  }
  function upgradeLevel(meta, id) { return (meta && meta.up && meta.up[id]) || 0; }
  function upgradeCost(meta, id) {
    const d = UPGRADES.find((u) => u.id === id);
    const lv = upgradeLevel(meta, id);
    return lv < d.cost.length ? d.cost[lv] : null;
  }
  function buyUpgrade(meta, id) {
    const c = upgradeCost(meta, id);
    if (c === null || meta.medals < c) return false;
    meta.medals -= c; meta.up[id] = upgradeLevel(meta, id) + 1;
    return true;
  }
  // В тестовой версии звёзды не списываются.
  function buySkin(meta, id) {
    if (!SKINS.find((s) => s.id === id)) return false;
    if (!meta.skins.owned.includes(id)) meta.skins.owned.push(id);
    meta.skins.on = id;
    return true;
  }
  function openCrate(meta, rng) {
    const total = CRATE.drops.reduce((s, d) => s + d[1], 0);
    let x = rng() * total, id = CRATE.drops[CRATE.drops.length - 1][0];
    for (const [k, w] of CRATE.drops) { x -= w; if (x < 0) { id = k; break; } }
    const dup = meta.skins.owned.includes(id);
    if (dup) meta.medals += CRATE.dup; else meta.skins.owned.push(id);
    meta.stats.crates = (meta.stats.crates || 0) + 1;
    return { id, dup };
  }
  function equipSkin(meta, id) {
    if (!meta.skins.owned.includes(id)) return false;
    meta.skins.on = id; return true;
  }

  // ---------- забег ----------
  function newRun(meta) {
    const up = (meta && meta.up) || {};
    const lives = 2 + (up.field || 0);
    const run = {
      v: 2, stage: 0, lives, maxLives: lives, gold: 10 + 10 * (up.treasury || 0),
      spinsLeft: 3 + (up.radio || 0), spinPrice: 20, pityBase: 6 - (up.intel || 0),
      army: [], air: 0, pity: 0, perks: {},
      reels: ['rifle', 'coins', 'mg'], holds: [false, false, false], holdPaid: [0, 0, 0],
      rerollUsed: false, lastWasSpin: false, snap: null,
      phase: 'spin', perkOffer: null, medalsGiven: false, medalsEarned: 0,
      stats: { spins: 0, jackpots: 0, battles: 0 }, revived: false, lastReward: 0,
    };
    for (let i = 0; i < 2 + (up.training || 0); i++) run.army.push({ t: 'rifle', lv: 1 });
    mergeArmy(run);
    return run;
  }

  const perk = (run, id) => run.perks[id] || 0;
  const pityMax = (run) => Math.max(2, (run.pityBase || 6) - 2 * perk(run, 'guarantee'));
  const holdPrice = () => 0;

  function weights(run) {
    const w = {};
    for (const k of SYMBOL_ORDER) {
      w[k] = SYMBOLS[k].w;
      if (SYMBOLS[k].rare) w[k] *= Math.pow(1.5, perk(run, 'lucky'));
    }
    return w;
  }
  function odds(run) {
    const w = weights(run);
    const total = SYMBOL_ORDER.reduce((s, k) => s + w[k], 0);
    return SYMBOL_ORDER.map((k) => ({ k, p: w[k] / total }));
  }
  function roll(run, rng, rareOnly) {
    const w = weights(run);
    const keys = SYMBOL_ORDER.filter((k) => !rareOnly || SYMBOLS[k].rare);
    const total = keys.reduce((s, k) => s + w[k], 0);
    let x = rng() * total;
    for (const k of keys) { x -= w[k]; if (x < 0) return k; }
    return keys[keys.length - 1];
  }

  function toggleHold(run, i) {
    if (run.phase !== 'spin' || run.spinsLeft <= 0) return { ok: false, reason: 'nospins' };
    run.lastWasSpin = false;
    if (run.holds[i]) { run.holds[i] = false; return { ok: true, held: false }; }
    if (run.holds.filter(Boolean).length >= 2) return { ok: false, reason: 'max' };
    run.holds[i] = true;
    return { ok: true, held: true };
  }

  function mergeArmy(run) {
    const merges = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of Object.keys(UNITS)) {
        for (let lv = 1; lv < 3; lv++) {
          const idx = [];
          run.army.forEach((u, i) => { if (u.t === t && u.lv === lv) idx.push(i); });
          if (idx.length >= 3) {
            const rm = new Set(idx.slice(0, 3));
            run.army = run.army.filter((u, i) => !rm.has(i));
            run.army.push({ t, lv: lv + 1 });
            merges.push({ t, from: lv, to: lv + 1 });
            changed = true;
          }
        }
      }
    }
    return merges;
  }

  function snapshot(run) { const c = JSON.parse(JSON.stringify(run)); c.snap = null; return JSON.stringify(c); }

  function spinCore(run, rng) {
    run.spinsLeft--; run.stats.spins++;
    const held = run.holds.slice();
    const res = run.reels.map((s, i) => (held[i] ? s : roll(run, rng, false)));
    let forced = -1;
    if (run.pity + 1 >= pityMax(run) && !res.some((s) => SYMBOLS[s].rare)) {
      const free = [0, 1, 2].filter((i) => !held[i]);
      const idx = free.length ? free[Math.floor(rng() * free.length)] : 0;
      res[idx] = roll(run, rng, true);
      forced = idx;
    }
    const hasRare = res.some((s) => SYMBOLS[s].rare);
    run.pity = hasRare ? 0 : run.pity + 1;
    run.reels = res; run.holds = [false, false, false];

    const counts = {};
    res.forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
    const gains = [];
    let jackpot = false, pair = false;
    for (const s of SYMBOL_ORDER) {
      const c = counts[s];
      if (!c) continue;
      // удержанные барабаны уже дали награду в прошлый спин
      const h = held.filter((x, i) => x && res[i] === s).length;
      if (c < 3 && c - h <= 0) continue;
      if (c === 3) jackpot = true;
      if (c === 2) pair = true;
      const kind = SYMBOLS[s].kind;
      if (kind === 'unit') {
        run.army.push({ t: s, lv: c });
        gains.push({ type: 'unit', t: s, lv: c });
      } else if (kind === 'coins') {
        const g = (c === 3 ? 45 : c === 2 ? 20 : 8) * (perk(run, 'supply') ? 2 : 1);
        run.gold += g; gains.push({ type: 'gold', n: g });
      } else if (kind === 'air') {
        const n = c === 3 ? 5 : c === 2 ? 3 : 1;
        run.air += n; gains.push({ type: 'air', n });
      }
    }
    if (jackpot) run.stats.jackpots++;
    const merges = mergeArmy(run);
    return { res, held, forced, gains, jackpot, pair, merges, counts };
  }

  function spin(run, rng) {
    if (run.phase !== 'spin' || run.spinsLeft <= 0) return null;
    run.snap = snapshot(run);
    const r = spinCore(run, rng);
    run.lastWasSpin = true;
    return r;
  }
  function canReroll(run) { return run.phase === 'spin' && !!run.snap && !run.rerollUsed && run.lastWasSpin; }
  function reroll(run, rng) {
    if (!canReroll(run)) return null;
    const prev = JSON.parse(run.snap);
    Object.keys(run).forEach((k) => { delete run[k]; });
    Object.assign(run, prev);
    run.rerollUsed = true;
    const r = spinCore(run, rng);
    run.snap = null; run.lastWasSpin = false;
    return r;
  }
  function buySpin(run) {
    if (run.phase !== 'spin' || run.gold < run.spinPrice) return false;
    run.gold -= run.spinPrice; run.spinPrice += 10; run.spinsLeft++; run.lastWasSpin = false;
    return true;
  }

  // ---------- бой ----------
  let uid = 1;
  function mkUnit(t, lv, team, perks) {
    const b = UNITS[t], m = LVL(lv);
    let hp = b.hp * m, dmg = (b.dmg || 0) * m, heal = (b.heal || 0) * m;
    if (team === 0) {
      if (!b.vehicle) hp *= 1 + 0.3 * (perks.vests || 0);
      if (b.vehicle) hp *= 1 + 0.35 * (perks.armor || 0);
      if (t === 'rifle' || t === 'mg') dmg *= 1 + 0.25 * (perks.fire || 0);
      if (t === 'rpg') dmg *= 1 + 0.4 * (perks.heat || 0);
      if (t === 'medic') heal *= 1 + (perks.hospital || 0);
    }
    return {
      id: uid++, t, lv, team, hp, maxHp: hp, dmg, heal, cd: 0.3, baseCd: b.cd, range: b.range, speed: b.speed,
      r: b.r, vehicle: !!b.vehicle, back: !!b.back, splash: b.splash || 0, proj: b.proj || null,
      antiArmor: b.antiArmor || 0, sniper: !!b.sniper, medic: !!b.medic,
      x: 0, y: 0, alive: true, target: null, retarget: 0,
      shotAt: -9, hitAt: -9, deadAt: 0, moving: false, face: team === 0 ? 1 : -1, hold: false,
    };
  }

  function layout(units, team) {
    const order = [2, 1, 3, 0, 4];
    const rows = 5, rowH = (FIELD.bottom - FIELD.top) / (rows - 1);
    let colX = 112;
    const groups = [units.filter((u) => !u.back), units.filter((u) => u.back)];
    for (const g of groups) {
      g.sort((a, b) => (b.vehicle - a.vehicle) || (b.lv - a.lv));
      let col = 0, row = 0;
      g.forEach((u, i) => {
        row = i % rows; col = Math.floor(i / rows);
        const x = Math.max(12, colX - col * 21 - (u.vehicle ? 8 : 0) - (row % 2 ? 5 : 0));
        u.x = team === 0 ? x : FIELD.w - x;
        u.y = FIELD.top + order[row] * rowH + (col % 2 ? 3 : 0);
        u.cd = 0.2 + (i % 5) * 0.09;
      });
      if (g.length) colX = Math.max(12, colX - Math.ceil(g.length / rows) * 21 - 6);
    }
  }

  function enemyList(stage) {
    const out = [];
    STAGES[stage].enemies.forEach(([t, lv, n]) => { for (let i = 0; i < n; i++) out.push({ t, lv }); });
    return out;
  }

  function makeBattle(run, opts) {
    const ours = run.army.map((u) => mkUnit(u.t, u.lv, 0, run.perks));
    const st = STAGES[run.stage], mult = st.mult || 1;
    const foes = enemyList(run.stage).map((u) => {
      const e = mkUnit(u.t, u.lv, 1, {});
      e.hp *= mult; e.maxHp *= mult; e.dmg *= mult;
      e.hold = !e.vehicle; // пехота обороняет точку, техника контратакует
      return e;
    });
    layout(ours, 0); layout(foes, 1);
    foes.forEach((e) => { e.px = e.x; e.py = e.y; e.leash = 45; e.coverId = -1; });
    // укрытия перед первой линией обороны, равномерно по рядам
    const cover = [];
    const inf = foes.filter((e) => !e.vehicle && !e.back);
    if (inf.length && st.cover) {
      const minX = Math.min.apply(null, inf.map((e) => e.x));
      const col = inf.filter((e) => e.x <= minX + 6).sort((a, c) => a.y - c.y);
      const n = Math.min(st.cover, col.length);
      for (let i = 0; i < n; i++) {
        const e = col[n === 1 ? Math.floor(col.length / 2) : Math.round((i * (col.length - 1)) / (n - 1))];
        const kind = st.bg === 'industry' ? 'block' : st.bg === 'base' && i % 2 ? 'block' : 'bags';
        cover.push({ id: i, team: 1, kind, x: Math.round(e.x - 6), y: Math.round(e.y + 3), hp: COVER.hp * mult, maxHp: COVER.hp * mult });
        e.leash = 0; e.coverId = i;
      }
    }
    const bombs = [];
    for (let i = 0; i < run.air; i++) bombs.push({ at: 1.3 + i * 0.42, stage: 0, x: 0, y: 0 });
    // свой генератор у каждого штурма: перезагрузка повторяет тот же бой
    const rng = mulberry32(hashStr(JSON.stringify(run.army) + '|' + run.stage + '|' + run.lives + '|' + run.air));
    return { units: ours.concat(foes), cover, rng, time: 0, bombs, jet: false, pend: [], events: [], over: false, win: false,
      quiet: !!(opts && opts.quiet), shake: 0 };
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const emit = (b, e) => { if (!b.quiet) b.events.push(e); };
  function dmgTo(a, d, base) {
    if (!d.vehicle) return base;
    return base * (a.antiArmor ? a.antiArmor : 0.5);
  }
  function hit(b, d, amount, blast) {
    if (!d.alive) return;
    d.hp -= amount; d.hitAt = b.time;
    if (blast) emit(b, { k: 'hurt', u: d, dmg: amount, x: blast.x, y: blast.y });
    if (d.hp <= 0) { d.alive = false; d.deadAt = b.time; emit(b, { k: 'die', u: d, blast: blast || null }); }
  }
  function coverFor(b, d, a) {
    if (d.vehicle) return null;
    for (const c of b.cover) {
      if (c.hp <= 0 || c.team !== d.team) continue;
      const side = d.team === 1 ? 1 : -1, behind = (d.x - c.x) * side;
      if (behind >= 3 && behind <= 24 && Math.abs(d.y - (c.y - 2)) <= 8 && (a.x - c.x) * side < 0) return c;
    }
    return null;
  }
  function coverHit(b, c, amount) {
    if (c.hp <= 0) return;
    c.hp -= amount;
    if (c.hp <= 0) {
      c.hp = 0; emit(b, { k: 'coverdie', c });
      for (const u of b.units) if (u.coverId === c.id) u.leash = 45;
    } else emit(b, { k: 'coverhit', c });
  }
  function moveToward(u, t, dt) {
    const dx = t.x - u.x, dy = t.y - u.y, d = Math.hypot(dx, dy) || 1;
    const s = Math.min(u.speed * dt, d);
    u.x += (dx / d) * s; u.y += (dy / d) * s;
    u.moving = true;
  }
  function pickTarget(u, foes) {
    let best = null, bs = Infinity;
    for (const f of foes) {
      const d = dist(u, f);
      let s = d;
      if (u.sniper) s = d > u.range ? 1e6 + d : -(f.dmg / UNITS[f.t].cd) - (f.t === 'sniper' || f.t === 'rpg' ? 50 : 0);
      if (u.antiArmor && f.vehicle && d < u.range * 1.6) s -= 120;
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  }
  function frontMate(mates, u) {
    let best = null;
    for (const m of mates) {
      if (!m.alive || m.medic) continue;
      if (!best || (u.team === 0 ? m.x > best.x : m.x < best.x)) best = m;
    }
    return best;
  }
  function splashAt(b, x, y, radius, dmg, team, src, target) {
    for (const f of b.units) {
      if (!f.alive || f.team === team) continue;
      if (Math.hypot(f.x - x, f.y - y) <= radius) hit(b, f, dmgTo(src, f, dmg * (f === target ? 1 : 0.6)), { x, y });
    }
    for (const c of b.cover) if (c.team !== team && Math.hypot(c.x - x, (c.y - y) * 1.3) <= radius + 8) coverHit(b, c, dmg);
  }

  function step(b, dt) {
    if (b.over) return;
    b.time += dt;
    const alive = b.units.filter((u) => u.alive);
    const teams = [alive.filter((u) => u.team === 0), alive.filter((u) => u.team === 1)];

    // авиаудары: самолёт, падение бомбы, взрыв
    if (b.bombs.length && !b.jet && b.time >= b.bombs[0].at - 1.0) { b.jet = true; emit(b, { k: 'jet' }); }
    for (const bm of b.bombs) {
      if (bm.stage === 0 && b.time >= bm.at - 0.45) {
        const foes = teams[1];
        if (!foes.length) { bm.stage = 2; continue; }
        let best = foes[0], bc = -1;
        for (const f of foes) {
          const c = foes.filter((g) => dist(f, g) < 45).length + (f.vehicle ? 2 : 0);
          if (c > bc) { bc = c; best = f; }
        }
        bm.x = best.x; bm.y = best.y; bm.stage = 1;
        emit(b, { k: 'bombfall', x: bm.x, y: bm.y, eta: 0.45 });
      } else if (bm.stage === 1 && b.time >= bm.at) {
        bm.stage = 2;
        for (const f of b.units) if (f.alive && f.team === 1 && Math.hypot(f.x - bm.x, f.y - bm.y) < 45) hit(b, f, 70, { x: bm.x, y: bm.y });
        for (const c of b.cover) if (Math.hypot(c.x - bm.x, c.y - bm.y) < 50) coverHit(b, c, 70);
        emit(b, { k: 'boom', x: bm.x, y: bm.y, r: 45, big: true });
        b.shake = 0.4;
      }
    }
    // снаряды в полёте
    for (const p of b.pend) {
      if (p.done || b.time < p.at) continue;
      p.done = true;
      const x = p.target.alive ? p.target.x : p.x, y = p.target.alive ? p.target.y : p.y;
      splashAt(b, x, y, p.splash, p.dmg, p.team, p.src, p.target);
      emit(b, { k: 'boom', x, y, r: p.splash, shell: p.kind === 'shell' });
      if (p.kind === 'shell') b.shake = Math.max(b.shake, 0.2);
    }
    if (b.pend.length > 40) b.pend = b.pend.filter((p) => !p.done);

    for (const u of alive) {
      if (!u.alive) continue;
      u.moving = false;
      u.cd -= dt; u.retarget -= dt;
      const mates = teams[u.team];
      const foes = teams[1 - u.team].filter((f) => f.alive);
      if (u.medic) {
        let w = null, wr = 1;
        for (const m of mates) {
          if (!m.alive || m === u || m.hp >= m.maxHp) continue;
          const r = m.hp / m.maxHp;
          if (r < wr && dist(u, m) < 170) { wr = r; w = m; }
        }
        const anchor = w || frontMate(mates, u);
        if (anchor) {
          const d = dist(u, anchor);
          if (w && d <= u.range) {
            if (u.cd <= 0) {
              const amt = Math.min(w.maxHp - w.hp, u.heal);
              w.hp += amt; u.cd = u.baseCd; u.shotAt = b.time;
              emit(b, { k: 'heal', u, t: w, amt });
            }
          } else if (d > 30) moveToward(u, anchor, dt);
        }
        continue;
      }
      if (!foes.length) continue;
      if (!u.target || !u.target.alive || u.retarget <= 0) { u.target = pickTarget(u, foes); u.retarget = 0.6; }
      const t = u.target;
      const d = dist(u, t);
      if (d > u.range) {
        if (!u.hold) moveToward(u, t, dt);
        else if (u.leash > 0) {
          // оборона: выходит навстречу, но не дальше поводка от своей позиции
          const ox = u.x, oy = u.y;
          moveToward(u, t, dt);
          if (Math.hypot(u.x - u.px, u.y - u.py) > u.leash) { u.x = ox; u.y = oy; u.moving = false; }
        }
      }
      else if (u.cd <= 0) {
        u.cd = u.baseCd; u.shotAt = b.time;
        if (u.proj) {
          const eta = d / PROJ_SPEED[u.proj];
          b.pend.push({ at: b.time + eta, kind: u.proj, target: t, x: t.x, y: t.y, splash: u.splash, dmg: u.dmg, team: u.team,
            src: { antiArmor: u.antiArmor }, done: false });
          emit(b, { k: u.proj, u, t, eta });
        } else if (u.splash) {
          emit(b, { k: 'shot', u, t, dmg: u.dmg, crit: false, cv: null });
          splashAt(b, t.x, t.y, u.splash, u.dmg, u.team, u, t);
        } else {
          // крит: снайпер — в голову (и мимо укрытия), остальные реже
          let dmg = dmgTo(u, t, u.dmg);
          const crit = b.rng() < (u.sniper ? 0.3 : u.vehicle ? 0.06 : 0.1);
          if (crit) dmg *= 2;
          const cv = u.sniper && crit ? null : coverFor(b, t, u);
          if (cv) dmg *= COVER.k;
          emit(b, { k: 'shot', u, t, dmg, crit, cv });
          hit(b, t, dmg);
        }
      }
    }

    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], c = alive[j];
        if (!a.alive || !c.alive) continue;
        const dx = c.x - a.x, dy = (c.y - a.y) * 1.6, dd = Math.hypot(dx, dy) || 0.01, min = (a.r + c.r) * 0.9;
        if (dd < min) {
          const p = (min - dd) / 2, nx = dx / dd, ny = dy / dd;
          a.x -= nx * p; a.y -= (ny * p) / 1.6; c.x += nx * p; c.y += (ny * p) / 1.6;
        }
      }
    }
    for (const u of alive) {
      u.y = Math.min(FIELD.bottom + 6, Math.max(FIELD.top - 8, u.y));
      u.x = Math.min(FIELD.w - 8, Math.max(8, u.x));
    }
    if (b.shake) b.shake = Math.max(0, b.shake - dt);
    if (b.events.length > 400) b.events.splice(0, b.events.length - 400);

    const a0 = b.units.some((u) => u.alive && u.team === 0 && !u.medic);
    const a1 = b.units.some((u) => u.alive && u.team === 1);
    const flying = b.pend.some((p) => !p.done) || b.bombs.some((bm) => bm.stage < 2 && teams[1].length);
    if (!a1 && !flying) { b.over = true; b.win = true; }
    else if (!a0 && !flying) { b.over = true; b.win = false; }
    else if (b.time > 75) { b.over = true; b.win = false; }
  }

  function offerPerks(run, rng) {
    const pool = PERKS.filter((p) => !(p.once && run.perks[p.id]));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
    return out;
  }

  function finishBattle(run, b, rng) {
    run.stats.battles++;
    run.air = 0; run.snap = null; run.lastWasSpin = false; run.rerollUsed = false;
    if (b.win) {
      const reward = Math.round((12 + 4 * run.stage) * (1 + 0.5 * perk(run, 'loot')));
      run.gold += reward;
      if (run.stage >= STAGES.length - 1) { run.phase = 'won'; return { win: true, reward, final: true }; }
      run.phase = 'perk'; run.perkOffer = offerPerks(run, rng);
      return { win: true, reward };
    }
    run.lives--;
    if (run.lives <= 0) { run.phase = 'over'; return { win: false, final: true }; }
    run.phase = 'spin'; run.spinsLeft = 2 + perk(run, 'radio'); run.spinPrice = 20;
    return { win: false, spins: run.spinsLeft };
  }

  // «Второй шанс» после проигранного забега: 1 жизнь и 2 спина, один раз за забег.
  function revive(run) {
    if (run.phase !== 'over' || run.revived || run.medalsGiven) return false;
    run.revived = true; run.lives = 1; run.phase = 'spin';
    run.spinsLeft = 2 + perk(run, 'radio'); run.spinPrice = 20;
    return true;
  }

  function choosePerk(run, id, rng) {
    if (run.phase !== 'perk' || !run.perkOffer || !run.perkOffer.includes(id)) return null;
    run.perks[id] = (run.perks[id] || 0) + 1;
    let info = null;
    if (id === 'airsup') run.air += 2;
    if (id === 'veteran') {
      const c = run.army.filter((u) => u.lv === 1);
      if (c.length) { const u = c[Math.floor(rng() * c.length)]; u.lv = 2; info = u.t; }
      mergeArmy(run);
    }
    run.perkOffer = null; run.stage++; run.phase = 'spin';
    run.spinsLeft = 3 + perk(run, 'radio'); run.spinPrice = 20;
    return { id, info };
  }

  function captured(run) { return run.phase === 'won' ? STAGES.length : run.stage; }
  function runMedals(run) { return captured(run) + (run.phase === 'won' ? 3 : 0); }
  function applyRunEnd(meta, run) {
    if (run.medalsGiven) return run.medalsEarned || 0;
    const m = runMedals(run);
    meta.medals += m; meta.stats.runs++;
    if (run.phase === 'won') meta.stats.wins++;
    meta.stats.best = Math.max(meta.stats.best, captured(run));
    meta.stats.jackpots += run.stats.jackpots; meta.stats.spins += run.stats.spins;
    run.medalsGiven = true; run.medalsEarned = m;
    return m;
  }

  return {
    SYMBOLS, SYMBOL_ORDER, COVER, UNITS, UNIT_NAME, STAGES, PERKS, UPGRADES, SKINS, CRATE, REROLL_PRICE, REVIVE_PRICE, FIELD,
    mulberry32, newMeta, upgradeLevel, upgradeCost, buyUpgrade, buySkin, equipSkin, openCrate, revive,
    newRun, odds, pityMax, holdPrice, toggleHold, spin, canReroll, reroll, buySpin,
    mergeArmy, makeBattle, step, finishBattle, choosePerk, enemyList, captured, runMedals, applyRunEnd,
  };
});

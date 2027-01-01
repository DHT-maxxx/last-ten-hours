/* ============================================================
   最后十小时 · 游戏引擎 / UI / 渲染
   ============================================================ */
(function () {
  'use strict';

  const SAVE_KEY = 'last_ten_hours_save_v1';
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);

  let S = null;
  let lastFrame = performance.now();
  let uiAcc = 0;
  let saveAcc = 0;
  let toastUntil = 0;
  let toastText = '';
  let flashDoor = 0;
  let zeds = [];
  let lastPanelHTML = '';
  let panelPointerDown = false;   // 正在按压面板内控件：暂缓重建 DOM，避免吞掉点击
  let viewMode = window.innerWidth <= 640 ? 'zoom' : 'fit';
  let lastQuickHTML = '';
  let modalLocked = false;   // 事件/里程碑弹窗：暂停时间且不允许点遮罩关闭
  let prevSpeed = 1;
  let activeDefense = null;  // 限时守门交互的运行时状态（不进存档）
  let defTimer = null;
  let huntState = null;      // 翻箱倒柜弹窗的运行时状态（不进存档）
  let choreState = null;     // 应急小活儿限时交互的运行时状态（不进存档）
  let choreTimer = null;
  let eventAutoTimer = null; // 抉择事件超时自动选择的计时器

  /* -------------------- 工具 -------------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /* -------------------- 音效与红屏（WebAudio 合成，零外部资源） -------------------- */
  let audioCtx = null;
  let soundOn = true;
  try { soundOn = localStorage.getItem('lth_sound') !== '0'; } catch (_) {}
  function audio() {
    if (!soundOn) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (_) { return null; }
  }
  function tone(freq, dur, type, gain, delay, slideTo) {
    const ac = audio();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain || 0.08, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ac.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  function noise(dur, gain, delay) {
    const ac = audio();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource(); src.buffer = buf;
    const filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 620;
    const g = ac.createGain(); g.gain.setValueAtTime(gain || 0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(g); g.connect(ac.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  const SFX = {
    breach() { noise(0.5, 0.22); tone(95, 0.45, 'sawtooth', 0.16, 0, 42); tone(70, 0.6, 'triangle', 0.12, 0.08, 35); },
    wave()   { tone(140, 0.9, 'sawtooth', 0.09, 0, 88); tone(112, 0.9, 'sawtooth', 0.08, 0.35, 70); noise(0.7, 0.07, 0.1); },
    milestone() { tone(392, 0.5, 'sine', 0.07, 0); tone(494, 0.55, 'sine', 0.07, 0.14); tone(587, 0.8, 'sine', 0.08, 0.28); },
    event()  { tone(523, 0.16, 'triangle', 0.07, 0); tone(659, 0.24, 'triangle', 0.07, 0.15); },
    victory() { [392, 494, 587, 784].forEach((f, i) => tone(f, 1.1, 'sine', 0.08, i * 0.18)); },
    die()    { tone(180, 1.1, 'sawtooth', 0.12, 0, 48); noise(0.6, 0.1, 0.05); },
    lowMorale() { tone(78, 0.38, 'sine', 0.14, 0, 50); tone(70, 0.42, 'sine', 0.12, 0.45, 44); noise(0.45, 0.05, 0.15); },
    loot() { tone(587, 0.12, 'triangle', 0.055, 0); tone(784, 0.18, 'triangle', 0.055, 0.09); },
    hammer() { tone(190, 0.09, 'square', 0.09, 0, 90); noise(0.08, 0.08); },
    fire()   { noise(0.32, 0.13); tone(260, 0.24, 'sawtooth', 0.06, 0, 90); },
    defend() { tone(330, 0.14, 'triangle', 0.07, 0); tone(440, 0.2, 'triangle', 0.07, 0.08); },
    goal()   { [523, 659, 784].forEach((f, i) => tone(f, 0.28, 'sine', 0.06, i * 0.09)); }
  };
  function flashScreen(kind) {
    const el = $('alert-flash');
    if (!el) return;
    el.classList.remove('breach', 'wave');
    void el.offsetWidth; // 重置动画
    el.classList.add(kind);
  }

  function timeLabel(t) {
    if (t < PREP_MINUTES) {
      const rem = Math.max(0, Math.ceil(PREP_MINUTES - t));
      const h = Math.floor(rem / 60), m = rem % 60;
      return `T-${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    const after = t - PREP_MINUTES;
    const d = Math.floor(after / 1440) + 1;
    const h = Math.floor((after % 1440) / 60);
    const m = Math.floor(after % 60);
    return `D${d} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function log(text, type) {
    S.logs.push({ t: timeLabel(S.time), text, type: type || '' });
    if (S.logs.length > 80) S.logs.shift();
    renderLogbar();
  }

  function toast(text) {
    toastText = text;
    toastUntil = performance.now() + 2800;
    $('scene-caption').textContent = text;
  }

  // 物资入账弹出动画：gains 为 [{ item, n }]，按物品色显示彩色徽章
  let lootTimer = null;
  function lootPopup(title, gains) {
    const items = (gains || []).filter(g => g.n > 0 && ITEMS[g.item]);
    if (!items.length) return;
    const el = $('loot-pop');
    if (!el) return;
    el.innerHTML = `<div class="loot-pop-title">${escapeHTML(title)}</div>
      <div class="loot-pop-list">${items.map((g, i) => {
        const it = ITEMS[g.item];
        return `<span class="loot-chip" style="--chip-color:${it.color};animation-delay:${i * 60}ms">
          <span class="dot"></span><span class="nm">${escapeHTML(it.name)}</span><span class="qty">+${g.n}</span>
        </span>`;
      }).join('')}</div>`;
    el.classList.remove('show');
    void el.offsetWidth; // 重置动画
    el.classList.add('show');
    SFX.loot();
    clearTimeout(lootTimer);
    lootTimer = setTimeout(() => { el.classList.remove('show'); }, 2900);
  }

  function capacity() {
    const lv = S.build.shelves;
    return [BASE_CAP, 160, 220, 300][lv];
  }

  // 外出搜刮背包格数（随身口袋等级决定）：Lv0 基线 12/18，逐级扩容
  function packCarry(deep) {
    const lv = clamp(S.build.pack || 0, 0, 3);
    const table = deep ? [18, 26, 36, 48] : [12, 18, 26, 36];
    return table[lv];
  }

  function usedCap() {
    let n = 0;
    for (const k of MATERIAL_KEYS) n += Math.floor(S.inv[k] || 0);
    return n;
  }

  function boardsDefense() {
    return [0, 18, 45, 75][S.build.boards];
  }

  function doorMaxHP() {
    return 100 + S.build.boards * 40;
  }

  function trapsDefense() {
    return S.build.traps * 10;
  }

  function lampOn() {
    return S.build.lamp > 0 && S.genOn && S.inv.fuel > 0;
  }

  // 破败度 0..1：随游戏进程 steadily 递增，城市越来越破败
  function ruinLevel() {
    if (S.phase === 'prep') {
      return 0.06 + 0.34 * clamp(S.time / PREP_MINUTES, 0, 1);
    }
    const after = Math.max(0, S.time - PREP_MINUTES);
    return 0.40 + 0.60 * clamp(after / (SURVIVE_GOAL_DAYS * 1440), 0, 1);
  }

  // 无尽模式：灾变后天数（从 0 起算）；历史最佳天数跨轮回存 localStorage
  const ENDLESS_BEST_KEY = 'last_ten_hours_endless_best';
  function endlessDays() {
    return Math.max(0, (S.time - PREP_MINUTES) / 1440);
  }
  function endlessDayNo() {
    return Math.floor(endlessDays()) + 1;
  }
  function getEndlessBest() {
    try { return Number(localStorage.getItem(ENDLESS_BEST_KEY)) || 0; } catch (e) { return 0; }
  }
  function setEndlessBest(days) {
    try { localStorage.setItem(ENDLESS_BEST_KEY, String(days)); } catch (e) {}
  }
  // 尸压上限：剧情期 125；无尽期随超出第 7 天的天数无上限抬升，保证最终压过任何防御
  function pressureCap() {
    if (!S || !S.endless) return 125;
    return 125 + Math.max(0, endlessDays() - SURVIVE_GOAL_DAYS) * 18;
  }

  // 无尽模式：每夜随机「尸潮词条」，让后期不是单纯的数值重复
  const ENDLESS_MODIFIERS = [
    { id: 'swift',    icon: '🏃', name: '疾行尸群', color: '#ff8a6b', effect: '撞门更狠 · 守门倒计时更短',
      target: 18, doorMul: 1.35, defDur: 12, weight: 3 },
    { id: 'hammer',   icon: '🔨', name: '重锤之夜', color: '#ff5c5c', effect: '破门伤害加重 · 门窗损耗翻倍',
      target: 10, doorMul: 1.7, breachMul: 1.5, weight: 3 },
    { id: 'swarm',    icon: '🧟', name: '尸海压境', color: '#d982ff', effect: '尸压目标大涨 · 尸群叠成墙',
      target: 34, waveAdd: 14, weight: 3 },
    { id: 'bloodmoon',icon: '🩸', name: '血月高悬', color: '#ff4466', effect: '士气渐失 · 尸压抬升',
      target: 16, moraleDrain: 0.14, weight: 2 },
    { id: 'fog',      icon: '🌫️', name: '腐雾弥漫', color: '#9ab4c8', effect: '尸压持续偏高 · 呼吸都发沉',
      target: 22, weight: 2 },
    { id: 'silent',   icon: '🌙', name: '死寂之夜', color: '#7fd6a8', effect: '尸群暂歇 · 难得的喘息',
      target: -22, doorMul: 0.65, weight: 1 }
  ];
  const MOD_BY_ID = Object.fromEntries(ENDLESS_MODIFIERS.map(m => [m.id, m]));

  // 无尽模式：天数分段称号（排行榜式，按当前坚持天数授予）
  const ENDLESS_TITLES = [
    { day: 8,  icon: '🕯️', name: '守灯人' },
    { day: 10, icon: '🎖️', name: '老兵' },
    { day: 14, icon: '🛡️', name: '铁门守望' },
    { day: 20, icon: '🏰', name: '孤堡' },
    { day: 28, icon: '🔥', name: '不灭之灯' },
    { day: 40, icon: '👑', name: '末世传奇' },
    { day: 60, icon: '🌟', name: '长夜尽头' }
  ];
  function endlessTitle(dayNo) {
    let t = ENDLESS_TITLES[0];
    for (const x of ENDLESS_TITLES) if (dayNo >= x.day) t = x;
    return t;
  }
  // 当前应展示的「夜」编号：夜里就是当夜，白天预告下一夜（与 hordeTick 的 nightIndex 同基准）
  function activeModNightIndex() {
    const after = S.time - PREP_MINUTES;
    const ni = Math.floor(after / 1440);
    const hour = (18 + after / 60) % 24;
    const night = hour < 6 || hour >= 19;
    return night ? ni : ni + 1;
  }
  // 按 nightIndex 抽定并缓存词条，避开上一夜、带权重；进存档保证读档稳定
  function modForNight(nightIndex) {
    S.flags.endlessMods = S.flags.endlessMods || {};
    const key = String(nightIndex);
    const cached = MOD_BY_ID[S.flags.endlessMods[key]];
    if (cached) return cached;
    const prev = S.flags.endlessMods[String(nightIndex - 1)];
    const pool = ENDLESS_MODIFIERS.filter(m => m.id !== prev);
    let total = 0; for (const m of pool) total += m.weight;
    let r = Math.random() * total, chosen = pool[pool.length - 1];
    for (const m of pool) { r -= m.weight; if (r <= 0) { chosen = m; break; } }
    S.flags.endlessMods[key] = chosen.id;
    save(); // 词条一经抽定即落盘，刷新页面不会重抽
    return chosen;
  }
  function currentEndlessMod() {
    if (!S || !S.endless) return null;
    return modForNight(activeModNightIndex());
  }

  // 随机天气：晴 / 雨 / 雷暴，随破败度提高恶劣天气概率
  function weatherTick() {
    if (!S.weather) S.weather = { type: 'clear', until: S.time + 60 };
    if (S.time < S.weather.until) return;
    const ruin = ruinLevel();
    const roll = Math.random();
    const stormP = 0.06 + ruin * 0.24;
    const rainP = 0.14 + ruin * 0.26;
    let type = 'clear', dur;
    if (roll < stormP) { type = 'storm'; dur = rnd(28, 58); }
    else if (roll < stormP + rainP) { type = 'rain'; dur = rnd(45, 95); }
    else { type = 'clear'; dur = rnd(60, 145); }
    S.weather = { type, until: S.time + dur };
    if (type === 'storm') log('【雷暴】乌云压顶，闪电撕开夜空，暴雨砸在加固的门窗上。', 'warn');
    else if (type === 'rain') log('下起了冷雨，街面泛起浑浊的反光。');
    else log('雨停了，灰烬重新落回街道。');
  }

  // 反查「能产出某物品的合成配方」，用于缺料时一键跳到制作界面
  function craftRecipeFor(item) {
    const r = RECIPES.find(x => x.out && x.out[item] > 0);
    return r ? r.id : null;
  }
  function costText(cost) {
    return Object.entries(cost).map(([k, v]) => {
      const have = k === 'cash' ? S.cash : (S.inv[k] || 0);
      const ok = have >= v;
      const recipe = !ok && k !== 'cash' ? craftRecipeFor(k) : null;
      const label = `${ITEMS[k].name} ${v}${ok ? '' : `(${Math.floor(have)})`}`;
      if (recipe) {
        return `<span class="cost-no cost-craft" data-goto-craft="${recipe}" title="点此去合成 ${ITEMS[k].name}">${label}<b>⚒去造</b></span>`;
      }
      return `<span class="${ok ? 'cost-ok' : 'cost-no'}">${label}</span>`;
    }).join('');
  }

  function canAfford(cost) {
    return Object.entries(cost).every(([k, v]) =>
      (k === 'cash' ? S.cash : (S.inv[k] || 0)) >= v);
  }

  function pay(cost) {
    for (const [k, v] of Object.entries(cost)) {
      if (k === 'cash') S.cash -= v;
      else S.inv[k] = Math.max(0, (S.inv[k] || 0) - v);
    }
  }

  function reqMet(req) {
    if (!req) return true;
    return Object.entries(req).every(([k, v]) => (S.build[k] || 0) >= v);
  }

  function reqText(req) {
    if (!req) return '';
    return Object.entries(req).map(([k, v]) =>
      `需 ${BUILDINGS.find(b => b.id === k).name} Lv.${v}`).join(' · ');
  }

  /* -------------------- 初始化 -------------------- */
  function spawnZeds() {
    zeds = [];
    // 由远及近四层：街道纵深人潮 → 远中 → 中景 → 近景贴小屋两侧
    // 数组按 depth 顺序排列，zedCount 渐增时尸群自然从远处向小屋铺开、越聚越多
    const layers = [
      { depth: 0, count: 22, xL: [6, 70],    xR: [842, 896], y: [268, 322] },
      { depth: 1, count: 16, xL: [42, 112],  xR: [800, 870], y: [296, 360] },
      { depth: 2, count: 14, xL: [84, 148],  xR: [766, 836], y: [324, 390] },
      { depth: 3, count: 14, xL: [120, 170], xR: [750, 800], y: [344, 420] }
    ];
    for (const L of layers) {
      for (let i = 0; i < L.count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        zeds.push({
          side, depth: L.depth,
          x: side < 0 ? rnd(L.xL[0], L.xL[1]) : rnd(L.xR[0], L.xR[1]),
          y: rnd(L.y[0], L.y[1]),
          phase: rnd(0, Math.PI * 2),
          speed: rnd(0.4, 1.1),
          size: rnd(0.85, 1.15),
          pose: Math.floor(rnd(0, 4))
        });
      }
    }
  }
  function newGame(meta) {
    clearInterval(defTimer); defTimer = null; activeDefense = null;
    clearInterval(choreTimer); choreTimer = null; choreState = null;
    clearInterval(eventAutoTimer); eventAutoTimer = null;
    huntState = null;
    const m = meta || { deaths: 0, extraNotes: [], bonusCash: 0 };
    const inv = {};
    for (const k of MATERIAL_KEYS) inv[k] = 0;
    inv.food = 4;
    inv.water = 4;
    // 重生带回的启动工具箱：足够先钉窗再搭「储物货架 Lv1」（或反过来），
    // 避免照预言囤满食物后仓库锁死、买不进木材而无从扩容
    inv.wood = 16;
    inv.metal = 8;

    S = {
      time: 0,
      speed: 1,
      phase: 'prep',           // prep | disaster | dead | victory
      endless: false,          // 通关后进入无尽模式：尸压无上限递增，记录最长坚持天数
      deaths: m.deaths || 0,
      extraNotes: (m.extraNotes || []).slice(),
      cash: START_CASH + (m.bonusCash || 0),
      inv,
      build: {
        boards: 0, shelves: 0, generator: 0, lamp: 0, garden: 0,
        stove: 0, workbench: 0, purifier: 0, traps: 0, pack: 0
      },
      genOn: false,
      vitals: { hunger: 92, thirst: 92, energy: 100, health: 100, morale: 80 },
      doorHP: 100,
      pressure: 0,
      stock: {},
      produce: { garden: 0, purifier: 0 },
      weather: { type: 'clear', until: rnd(70, 130) },
      busy: null,
      logs: [],
      flags: { breached: 0, disaster: false, wave3: false, wave5: false, wave7: false, firstDark: false, victory: false, lowMorale: false, lastBreachAt: -9999,
        ateSoup: 0, gotVeg: 0, cleanNight: 0, scouts: 0, scoutDay: 0, scavCount: 0, lastDefenseAt: -9999, nextDefenseAt: PREP_MINUTES + 480, survivorUpkeepDay: 0,
        nextChoreAt: PREP_MINUTES + 240, choreDone: 0, allyRepair: 0, allyGuard: 0 },
      warns: {},
      // 灾变期节奏：周期性抉择事件 + 每日清晨里程碑
      event: { nextAt: PREP_MINUTES + 300, lastId: null, count: 0 },
      stats: { peakPressure: 0, nightPeak: 0, nightBreaches: 0, lastMilestone: 0, lastEventId: null },
      // v2 玩法深化：幸存者、电台线索、生存目标
      survivor: null,
      radioChain: 0,
      goalsDone: [],
      gear: {},                // 已打造的随身装备 { gloves:1, torch:1, mask:1 }（永久拥有）
      gearOn: {},              // 出门勾选携带的装备 { gloves:1, ... }（0/1）
      craftStation: 'bench',   // bench 工作台 | stove 炉灶
      chore: null,             // 当前挂起的应急小活儿 { id, at }（灾变后场景气泡）
      choreStreak: 0,          // 连续完成应急小活儿次数
      tab: 'shop'
    };

    for (const loc of LOCATIONS) S.stock[loc.id] = Object.assign({}, loc.stock);
    spawnZeds();

    log('你从十小时前醒来。桌上的日历没变，可你已经死过' + S.deaths + '次。', 'good');
    renderAll();
    save();
  }

  /* -------------------- 核心时间推进 -------------------- */
  function busyAction(label, minutes, onDone, note) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return false; }
    S.busy = { label, total: minutes, remain: minutes, onDone, note };
    renderAll();
    return true;
  }

  function advance(dtMin) {
    if (S.phase !== 'prep' && S.phase !== 'disaster') return;
    let left = dtMin;
    while (left > 0.001) {
      const step = Math.min(2, left);
      left -= step;
      stepTick(step);
      if (modalLocked || S.phase !== 'prep' && S.phase !== 'disaster') break;
    }
    // 只按实际推进的时间扣赶工进度：弹窗（事件/尸潮/里程碑）中断时不能把未走过的 dtMin 也扣掉
    const elapsed = dtMin - left;
    if (S.busy && elapsed > 0) {
      S.busy.remain -= elapsed;
      if (S.busy.remain <= 0) {
        const done = S.busy.onDone;
        S.busy = null;
        if (done) done();
      }
    }
  }

  function stepTick(step) {
    const prev = S.time;
    S.time += step;
    const v = S.vitals;

    // 生理消耗
    v.hunger = clamp(v.hunger - 0.09 * step, 0, 100);
    v.thirst = clamp(v.thirst - 0.095 * step, 0, 100);
    v.energy = clamp(v.energy - 0.015 * step, 0, 100);
    if (v.hunger <= 0) v.health = clamp(v.health - 0.08 * step, 0, 100);
    if (v.thirst <= 0) v.health = clamp(v.health - 0.12 * step, 0, 100);

    // 发电机耗油
    if (S.genOn && S.build.generator > 0) {
      const burn = S.build.generator >= 2 ? 1 / 360 : 1 / 240;
      S.inv.fuel = Math.max(0, S.inv.fuel - burn * step);
      if (S.inv.fuel <= 0) {
        S.genOn = false;
        log('发电机没油了，屋里的灯灭了。', 'warn');
      }
    }

    // 灯光与士气
    if (lampOn()) {
      const gain = S.build.lamp >= 2 ? 0.056 : 0.028; // 双灯照明：士气回升翻倍
      v.morale = clamp(v.morale + gain * step, 0, 100);
    } else if (S.phase === 'disaster') {
      const wx = S.weather ? S.weather.type : 'clear';
      const stormDrag = wx === 'storm' ? 0.012 : wx === 'rain' ? 0.005 : 0;
      v.morale = clamp(v.morale - (0.025 + stormDrag) * step, 0, 100);
      if (!S.flags.firstDark) {
        S.flags.firstDark = true;
        log('黑暗里，窗外的脚步声变得格外清楚。', 'warn');
      }
    }
    // 士气接入真实后果：跌破 15 时身心开始垮掉，缓慢损血并警告；回到 30 以上解除
    // 阈值刻意压低、强度温和，不影响正常亮灯游玩的玩家
    if (v.morale < 15 && S.phase === 'disaster') {
      v.health = clamp(v.health - 0.012 * step, 0, 100);
      if (!S.flags.lowMorale) {
        S.flags.lowMorale = true;
        log('【士气崩溃】太久没见光、没喘口气，你手抖得握不住钉子，身体一点点垮下去。点亮灯、喝碗热汤能缓过来。', 'warn');
        toast('士气崩溃：身体在一点点垮下去，快点亮灯、喝碗热汤！');
        flashScreen('wave'); SFX.lowMorale();
      }
    } else if (v.morale >= 30 && S.flags.lowMorale) {
      S.flags.lowMorale = false;
    }

    // 商店库存随时间被抢购
    if (S.phase === 'prep') decayStock(step);

    // 天气演化
    weatherTick();

    // 屋内生产
    if (S.build.garden > 0) {
      const period = [0, 180, 150, 120][S.build.garden] * (S.build.lamp >= 2 ? 0.85 : 1);
      S.produce.garden += step;
      if (S.produce.garden >= period) {
        S.produce.garden = 0;
        const yieldVeg = [0, 2, 3, 4][S.build.garden] + (S.build.lamp >= 2 ? 1 : 0); // 双灯补光：每茬多收 1 棵
        if (S.inv.water >= 1 && usedCap() - 1 + yieldVeg <= capacity()) {
          S.inv.water -= 1;
          S.inv.veg += yieldVeg;
          S.flags.gotVeg = (S.flags.gotVeg || 0) + 1;
          lootPopup('种植箱收获', [{ item: 'veg', n: yieldVeg }]);
          log(`种植箱收获鲜菜 ×${yieldVeg}${S.build.lamp >= 2 ? '（双灯补光多收 1 棵）' : ''}。`, 'good');
        } else if (S.inv.water < 1) {
          log('种植箱缺水，菜苗停住了。', 'warn');
        }
      }
    }
    if (S.build.purifier > 0) {
      S.produce.purifier += step;
      if (S.produce.purifier >= 150) {
        S.produce.purifier = 0;
        if (usedCap() + 3 <= capacity()) {
          S.inv.water += 3;
          lootPopup('净水器攒水', [{ item: 'water', n: 3 }]);
          log('净水器滴答滴答，攒下饮用水 ×3。', 'good');
        }
      }
    }

    // 过渡：灾变降临
    if (prev < PREP_MINUTES && S.time >= PREP_MINUTES) triggerDisaster();

    // 灾变后：尸群与门窗、周期性抉择事件、每夜里程碑
    if (S.phase === 'disaster') {
      const hd = hordeTick(step);
      survivorTick(step);
      // 空窗氛围播报：每隔 3~5 游戏小时给一句环境描写，让「没事干等」不空转（纯文案）
      if (S.flags.nextAmbientAt === undefined) S.flags.nextAmbientAt = S.time + 180;
      if (S.time >= S.flags.nextAmbientAt) {
        S.flags.nextAmbientAt = S.time + rnd(180, 300);
        log(AMBIENT_LINES[Math.floor(Math.random() * AMBIENT_LINES.length)], 'info');
      }
      if (!modalLocked) {
        checkGoals();
        // 尸潮压境时触发限时守门交互（把纯数值掉血变成主动攻防）
        if (maybeTriggerDefense(hd)) {
          // 守门弹窗已接管，暂停后续弹窗与推进
        } else {
          choreTick();
          checkMilestone();
          checkEvent();
          checkNoteUnlock();
        }
      }
    } else if (S.phase === 'prep') {
      checkGoals();
    }

    // 结局（胜利只触发一次，点「继续无尽生存」后不再重复弹窗）
    if (S.phase === 'disaster' && !S.flags.victory && S.time >= PREP_MINUTES + SURVIVE_GOAL_DAYS * 1440) {
      triggerVictory();
    }
    checkWarnings();
    if (v.health <= 0) die('身体撑不住了');
  }

  function decayStock(step) {
    for (const loc of LOCATIONS) {
      for (const [item, rate] of Object.entries(loc.decay)) {
        const cur = S.stock[loc.id][item] || 0;
        if (cur > 0) S.stock[loc.id][item] = Math.max(0, cur - rate * step / 60);
      }
    }
  }

  function triggerDisaster() {
    S.phase = 'disaster';
    S.flags.disaster = true;
    log('【灾变】十小时到了。警报撕破夜色，整座城市开始尖叫。', 'warn');
    toast('十小时到了。窗外是游荡的尸群，屋里有我种的菜、炖的汤和一盏亮着的灯。');
    renderAll();
  }

  function hordeTick(step) {
    const after = S.time - PREP_MINUTES;
    const days = after / 1440;
    // 与 renderScene 同一时钟基准：灾变发生在傍晚 18:00，之后每过 1 小时推进 1 小时
    const hour = (18 + after / 60) % 24;
    const night = hour < 6 || hour >= 19;
    const nightIndex = Math.floor(after / 1440);
    // 无尽词条：仅夜间生效，入夜播报一次
    const mod = (S.endless && night) ? currentEndlessMod() : null;
    if (mod && S.flags.endlessModLogNight !== nightIndex) {
      S.flags.endlessModLogNight = nightIndex;
      log(`【今夜词条 · ${mod.name}】${mod.effect}。`, 'warn');
      toast(`今夜词条：${mod.icon} ${mod.name} —— ${mod.effect}`);
    }

    // 第 3 / 5 / 7 夜尸潮高峰 + 后期每夜持续加压，让 7 天里张力不断爬升
    let wave = 0, bigWave = false;
    if (night && hour >= 20 && hour < 24) {
      if (nightIndex >= 2 && !S.flags.wave3) {
        S.flags.wave3 = true;
        wave += 22; bigWave = true;
        log('【尸潮】第三夜，北面涌来一大群尸群，撞得窗框嗡嗡作响！', 'warn');
        flashScreen('wave'); SFX.wave();
      }
      if (nightIndex >= 4 && !S.flags.wave5) {
        S.flags.wave5 = true;
        wave += 36; bigWave = true;
        log('【尸潮】第五夜，有史以来最大的一波尸潮压到了门外！', 'warn');
        flashScreen('wave'); SFX.wave();
      }
      if (nightIndex >= 6 && !S.flags.wave7) {
        S.flags.wave7 = true;
        wave += 55; bigWave = true;
        log('【尸潮】第七夜，黎明前最后的尸群疯了一样扑向小屋！守住这一夜！', 'warn');
        flashScreen('wave'); SFX.wave();
      }
      if (nightIndex >= 2) wave += 5 + Math.min(24, nightIndex * 4);
      // 无尽模式：第 8 夜起每夜再来一波，且随天数无上限加码，直到防线被彻底压垮
      if (S.endless && nightIndex >= 7) {
        const over = nightIndex - 6;
        wave += 18 + over * 9;
        bigWave = true;
        if (S.flags.endlessWaveNight !== nightIndex) {
          S.flags.endlessWaveNight = nightIndex;
          log(`【无尽·第 ${nightIndex + 1} 夜】尸潮比前一夜更密，墙外的影子几乎叠成了墙。`, 'warn');
        }
      }
    }

    let noise = (S.genOn ? (S.build.generator >= 2 ? 3 : 6) : 0) + 3;
    if (S.survivor) noise = Math.ceil(noise * 0.5); // 陈默把发电机哄得轻了些
    const survRelief = S.survivor ? 14 : 0;
    // 夜间威胁随天数递增：第 1 夜温和（留给上手），之后逐夜收紧；第 5/7 夜会压过满防御，逼你亲手守门
    const nightBonus = night ? (nightIndex === 0 ? 4 : 10 + Math.min(S.endless ? 1e9 : 30, (nightIndex - 1) * 5)) : 0;
    let modTarget = mod ? (mod.target + (mod.waveAdd || 0)) : 0;
    if (mod && mod.id === 'fog' && gearOn('mask')) modTarget = Math.round(modTarget / 2);
    const rawTarget = 8 + days * 9 + nightBonus + noise + wave - trapsDefense() - survRelief + modTarget;
    const target = clamp(rawTarget, 0, S.endless ? pressureCap() : 145);
    S.pressure += (target - S.pressure) * Math.min(1, 0.012 * step);
    S.stats.peakPressure = Math.max(S.stats.peakPressure, S.pressure);
    S.stats.nightPeak = Math.max(S.stats.nightPeak, S.pressure);
    if (mod && mod.moraleDrain) S.vitals.morale = clamp(S.vitals.morale - mod.moraleDrain * step, 0, 100);

    const defense = boardsDefense() + trapsDefense();
    const overflow = S.pressure - defense;
    if (overflow > 0) {
      S.doorHP -= overflow * 0.032 * step * (mod ? (mod.doorMul || 1) : 1);
      flashDoor = Math.max(flashDoor, Math.min(1, overflow / 40));
      if (S.doorHP <= 0) breach();
    } else if (S.doorHP < doorMaxHP()) {
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 0.06 * step);
    }
    return { wave, bigWave, night, nightIndex, overflow, defense, mod };
  }

  function breach() {
    S.flags.breached++;
    S.flags.lastBreachAt = S.time;
    const hour = (18 + (S.time - PREP_MINUTES) / 60) % 24;
    const isNight = hour < 6 || hour >= 19;
    const mod = (S.endless && isNight) ? currentEndlessMod() : null;
    const dmg = Math.round(16 * (mod ? (mod.breachMul || 1) : 1));
    S.vitals.health = clamp(S.vitals.health - dmg, 0, 100);
    S.vitals.morale = clamp(S.vitals.morale - 18, 0, 100);
    const lootable = ['food', 'water', 'meds', 'fuel', 'battery', 'wood'];
    let lost = [];
    for (let i = 0; i < 2; i++) {
      const k = pick(lootable);
      const n = Math.min(Math.floor(S.inv[k] || 0), Math.ceil(rnd(1, 3)));
      if (n > 0) { S.inv[k] -= n; lost.push(`${ITEMS[k].name}×${n}`); }
    }
    S.doorHP = Math.max(35, doorMaxHP() * 0.35);
    S.pressure = Math.max(0, S.pressure - 22);
    log(`【破门】门窗被撞开！你拼死封回去，受了伤（生命 -${dmg}）${lost.length ? '，被抢走 ' + lost.join('、') : ''}。`, 'warn');
    toast('门被撞开了。我拼死把它重新封上，手在发抖，但还不能停。');
    flashScreen('breach'); SFX.breach();
  }

  /* -------------------- 限时守门交互（灾变后主动攻防） -------------------- */
  function maybeTriggerDefense(hd) {
    if (!hd || !hd.night || S.phase !== 'disaster' || activeDefense) return false;
    if (S.time < PREP_MINUTES + 240) return false; // 第一夜前段留给上手
    const cooldownOK = S.time >= (S.flags.nextDefenseAt || 0);
    const pressureHigh = S.pressure >= hd.defense - 6;
    if (!cooldownOK || (!hd.bigWave && !pressureHigh)) return false;
    startDefense(hd);
    return true;
  }

  function startDefense(hd) {
    const threatCap = S.endless ? 115 + Math.max(0, hd.nightIndex - 6) * 16 : 115;
    const threat = clamp(Math.round(22 + hd.wave * 1.1 + hd.nightIndex * 6 + S.pressure * 0.24), 24, threatCap);
    const mod = S.endless ? currentEndlessMod() : null;
    const dur = mod ? (mod.defDur || 15) : 15;
    activeDefense = {
      threat, guard: 0, duration: dur, left: dur,
      lastAt: {}, flash: '', ended: false, touched: false, autoAt: 0
    };
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    const label = hd.bigWave ? '大尸潮压门！' : '尸群撞门！';
    const modBanner = mod
      ? `<div class="endless-mod-banner" style="--mod-color:${mod.color}"><span>${mod.icon} <b>今夜词条 · ${mod.name}</b></span><span>${mod.effect}</span></div>`
      : '';
    showModal(`
      <div class="evt-icon">🪓</div>
      <h2 class="def-title">${label}守住这一波</h2>
      ${modBanner}
      <p class="quote">门外的东西越聚越多，木头在咯吱作响。<b>在倒计时结束前把「抵御」推满</b>，门就还守得住。<br><span class="def-auto-note">没顾上点也没关系：最后几秒会本能地自动顶门。</span></p>
      <div class="def-meter">
        <div class="def-meter-top"><span>抵御进度</span><span id="def-guard-txt">0 / ${threat}</span></div>
        <div class="def-track"><div class="def-fill" id="def-fill"></div></div>
      </div>
      <div class="def-timer"><span>剩余时间</span><div class="def-timer-track"><div class="def-timer-fill" id="def-timer-fill"></div></div><b id="def-left-txt">${dur.toFixed(1)}s</b></div>
      <div class="def-feedback" id="def-feedback">抄起家伙，别让它撞开！</div>
      <div class="def-actions" id="def-actions"></div>
    `, 'defense');
    defenseActConds = {
      hammer: () => S.inv.wood >= 1,
      fire:   () => S.inv.molotov >= 1,
      lamp:   () => lampOn() && S.inv.fuel >= 0.2,
      brace:  () => S.vitals.energy >= 3,
      ally:   () => !!S.survivor,
      gear:   () => S.inv.parts >= 1
    };
    defenseCool = 320;
    renderDefenseActions();
    defenseRender();
    SFX.wave();
    flashScreen('wave');
    let last = performance.now();
    clearInterval(defTimer);
    defTimer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (!activeDefense || activeDefense.ended) { clearInterval(defTimer); return; }
      activeDefense.left -= dt;
      // 兜底：玩家全程没点、且只剩最后 5 秒时，自动按手上资源顶门，避免「一下没看到就没选」直接惨败
      if (!activeDefense.touched && activeDefense.left <= 5 && now - activeDefense.autoAt >= 380) {
        activeDefense.autoAt = now;
        autoDefenseStep();
      }
      defenseRender();
      refreshDefenseActions(now);
      if (activeDefense.left <= 0 || activeDefense.guard >= activeDefense.threat) finishDefense();
    }, 60);
  }

  let defenseActConds = {};
  let defenseCool = 320;

  function renderDefenseActions() {
    const wrap = $('def-actions');
    if (!wrap) return;
    const acts = [
      { id: 'hammer', icon: '🔨', name: '补钉木板', hint: '木1 · 抵御+18 · 修门+4' },
      { id: 'fire',   icon: '🔥', name: '投燃烧瓶', hint: '焰1 · 抵御+42 · 尸压-12' },
      { id: 'lamp',   icon: '💡', name: '举灯晃眼', hint: '油少许 · 抵御+12 · 士气+3' },
      { id: 'brace',  icon: '🧱', name: '死顶门板', hint: '不耗物资 · 抵御+9 · 耗体力' },
      { id: 'ally',   icon: '🛠', name: '喊陈默搭手', hint: '抵御+24 · 不耗物资' },
      { id: 'gear',   icon: '⚙', name: '零件加固', hint: '件1 · 抵御+34 · 修门+10' }
    ];
    wrap.innerHTML = acts.map(a =>
      `<button class="def-btn" data-def="${a.id}">
        <span class="def-ico">${a.icon}</span><span class="def-name">${a.name}</span><span class="def-hint">${a.hint}</span>
      </button>`
    ).join('');
    wrap.querySelectorAll('[data-def]').forEach(btn => {
      btn.onclick = () => defenseDo(btn.dataset.def);
    });
    refreshDefenseActions(performance.now());
  }

  // 只更新按钮的 disabled / cooling 状态，不重建 DOM，保证快速连点不被吞
  function refreshDefenseActions(now) {
    const wrap = $('def-actions');
    if (!wrap || !activeDefense) return;
    wrap.querySelectorAll('[data-def]').forEach(btn => {
      const id = btn.dataset.def;
      const cond = defenseActConds[id];
      const cooling = activeDefense.lastAt[id] && (now - activeDefense.lastAt[id] < defenseCool);
      btn.disabled = !(cond && cond());
      btn.classList.toggle('cooling', !!cooling);
    });
  }

  // 自动兜底：挑当前可用、抵御最高的动作替玩家顶一下
  function autoDefenseStep() {
    const d = activeDefense;
    if (!d || d.ended) return;
    const order = ['gear', 'fire', 'hammer', 'ally', 'brace', 'lamp'];
    const gain = { gear: 34, fire: 42, hammer: 18, ally: 24, brace: 9, lamp: 12 };
    const id = order.find(k => defenseActConds[k] && defenseActConds[k]());
    if (!id) return;
    const fb = $('def-feedback');
    if (fb) fb.textContent = '你没顾上点，本能在最后一刻抄起家伙顶住了门！';
    defenseDo(id, true);
  }

  function defenseDo(id, auto) {
    const d = activeDefense;
    if (!d || d.ended) return;
    if (!auto) d.touched = true;
    const now = performance.now();
    if (d.lastAt[id] && now - d.lastAt[id] < defenseCool) return;
    const fb = $('def-feedback');
    let msg = '';
    if (id === 'hammer') {
      S.inv.wood -= 1; d.guard += 18; S.doorHP = Math.min(doorMaxHP(), S.doorHP + 4);
      msg = '又钉死一块厚木板，门框稳住了！'; SFX.hammer();
    } else if (id === 'fire') {
      S.inv.molotov -= 1; d.guard += 42; S.pressure = clamp(S.pressure - 12, 0, pressureCap());
      msg = '火光腾起，最前面那一片影子被逼退了！'; SFX.fire(); flashScreen('wave');
    } else if (id === 'lamp') {
      S.inv.fuel = Math.max(0, S.inv.fuel - 0.15); d.guard += 12; S.vitals.morale = clamp(S.vitals.morale + 3, 0, 100);
      msg = '橘黄的灯影晃过门缝，尸群迟疑了一下。'; SFX.defend();
    } else if (id === 'brace') {
      S.vitals.energy = clamp(S.vitals.energy - 3, 0, 100); d.guard += 9;
      msg = '你用肩膀死死顶住门板，木屑扎进手心。'; SFX.hammer();
    } else if (id === 'ally' && S.survivor) {
      d.guard += 24;
      S.flags.allyGuard = (S.flags.allyGuard || 0) + 1;
      msg = '陈默抄起撬棍顶上来，两个人一起把门抵住！'; SFX.defend();
    } else if (id === 'gear') {
      S.inv.parts -= 1; d.guard += 34; S.doorHP = Math.min(doorMaxHP(), S.doorHP + 10);
      msg = '拿备用零件把门闩和铰链重新铆紧，门结实了一大截！'; SFX.hammer();
    }
    if (!msg) return;
    d.lastAt[id] = now;
    if (fb) fb.textContent = msg;
    refreshDefenseActions(now);
    defenseRender();
    renderVitals();
    if (d.guard >= d.threat) finishDefense();
  }

  function defenseRender() {
    const d = activeDefense;
    if (!d) return;
    const pct = clamp(d.guard / d.threat * 100, 0, 100);
    const fill = $('def-fill'), gtxt = $('def-guard-txt');
    if (fill) fill.style.width = pct + '%';
    if (gtxt) gtxt.textContent = `${Math.round(d.guard)} / ${d.threat}`;
    const tf = $('def-timer-fill'), lt = $('def-left-txt');
    if (tf) tf.style.width = clamp(d.left / d.duration * 100, 0, 100) + '%';
    if (lt) lt.textContent = Math.max(0, d.left).toFixed(1) + 's';
  }

  function finishDefense() {
    const d = activeDefense;
    if (!d || d.ended) return;
    d.ended = true;
    clearInterval(defTimer); defTimer = null;
    const ratio = clamp(d.guard / d.threat, 0, 1.4);
    let title, text, cls = '';
    if (ratio >= 1) {
      S.pressure = clamp(S.pressure - 28, 0, pressureCap());
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 8);
      S.vitals.morale = clamp(S.vitals.morale + 8, 0, 100);
      title = '守住了！';
      text = '门板扛住了这一波，你趁间隙把松动的钉子又敲实了几下。屋里那盏灯还亮着。';
      SFX.goal();
    } else if (ratio >= 0.6) {
      S.pressure = clamp(S.pressure - 16, 0, pressureCap());
      S.doorHP = Math.max(1, S.doorHP - (1 - ratio) * 16);
      S.vitals.morale = clamp(S.vitals.morale + 2, 0, 100);
      title = '勉强顶住';
      text = '门被撞得晃了几下，木屑簌簌往下掉，但终究没被撕开。你扶着门喘了口气。';
      SFX.defend();
    } else {
      S.pressure = clamp(S.pressure - 6, 0, pressureCap());
      const dmg = 14 + (1 - ratio) * 26;
      S.doorHP -= dmg;
      S.vitals.health = clamp(S.vitals.health - 6, 0, 100);
      title = '门被压得险些失守';
      text = '你没能挡住最凶的那几下，门板裂开一道口子，胳膊也被蹭伤了。得赶紧抢修。';
      flashScreen('breach'); SFX.breach();
      if (S.doorHP <= 0) breach();
    }
    S.flags.lastDefenseAt = S.time;
    S.flags.nextDefenseAt = S.time + rnd(600, 840);
      log(`【守门】${title}（抵御 ${Math.round(d.guard)}/${d.threat}）`, ratio >= 1 ? 'good' : 'warn');
      activeDefense = null;
      if (S.vitals.health <= 0) { die('守门时伤重不治'); return; }
      showModal(`
      <div class="evt-icon">${ratio >= 1 ? '🛡' : '🩸'}</div>
      <h2>${title}</h2>
      <p class="quote">${text}</p>
      <div class="milestone-stats">
        <span>抵御 <b>${Math.round(d.guard)}/${d.threat}</b></span>
        <span>门窗耐久 <b>${Math.round(S.doorHP)}/${doorMaxHP()}</b></span>
        <span>尸压 <b>${Math.round(S.pressure)}</b></span>
      </div>
      <div class="modal-actions"><button id="btn-def-ok">继续撑下去</button></div>
    `, 'milestone');
    $('btn-def-ok').onclick = () => { unlockModal(); renderAll(); save(); };
    renderClock();
  }

  /* -------------------- 生存目标 -------------------- */
  function checkGoals() {
    if (!S || !S.goalsDone) return;
    for (const g of GOALS) {
      if (S.goalsDone.includes(g.id)) continue;
      if (!g.check(S)) continue;
      S.goalsDone.push(g.id);
      for (const [k, v] of Object.entries(g.reward || {})) {
        if (k === 'morale') S.vitals.morale = clamp(S.vitals.morale + v, 0, 100);
        else S.inv[k] = (S.inv[k] || 0) + v;
      }
      log(`【目标达成】${g.name} — ${g.rtext}`, 'good');
      toast(`目标达成：${g.name}（${g.rtext}）`);
      SFX.goal();
    }
  }

  /* -------------------- 幸存者维护 -------------------- */
  function survivorTick(step) {
    if (!S.survivor) return;
    const day = Math.floor((S.time - PREP_MINUTES) / 1440);
    // 每天清晨扣一次口粮；断粮则士气下滑并可能离开
    if (day > (S.flags.survivorUpkeepDay || 0)) {
      S.flags.survivorUpkeepDay = day;
      const up = SURVIVOR.upkeep;
      if ((S.inv.food || 0) >= up.food && (S.inv.water || 0) >= up.water) {
        S.inv.food -= up.food; S.inv.water -= up.water;
      } else {
        S.vitals.morale = clamp(S.vitals.morale - 10, 0, 100);
        log('【陈默】连口粮都分不出来了，他饿着肚子靠在墙角，没说话。', 'warn');
      }
    }
    // 每隔一阵顺手抢修一点门窗
    if (S.doorHP < doorMaxHP() - 4 && Math.random() < 0.0024 * step) {
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 10);
      S.flags.allyRepair = (S.flags.allyRepair || 0) + 1;
      log(`【陈默】趁你歇着，他默默把门上松掉的木条重新紧了紧（门窗耐久 +10，已抢修 ${S.flags.allyRepair} 次）。`, 'good');
    }
  }

  /* -------------------- 灾变期抉择事件 -------------------- */
  const EVENT_POOL = [
    {
      id: 'stranger', icon: '🚪', title: '门外的敲门声',
      text: '半夜，门被轻轻叩了两下。猫眼外是个浑身是血的人，怀里抱着个孩子，嘴唇冻得发紫：「求你……给点吃的，天亮就走。」',
      choices: [
        { label: '塞给他罐头和药', hint: '罐头×2 药×1 · 士气+12', tone: 'good',
          cond: () => S.inv.food >= 2 && S.inv.meds >= 1,
          apply: () => { S.inv.food -= 2; S.inv.meds -= 1; S.vitals.morale = clamp(S.vitals.morale + 12, 0, 100); return '他姓陈，是电网的技工。临走低声说了句「北边还有活人」，你心里踏实了些。'; } },
        { label: '只给一罐吃的', hint: '罐头×1 · 士气+5', tone: 'good',
          cond: () => S.inv.food >= 1,
          apply: () => { S.inv.food -= 1; S.vitals.morale = clamp(S.vitals.morale + 5, 0, 100); return '他捧着罐头消失在街角，没再回头。'; } },
        { label: '开门收留他', hint: '食物≥2 水≥2 且家中无外人 · 尸压-14 / 噪音减半 / 自动抢修 / 守门搭手+24 · 每天口粮水各1', tone: 'good',
          cond: () => !S.survivor && S.inv.food >= 2 && S.inv.water >= 2,
          apply: () => {
            S.inv.food -= 2; S.inv.water -= 2;
            S.survivor = { name: SURVIVOR.name, role: SURVIVOR.role, since: S.time };
            S.flags.survivorUpkeepDay = Math.floor((S.time - PREP_MINUTES) / 1440);
            S.vitals.morale = clamp(S.vitals.morale + 14, 0, 100);
            return `${SURVIVOR.name}进门后先把门闩落下，又替你把工具箱归了位。他是电网技工：往后尸压 -14、发电机噪音减半、会顺手抢修门窗，守门时还能喊他搭手（抵御 +24）；代价是每天多分他罐头×1、水×1。屋里多一双手，顶部「同伴状态条」随时能看到他帮了多少。`;
          } },
        { label: '不开门，装作没人', hint: '无消耗 · 士气-4', tone: 'warn',
          apply: () => { S.vitals.morale = clamp(S.vitals.morale - 4, 0, 100); return '敲门声停了。过了很久，楼下传来脚步被拖走的声音。' } }
      ]
    },
    {
      id: 'generator', icon: '⚙', title: '发电机异响',
      text: '发电机突然「咳」了一声，缸体烫得吓人，排气管冒出黑烟。再这么转下去，怕是要彻底趴窝。',
      choices: [
        { label: '换上备用零件大修', hint: '零件×1 · 立刻修好', tone: 'good',
          cond: () => S.inv.parts >= 1,
          apply: () => { S.inv.parts -= 1; S.genOn = true; return '换过零件，发动机重新平稳地震动起来，灯也稳了。'; } },
        { label: '凑合用金属加固', hint: '金属×2 · 尸压+8', tone: 'warn',
          cond: () => S.inv.metal >= 2,
          apply: () => { S.inv.metal -= 2; S.pressure = clamp(S.pressure + 8, 0, pressureCap()); return '勉强箍紧了，机器还在转，可这动静把街上的东西都引过来了。'; } },
        { label: '干脆停机静默', hint: '关灯降噪 · 省油', tone: 'warn',
          apply: () => { S.genOn = false; return '你拉下闸刀，屋子暗下来，也安静下来。'; } }
      ]
    },
    {
      id: 'airdrop', icon: '📦', title: '废墟里的补给箱',
      text: '从二楼窗口望出去，两条街外的超市废墟上有一只没被翻过的应急箱，封条还在。可那片街区，天黑后就不干净了。',
      choices: [
        { label: '亲自摸过去搬', hint: '体力-18 可能受伤 · 大量物资', tone: 'good',
          apply: () => {
            S.vitals.energy = clamp(S.vitals.energy - 18, 0, 100);
            const hurt = Math.random() < 0.4;
            if (hurt) S.vitals.health = clamp(S.vitals.health - 12, 0, 100);
            S.inv.food += 5; S.inv.water += 4; S.inv.fuel += 3; S.inv.meds += 1;
            return `你摸黑搬回一箱物资：罐头×5、水×4、燃料×3、药×1${hurt ? '，回来的路上被碎玻璃划开一道口子（生命-12）' : '，侥幸没碰上尸群'}。`;
          } },
        { label: '用长绳远远勾过来', hint: '体力-8 · 少量物资', tone: 'good',
          cond: () => S.vitals.energy >= 10,
          apply: () => { S.vitals.energy = clamp(S.vitals.energy - 8, 0, 100); S.inv.food += 2; S.inv.water += 2; return '你甩出系着铁钩的长绳，把箱子拖到墙根，勾回罐头×2、水×2，没敢再往里探。'; } },
        { label: '不值得冒险，放弃', hint: '无消耗', tone: 'info',
          apply: () => { return '你拉上窗帘。箱子还在那儿，但活着比什么都重要。'; } }
      ]
    },
    {
      id: 'hordewarn', icon: '🩸', title: '尸潮预警',
      text: '窗外的脚步声骤然密了起来，黑压压的人影正从街尾往这边汇拢。留给你的准备时间不多了。',
      choices: [
        { label: '连夜加固门窗', hint: '木材×4 金属×2 · 门耐久回满、尸压-18', tone: 'good',
          cond: () => S.inv.wood >= 4 && S.inv.metal >= 2,
          apply: () => { S.inv.wood -= 4; S.inv.metal -= 2; S.doorHP = doorMaxHP(); S.pressure = clamp(S.pressure - 18, 0, pressureCap()); return '又钉了两道横梁，门窗重新严丝合缝，尸群撞了两下便退开。'; } },
        { label: '扔燃烧瓶逼退', hint: '燃烧瓶×1 · 尸压-32 士气+8', tone: 'good',
          cond: () => S.inv.molotov >= 1,
          apply: () => { S.inv.molotov -= 1; S.pressure = clamp(S.pressure - 32, 0, pressureCap()); S.vitals.morale = clamp(S.vitals.morale + 8, 0, 100); return '火光腾起，尸群被逼退半条街，你喘了口气。'; } },
        { label: '熄火屏息硬扛', hint: '关发电机 · 噪音降低', tone: 'warn',
          apply: () => { S.genOn = false; return '你关掉发电机，屏住呼吸，等它们慢慢走过去。'; } }
      ]
    },
    {
      id: 'radio', icon: '📻', title: '电台里的微弱的信号',
      text: '收音机里忽然挤出一段断续的人声：「……还有活人吗……北岭……坐标……」信号被电流撕得支离破碎。',
      choices: [
        { label: '通电回应并解码', hint: '电池×1 · 士气+8 · 推进北岭线索', tone: 'good',
          cond: () => S.inv.battery >= 1,
          apply: () => {
            S.inv.battery -= 1; S.radioChain = (S.radioChain || 0) + 1;
            S.vitals.morale = clamp(S.vitals.morale + 8, 0, 100);
            const lines = [
              '你记下一串断续坐标，知道自己并不是孤身一人。',
              '信号清晰了些：北岭有个临时营地，隔天入夜会固定呼叫。',
              '对岸报出了接应口令和频率——「灯亮着就还有人，天亮来接」。',
              '北岭确认了你的位置：「撑到第七天，循着灯光找你。」'
            ];
            return lines[Math.min(S.radioChain - 1, lines.length - 1)];
          } },
        { label: '保持静默', hint: '省电 · 不暴露位置', tone: 'info',
          apply: () => { return '你按灭电台。这段声音也许是救命索，也许是诱饵。'; } }
      ]
    },
    {
      id: 'fever', icon: '🤒', title: '守夜熬出了病',
      text: '连着几夜没合眼，伤口有些发炎，额头烫得厉害。身子再这么撑下去，怕是要先倒在自己家里。',
      choices: [
        { label: '吃下药物压住', hint: '药物×1 · 生命+20 士气+4', tone: 'good',
          cond: () => S.inv.meds >= 1,
          apply: () => { S.inv.meds -= 1; S.vitals.health = clamp(S.vitals.health + 20, 0, 100); S.vitals.morale = clamp(S.vitals.morale + 4, 0, 100); return '退烧药起了作用，浑身终于不那么沉了。'; } },
        { label: '硬扛过去', hint: '生命-10 士气-6', tone: 'warn',
          apply: () => { S.vitals.health = clamp(S.vitals.health - 10, 0, 100); S.vitals.morale = clamp(S.vitals.morale - 6, 0, 100); return '你裹紧毯子硬挨了一夜，烧退了些，人却虚了一圈。'; } }
      ]
    },
    {
      id: 'cache', icon: '🔧', title: '隔壁的储物间',
      text: '隔壁老楼塌了半边，露出一间上锁的储物间。撬开它动静不小，但里面多半还留着上一户人家的存货。',
      choices: [
        { label: '撬开搬空', hint: '食物/燃料/燃烧瓶 · 尸压+10', tone: 'good',
          apply: () => { S.inv.food += 3; S.inv.water += 2; S.inv.fuel += 2; S.inv.molotov += 1; S.pressure = clamp(S.pressure + 10, 0, pressureCap()); return '撬锁的声响招来几只游荡者，但你抢回罐头×3、水×2、燃料×2 和一只燃烧瓶。'; } },
        { label: '谨慎只拿门口的', hint: '少量物资 · 无noise', tone: 'good',
          apply: () => { S.inv.food += 1; S.inv.wood += 3; return '只从门缝够到罐头×1 和几块木料，没惊动什么。'; } },
        { label: '算了，不冒险', hint: '无消耗', tone: 'info',
          apply: () => { return '你退回屋里。那点东西不值得把尸群引到门口。'; } }
      ]
    },
    {
      id: 'ally_wound', icon: '🩹', title: '陈默划伤了胳膊', onlyIf: () => !!S.survivor,
      text: '撬门时铁皮划开陈默的小臂，血渗进袖口。他皱着眉说没事，可伤口已经发红。',
      choices: [
        { label: '翻出药物给他包扎', hint: '药物×1 · 士气+10 · 陈默更卖力', tone: 'good',
          cond: () => S.inv.meds >= 1,
          apply: () => { S.inv.meds -= 1; S.vitals.morale = clamp(S.vitals.morale + 10, 0, 100); S.flags.allyBond = (S.flags.allyBond || 0) + 1; return '他低声说了句「谢了」，之后看门更仔细，夜里还替你留心着发电机。'; } },
        { label: '拿热汤和布条凑合', hint: '热汤×1 · 士气+4', tone: 'good',
          cond: () => S.inv.soup >= 1,
          apply: () => { S.inv.soup -= 1; S.vitals.morale = clamp(S.vitals.morale + 4, 0, 100); return '他捧着热汤愣了愣，用布条把伤口扎紧：「能扛。」'; } },
        { label: '自己留着药，先紧着过冬', hint: '无消耗 · 士气-6', tone: 'warn',
          apply: () => { S.vitals.morale = clamp(S.vitals.morale - 6, 0, 100); return '他没吭声，自己找了块干净布缠上。屋里的气氛静了好一会儿。'; } }
      ]
    },
    {
      id: 'ally_leave', icon: '🎒', title: '陈默想往外走一趟', onlyIf: () => !!S.survivor,
      text: '「北边兴许还有我认识的人。」陈默把工具包背上，站在门后看向你，「你要是留我，我就再守几天。」',
      choices: [
        { label: '给他食物和水，劝他留下', hint: '食物×2 水×2 · 士气+10', tone: 'good',
          cond: () => S.inv.food >= 2 && S.inv.water >= 2,
          apply: () => { S.inv.food -= 2; S.inv.water -= 2; S.vitals.morale = clamp(S.vitals.morale + 10, 0, 100); return '他把包放回墙角：「行，等天亮再说。」门后那双眼睛，不再只望着外面。'; } },
        { label: '放行，给他备点干粮', hint: '食物×1 · 士气-3 · 陈默离开', tone: 'warn',
          cond: () => S.inv.food >= 1,
          apply: () => { S.inv.food -= 1; S.survivor = null; S.vitals.morale = clamp(S.vitals.morale - 3, 0, 100); return '他说了句「保重」，闪进楼道。此后门口只剩你一个人的影子。'; } },
        { label: '锁上门，谁也别走', hint: '士气-8', tone: 'warn',
          apply: () => { S.vitals.morale = clamp(S.vitals.morale - 8, 0, 100); return '他没再争，只是把工具包慢慢放下了。屋子里安静得能听见心跳。'; } }
      ]
    }
  ];

  function checkEvent() {
    if (S.phase !== 'disaster' || !S.event) return;
    if (S.time < S.event.nextAt || modalLocked) return;
    // 挑一个不同于上次、且满足前置条件的事件
    let pool = EVENT_POOL.filter(e => e.id !== S.stats.lastEventId && (!e.onlyIf || e.onlyIf()));
    const ev = pool[Math.floor(Math.random() * pool.length)] || EVENT_POOL[0];
    S.event.nextAt = S.time + rnd(300, 480); // 5~8 游戏小时后再来一次，压缩干等空窗
    S.event.lastId = ev.id;
    S.event.currentId = ev.id;
    S.stats.lastEventId = ev.id;
    S.event.count++;
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    const opts = ev.choices.map((c, i) => {
      const ok = !c.cond || c.cond();
      return `<button class="evt-choice" data-evt="${i}" ${ok ? '' : 'disabled'}>${c.label}<span class="evt-hint">${c.hint}</span></button>`;
    }).join('');
    showModal(`
      <div class="evt-icon">${ev.icon}</div>
      <h2>${ev.title}</h2>
      <p class="quote">${ev.text}</p>
      <div class="evt-choices">${opts}</div>
      <div class="evt-auto-tip" id="evt-auto-tip">30 秒未选择将自动按第一个可用项处理</div>
    `);
    SFX.event();
    document.querySelectorAll('#modal-card [data-evt]').forEach(el => {
      el.onclick = () => chooseEvent(Number(el.dataset.evt));
    });
    // 超时兜底：没看到弹窗也能自动选一个可用项继续游戏
    clearInterval(eventAutoTimer);
    let autoLeft = 30;
    eventAutoTimer = setInterval(() => {
      if (!modalLocked || !S.event || !S.event.currentId || !$('evt-auto-tip')) {
        clearInterval(eventAutoTimer); eventAutoTimer = null; return;
      }
      autoLeft--;
      const tip = $('evt-auto-tip');
      if (tip) tip.textContent = `${autoLeft} 秒未选择将自动按第一个可用项处理`;
      if (autoLeft <= 0) {
        clearInterval(eventAutoTimer); eventAutoTimer = null;
        const idx = ev.choices.findIndex(c => !c.cond || c.cond());
        if (idx >= 0) {
          toast('没来得及选，先按「' + ev.choices[idx].label + '」处理了');
          chooseEvent(idx);
        }
      }
    }, 1000);
    renderClock();
  }

  function chooseEvent(idx) {
    clearInterval(eventAutoTimer); eventAutoTimer = null;
    const ev = EVENT_POOL.find(e => e.id === S.event.currentId);
    const ch = ev && ev.choices[idx];
    if (!ch || (ch.cond && !ch.cond())) return;
    const before = {};
    for (const k of MATERIAL_KEYS) before[k] = Math.floor(S.inv[k] || 0);
    const msg = ch.apply();
    const gains = MATERIAL_KEYS.filter(k => Math.floor(S.inv[k] || 0) > before[k])
      .map(k => ({ item: k, n: Math.floor(S.inv[k]) - before[k] }));
    if (gains.length) lootPopup(ev.title, gains);
    log(`【${ev.title}】${msg}`, ch.tone || 'info');
    toast(msg);
    S.event.currentId = null;
    unlockModal();
    renderAll();
    save();
  }

  function checkMilestone() {
    if (S.phase !== 'disaster' || !S.stats) return;
    const after = S.time - PREP_MINUTES;
    if (after < 720) return; // 第一夜从清晨 6:00（after=720）结算
    const nightNo = Math.floor((after - 720) / 1440) + 1;
    if (nightNo <= S.stats.lastMilestone || modalLocked) return;
    S.stats.lastMilestone = nightNo;
    const breaches = S.flags.breached - S.stats.nightBreaches;
    const peak = Math.round(S.stats.nightPeak);
    S.stats.nightBreaches = S.flags.breached;
    S.stats.nightPeak = S.pressure;
    // 与下个抉择事件错开，避免连着弹窗
    if (S.event) S.event.nextAt = Math.max(S.event.nextAt, S.time + 300);
    const bonus = breaches === 0 ? 10 : 4;
    S.vitals.morale = clamp(S.vitals.morale + bonus, 0, 100);
    if (breaches === 0) S.flags.cleanNight = (S.flags.cleanNight || 0) + 1;
    S.flags.scavCount = 0; // 新的一天，外出次数重置
    const flavor = breaches === 0
      ? '天亮了。门窗还严严实实地守着，屋里那盏灯没灭。你靠着墙坐下来，听了一会儿外面的动静。'
      : '天亮了。门窗上有新添的抓痕，你重新钉好木板，把手心的血擦干净。至少，又熬过了一夜。';
    const endlessRec = S.endless && endlessDays() > getEndlessBest();
    if (endlessRec) setEndlessBest(endlessDays());
    const eTitle = endlessTitle(endlessDayNo());
    const nextMod = S.endless ? modForNight(activeModNightIndex()) : null;
    const endlessTxt = S.endless
      ? `<p class="endless-score">☠️ 无尽第 ${endlessDayNo()} 天 · ${eTitle.icon} <b>${eTitle.name}</b>${endlessRec ? ' · <b>刷新最长纪录！</b>' : ''}</p>
         <p class="endless-mod-preview">${nextMod.icon} <b>今夜词条：${nextMod.name}</b> —— ${nextMod.effect}</p>`
      : '';
    log(`【第 ${nightNo} 夜守住】尸压峰值 ${peak}${breaches ? ` · 破门 ${breaches} 次` : ' · 门窗未破'}，士气 +${bonus}${S.endless ? ` · 无尽第 ${endlessDayNo()} 天` : ''}。`, 'good');
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    showModal(`
      <div class="evt-icon">${S.endless ? '☠️' : '🌅'}</div>
      <h2>第 ${nightNo} 夜 · 守住了</h2>
      <p class="quote">${S.endless ? '又一夜没等到救援。窗外的影子比昨天更密，但你还在。' : flavor}</p>
      ${endlessTxt}
      <div class="milestone-stats">
        <span>本夜尸压峰值 <b>${peak}</b></span>
        <span>破门 <b>${breaches}</b> 次</span>
        <span>士气 <b>+${bonus}</b></span>
      </div>
      <div class="modal-actions"><button id="btn-night-ok">继续撑下去</button></div>
    `, 'milestone');
    SFX.milestone();
    $('btn-night-ok').onclick = () => { unlockModal(); renderAll(); save(); };
    renderClock();
  }

  function unlockModal() {
    modalLocked = false;
    closeModal();
    S.speed = prevSpeed > 0 ? prevSpeed : 1;
    renderClock();
  }

  // 根据临终状态推断具体死因，避免所有死亡都只显示「身体撑不住了」
  function deathCause() {
    const v = S.vitals;
    const recentBreach = S.time - (S.flags.lastBreachAt ?? -9999) <= 25;
    if (recentBreach) return '门窗被尸群撞破，你被扑倒撕咬，失血过多';
    if (v.thirst <= 2) return '滴水未进，活活渴死在屋里';
    if (v.hunger <= 2) return '饿到脱力，身体终于撑不住了';
    if (S.phase === 'disaster' && v.morale < 15) return '士气彻底崩溃，在无光的黑暗里垮了下去';
    if (v.health <= 0) return '伤病与饥饿叠加，身体被一点点拖垮';
    return '身体撑不住了';
  }

  // 生理/防线临界预警：跌破阈值时醒目提示一次，回到安全区后重置
  function checkWarnings() {
    const v = S.vitals, w = S.warns || (S.warns = {});
    const warn = (key, on, msg) => {
      if (on && !w[key]) {
        w[key] = true;
        log('【危险】' + msg, 'warn');
        toast('⚠ ' + msg);
        flashScreen('wave');
      } else if (!on && w[key]) {
        w[key] = false;
      }
    };
    warn('hunger', v.hunger < 15, '快饿晕了！点「吃罐头」或「喝热汤」补饱腹');
    warn('thirst', v.thirst < 15, '快脱水了！点「喝水」补水分');
    warn('health', v.health < 25, '生命垂危！点「用药」或「喝热汤」，别再开门窗');
    warn('door', S.phase === 'disaster' && S.doorHP < doorMaxHP() * 0.3, '门窗快撑不住了！点「抢修门窗」加固');
  }

  function die(reason) {
    S.phase = 'dead';
    S.speed = 0;
    modalLocked = false;
    const cause = reason && reason !== '身体撑不住了' ? reason : deathCause();
    log(`【死亡】${cause}。视野黑下去……`, 'warn');
    const survived = S.time >= PREP_MINUTES
      ? `灾变后 ${((S.time - PREP_MINUTES) / 60).toFixed(1)} 小时`
      : '还没等到灾变';
    const v = S.vitals;
    const status = `临终状态：饱腹 ${Math.round(v.hunger)} · 口渴 ${Math.round(v.thirst)} · 生命 ${Math.round(v.health)} · 士气 ${Math.round(v.morale)} · 门窗 ${Math.round(S.doorHP)}/${doorMaxHP()}`;
    let endlessHTML = '';
    if (S.endless) {
      const days = endlessDays();
      const bestBefore = getEndlessBest();
      const isRecord = days > bestBefore;
      if (isRecord) setEndlessBest(days);
      const best = Math.max(days, bestBefore);
      const curTitle = endlessTitle(endlessDayNo());
      const bestTitle = endlessTitle(Math.floor(best) + 1);
      const oldTitle = bestBefore > 0 ? endlessTitle(Math.floor(bestBefore) + 1) : null;
      const promoted = oldTitle && oldTitle.name !== bestTitle.name;
      endlessHTML = `
        <div class="stat-big endless-record">${isRecord ? '🏆 无尽模式新纪录！' : '无尽模式结束'}</div>
        <p class="endless-score">本次坚持：<b>第 ${endlessDayNo()} 天</b>（${curTitle.icon} ${curTitle.name}） · 历史最佳：<b>第 ${Math.floor(best) + 1} 天</b>（${bestTitle.icon} ${bestTitle.name}）</p>
        ${promoted ? `<p class="endless-promote">🏅 晋升称号：<b>${bestTitle.icon} ${bestTitle.name}</b>！</p>` : ''}`;
    }
    showModal(`
      <h2>你又死了一次</h2>
      <p class="quote"><b>死因：${cause}</b><br>门窗的木屑混着血，窗外那些东西还在慢慢走。<br>然后，时间倒流了。</p>
      <p class="death-status">${status}</p>
      <div class="stat-big">死亡次数 ${S.deaths + 1}</div>
      <p>本次存活：${survived} · 已点亮的预言：${countOpenNotes()} / ${PROPHECIES.length}</p>
      ${endlessHTML}
      <p>但这一次，你带回了更完整的记忆。<b>又一条前世预言被点亮，且重生资金 +¥100。</b></p>
      <div class="modal-actions"><button id="btn-respawn">回到十小时前</button></div>
    `);
    SFX.die();
    $('btn-respawn').onclick = () => respawn();
    save();
  }

  function respawn() {
    const newDeaths = S.deaths + 1;
    const extra = S.extraNotes.slice();
    const locked = PROPHECIES.filter(p => !p.open && !extra.includes(p.id));
    if (locked.length) extra.push(locked[0].id);
    newGame({
      deaths: newDeaths,
      extraNotes: extra,
      bonusCash: Math.min(300, newDeaths * 100)
    });
    S.speed = 0;
    showModal(`
      <h2>十小时前，你又醒了过来</h2>
      <p class="quote">桌上的钟指向同一个时刻。手心的冷汗还没干，可脑海里多了一条<b>从未发生过的记忆</b>。</p>
      <p>已点亮的前世预言：${countOpenNotes()} / ${PROPHECIES.length} 条<br>重生记忆加成：现金 ¥${S.cash}（原始 ¥${START_CASH}）</p>
      <div class="modal-actions"><button id="btn-close-respawn">抓紧时间</button></div>
    `);
    $('btn-close-respawn').onclick = () => { S.speed = 1; closeModal(); renderClock(); };
    log('前世记忆回涌：你比上一次知道得更多了。', 'good');
  }

  function triggerVictory() {
    S.phase = 'victory';
    S.speed = 0;
    modalLocked = false;
    S.flags.victory = true;
    const ending = ENDINGS.find(e => e.cond(S)) || ENDINGS[ENDINGS.length - 1];
    log(`【黎明 · ${ending.title}】第七天清晨，救援直升机掠过楼顶，循着那盏没灭的灯找到了你。`, 'good');
    const best = getEndlessBest();
    showModal(`
      <div class="evt-icon">🌅</div>
      <h2>黎明 · ${ending.title}</h2>
      <p class="quote">${ending.text}</p>
      <p>死亡次数：${S.deaths} · 门窗加固：Lv.${S.build.boards} · 已点亮的预言：${countOpenNotes()} / ${PROPHECIES.length} · 达成目标：${(S.goalsDone || []).length}/${GOALS.length}</p>
      <p class="endless-intro">💀 <b>无尽模式</b>：救援来过一次，可你若想留在这盏灯下继续熬，尸潮会一天比一天凶、没有尽头 —— 每夜随机「尸潮词条」，坚持越久称号越高，看最多能撑到第几天。${best > 0 ? ` 历史最佳：<b>第 ${Math.floor(best) + 1} 天</b>（${endlessTitle(Math.floor(best) + 1).icon} ${endlessTitle(Math.floor(best) + 1).name}）。` : ''}</p>
      <div class="modal-actions">
        <button class="ghost" id="btn-continue">进入无尽模式 · 挑战极限</button>
        <button id="btn-newgame">带着记忆再活一次</button>
      </div>
    `, 'milestone');
    SFX.victory();
    $('btn-continue').onclick = () => startEndless();
    $('btn-newgame').onclick = () => { closeModal(); newGame({ deaths: S.deaths, extraNotes: S.extraNotes, bonusCash: 0 }); };
    save();
  }

  function startEndless() {
    S.endless = true;
    S.phase = 'disaster';
    S.flags.victory = true;
    S.speed = 1;
    modalLocked = false;
    closeModal();
    log('【无尽模式】直升机盘旋过后，你选择留下来守着这盏灯。门外的尸群不会散，只会一天比一天多……', 'warn');
    toast('无尽模式开启：尸潮无上限递增，看你能撑到第几天。');
    renderAll();
    save();
  }

  function countOpenNotes() {
    return PROPHECIES.filter(p => isNoteOpen(p)).length;
  }

  function isNoteOpen(p) {
    if (p.open || S.extraNotes.includes(p.id)) return true;
    // 随存活天数自然回想起；提前一天给到，让玩家来得及准备
    if (p.need && p.need.startsWith('day')) {
      const day = Number(p.need.slice(3));
      return S.phase !== 'prep' && (S.time - PREP_MINUTES) / 1440 >= day - 1;
    }
    return false;
  }

  // 按天数自动点亮前世笔记时给一次轻提示：toast + 轻音效 + 笔记按钮红点
  function checkNoteUnlock() {
    let fresh = null;
    for (const p of PROPHECIES) {
      if (!p.need || !p.need.startsWith('day')) continue;
      const flag = 'noteTip_' + p.id;
      if (S.flags[flag]) continue;
      if (isNoteOpen(p)) {
        S.flags[flag] = true;
        fresh = p;
      }
    }
    if (fresh) {
      toast('前世笔记回想起一段新记忆，点开「前世笔记」看看');
      SFX.event();
      const nb = $('btn-notes');
      if (nb) nb.classList.add('has-new');
    }
  }

  /* -------------------- 玩家动作 -------------------- */
  function buy(locId, item, qty) {
    if (S.phase !== 'prep') { toast('城市已经沦陷，没法再外出采购了。'); return; }
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const loc = LOCATIONS.find(l => l.id === locId);
    const stock = Math.floor(S.stock[locId][item] || 0);
    const price = loc.price[item];
    const n = Math.min(qty, stock, Math.floor(S.cash / price), capacity() - usedCap());
    if (n <= 0) {
      toast(capacity() - usedCap() <= 0 ? '仓库满了：去「建造」搭储物货架扩容，或吃喝消耗腾出空间' : stock <= 0 ? '这里已经抢空了' : '现金不够或买不到');
      return;
    }
    const total = n * price;
    S.cash -= total;
    S.stock[locId][item] -= n;
    // 即时入账：结果不挂在可中断/读档丢失的延时回调里，避免"付了钱货却没了"
    S.inv[item] += n;
    S.vitals.energy = clamp(S.vitals.energy - 5, 0, 100);
    lootPopup(`从${loc.name}搬回`, [{ item, n }]);
    log(`从${loc.name}搬回 ${ITEMS[item].name}×${n}，花去 ¥${total}。`, 'good');
    busyAction(`去${loc.name}搬回 ${ITEMS[item].name}×${n}`, loc.time, () => { renderAll(); }, '已入账 · 返程休整中');
    save();
  }

  function sweep(locId) {
    if (S.phase !== 'prep') { toast('城已经沦陷，没法扫货了。'); return; }
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const loc = LOCATIONS.find(l => l.id === locId);
    if (capacity() - usedCap() <= 0) { toast('仓库满了：先搭储物货架扩容。'); return; }
    if (S.cash < Math.min(...Object.values(loc.price))) { toast('现金不够，连一件都买不起。'); return; }
    openHunt('sweep', loc, false);
  }

  function build(id) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const b = BUILDINGS.find(x => x.id === id);
    const lv = S.build[id];
    if (lv >= b.max) return;
    if (!reqMet(b.req)) { toast(reqText(b.req)); return; }
    const spec = b.levels[lv];
    if (!canAfford(spec.cost)) { toast('材料不够，先去采购或合成。'); return; }
    pay(spec.cost);
    // 即时升级：改造结果不挂在延时回调里，避免读档后"扣了材料却没升成"
    S.build[id]++;
    if (id === 'boards') S.doorHP = doorMaxHP();
    if (id === 'generator') S.genOn = true;
    if (id === 'lamp') S.genOn = true;
    log(`【改造】${b.name}升至 Lv.${S.build[id]}（${spec.label}）：${spec.effect}`, 'good');
    busyAction(`改造：${spec.label}`, spec.time, () => { renderAll(); }, '已完成 · 收尾中');
    save();
  }

  function craft(id) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const r = RECIPES.find(x => x.id === id);
    if (!r) return;
    const atStove = r.station === 'stove';
    if (atStove && !S.build.stove) { toast('先搭一台炉灶，才能动火。'); return; }
    if (!atStove && !S.build.workbench) { toast('先造一张工作台。'); return; }
    if (!reqMet(r.req)) { toast('需要炉灶才能做这个。'); return; }
    if (usedCap() + Object.values(r.out).reduce((a, b) => a + b, 0) > capacity()) {
      toast('仓库放不下成品，先扩货架。'); return;
    }
    if (!canAfford(r.cost)) { toast('材料不够。'); return; }
    pay(r.cost);
    // 成品即时入账：避免读档/中断后"扣了材料却没拿到成品"
    for (const [k, v] of Object.entries(r.out)) S.inv[k] += v;
    const out = Object.entries(r.out).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
    lootPopup(atStove ? '炉灶制作' : '工作台合成', Object.entries(r.out).map(([k, v]) => ({ item: k, n: v })));
    log(atStove ? `在炉灶上做好 ${out}。` : `在工作台做出 ${out}。`, 'good');
    busyAction((atStove ? '炉灶：' : '合成：') + r.name, r.time, () => { renderAll(); }, '成品已入账 · 收尾中');
    save();
  }

  // 随身装备：永久拥有，出门前可勾选携带（gearOn）；效果仅在携带时生效
  function hasGear(id) { return !!(S.gear && S.gear[id]); }
  function gearOn(id) { return hasGear(id) && !(S.gearOn && S.gearOn[id] === 0); }
  function toggleGear(id) {
    if (!hasGear(id)) return;
    S.gearOn = S.gearOn || {};
    S.gearOn[id] = gearOn(id) ? 0 : 1;
    const g = GEAR.find(x => x.id === id);
    toast(`${g.icon} ${g.name}：${gearOn(id) ? '出门携带' : '留在屋里'}`);
    renderPanel();
    save();
  }
  function makeGear(id) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const g = GEAR.find(x => x.id === id);
    if (!g || hasGear(id)) return;
    if (!S.build.workbench) { toast('先在工作台打造：去「建造」里造一张工作台。'); return; }
    if (!canAfford(g.cost)) { toast('材料不够，先去采购或拆解零件。'); return; }
    pay(g.cost);
    S.gear[id] = 1;
    S.gearOn[id] = 1;
    log(`【随身装备】在工作台做好${g.icon} ${g.name}：${g.effect}（出门前可在搜刮页勾选是否携带）。`, 'good');
    toast(`${g.icon} ${g.name} 已做好：${g.effect}`);
    busyAction('打造：' + g.name, g.time, () => { renderAll(); }, '装备已到手 · 收尾中');
    renderPanel();
    save();
  }

  function consume(item) {
    const v = S.vitals;
    if ((S.inv[item] || 0) <= 0) { toast('没有' + ITEMS[item].name + '了'); return; }
    S.inv[item] -= 1;
    if (item === 'food')   { v.hunger = clamp(v.hunger + 26, 0, 100); v.morale = clamp(v.morale + 2, 0, 100); log('开了一罐罐头，勉强压下饥饿。'); }
    if (item === 'veg')    { v.hunger = clamp(v.hunger + 15, 0, 100); v.thirst = clamp(v.thirst + 4, 0, 100); log('嚼着自己种的菜，嘴里终于有了清新的味道。', 'good'); }
    if (item === 'soup')   { v.hunger = clamp(v.hunger + 42, 0, 100); v.thirst = clamp(v.thirst + 22, 0, 100); v.health = clamp(v.health + 8, 0, 100); v.morale = clamp(v.morale + 12, 0, 100); S.flags.ateSoup = (S.flags.ateSoup || 0) + 1; log('喝了一碗热汤，浑身都缓过来了。', 'good'); }
    if (item === 'water')  { v.thirst = clamp(v.thirst + 34, 0, 100); log('喝了水。'); }
    if (item === 'meds')   { v.health = clamp(v.health + 38, 0, 100); v.morale = clamp(v.morale + 5, 0, 100); log('服下药物，伤口和发烧都压住了。', 'good'); }
    if (item === 'molotov') {
      S.pressure = clamp(S.pressure - 32, 0, pressureCap());
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 20);
      v.morale = clamp(v.morale + 8, 0, 100);
      log('一只燃烧瓶砸向窗外，火光把尸群逼退了几步。', 'good');
    }
    renderAll();
  }

  function rest() {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const gain = lampOn() && S.build.lamp >= 2 ? 68 : 45; // 双灯亮堂，睡得更解乏
    S.vitals.energy = clamp(S.vitals.energy + gain, 0, 100);
    log(gain > 45 ? '两盏灯把屋子照得暖暖的，踏实地眯了一觉，体力恢复得格外足。' : '靠在椅子上眯了会儿，体力回来了些。');
    busyAction('闭眼歇一会儿', 40, () => { renderAll(); }, '体力已恢复 · 稍作休整');
    save();
  }

  function repair() {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    if (S.doorHP >= doorMaxHP() - 1) { toast('门窗还好好的，不用修。'); return; }
    const cost = { wood: 2, metal: 1 };
    if (!canAfford(cost)) { toast('修理需要 木材×2、金属×1'); return; }
    pay(cost);
    // 耐久即时恢复：避免读档后"扣了木材金属却没修成"
    S.doorHP = doorMaxHP();
    log('把松动的木板重新钉死，门窗耐久恢复。', 'good');
    busyAction('抢修门窗', 30, () => { renderAll(); }, '门窗已修好 · 收尾中');
    save();
  }

  function toggleGen() {
    if (!S.build.generator) { toast('还没装发电机。'); return; }
    if (S.genOn) {
      S.genOn = false;
      log('关掉了发电机，屋子安静下来，也暗了下来。');
    } else {
      if (S.inv.fuel <= 0) { toast('没有燃料，发动不起来。'); return; }
      S.genOn = true;
      log('发电机轰隆一声转起来，灯泡亮了。', 'good');
    }
    renderAll();
  }

  function goalsInlineHTML() {
    const done = S.goalsDone || [];
    return GOALS.map(g => `<div class="goal-row ${done.includes(g.id) ? 'done' : ''}">
      <span class="goal-mark">${done.includes(g.id) ? '✓' : '○'}</span>
      <span class="goal-name">${g.name}</span><span class="goal-hint">${g.hint}</span>
    </div>`).join('');
  }

  function scavenge(locId) {
    if (S.phase !== 'disaster') { toast('灾变后才能外出搜刮。'); return; }
    const hour = (18 + (S.time - PREP_MINUTES) / 60) % 24;
    if (hour < 6 || hour >= 18) { toast('天太黑了，外面全是游荡的尸群，等天亮再出门。'); return; }
    if ((S.flags.scavCount || 0) >= 2) { toast('今天已经出去过两趟了，天黑前别再冒险。'); return; }
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const loc = SCOUT_LOCATIONS.find(l => l.id === locId);
    if (!loc) return;
    if (S.vitals.energy < loc.energy) { toast('体力不够，先「休息」或吃顿热的再去。'); return; }
    // 出发时做一次「谨慎 / 深入」抉择，让每次出门都有权衡
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    showModal(`
      <div class="evt-icon">${loc.icon}</div>
      <h2>${loc.name}</h2>
      <p class="quote">${loc.desc}<br>体力 -${loc.energy} · 预计 ${loc.time} 分钟往返</p>
      <div class="evt-choices">
        <button class="evt-choice" data-scout-mode="careful">谨慎翻找<span class="evt-hint">收获稳妥 · 受伤与尸压风险低</span></button>
        <button class="evt-choice" data-scout-mode="deep">往里深搜<span class="evt-hint">物资更多 · 更可能受伤、引来尸群</span></button>
        <button class="evt-choice" data-scout-mode="cancel">不去了<span class="evt-hint">留在屋里</span></button>
      </div>
    `);
    document.querySelectorAll('#modal-card [data-scout-mode]').forEach(btn => {
      btn.onclick = () => scavengeStart(loc, btn.dataset.scoutMode);
    });
  }

  function scavengeStart(loc, mode) {
    if (mode === 'cancel') { unlockModal(); return; }
    unlockModal();
    const deep = mode === 'deep';
    S.flags.scavCount = (S.flags.scavCount || 0) + 1;
    S.flags.scouts = (S.flags.scouts || 0) + 1;
    openHunt('scout', loc, deep);
  }

  /* -------------------- 翻箱倒柜：开箱式采购 / 搜刮 -------------------- */
  const HUNT_SPOTS = [
    { name: '货架顶层', icon: '📦' }, { name: '柜台抽屉', icon: '🗄' },
    { name: '仓库角落', icon: '🧰' }, { name: '收银台后', icon: '🧾' },
    { name: '靠墙纸箱', icon: '📚' }, { name: '里间储物', icon: '🚪' },
    { name: '冷柜深处', icon: '🧊' }, { name: '货架底层', icon: '🗃' },
    { name: '后门储物间', icon: '🚪' }, { name: '天花板夹层', icon: '🔩' }
  ];

  function openHunt(mode, loc, deep) {
    const isSweep = mode === 'sweep';
    const pool = Object.keys(isSweep ? loc.price : loc.haul);
    // 强光手电：仅外出深搜生效，多翻 2 处 + 夹层惊喜概率提高，但动静更大
    const torch = !isSweep && deep && gearOn('torch');
    const spotCount = isSweep ? 6 : (deep ? (torch ? 9 : 7) : 5);
    const names = HUNT_SPOTS.slice().sort(() => Math.random() - 0.5);
    // 物品轮转分配，保证每类主打物资都有机会出现；再随机打乱顺序
    const items = [];
    for (let i = 0; i < spotCount; i++) items.push(pool[i % pool.length]);
    const alloc = {};
    if (isSweep) {
      // 预分配库存：同一物品分摊到多个格子，避免重复翻出超过实际库存
      for (const item of pool) {
        const st = Math.floor(S.stock[loc.id][item] || 0);
        const slots = items.filter(x => x === item).length;
        alloc[item] = st > 0 && slots > 0 ? Math.max(1, Math.floor(st / slots)) : 0;
      }
    }
    const spots = items.map((item, i) => {
      const s = { name: names[i].name, icon: names[i].icon, item, revealed: false, taken: false,
        kind: 'loot', n: 0, cost: 0, bonus: null, risk: null };
      const roll = Math.random();
      if (roll < (isSweep ? 0.16 : 0.12)) {
        s.kind = 'empty';
      } else if (isSweep) {
        let n = Math.min(alloc[item], Math.floor(S.cash / loc.price[item]));
        n = Math.max(0, Math.min(n, Math.ceil((loc.buyPlan && loc.buyPlan[item] ? loc.buyPlan[item] : 6) * rnd(0.45, 1.15))));
        if (n <= 0) s.kind = 'empty';
        else {
          s.n = n;
          // 偶尔清仓特惠：这一格打折，翻到就是赚到（走既有 cost 结算，自动生效）
          if (Math.random() < 0.22) {
            s.bargain = rnd(0.5, 0.72);
            s.cost = Math.max(1, Math.round(n * loc.price[item] * s.bargain));
          } else {
            s.cost = n * loc.price[item];
          }
          // 夹层惊喜：柜台角落偶尔翻出紧俏零碎（白捡，不占现金与库存）
          if (Math.random() < 0.18) {
            s.bonus = { item: pick(['battery', 'parts', 'fuel', 'meds', 'seeds']), n: 1 };
          }
        }
      } else {
        const [lo, hi] = loc.haul[item];
        let n = Math.floor(rnd(lo, hi + 1));
        n = deep ? Math.round(n * 1.5) : Math.max(lo, Math.round(n * 0.8));
        if (n <= 0) { s.kind = 'empty'; return s; }
        s.n = n;
        // 夹层惊喜：偶尔翻出额外紧俏物（手电照得更亮，更容易发现）
        if (Math.random() < (deep ? 0.24 : 0.13) + (torch ? 0.15 : 0)) {
          s.bonus = { item: pick(['battery', 'parts', 'molotov', 'meds', 'seeds']), n: 1 };
        }
        // 翻找风险：划伤 / 惊动尸群
        if (Math.random() < (deep ? 0.28 : 0.12) * (0.6 + loc.risk * 0.22)) {
          s.risk = Math.random() < 0.5 ? 'hurt' : 'noise';
        }
      }
      return s;
    });
    // 灾变后背包格数由「随身口袋」等级决定，逼出「带哪堆、放哪堆」的取舍；准备期受仓库剩余空间约束
    const carry = isSweep ? 999 : packCarry(deep);
    const bagCap = Math.max(0, Math.min(carry, capacity() - usedCap()));
    huntState = { mode, loc, deep, isSweep, spots, bagCap, bag: [], bagUsed: 0, spent: 0,
      noise: 0, dmg: 0, flips: 0, done: false };
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    renderHunt();
    if (bagCap < 6) toast('仓库只剩 ' + Math.max(0, capacity() - usedCap()) + ' 格空位，先吃喝消耗或搭储物货架，不然搜到的东西带不回来');
    SFX.event();
  }

  function huntFree() {
    const h = huntState;
    if (!h) return 0;
    return h.isSweep ? capacity() - usedCap() : h.bagCap - h.bagUsed;
  }
  function canTakeSpot(s) {
    const h = huntState;
    if (!h || s.kind === 'empty' || s.taken) return false;
    if (h.isSweep) return s.cost <= S.cash && s.n <= capacity() - usedCap();
    return s.n <= h.bagCap - h.bagUsed;
  }

  function renderHunt() {
    const h = huntState;
    if (!h) return;
    const spotsHTML = h.spots.map((s, i) => {
      if (!s.revealed) {
        return `<button class="hunt-cell" data-flip="${i}">
          <span class="hunt-ico">${s.icon}</span><span class="hunt-nm">${s.name}</span><span class="hunt-q">未翻</span>
        </button>`;
      }
      if (s.kind === 'empty') {
        return `<div class="hunt-cell revealed empty"><span class="hunt-ico">🕳</span><span class="hunt-nm">${s.name}</span><span class="hunt-q">${h.isSweep ? '被抢空了' : '什么也没翻到'}</span></div>`;
      }
      const it = ITEMS[s.item];
      const bonusTxt = s.bonus ? `<span class="hunt-bonus">＋${ITEMS[s.bonus.item].name}×${s.bonus.n}</span>` : '';
      const riskTxt = s.risk ? `<span class="hunt-risk">${s.risk === 'hurt' ? '⚠划伤' : '⚠惊动尸群'}</span>` : '';
      const bargainTxt = s.bargain ? `<span class="hunt-bargain">清仓 ${Math.round(s.bargain * 10)}折</span>` : '';
      const costTxt = h.isSweep ? `<span class="hunt-cost">¥${s.cost}</span>` : '';
      if (s.taken) {
        return `<div class="hunt-cell revealed taken"><span class="hunt-ico">${it.short}</span><span class="hunt-nm">${s.name}</span><span class="hunt-q" style="color:${it.color}">${it.name}×${s.n}</span>${bargainTxt}${bonusTxt}${riskTxt}${costTxt}<div class="hunt-cell-btns"><button class="hunt-drop" data-drop="${i}">放下</button></div></div>`;
      }
      const can = canTakeSpot(s);
      return `<div class="hunt-cell revealed loot${s.skipped ? ' skipped' : ''}">
        <span class="hunt-ico" style="color:${it.color}">${it.short}</span>
        <span class="hunt-nm">${s.name}</span>
        <span class="hunt-q" style="color:${it.color}">${it.name}×${s.n}</span>${bargainTxt}${bonusTxt}${riskTxt}${costTxt}
        <div class="hunt-cell-btns">
          <button class="hunt-take" data-take="${i}" ${can ? '' : 'disabled'}>${can ? (s.skipped ? '重新拿走' : '拿走') : (h.isSweep ? '钱/仓库不够' : '空间不够')}</button>
          ${s.skipped ? '' : `<button class="hunt-drop" data-drop="${i}">放弃</button>`}
        </div>
      </div>`;
    }).join('');
    const bagTags = h.bag.length
      ? h.bag.map(b => `<span class="loot-chip" style="--chip-color:${ITEMS[b.item].color}"><span class="dot"></span><span class="nm">${ITEMS[b.item].name}</span><span class="qty">+${b.n}</span></span>`).join('')
      : '<span class="hunt-empty-bag">还没往背包里装东西</span>';
    const left = h.spots.filter(s => !s.revealed).length;
    const free = huntFree();
    const activeGear = !h.isSweep ? GEAR.filter(g => gearOn(g.id) && !(g.id === 'torch' && !h.deep)).map(g => `${g.icon}${g.name}`) : [];
    const head = h.isSweep
      ? `已装 ${h.bagUsed} 格 · 现金 ¥${Math.floor(S.cash)}`
      : `背包 ${h.bagUsed}/${h.bagCap} 格 · 随身口袋 Lv.${S.build.pack || 0}（上限 ${packCarry(h.deep)}，且受仓库剩余空间限制）`;
    const gearLine = activeGear.length ? `<div class="hunt-gear">本趟随行：${activeGear.join(' · ')}</div>` : '';
    showModal(`
      <div class="evt-icon">${h.isSweep ? '🛒' : '🎒'}</div>
      <h2>${h.isSweep ? '扫货 · ' : '搜刮 · '}${h.loc.name}</h2>
      <p class="quote">${h.isSweep ? '货架一格格翻过去，翻到的东西会自动装包（点「放下」即可不买），可能撞上被抢空的柜台、折价清仓或夹层惊喜 —— 现金和仓库决定了上限。' : '翻到的东西会自动装进背包；装不下或想腾格子换别的，点「放下」就好。越往里翻，收获越多，动静也越大。'}</p>
      <div class="hunt-meta"><span>${head}</span><span>还有 ${left} 处未翻</span></div>
      ${gearLine}
      <div class="hunt-grid">${spotsHTML}</div>
      <div class="hunt-bag"><div class="hunt-bag-title">背包 / 本趟收获${h.isSweep ? ` · 剩余可拿 ${free}` : ''}</div><div class="loot-pop-list">${bagTags}</div></div>
      <div class="modal-actions">
        ${left > 0 ? '<button class="ghost" id="btn-hunt-all">先全部翻开看看</button>' : ''}
        <button id="btn-hunt-finish">${h.isSweep ? '✅ 全部买下搬回家' : '✅ 全部拿走回家'}</button>
      </div>
    `, 'hunt');
    document.querySelectorAll('#modal-card [data-flip]').forEach(el => el.onclick = () => flipSpot(Number(el.dataset.flip)));
    document.querySelectorAll('#modal-card [data-take]').forEach(el => el.onclick = () => takeSpot(Number(el.dataset.take)));
    document.querySelectorAll('#modal-card [data-drop]').forEach(el => el.onclick = () => dropSpot(Number(el.dataset.drop)));
    const fa = $('btn-hunt-all');
    if (fa) fa.onclick = () => { while (huntState && huntState.spots.some(s => !s.revealed)) flipSpot(huntState.spots.findIndex(s => !s.revealed)); };
    // 「全部拿走回家」：先把剩下的格子全部翻开（能装的即时入账），再带回家，一步到位不含糊
    $('btn-hunt-finish').onclick = () => {
      while (huntState && !huntState.done && huntState.spots.some(s => !s.revealed)) {
        flipSpot(huntState.spots.findIndex(s => !s.revealed));
      }
      finishHunt();
    };
  }

  // 装包即即时入账并落盘：翻到/拿走的每一格当时就进 S.inv + save()，
  // 不再等「收工」才结算，彻底杜绝「翻到了却因刷新/中断/没点收工而空手」
  function bagAdd(h, s) {
    s.taken = true;
    h.bagUsed += s.n;
    h.spent += s.cost || 0;
    h.bag.push({ item: s.item, n: s.n, cost: s.cost || 0 });
    S.inv[s.item] = (S.inv[s.item] || 0) + s.n;
    if (h.isSweep) {
      S.cash -= s.cost || 0;
      S.stock[h.loc.id][s.item] = Math.max(0, (S.stock[h.loc.id][s.item] || 0) - s.n);
    }
    save();
  }
  function bagRemove(h, s) {
    s.taken = false;
    s.skipped = true;
    h.bagUsed -= s.n;
    h.spent -= s.cost || 0;
    const bi = h.bag.findIndex(b => b.item === s.item && b.n === s.n && b.cost === (s.cost || 0));
    if (bi >= 0) h.bag.splice(bi, 1);
    S.inv[s.item] = Math.max(0, (S.inv[s.item] || 0) - s.n);
    if (h.isSweep) {
      S.cash += s.cost || 0;
      S.stock[h.loc.id][s.item] = (S.stock[h.loc.id][s.item] || 0) + s.n;
    }
    save();
  }

  function flipSpot(i) {
    const h = huntState;
    if (!h || h.done) return;
    const s = h.spots[i];
    if (!s || s.revealed) return;
    s.revealed = true;
    h.flips++;
    if (s.kind !== 'empty') {
      // 夹层惊喜直接入账，不占翻找取舍
      if (s.bonus) {
        S.inv[s.bonus.item] = (S.inv[s.bonus.item] || 0) + s.bonus.n;
        save();
        lootPopup('夹层惊喜', [{ item: s.bonus.item, n: s.bonus.n }]);
        log(`【${h.loc.name}】在${s.name}翻出夹层：${ITEMS[s.bonus.item].name}×${s.bonus.n}！`, 'good');
      }
      if (s.risk === 'hurt') {
        if (gearOn('gloves')) {
          toast(`🧤 防割手套挡住了${s.name}的利边，手没划破`);
          SFX.loot();
        } else {
          const dmg = Math.round(rnd(6, 11) + (h.loc.risk || 0) * 2);
          h.dmg += dmg;
          toast(`在${s.name}翻找时划伤了手（生命 -${dmg}）`);
          SFX.breach();
        }
      } else if (s.risk === 'noise') {
        let nz = 6 + Math.round(rnd(0, 6));
        if (gearOn('mask')) nz = Math.ceil(nz / 2);
        h.noise += nz;
        toast(`翻${s.name}的动静引来了游荡者（尸压 +${nz}${gearOn('mask') ? ' · 😷面具压低了响动' : ''}）`);
        SFX.wave();
      } else {
        SFX.loot();
      }
      // 翻到即自动装包并入账：不再要求逐格再点「拿走」
      if (canTakeSpot(s)) {
        bagAdd(h, s);
      } else {
        toast((h.isSweep ? '现金或仓库空间不够，' : '背包/仓库空间不够，') + ITEMS[s.item].name + '×' + s.n + ' 没能带走');
      }
    }
    renderHunt();
  }

  function takeSpot(i) {
    const h = huntState;
    if (!h || h.done) return;
    const s = h.spots[i];
    if (!s || !s.revealed || s.taken || s.kind === 'empty') return;
    if (!canTakeSpot(s)) { toast(h.isSweep ? '现金或仓库空间不够了' : '背包放不下这么多了，先放弃一些'); return; }
    bagAdd(h, s);
    lootPopup('装进背包', [{ item: s.item, n: s.n }]);
    renderHunt();
  }

  function dropSpot(i) {
    const h = huntState;
    if (!h || h.done) return;
    const s = h.spots[i];
    if (!s || !s.revealed) return;
    if (s.taken) {
      bagRemove(h, s); // 放下同时回滚已入账的物资/现金/库存
    } else {
      s.skipped = true; // 明确不要这一格
    }
    renderHunt();
  }

  function finishHunt() {
    const h = huntState;
    if (!h || h.done) return;
    h.done = true;
    const gains = h.bag.slice();
    const totalCost = h.spent;
    const summary = gains.map(b => `${ITEMS[b.item].name}×${b.n}`).join('、');
    const loc = h.loc, isSweep = h.isSweep, deep = h.deep;
    huntState = null;
    unlockModal();
    // 物资已在翻到/拿走时逐格即时入账并落盘（bagAdd），这里只做返程代价与播报：
    // 即使点「全部拿走回家」前刷新、关弹窗或读档，已翻到的东西也绝不丢失
    if (isSweep) {
      S.vitals.energy = clamp(S.vitals.energy - 9, 0, 100);
      if (gains.length) lootPopup(`从${loc.name}搬回`, gains);
      log(`从${loc.name}翻找搬回 ${summary || '空手一趟'}，花去 ¥${totalCost}。`, gains.length ? 'good' : '');
    } else {
      S.vitals.energy = clamp(S.vitals.energy - loc.energy, 0, 100);
      let noise = (loc.noise || 0) + (deep ? 8 : 0) + h.noise + (deep && gearOn('torch') ? 6 : 0);
      if (gearOn('mask')) noise = Math.round(noise * 0.6);
      S.pressure = clamp(S.pressure + noise, 0, pressureCap());
      if (h.dmg > 0) S.vitals.health = clamp(S.vitals.health - h.dmg, 0, 100);
      if (gains.length) lootPopup(loc.name + '带回', gains);
      const missed = h.spots.filter(s => s.kind !== 'empty' && !s.taken).length;
      let desc = h.dmg > 0
        ? `翻找时受了伤（生命 -${h.dmg}），动静也招来些东西（尸压 +${noise}），好歹带回了 ${summary || '一点零碎'}。`
        : deep ? `一路翻到最里间，背回 ${summary || '空手一趟'}（尸压 +${noise}）。`
          : `贴着墙根翻了几处，带回 ${summary || '空手一趟'}（尸压 +${noise}）。`;
      if (missed > 0) desc += `（另有 ${missed} 处翻到的物资装不下或放弃了）`;
      log(`【搜刮·${loc.name}】${desc}`, h.dmg > 0 ? 'warn' : 'good');
      toast(desc);
      checkGoals();
    }
    // 往返耗时只作节奏占位（不再承载入账）；读档后即使回调丢失也不影响已到手的物资
    busyAction(`${isSweep ? '在' + loc.name + '扫货' : '外出搜刮：' + loc.name}`, isSweep ? loc.time + 10 : loc.time, () => { renderAll(); }, '物资已入账 · 返程休整中');
    renderAll();
    save();
    if (S.vitals.health <= 0) die('外出搜刮时伤重不治');
  }

  /* -------------------- 应急小活儿：灾变后随时可动手的场景待办 -------------------- */
  const CHORE_TYPES = {
    leak: {
      icon: '🔨', name: '门缝漏风', x: 52, y: 50, need: 5, dur: 11, tapTxt: '钉紧木板',
      desc: '门板被撞松了一道缝，冷风夹着低吼往里灌。趁它没被撕开，赶紧钉死！',
      ok: () => { S.doorHP = clamp(S.doorHP + 12, 0, doorMaxHP()); S.pressure = clamp(S.pressure - 8, 0, pressureCap()); return '把松掉的木板重新钉死，门又严实了（门窗耐久 +12、尸压 -8）。'; },
      fail: () => { S.doorHP = clamp(S.doorHP - 8, 0, doorMaxHP()); S.pressure = clamp(S.pressure + 6, 0, pressureCap()); return '没来得及补上，门缝越裂越大（门窗耐久 -8、尸压 +6）。'; }
    },
    smoke: {
      icon: '🔥', name: '炉子冒烟', x: 37, y: 74, need: 5, dur: 11, tapTxt: '压住火苗',
      desc: '炉膛里的柴火窜起黑烟，再不管就要烧到房梁，烟味还会招来外面的东西。',
      ok: () => { S.inv.fuel = (S.inv.fuel || 0) + 1; S.vitals.morale = clamp(S.vitals.morale + 4, 0, 100); return '及时压住火苗，顺手添了把柴（燃料 +1、士气 +4）。'; },
      fail: () => { S.inv.fuel = Math.max(0, (S.inv.fuel || 0) - 1); S.vitals.morale = clamp(S.vitals.morale - 3, 0, 100); return '一缕黑烟散出门缝，白瞎了些燃料（燃料 -1、士气 -3）。'; }
    },
    shelf: {
      icon: '📦', name: '货架晃倒', x: 26, y: 72, need: 4, dur: 10, tapTxt: '扶正码好',
      desc: '门外一声闷响，货架歪了，罐头和水壶正往下滚。快扶住，别摔碎了过冬的口粮。',
      ok: () => {
        const k = pick(['food', 'water', 'wood']);
        S.inv[k] = (S.inv[k] || 0) + 2;
        return `稳稳扶住货架，还从缝里捡回 ${ITEMS[k].name}×2。`;
      },
      fail: () => {
        const k = pick(['food', 'water', 'wood']);
        S.inv[k] = Math.max(0, (S.inv[k] || 0) - 1);
        return `没扶住，摔坏了 ${ITEMS[k].name}×1。`;
      }
    },
    listen: {
      icon: '👁', name: '门外有动静', x: 60, y: 46, need: 0, dur: 14, choice: true,
      desc: '门外的脚步忽然停住了，贴着门板一动不动。它在听，你也在听。',
      choices: [
        { label: '贴猫眼窥视', hint: '看清来的是不是活人 · 士气+3', apply: () => { S.vitals.morale = clamp(S.vitals.morale + 3, 0, 100); return '不是人，是只被栅栏卡住的野狗，挣扎几下走开了。你松了口气。'; } },
        { label: '屏住呼吸不动', hint: '不耗物资 · 尸压-6', apply: () => { S.pressure = clamp(S.pressure - 6, 0, pressureCap()); return '你连呼吸都放轻，那东西在门外嗅了半晌，慢慢踱开了。'; } },
        { label: '扔只东西引开', hint: '金属/木料×1 · 尸压-14 士气+5', cond: () => (S.inv.wood || 0) >= 1 || (S.inv.metal || 0) >= 1,
          apply: () => { const k = (S.inv.metal || 0) >= 1 ? 'metal' : 'wood'; S.inv[k] -= 1; S.pressure = clamp(S.pressure - 14, 0, pressureCap()); S.vitals.morale = clamp(S.vitals.morale + 5, 0, 100); return `你把一块${ITEMS[k].name}甩向街对面，影子循着声响扑了过去，门前安静下来。`; } }
      ]
    }
  };

  function choreTick() {
    if (S.phase !== 'disaster' || !S.chore) {
      if (S.phase === 'disaster' && !S.chore && S.time >= (S.flags.nextChoreAt || 0)) spawnChore();
      return;
    }
    const c = S.chore;
    if (S.time - c.at > c.ttl) resolveChore('expire', false);
  }

  function spawnChore() {
    const ids = Object.keys(CHORE_TYPES);
    const id = pick(ids);
    S.chore = { id, at: S.time, ttl: rnd(180, 300) };
    const t = CHORE_TYPES[id];
    toast(`🔔 屋里有状况：${t.name} · 点场景里的提示处理`);
    SFX.event();
  }

  function renderChoreBubble() {
    const el = $('chore-bubble');
    if (!el) return;
    if (!S || S.phase !== 'disaster' || !S.chore || modalLocked || activeDefense) {
      el.classList.add('hidden'); return;
    }
    const t = CHORE_TYPES[S.chore.id];
    if (!t) { el.classList.add('hidden'); return; }
    const left = Math.max(0, S.chore.ttl - (S.time - S.chore.at));
    el.innerHTML = `<span class="chore-ico">${t.icon}</span><span class="chore-nm">${t.name}</span><span class="chore-left">${Math.ceil(left)}分</span>`;
    el.style.left = t.x + '%';
    el.style.top = t.y + '%';
    el.classList.remove('hidden');
  }

  function openChore() {
    if (!S || S.phase !== 'disaster' || !S.chore || modalLocked) return;
    const t = CHORE_TYPES[S.chore.id];
    if (!t) return;
    prevSpeed = S.speed;
    S.speed = 0;
    modalLocked = true;
    if (t.choice) {
      const opts = t.choices.map((c, i) =>
        `<button class="evt-choice" data-chore-choice="${i}" ${(!c.cond || c.cond()) ? '' : 'disabled'}>${c.label}<span class="evt-hint">${c.hint}</span></button>`
      ).join('');
      showModal(`
        <div class="evt-icon">${t.icon}</div>
        <h2>${t.name}</h2>
        <p class="quote">${t.desc}</p>
        <div class="evt-choices">${opts}</div>
      `, 'milestone');
      document.querySelectorAll('#modal-card [data-chore-choice]').forEach(btn => {
        btn.onclick = () => {
          const c = t.choices[Number(btn.dataset.choreChoice)];
          if (!c || (c.cond && !c.cond())) return;
          const msg = c.apply();
          log(`【${t.name}】${msg}`, 'good');
          toast(msg);
          resolveChore('done');
        };
      });
    } else {
      choreState = { type: S.chore.id, taps: 0, left: t.dur, duration: t.dur, lastAt: 0, ended: false };
      showModal(`
        <div class="evt-icon">${t.icon}</div>
        <h2 class="def-title" style="color:var(--amber)">${t.name}</h2>
        <p class="quote">${t.desc}</p>
        <div class="def-meter"><div class="def-meter-top"><span>处理进度</span><span id="chore-prog">0 / ${t.need}</span></div>
          <div class="def-track"><div class="def-fill" id="chore-fill"></div></div></div>
        <div class="def-timer"><span>剩余时间</span><div class="def-timer-track"><div class="def-timer-fill" id="chore-timer-fill"></div></div><b id="chore-left">${t.dur.toFixed(1)}s</b></div>
        <div class="modal-actions"><button id="btn-chore-tap" class="chore-tap-btn">${t.tapTxt}</button></div>
      `, 'milestone');
      $('btn-chore-tap').onclick = () => choreTap();
      let last = performance.now();
      clearInterval(choreTimer);
      choreTimer = setInterval(() => {
        const now = performance.now();
        const dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        if (!choreState || choreState.ended) { clearInterval(choreTimer); return; }
        choreState.left -= dt;
        const pct = clamp(choreState.left / choreState.duration * 100, 0, 100);
        const tf = $('chore-timer-fill'), lt = $('chore-left');
        if (tf) tf.style.width = pct + '%';
        if (lt) lt.textContent = Math.max(0, choreState.left).toFixed(1) + 's';
        if (choreState.left <= 0) choreTap(true);
      }, 60);
    }
    SFX.event();
  }

  function choreTap(expired) {
    const cs = choreState;
    if (!cs || cs.ended) return;
    const t = CHORE_TYPES[cs.type];
    const now = performance.now();
    if (!expired) {
      if (now - cs.lastAt < 130) return;
      cs.lastAt = now;
      cs.taps++;
      SFX.hammer();
    }
    const fill = $('chore-fill'), prog = $('chore-prog');
    if (fill) fill.style.width = clamp(cs.taps / t.need * 100, 0, 100) + '%';
    if (prog) prog.textContent = `${Math.min(cs.taps, t.need)} / ${t.need}`;
    if (cs.taps >= t.need) resolveChore('done');
    else if (expired) resolveChore('expire');
  }

  function resolveChore(outcome, fromModal) {
    if (fromModal === undefined) fromModal = true;
    const id = S.chore && S.chore.id;
    const t = id && CHORE_TYPES[id];
    S.chore = null;
    clearInterval(choreTimer); choreTimer = null;
    choreState = null;
    if (t) {
      // choice 类已在自身选项的 apply() 里结算并播报，这里只处理连击与计时
      if (t.ok || t.fail) {
        const msg = outcome === 'done' ? (t.ok ? t.ok() : '') : (t.fail ? t.fail() : '');
        if (msg) { log(`【${t.name}】${msg}`, outcome === 'done' ? 'good' : 'warn'); toast(msg); }
      }
      if (outcome === 'done') {
        S.flags.choreDone = (S.flags.choreDone || 0) + 1;
        S.choreStreak = (S.choreStreak || 0) + 1;
        S.vitals.morale = clamp(S.vitals.morale + 2, 0, 100);
        if (S.choreStreak > 0 && S.choreStreak % 3 === 0) {
          S.vitals.morale = clamp(S.vitals.morale + 6, 0, 100);
          toast(`手很稳！连着处理了 ${S.choreStreak} 件突发状况，士气再 +6`);
          SFX.goal();
        } else SFX.defend();
      } else {
        S.choreStreak = 0;
        SFX.lowMorale();
      }
    }
    S.flags.nextChoreAt = S.time + rnd(150, 240);
    if (fromModal) unlockModal();
    renderAll();
    save();
    if (S.vitals.health <= 0) die('处理突发状况时撑不住了');
  }

  /* -------------------- 渲染：状态与 UI -------------------- */
  function vitalHTML(name, val, max, color, text) {
    const pct = max ? clamp(val / max * 100, 0, 100) : 0;
    return `<div class="vital">
      <div class="vital-top"><span class="vital-name">${name}</span><span class="vital-val" style="color:${color}">${text !== undefined ? text : Math.round(val)}</span></div>
      <div class="vital-bar"><div class="vital-fill" style="width:${pct}%;background:${color}"></div></div>
    </div>`;
  }
  function statHTML(name, val, sub, color) {
    return `<div class="vital stat"><div class="vital-top"><span class="vital-name">${name}</span><span class="vital-val" style="color:${color || '#f2a94b'}">${val}</span></div><small>${sub || ''}</small></div>`;
  }

  function renderVitals() {
    const v = S.vitals;
    let html = '';
    html += vitalHTML('饱腹', v.hunger, 100, v.hunger < 25 ? '#e05a52' : '#e0b060');
    html += vitalHTML('口渴', v.thirst, 100, v.thirst < 25 ? '#e05a52' : '#6ea8d8');
    html += vitalHTML('体力', v.energy, 100, '#74c17a');
    html += vitalHTML('生命', v.health, 100, v.health < 35 ? '#e05a52' : '#e07a82');
    const lowMorale = S.phase === 'disaster' && v.morale < 15;
    html += vitalHTML('士气', v.morale, 100, lowMorale ? '#e05a52' : lampOn() ? '#f2a94b' : '#8892a0');
    html += statHTML('现金', '¥' + Math.floor(S.cash), '采购本钱');
    html += statHTML('仓库', `${usedCap()}/${capacity()}`, `货架 Lv.${S.build.shelves} · 口袋 Lv.${S.build.pack || 0}`, usedCap() >= capacity() ? '#e05a52' : '#f2a94b');
    html += vitalHTML('门窗耐久', S.doorHP, doorMaxHP(), S.doorHP < doorMaxHP() * 0.4 ? '#e05a52' : '#c49766', `${Math.round(S.doorHP)}/${doorMaxHP()}`);
    const defTxt = boardsDefense() + trapsDefense();
    const defSub = S.pressure > defTxt ? '尸群正在压制门窗' : '防线尚稳';
    html += statHTML('防御 / 尸压', `${defTxt} / ${Math.round(S.pressure)}`,
      defSub + (S.survivor ? ' · 陈默 -14' : ''),
      S.pressure > defTxt ? '#e05a52' : '#74c17a');
    $('vitals').innerHTML = html;
    const vig = $('morale-vignette');
    if (vig) vig.classList.toggle('on', lowMorale);
    renderAllyBar();
  }

  function renderAllyBar() {
    const bar = $('ally-bar');
    if (!bar) return;
    if (!S.survivor) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    const rep = S.flags.allyRepair || 0, grd = S.flags.allyGuard || 0;
    bar.classList.remove('hidden');
    bar.innerHTML = `
      <div class="ally-id">
        <span class="ally-avatar">🛠</span>
        <div><div class="ally-name">${escapeHTML(S.survivor.name)} · 屋里多一双手</div><div class="ally-role">${escapeHTML(S.survivor.role)}</div></div>
      </div>
      <div class="ally-perks">
        <span class="ally-perk">尸压 -14</span>
        <span class="ally-perk">发电机噪音减半</span>
        <span class="ally-perk">自动抢修门窗</span>
        <span class="ally-perk">守门搭手 +24</span>
        <span class="ally-perk cost">每天口粮×1 水×1</span>
      </div>
      <div class="ally-tally">已抢修 ${rep} 次 · 守门搭手 ${grd} 次</div>
    `;
  }

  function renderClock() {
    document.body.dataset.phase = (S.phase === 'disaster' || S.phase === 'victory') ? 'disaster' : 'prep';
    const el = $('clock-block');
    if (S.phase === 'prep') {
      const rem = Math.max(0, PREP_MINUTES - S.time);
      const h = Math.floor(rem / 60);
      const m = Math.floor(rem % 60);
      const s = Math.floor((rem % 1) * 60);
      $('clock-label').textContent = '距城市沦陷';
      $('clock-value').textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
      $('clock-pct').textContent = `已过 ${Math.floor(clamp(S.time / PREP_MINUTES, 0, 1) * 100)}%`;
      $('clock-sub').textContent = rem <= 60 ? '最后的一小时 · 街上已经不对劲了' : '准备阶段 · 抓紧时间';
      el.className = 'clock-block' + (rem <= 60 ? ' danger' : '');
      $('scene-badge').textContent = '准备阶段 · ' + timeLabel(S.time);
    } else {
      const after = Math.max(0, S.time - PREP_MINUTES);
      const d = Math.floor(after / 1440) + 1;
      const h = Math.floor((after % 1440) / 60);
      const m = Math.floor(after % 60);
      if (S.endless) {
        const best = getEndlessBest();
        const title = endlessTitle(d);
        const mod = currentEndlessMod();
        const curHour = (18 + after / 60) % 24;
        const isNight = curHour < 6 || curHour >= 19;
        $('clock-label').textContent = `无尽 · ${title.icon} ${title.name}`;
        $('clock-value').textContent = `第 ${d} 天 ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
        $('clock-pct').textContent = `尸压 ${Math.round(S.pressure)} · 最佳第 ${best > 0 ? Math.floor(best) + 1 : d} 天`;
        $('clock-sub').textContent = `${isNight ? '🌙' : '☀️'} ${mod.name} · ${mod.effect.split(' · ')[0]}`;
        el.className = 'clock-block danger';
        $('scene-badge').textContent = `无尽 · ${title.icon}${title.name} · ${timeLabel(S.time)}`;
      } else {
        $('clock-label').textContent = '灾变后已存活';
        $('clock-value').textContent = `第 ${d} 天 ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
        const goalPct = Math.floor(clamp((S.time - PREP_MINUTES) / (SURVIVE_GOAL_DAYS * 1440), 0, 1) * 100);
        $('clock-pct').textContent = S.phase === 'victory' ? '已获救' : `黎明 ${goalPct}%`;
        $('clock-sub').textContent = S.phase === 'victory' ? '已等到黎明' : `距离黎明还有 ${Math.max(0, SURVIVE_GOAL_DAYS - d + 1)} 天`;
        el.className = 'clock-block ' + (S.phase === 'victory' ? 'safe' : 'danger');
        $('scene-badge').textContent = '灾变降临 · ' + timeLabel(S.time);
      }
    }
    document.querySelectorAll('#speed-group button').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.speed) === S.speed);
    });
    const skipBtn = $('btn-skip');
    if (skipBtn) skipBtn.disabled = S.phase === 'prep' || S.phase === 'dead' || S.phase === 'victory';
  }

  function renderQuickbar() {
    const buttons = [
      { id: 'eat_soup', label: '喝热汤', cost: '汤1', cond: S.inv.soup > 0, fn: () => consume('soup') },
      { id: 'eat_food', label: '吃罐头', cost: '罐1', cond: S.inv.food > 0, fn: () => consume('food') },
      { id: 'eat_veg',  label: '吃鲜菜', cost: '菜1', cond: S.inv.veg > 0, fn: () => consume('veg') },
      { id: 'drink',    label: '喝水',   cost: '水1', cond: S.inv.water > 0, fn: () => consume('water') },
      { id: 'heal',     label: '用药',   cost: '药1', cond: S.inv.meds > 0 && S.vitals.health < 95, fn: () => consume('meds') },
      { id: 'molotov',  label: '扔燃烧瓶', cost: '焰1', cond: S.inv.molotov > 0 && S.phase === 'disaster', fn: () => consume('molotov') },
      { id: 'gen',      label: S.genOn ? '关发电机' : '开发电机', cost: S.build.generator ? (S.genOn ? '运转中' : '耗油') : '未安装', cond: S.build.generator > 0, on: S.genOn, fn: toggleGen },
      { id: 'repair',   label: '抢修门窗', cost: '木2 铁1', cond: S.doorHP < doorMaxHP() - 1, fn: repair },
      { id: 'rest',     label: '休息',   cost: '40分钟', cond: true, fn: rest }
    ];
    const html = buttons.map(b =>
      `<button class="qbtn ${b.on ? 'on' : ''}" data-q="${b.id}" ${b.cond ? '' : 'disabled'}>${b.label}<span class="qcost">${b.cost}</span></button>`
    ).join('');
    if (html !== lastQuickHTML) {
      $('quickbar').innerHTML = html;
      lastQuickHTML = html;
      $('quickbar').querySelectorAll('button').forEach(el => {
        el.onclick = () => { const b = buttons.find(x => x.id === el.dataset.q); if (b && b.cond) b.fn(); };
      });
    }
    const busyBar = $('busy-bar');
    if (S.busy) {
      const pct = Math.round((1 - S.busy.remain / S.busy.total) * 100);
      const leftMin = Math.ceil(S.busy.remain);
      $('busy-bar-label').textContent = '正在：' + S.busy.label;
      $('busy-bar-pct').textContent = pct + '%';
      $('busy-bar-left').textContent = `还剩 ${leftMin} 分钟 · ${S.busy.note || '进行中'}`;
      $('busy-bar-fill').style.width = pct + '%';
      busyBar.classList.remove('hidden');
    } else {
      busyBar.classList.add('hidden');
    }
    $('scene-tip').textContent = S.busy
      ? `正在：${S.busy.label} · ${Math.round((1 - S.busy.remain / S.busy.total) * 100)}%`
      : '点击屋内设施可进行操作';
    $('scene-tip').classList.toggle('busy', !!S.busy);
  }

  function renderCaption() {
    if (performance.now() < toastUntil) { $('scene-caption').textContent = toastText; return; }
    const t = S.time;
    let cap;
    if (S.phase === 'victory') cap = CAPTIONS.victory;
    else if (S.phase === 'dead') cap = '……';
    else if (S.phase === 'prep') {
      cap = t < 240 ? CAPTIONS.prepEarly : t < 480 ? CAPTIONS.prepMid : CAPTIONS.prepLate;
    } else if (!lampOn() && S.build.lamp > 0) cap = CAPTIONS.dark;
    else if (S.flags.breached > 0 && S.doorHP < doorMaxHP() * 0.6) cap = CAPTIONS.breach;
    else cap = CAPTIONS.disaster;
    if (S.vitals.hunger < 20) cap += ' 肚子饿得发疼，得吃点东西。';
    else if (S.vitals.thirst < 20) cap += ' 喉咙干得像砂纸。';
    // 灾变期空窗时给「距下一次动静」的预期，避免无终点般的干等
    if (S.phase === 'disaster' && S.event && S.event.nextAt > S.time) {
      const waitH = Math.max(1, Math.ceil((S.event.nextAt - S.time) / 60));
      cap += `  · 距下一次动静约 ${waitH} 小时（可点「⏭跳事件」快进）`;
    }
    $('scene-caption').textContent = cap;
  }

  function renderLogbar() {
    const recent = S.logs.slice(-5).reverse();
    $('logbar-list').innerHTML = recent.length
      ? recent.map(l => `<div class="logbar-line ${l.type || ''}"><span class="t">[${l.t}]</span><b>${escapeHTML(l.text)}</b></div>`).join('')
      : '<div class="logbar-line"><b>……</b></div>';
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  }

  function renderPanel() {
    // 玩家正在按下按钮时重建 innerHTML 会让 mousedown/mouseup 落在不同节点上，
    // 浏览器就不派发 click —— 表现就是「第一下没反应，要点两次」。按下期间跳过重绘。
    if (panelPointerDown) return;
    const body = $('panel-body');
    const scroll = body.scrollTop;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === S.tab));
    let html = '';
    if (S.tab === 'shop') html = panelShop();
    else if (S.tab === 'build') html = panelBuild();
    else if (S.tab === 'craft') html = panelCraft();
    else if (S.tab === 'storage') html = panelStorage();
    else html = panelLog();
    if (html !== lastPanelHTML) {
      body.innerHTML = html;
      lastPanelHTML = html;
      bindPanel();
    }
    body.scrollTop = scroll;
  }

  function panelShop() {
    if (S.phase !== 'prep') {
      const hour = (18 + (S.time - PREP_MINUTES) / 60) % 24;
      const isDay = hour >= 6 && hour < 18;
      const left = 2 - (S.flags.scavCount || 0);
      let h = `<div class="panel-head"><h2>外出搜刮</h2><span>${isDay ? '白天 · 今日还可出发 ' + Math.max(0, left) + ' 次' : '夜里 · 等天亮再出门'}</span></div>
        <div class="hint">白天趁亮出门，逐处翻箱倒柜 —— 背包格数由「随身口袋」决定（当前 Lv.${S.build.pack || 0}：谨慎 ${packCarry(false)} 格 / 深搜 ${packCarry(true)} 格，可在「建造」里升级多带物资），深处还藏着夹层惊喜与划伤、尸群的风险。每天最多外出 2 次。</div>`;
      for (const loc of SCOUT_LOCATIONS) {
        const riskTxt = ['', '低风险', '中风险', '高风险'][loc.risk];
        const riskCls = ['', 'good', '', 'danger'][loc.risk];
        const can = isDay && left > 0 && !S.busy && S.vitals.energy >= loc.energy;
        const lootTags = Object.entries(loc.haul)
          .map(([k]) => `<span class="loot-tag" style="color:${ITEMS[k].color}">${ITEMS[k].name}</span>`)
          .join('');
        h += `<div class="card">
          <div class="card-top"><div class="card-title">${loc.icon} ${loc.name} <span class="tag ${riskCls}">${riskTxt}</span></div>
            <button class="act-btn alt" data-scout="${loc.id}" ${can ? '' : 'disabled'}>出发</button></div>
          <div class="card-desc">${loc.desc}</div>
          <div class="card-desc loot-tags">产出：${lootTags}</div>
          <div class="card-desc" style="color:var(--muted)">耗时 ${loc.time}分 · 体力 -${loc.energy} · 尸压 +${loc.noise}~${loc.noise + 6}</div>
        </div>`;
      }
      const ownedGear = GEAR.filter(g => hasGear(g.id));
      if (ownedGear.length) {
        h += `<div class="card"><div class="card-title">🎒 随行装备 <span class="tag">出门前勾选</span></div>
          <div class="gear-on-list">${ownedGear.map(g => `<button class="gear-toggle ${gearOn(g.id) ? 'on' : ''}" data-gear-on="${g.id}" title="${g.effect}">
            <span class="g-ico">${g.icon}</span><span class="g-nm">${g.name}</span><span class="g-st">${gearOn(g.id) ? '✓ 带上' : '留屋里'}</span>
          </button>`).join('')}</div>
          <div class="card-desc" style="color:var(--muted)">${ownedGear.filter(g => gearOn(g.id)).map(g => g.icon + ' ' + g.effect).join(' · ') || '都没带，轻装出门'}</div>
        </div>`;
      } else {
        h += `<div class="card"><div class="card-title">🎒 随行装备</div>
          <div class="card-desc" style="color:var(--muted)">还没有装备。去「合成 → 工作台」打造防割手套、强光手电、防毒面具，出门前可勾选携带。</div></div>`;
      }
      h += `<div class="card"><div class="card-title">目标进度</div><div class="card-desc" id="goals-inline">${goalsInlineHTML()}</div></div>`;
      return h;
    }
    let h = `<div class="panel-head"><h2>外出采购</h2><span>剩余 ${Math.ceil(PREP_MINUTES - S.time)} 分钟 · 现金 ¥${Math.floor(S.cash)}</span></div>
      <div class="hint">库存会随倒计时被其他幸存者抢空。点「翻找扫货」逐格翻货架、挑着搬，可能撞上抢空的柜台、折价清仓，或在夹层白捡电池零件；也可以按单品精确补货。仓库容量由「储物货架」决定。</div>`;
    for (const loc of LOCATIONS) {
      h += `<div class="card">
        <div class="card-top"><div class="card-title">${loc.name}<span class="tag">${loc.time}分钟</span></div>
          <button class="act-btn alt" data-sweep="${loc.id}" ${S.busy ? 'disabled' : ''}>翻找扫货</button></div>
        <div class="card-desc">${loc.desc}</div>`;
      for (const [item, price] of Object.entries(loc.price)) {
        const st = Math.floor(S.stock[loc.id][item] || 0);
        const afford = Math.floor(S.cash / price);
        const free = capacity() - usedCap();
        const can = st > 0 && afford > 0 && free > 0 && !S.busy;
        h += `<div class="stock-row">
          <span class="name">${ITEMS[item].name} <span class="meta">¥${price}/个 · 余${st}</span></span>
          <span>
            <button class="mini-btn" data-buy="${loc.id}|${item}|1" ${can ? '' : 'disabled'}>+1</button>
            <button class="mini-btn" data-buy="${loc.id}|${item}|5" ${can ? '' : 'disabled'}>+5</button>
            <button class="mini-btn" data-buy="${loc.id}|${item}|99" ${can ? '' : 'disabled'}>全搬</button>
          </span></div>`;
      }
      h += `</div>`;
    }
    return h;
  }

  function panelBuild() {
    let h = `<div class="panel-head"><h2>小屋改造</h2><span>把小屋变成末世堡垒</span></div>
      <div class="hint">钉死门窗、摆好货架、装上发电机、种菜、点灯。点击画面中的设施也能快速定位。</div>`;
    for (const b of BUILDINGS) {
      const lv = S.build[b.id];
      const maxed = lv >= b.max;
      const spec = maxed ? null : b.levels[lv];
      const reqOK = maxed ? true : reqMet(b.req);
      const afford = maxed ? false : canAfford(spec.cost);
      h += `<div class="card">
        <div class="card-top">
          <div class="card-title">${b.name} <span class="card-level">Lv.${lv}/${b.max}</span></div>
          ${maxed ? '<span class="tag good">已满级</span>' : `<span class="tag">${spec.time}分钟</span>`}
        </div>
        <div class="card-desc">${b.desc}</div>`;
      if (!maxed) {
        h += `<div class="card-desc" style="color:var(--text)">下一级：<b>${spec.label}</b> — ${spec.effect}${!reqOK ? `<br><span style="color:var(--red)">${reqText(b.req)}</span>` : ''}</div>`;
        h += `<div class="card-foot"><div class="costs">${costText(spec.cost)}</div>
          <button class="act-btn" data-build="${b.id}" ${(reqOK && afford && !S.busy) ? '' : 'disabled'}>${maxed ? '完成' : '开始改造'}</button></div>`;
      } else {
        h += `<div class="card-foot"><span class="tag good">已建成</span></div>`;
      }
      h += `</div>`;
    }
    return h;
  }

  function panelCraft() {
    const isStove = S.craftStation === 'stove';
    const stationBuilt = isStove ? S.build.stove > 0 : S.build.workbench > 0;
    const stationName = isStove ? '炉灶' : '工作台';
    const switcher = `<div class="station-switch">
      <button data-station="bench" class="${isStove ? '' : 'active'}">🛠 工作台</button>
      <button data-station="stove" class="${isStove ? 'active' : ''}">🔥 炉灶</button>
    </div>`;
    if (!stationBuilt) {
      return `<div class="panel-head"><h2>${stationName}</h2><span>未解锁</span></div>
        ${switcher}
        <div class="hint">${isStove
          ? '炖汤、草药制剂、明火净水都要在炉灶上动火完成 —— 去「建造」里搭一台炉灶。'
          : '拆解零件、手工电池、燃烧瓶、木煤气都在工作台上打造 —— 去「建造」里做一张工作台。'}</div>`;
    }
    let h = `<div class="panel-head"><h2>${stationName} · ${isStove ? '灶上制作' : '打造合成'}</h2><span>${isStove ? '动火熬煮' : '手边材料变装备'}</span></div>
      ${switcher}
      <div class="hint">${isStove
        ? '炖汤、草药制剂、明火净水都在这里动火完成；打造与拆装请切到「工作台」。'
        : '拆解零件、手工电池、燃烧瓶、木煤气都在这里完成；动火熬煮请切到「炉灶」。'}</div>`;
    for (const r of RECIPES) {
      if ((r.station || 'bench') !== (isStove ? 'stove' : 'bench')) continue;
      const reqOK = reqMet(r.req);
      const out = Object.entries(r.out).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
      h += `<div class="card" data-recipe-card="${r.id}">
        <div class="card-top"><div class="card-title">${r.name}<span class="tag">${r.time}分钟</span></div><span class="tag good">${out}</span></div>
        <div class="card-desc">${r.desc}${!reqOK ? ` <span style="color:var(--red)">（${reqText(r.req)}）</span>` : ''}</div>
        <div class="card-foot"><div class="costs">${costText(r.cost)}</div>
          <button class="act-btn" data-craft="${r.id}" ${(reqOK && canAfford(r.cost) && !S.busy) ? '' : 'disabled'}>${isStove ? '开火' : '合成'}</button></div>
      </div>`;
    }
    if (!isStove) {
      h += `<div class="panel-head" style="margin-top:14px"><h2>随身装备</h2><span>做好永久拥有 · 出门前勾选携带</span></div>
        <div class="hint">一次性打造，不占仓库格、不会磨损。做好后到「采购 / 外出搜刮」页勾选要带哪几件，效果直接作用于翻箱与尸潮词条。</div>`;
      for (const g of GEAR) {
        const owned = hasGear(g.id);
        h += `<div class="card" data-gear-card="${g.id}">
          <div class="card-top"><div class="card-title">${g.icon} ${g.name}<span class="tag">${g.time}分钟</span></div>${owned ? '<span class="tag good">已拥有</span>' : ''}</div>
          <div class="card-desc">${g.desc}</div>
          <div class="card-desc" style="color:var(--text)">效果：<b>${g.effect}</b></div>
          ${owned ? `<div class="card-foot"><span class="tag good">${gearOn(g.id) ? '出门默认携带' : '已留在屋里'}</span></div>`
            : `<div class="card-foot"><div class="costs">${costText(g.cost)}</div>
              <button class="act-btn" data-gear="${g.id}" ${(canAfford(g.cost) && !S.busy) ? '' : 'disabled'}>打造</button></div>`}
        </div>`;
      }
    }
    return h;
  }

  function panelStorage() {
    let h = `<div class="panel-head"><h2>仓库</h2><span>${usedCap()} / ${capacity()} 格</span></div>
      <div class="hint">物资分门别类码在货架上。点击快捷栏可吃喝、用药、抢修、休息。</div>
      <div class="grid2">`;
    for (const k of MATERIAL_KEYS) {
      h += `<div class="inv-item"><span class="n" style="color:${ITEMS[k].color}">${ITEMS[k].name}</span><span class="c">${Math.floor(S.inv[k] || 0)}</span></div>`;
    }
    h += `</div>`;
    return h;
  }

  function panelLog() {
    let h = `<div class="panel-head"><h2>事件日志</h2><span>最近 ${Math.min(S.logs.length, 60)} 条</span></div>`;
    const arr = S.logs.slice(-60).reverse();
    for (const e of arr) h += `<div class="log-entry ${e.type}"><span class="t">${e.t}</span>${escapeHTML(e.text)}</div>`;
    return h;
  }

  function bindPanel() {
    const body = $('panel-body');
    if (body.dataset.bound) return;   // 事件委托只绑一次，容器永不替换
    body.dataset.bound = '1';
    // 记录按压状态，配合 renderPanel 跳过按压期间的 DOM 重建
    body.addEventListener('pointerdown', () => { panelPointerDown = true; });
    window.addEventListener('pointerup', () => { panelPointerDown = false; });
    window.addEventListener('pointercancel', () => { panelPointerDown = false; });
    body.addEventListener('click', (e) => {
      const el = e.target.closest('[data-buy],[data-sweep],[data-build],[data-craft],[data-goto-craft],[data-scout],[data-station],[data-gear],[data-gear-on]');
      if (!el || !body.contains(el)) return;
      if (el.dataset.gearOn) { toggleGear(el.dataset.gearOn); return; }
      if (el.dataset.gear) { makeGear(el.dataset.gear); return; }
      if (el.dataset.station) {
        S.craftStation = el.dataset.station === 'stove' ? 'stove' : 'bench';
        renderPanel();
        return;
      }
      if (el.dataset.gotoCraft) {
        const rid = el.dataset.gotoCraft;
        const r = RECIPES.find(x => x.id === rid);
        const atStove = !!(r && r.station === 'stove');
        const need = atStove ? '炉灶' : '工作台';
        if (!(atStove ? S.build.stove : S.build.workbench)) {
          toast(`先造${atStove ? '一台' : '一张'}「${need}」，才能制作${r ? r.name : '材料'}`);
          S.tab = 'build';
          renderPanel();
          return;
        }
        S.craftStation = atStove ? 'stove' : 'bench';
        S.tab = 'craft';
        renderPanel();
        const card = body.querySelector(`[data-recipe-card="${rid}"]`);
        if (card) {
          card.scrollIntoView({ block: 'center', behavior: 'smooth' });
          card.classList.add('recipe-focus');
          setTimeout(() => card.classList.remove('recipe-focus'), 1800);
        }
        if (r) toast(`跳到${need}：${r.name}`);
        return;
      }
      if (el.dataset.buy) {
        const [loc, item, qty] = el.dataset.buy.split('|');
        buy(loc, item, Number(qty));
      } else if (el.dataset.sweep) sweep(el.dataset.sweep);
      else if (el.dataset.build) build(el.dataset.build);
      else if (el.dataset.craft) craft(el.dataset.craft);
      else if (el.dataset.scout) scavenge(el.dataset.scout);
    });
  }

  // 前 3 步引导：扩货架 → 钉窗 → 开发电机，随建造实时打勾，全部完成后自动收起
  const GUIDE_STEPS = [
    { key: 'shelves',   label: '搭储物货架（扩容）' },
    { key: 'boards',    label: '钉门窗加固（ Lv.1）' },
    { key: 'generator', label: '装发电机 + 点灯' }
  ];
  function guideDone() {
    return S.build.shelves >= 1 && S.build.boards >= 1 && S.build.generator >= 1;
  }
  function renderGuide() {
    const el = $('guide-steps');
    if (!el) return;
    if (S.phase !== 'prep' || guideDone()) { el.classList.add('hidden'); return; }
    const firstTodo = GUIDE_STEPS.findIndex(s => !(S.build[s.key] >= 1));
    const chips = GUIDE_STEPS.map((s, i) => {
      const done = S.build[s.key] >= 1;
      const cls = done ? 'done' : (i === firstTodo ? 'next' : '');
      return `<span class="guide-chip ${cls}">${i + 1}. ${s.label}</span>`;
    }).join('');
    el.innerHTML = `<span class="guide-title">前 3 步</span>${chips}`;
    el.classList.remove('hidden');
  }

  function renderAll() {
    renderClock();
    renderVitals();
    renderQuickbar();
    renderGuide();
    renderPanel();
    renderCaption();
    renderLogbar();
    renderChoreBubble();
  }

  /* -------------------- 模态框 -------------------- */
  function showModal(html, cls) {
    $('modal-card').className = 'modal-card' + (cls ? ' ' + cls : '');
    $('modal-card').innerHTML = html;
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); }

  function showNotes() {
    const nb = $('btn-notes');
    if (nb) nb.classList.remove('has-new');
    const notes = PROPHECIES.map(p => {
      const open = isNoteOpen(p);
      return `<div class="note-item ${open ? '' : 'locked'}"><span class="when">${p.when}</span>${open ? p.text : '尚未回想起这段记忆……（随存活天数或一次死亡解锁）'}</div>`;
    }).join('');
    showModal(`
      <h2>前世笔记</h2>
      <p class="quote">「我已经死过一次。」<br>这些是上一世用命换来的时间点。已点亮 ${countOpenNotes()} / ${PROPHECIES.length} 条 · 死亡 ${S.deaths} 次</p>
      ${notes}
      <div class="modal-actions"><button id="btn-close-notes">合上笔记</button></div>
    `);
    $('btn-close-notes').onclick = closeModal;
  }

  function showGoals() {
    const done = S.goalsDone || [];
    const rows = GOALS.map(g => `<div class="goal-row ${done.includes(g.id) ? 'done' : ''}">
      <span class="goal-mark">${done.includes(g.id) ? '✓' : '○'}</span>
      <span class="goal-name">${g.name}</span><span class="goal-hint">${g.hint} · 奖励 ${g.rtext}</span>
    </div>`).join('');
    showModal(`
      <h2>生存目标</h2>
      <p class="quote">每完成一件，都是这一世多攥住的一点活路。已达 ${done.length} / ${GOALS.length} 项。</p>
      ${rows}
      <div class="modal-actions"><button id="btn-close-goals">合上</button></div>
    `);
    $('btn-close-goals').onclick = closeModal;
  }

  function showIntro() {
    S.speed = 0;
    showModal(`
      <h2>最后十小时</h2>
      <p class="quote">十小时后，这座城市将被丧尸吞没。<br>只有我知道 —— 因为我已经死过一次。</p>
      <p>抓紧时间：<b>罐头、种子、药物、设备、燃料</b>，疯狂采购，全部搬回家。<br>钉死门窗，摆好货架，装上发电机，把小屋改造成末世堡垒。</p>
      <p>灾难降临后，窗外是游荡的尸群，屋里有我种的菜、炖的汤和一盏亮着的灯。<br>缺东西就自己造；偶尔有幸存者叩门、电台里传来断续的呼救，那是外界仅剩的消息。</p>
      <h3>开局前 3 步（照做能少死一次）</h3>
      <div class="intro-steps">
        <div class="intro-step"><span class="n">1</span><span><b>先搭「储物货架 Lv.1」</b> —— 仓库只有 100 格，塞满就搬不进木材了（开局自带木 16 / 铁 8，够直接搭）。</span></div>
        <div class="intro-step"><span class="n">2</span><span><b>钉「门窗加固 Lv.1」</b> —— 第一道防线，先守住窗再谈别的。</span></div>
        <div class="intro-step"><span class="n">3</span><span><b>装「发电机」并点「室内灯」</b> —— 有灯才有士气、才种得了菜，灾变后的命根子。</span></div>
      </div>
      <h3>灾变后怎么玩</h3>
      <div class="intro-steps">
        <div class="intro-step"><span class="n">1</span><span><b>尸潮撞门时立刻应对</b> —— 倒计时内点「补钉木板 / 投燃烧瓶 / 举灯晃眼 / 零件加固」，把抵御推满就能守住；万一没顾上点，最后几秒也会本能自动顶门。</span></div>
        <div class="intro-step"><span class="n">2</span><span><b>翻箱倒柜地搜刮</b> —— 采购和搜刮都是逐格翻货架挑着搬：会撞上被抢空的柜台、折价清仓，也可能在夹层翻出电池零件；灾变后背包格子有限，得挑着带（在「建造」里升级「随身口袋」能多装），深处还有划伤与尸群风险。</span></div>
        <div class="intro-step"><span class="n">3</span><span><b>随时处理屋里的突发状况</b> —— 门缝漏风、炉子冒烟、货架晃倒、门外有动静，点场景里冒出的橙色气泡动手处理，连着做好还有士气加成；叩门的人、电台信号与目标、结局都由你决定。</span></div>
      </div>
      <p>右侧标签页负责「采购 / 建造 / 合成 / 仓库 / 日志」；下方快捷栏吃喝、用药、开发电机、抢修、休息。顶部「目标」可随时看进度。<br>时间会自动流逝，可随时暂停、加速（最高 16×）或「⏭ 跳事件」快进到下一个抉择。进度自动保存在本机浏览器。</p>
      <div class="modal-actions"><button id="btn-start">开始倒计时</button></div>
    `);
    $('btn-start').onclick = () => { S.speed = 1; closeModal(); renderClock(); };
  }

  /* -------------------- 存档 -------------------- */
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {}
  }
  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !d.inv || !d.build || typeof d.time !== 'number') return false;
      S = d;
      S.speed = 1;
      const hadBusy = !!S.busy;
      S.busy = null; // 不恢复未完成的动作
      if (S.tab === 'drone') S.tab = 'build'; // 无人机系统已移除，旧存档标签兜底
      if (S.craftStation !== 'stove') S.craftStation = 'bench';
      if (S.phase === 'dead' || S.phase === 'victory') S.phase = 'disaster';
      S.flags = S.flags || {};
      S.warns = S.warns || {};
      if (S.flags.lastBreachAt === undefined) S.flags.lastBreachAt = -9999;
      // 旧存档：通关后若已越过第 7 天，视为进入无尽（避免尸压被重新封顶、重复弹结局）
      if (S.flags.victory === undefined && S.time >= PREP_MINUTES + SURVIVE_GOAL_DAYS * 1440) {
        S.flags.victory = true;
        if (S.endless === undefined) S.endless = true;
      }
      if (S.endless === undefined) S.endless = false;
      // 旧存档补齐节奏系统字段
      if (!S.event) S.event = { nextAt: S.time + rnd(360, 540), lastId: null, count: 0 };
      if (!S.stats) S.stats = { peakPressure: 0, nightPeak: 0, nightBreaches: 0, lastMilestone: 0, lastEventId: null };
      // v2 玩法深化字段兜底（兼容旧存档）
      const f = S.flags;
      if (f.ateSoup === undefined) f.ateSoup = 0;
      if (f.gotVeg === undefined) f.gotVeg = 0;
      if (f.cleanNight === undefined) f.cleanNight = 0;
      if (f.scouts === undefined) f.scouts = 0;
      if (f.scoutDay === undefined) f.scoutDay = 0;
      if (f.scavCount === undefined) f.scavCount = 0;
      if (f.lastDefenseAt === undefined) f.lastDefenseAt = -9999;
      if (f.nextDefenseAt === undefined) f.nextDefenseAt = S.time + 480;
      if (f.survivorUpkeepDay === undefined) f.survivorUpkeepDay = 0;
      if (f.nextChoreAt === undefined) f.nextChoreAt = S.time + 150;
      if (f.choreDone === undefined) f.choreDone = 0;
      if (f.allyRepair === undefined) f.allyRepair = 0;
      if (f.allyGuard === undefined) f.allyGuard = 0;
      if (S.build.pack === undefined) S.build.pack = 0;
      if (!S.gear) S.gear = {};
      if (!S.gearOn) S.gearOn = {};
      for (const g of GEAR) if (S.gear[g.id] && S.gearOn[g.id] === undefined) S.gearOn[g.id] = 1;
      if (S.chore === undefined) S.chore = null;
      if (S.choreStreak === undefined) S.choreStreak = 0;
      if (S.survivor === undefined) S.survivor = null;
      if (S.radioChain === undefined) S.radioChain = 0;
      if (S.goalsDone === undefined) S.goalsDone = [];
      modalLocked = false;
      clearInterval(defTimer); defTimer = null; activeDefense = null; // 不恢复未完成的守门交互
      clearInterval(choreTimer); choreTimer = null; choreState = null;
      clearInterval(eventAutoTimer); eventAutoTimer = null;
      huntState = null;
      if (hadBusy) save(); // 读档已把 S.busy 置空，回写清掉存档里的残留忙碌字段（其 onDone 回调本就无法序列化）
      spawnZeds(); // 读档时重建丧尸实例，避免渲染中断
      return true;
    } catch (e) { return false; }
  }

  /* -------------------- Canvas 场景渲染 -------------------- */
  function renderScene(now) {
    const hour = S.phase === 'prep'
      ? 8 + S.time / 60
      : (18 + (S.time - PREP_MINUTES) / 60) % 24;
    const daylight = clamp(Math.sin((hour - 6) / 12 * Math.PI), 0, 1);
    const ruin = ruinLevel();
    const disasterDays = Math.max(0, S.time - PREP_MINUTES) / 1440;
    const zedCount = S.phase === 'prep'
      // 准备期最后 4 小时，街道远处陆续出现零星异常人影（仅最远层，最多 6 只）
      ? clamp(Math.floor((S.time - (PREP_MINUTES - 240)) / 40) + 1, 0, 6)
      // 灾变后：按存活天数线性递增为主、尸压小幅加成，从 6 只一路聚到 66 只围城
      : clamp(Math.round(6 + 7.5 * disasterDays + S.pressure * 0.06), 6, zeds.length);
    window.Scene.render(ctx, S, {
      now, hour, daylight, zeds, zedCount, pressure: S.pressure,
      lampOn: lampOn(),
      doorMaxHP: doorMaxHP(),
      capacity: capacity(),
      usedCap: usedCap(),
      flash: flashDoor,
      ruin: ruinLevel(),
      weather: (S.weather && S.weather.type) || 'clear',
      uiScale: viewMode === 'zoom' ? 1.4 : 1,
      hover: hoverSpot,
      peeking: peeking,
      peekCenterX: visibleCenterX()
    });
    renderSceneLabels();
    if (flashDoor > 0.02) flashDoor *= 0.94;
  }

  // 当前可见视口中心对应的画布逻辑 X（放大/手机横滑时猫眼跟随居中）
  function visibleCenterX() {
    const cw = canvas.clientWidth || window.Scene.W;
    const vw = sceneScroll.clientWidth || cw;
    const center = (sceneScroll.scrollLeft + vw / 2) / cw * window.Scene.W;
    return clamp(center, 150, window.Scene.W - 150);
  }

  // DOM 设施标签层：矢量文字，放大不模糊；悬停气泡也由 DOM 渲染
  let lastLabelsHTML = '';
  function renderSceneLabels() {
    const layer = $('scene-labels');
    if (!layer) return;
    if (!window.Scene.backdropReady()) {
      if (lastLabelsHTML !== '') { layer.innerHTML = ''; lastLabelsHTML = ''; }
      return;
    }
    const labels = peeking ? [] : window.Scene.backdropLabels(S);
    let html = labels.map(l => {
      const lv = l.kind === 'build' && l.lv ? `<span class="tag-lv">Lv.${l.lv}</span>` : '';
      return `<div class="scene-tag" style="left:${l.x.toFixed(2)}%;top:${l.y.toFixed(2)}%">${l.name}${lv}</div>`;
    }).join('');
    if (hoverSpot && !peeking) {
      let label;
      if (hoverSpot.kind === 'peek') label = '👁 窥孔 · 按住窥视外面';
      else if (hoverSpot.kind === 'craft') {
        const what = hoverSpot.id === 'stove' ? '炖汤/熬药/净水' : '打造/拆解/合成';
        label = hoverSpot.built ? `${hoverSpot.name} · 点击${what}` : `${hoverSpot.name}（未建）`;
      }
      else if (hoverSpot.kind === 'gen') label = hoverSpot.built ? `${hoverSpot.name} · 点击${S.genOn ? '停机' : '开机'}` : `${hoverSpot.name}（未建）`;
      else if (hoverSpot.id === 'boards') label = `门窗 ${hoverSpot.stage || '敞开'} Lv.${S.build.boards} · 点击查看封堵`;
      else label = hoverSpot.built ? `${hoverSpot.name} Lv.${S.build[hoverSpot.id]} · 点击查看` : `${hoverSpot.name} · 点击查看`;
      const hx = (hoverSpot.rect[0] + hoverSpot.rect[2] / 2) / window.Scene.W * 100;
      const hy = hoverSpot.rect[1] / window.Scene.H * 100;
      html += `<div class="scene-hover-tip" style="left:${hx.toFixed(2)}%;top:${hy.toFixed(2)}%">${label}</div>`;
    }
    if (peeking) html += `<div class="scene-hover-tip peep-tip" style="left:${(visibleCenterX() / window.Scene.W * 100).toFixed(2)}%;top:88%">👁 窥视中 · 松开或点别处结束</div>`;
    if (html !== lastLabelsHTML) { layer.innerHTML = html; lastLabelsHTML = html; }
  }

  /* -------------------- 点击交互（写实底图 / 矢量场景共用） -------------------- */
  let hoverSpot = null;
  let peeking = false;
  function canvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return [
      (e.clientX - rect.left) / rect.width * canvas.width,
      (e.clientY - rect.top) / rect.height * canvas.height
    ];
  }
  function hitSpot(x, y) {
    const areas = window.Scene.backdropReady()
      ? window.Scene.backdropHotspots(S)
      : BUILDINGS.map(b => ({ id: b.id, name: b.name, rect: b.pos, built: S.build[b.id] > 0, kind: 'build' }));
    for (const a of areas) {
      const [bx, by, bw, bh] = a.rect;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) return a;
    }
    return null;
  }
  canvas.addEventListener('mousemove', (e) => {
    const [x, y] = canvasPos(e);
    hoverSpot = hitSpot(x, y);
    canvas.style.cursor = hoverSpot ? 'pointer' : 'default';
  });
  canvas.addEventListener('mouseleave', () => { hoverSpot = null; canvas.style.cursor = 'default'; });
  // 加固级猫眼：按住窥视（松开结束），轻点则切换常驻窥视
  let peekHold = false, peekPinned = false, peekDownAt = 0, peekLongHold = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = canvasPos(e);
    const h = hitSpot(x, y);
    if (h && h.kind === 'peek') {
      peeking = true; peekHold = true; peekDownAt = performance.now(); peekLongHold = false;
      hoverSpot = null;
      e.stopPropagation();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    } else if (peekPinned) {
      peekPinned = false; peeking = false;
    }
  });
  const endPeekHold = () => {
    if (!peekHold) return;
    peekLongHold = (performance.now() - peekDownAt) > 350;
    peekHold = false;
    if (!peekPinned) peeking = false;
  };
  window.addEventListener('pointerup', endPeekHold);
  window.addEventListener('pointercancel', endPeekHold);

  canvas.addEventListener('click', (e) => {
    const [x, y] = canvasPos(e);
    const h = hitSpot(x, y);
    if (h && h.kind === 'peek') {
      if (!peekLongHold) { peekPinned = !peekPinned; peeking = peekPinned; }
      return;
    }
    if (peeking) { peekPinned = false; peeking = false; }
    if (!h) return;
    hoverSpot = null;
    if (h.kind === 'gen') {
      if (!h.built) { toast('还没造发电机：先在「建造」里造一台'); S.tab = 'build'; renderPanel(); return; }
      toggleGen();
      return;
    }
    if (h.kind === 'craft') {
      if (!h.built) {
        toast(`${h.name}还没造：先在「建造」里做出来`);
        S.tab = 'build'; renderPanel(); return;
      }
      S.craftStation = h.id === 'stove' ? 'stove' : 'bench';
      S.tab = 'craft';
      toast(h.id === 'stove' ? '🔥 炉灶：炖汤 / 草药制剂 / 明火净水' : '🛠 工作台：打造 / 拆解 / 合成');
      SFX.event();
      renderPanel();
      return;
    }
    S.tab = 'build';
    const bDef = BUILDINGS.find(b => b.id === h.id);
    toast(h.built && bDef
      ? `${h.name} Lv.${S.build[h.id]}：${bDef.levels[Math.min(S.build[h.id], bDef.max - 1)].label}`
      : `${h.name}：点此查看建造`);
    renderPanel();
  });

  /* -------------------- 视野切换 / 鼠标拖动平移 -------------------- */
  const sceneFrame = $('scene-frame');
  const sceneScroll = $('scene-scroll');
  const btnView = $('btn-view');

  function setView(mode) {
    viewMode = mode;
    sceneFrame.dataset.view = mode;
    btnView.textContent = mode === 'zoom' ? '⤢ 全景' : '🔍 放大';
    btnView.title = mode === 'zoom' ? '切换为全景适配（一屏看全屋子）' : '放大查看（可按住鼠标左右拖动）';
    if (mode === 'fit') sceneScroll.scrollLeft = 0;
  }
  setView(viewMode);
  btnView.onclick = () => setView(viewMode === 'zoom' ? 'fit' : 'zoom');

  // 桌面端按住鼠标拖动平移（触摸端保留原生滑动）
  let panDown = false, panStartX = 0, panStartLeft = 0, panMoved = false;
  sceneScroll.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (sceneScroll.scrollWidth <= sceneScroll.clientWidth) return;
    panDown = true;
    panMoved = false;
    panStartX = e.clientX;
    panStartLeft = sceneScroll.scrollLeft;
    try { sceneScroll.setPointerCapture(e.pointerId); } catch (_) {}
  });
  sceneScroll.addEventListener('pointermove', (e) => {
    if (!panDown) return;
    const dx = e.clientX - panStartX;
    if (Math.abs(dx) > 4) {
      panMoved = true;
      sceneScroll.classList.add('panning');
      sceneScroll.scrollLeft = panStartLeft - dx;
    }
  });
  function endPan() {
    if (!panDown) return;
    panDown = false;
    sceneScroll.classList.remove('panning');
    if (panMoved) {
      // 拖动后吞掉紧随的 click，避免误触屋内设施
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      sceneScroll.addEventListener('click', swallow, true);
      setTimeout(() => sceneScroll.removeEventListener('click', swallow, true), 60);
    }
  }
  sceneScroll.addEventListener('pointerup', endPan);
  sceneScroll.addEventListener('pointercancel', endPan);
  // 滚轮上下滚动也可用来左右平移画面
  sceneScroll.addEventListener('wheel', (e) => {
    if (sceneScroll.scrollWidth <= sceneScroll.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      sceneScroll.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  /* -------------------- 全局事件绑定 -------------------- */
  $('speed-group').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    S.speed = Number(btn.dataset.speed);
    renderClock();
  });
  $('tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    S.tab = btn.dataset.tab;
    renderPanel();
  });
  $('btn-notes').onclick = showNotes;
  $('btn-goals').onclick = showGoals;
  $('chore-bubble').onclick = openChore;
  $('btn-sound').onclick = () => {
    soundOn = !soundOn;
    try { localStorage.setItem('lth_sound', soundOn ? '1' : '0'); } catch (_) {}
    $('btn-sound').textContent = soundOn ? '🔊' : '🔇';
    $('btn-sound').title = soundOn ? '关闭音效' : '开启音效';
    if (soundOn) SFX.event();
  };
  $('btn-sound').textContent = soundOn ? '🔊' : '🔇';
  // 快进到下一个事件/里程碑（生理与尸压照常结算，不跳过代价）
  $('btn-skip').onclick = () => {
    if (!S || (S.phase !== 'prep' && S.phase !== 'disaster') || modalLocked) return;
    if (S.phase === 'prep') { toast('灾变前请抓紧采购与建造，倒计时不能跳过。'); return; }
    for (let i = 0; i < 12; i++) {
      if (modalLocked || S.phase !== 'disaster') break;
      advance(120);
    }
    renderAll();
    save();
  };
  $('btn-save').onclick = () => { save(); toast('已保存到本机浏览器。'); };
  $('btn-reset').onclick = () => {
    showModal(`
      <h2>重新开始？</h2>
      <p>会清空当前进度，回到十小时前。<b>死亡次数与前世预言会保留</b>。</p>
      <div class="modal-actions"><button class="ghost" id="btn-cancel-reset">取消</button><button id="btn-confirm-reset">确认重开</button></div>
    `);
    $('btn-cancel-reset').onclick = closeModal;
    $('btn-confirm-reset').onclick = () => {
      closeModal();
      newGame({ deaths: S.deaths, extraNotes: S.extraNotes, bonusCash: Math.min(300, S.deaths * 100) });
    };
  };
  $('modal-mask').onclick = () => {
    // 开场、死亡、胜利、抉择事件、里程碑弹窗不允许点遮罩关闭
    if (modalLocked || $('btn-start') || $('btn-respawn') || $('btn-continue')) return;
    closeModal();
  };

  /* -------------------- 主循环 -------------------- */
  function loop(now) {
    const realDt = Math.min(0.5, (now - lastFrame) / 1000);
    lastFrame = now;

    if (S && (S.phase === 'prep' || S.phase === 'disaster') && S.speed > 0) {
      advance(realDt * 2 * S.speed);   // 1x = 2 游戏分钟/秒
    }

    renderScene(now);
    if (S) {
      uiAcc += realDt;
      if (uiAcc >= 0.25) {
        uiAcc = 0;
        renderClock();
        renderVitals();
        renderQuickbar();
        renderGuide();
        renderCaption();
        renderPanel();
        renderChoreBubble();
      }
      saveAcc += realDt;
      if (saveAcc >= 20) { saveAcc = 0; save(); }
    }
    requestAnimationFrame(loop);
  }

  /* -------------------- 启动 -------------------- */
  bindPanel();
  if (load()) {
    renderAll();
  } else {
    newGame();
    showIntro();
  }
  requestAnimationFrame(loop);
})();

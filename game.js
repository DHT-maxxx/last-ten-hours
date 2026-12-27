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
  let lastQuickHTML = '';

  /* -------------------- 工具 -------------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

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

  function capacity() {
    const lv = S.build.shelves;
    return [BASE_CAP, 160, 220, 300][lv];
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

  function costText(cost) {
    return Object.entries(cost).map(([k, v]) => {
      const have = k === 'cash' ? S.cash : (S.inv[k] || 0);
      const ok = have >= v;
      return `<span class="${ok ? 'cost-ok' : 'cost-no'}">${ITEMS[k].name} ${v}${ok ? '' : `(${Math.floor(have)})`}</span>`;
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
  function newGame(meta) {
    const m = meta || { deaths: 0, extraNotes: [], bonusCash: 0 };
    const inv = {};
    for (const k of MATERIAL_KEYS) inv[k] = 0;
    inv.food = 4;
    inv.water = 4;

    S = {
      time: 0,
      speed: 1,
      phase: 'prep',           // prep | disaster | dead | victory
      deaths: m.deaths || 0,
      extraNotes: (m.extraNotes || []).slice(),
      totalIntel: 0,
      cash: START_CASH + (m.bonusCash || 0),
      inv,
      build: {
        boards: 0, shelves: 0, generator: 0, lamp: 0, garden: 0,
        stove: 0, workbench: 0, purifier: 0, drone: 0, traps: 0
      },
      genOn: false,
      vitals: { hunger: 92, thirst: 92, energy: 100, health: 100, morale: 80 },
      doorHP: 100,
      pressure: 0,
      stock: {},
      produce: { garden: 0, purifier: 0 },
      drone: { dest: null, offers: [] },
      busy: null,
      logs: [],
      flags: { breached: 0, disaster: false, wave3: false, wave5: false, firstDark: false },
      tab: 'shop'
    };

    for (const loc of LOCATIONS) S.stock[loc.id] = Object.assign({}, loc.stock);
    zeds = [];
    for (let i = 0; i < 14; i++) {
      zeds.push({
        side: i % 2 === 0 ? -1 : 1,
        x: i % 2 === 0 ? rnd(20, 160) : rnd(760, 880),
        y: rnd(310, 415),
        phase: rnd(0, Math.PI * 2),
        speed: rnd(0.4, 1.1),
        size: rnd(0.85, 1.15)
      });
    }

    log('你从十小时前醒来。桌上的日历没变，可你已经死过' + S.deaths + '次。', 'good');
    renderAll();
    save();
  }

  /* -------------------- 核心时间推进 -------------------- */
  function busyAction(label, minutes, onDone) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return false; }
    S.busy = { label, total: minutes, remain: minutes, onDone };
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
      if (S.phase !== 'prep' && S.phase !== 'disaster') break;
    }
    if (S.busy) {
      S.busy.remain -= dtMin;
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
      const gain = S.build.lamp >= 2 ? 0.042 : 0.028;
      v.morale = clamp(v.morale + gain * step, 0, 100);
    } else if (S.phase === 'disaster') {
      v.morale = clamp(v.morale - 0.025 * step, 0, 100);
      if (!S.flags.firstDark) {
        S.flags.firstDark = true;
        log('黑暗里，窗外的脚步声变得格外清楚。', 'warn');
      }
    }

    // 商店库存随时间被抢购
    if (S.phase === 'prep') decayStock(step);

    // 屋内生产
    if (S.build.garden > 0) {
      const period = [0, 180, 150, 120][S.build.garden] * (S.build.lamp >= 2 ? 0.85 : 1);
      S.produce.garden += step;
      if (S.produce.garden >= period) {
        S.produce.garden = 0;
        if (S.inv.water >= 1 && usedCap() < capacity()) {
          S.inv.water -= 1;
          S.inv.veg += [0, 2, 3, 4][S.build.garden];
          log(`种植箱收获鲜菜 ×${[0, 2, 3, 4][S.build.garden]}。`, 'good');
        } else if (S.inv.water < 1) {
          log('种植箱缺水，菜苗停住了。', 'warn');
        }
      }
    }
    if (S.build.purifier > 0) {
      S.produce.purifier += step;
      if (S.produce.purifier >= 150) {
        S.produce.purifier = 0;
        if (usedCap() < capacity()) {
          S.inv.water += 3;
          log('净水器滴答滴答，攒下饮用水 ×3。', 'good');
        }
      }
    }

    // 过渡：灾变降临
    if (prev < PREP_MINUTES && S.time >= PREP_MINUTES) triggerDisaster();

    // 灾变后：尸群与门窗
    if (S.phase === 'disaster') hordeTick(step);

    // 结局
    if (S.phase === 'disaster' && S.time >= PREP_MINUTES + SURVIVE_GOAL_DAYS * 1440) {
      triggerVictory();
    }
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
    const day = Math.floor(after / 1440) + 1;
    const hour = (after % 1440) / 60;
    const night = hour < 6 || hour >= 19;

    // 第 3 夜 / 第 5 夜尸潮高峰
    let wave = 0;
    const nightIndex = Math.floor(after / 1440);
    if (night && hour >= 20 && hour < 24) {
      if (nightIndex >= 2 && !S.flags.wave3) {
        S.flags.wave3 = true;
        wave += 10;
        log('【尸潮】第三夜，北面涌来一大群尸群，撞得窗框嗡嗡作响！', 'warn');
      }
      if (nightIndex >= 4 && !S.flags.wave5) {
        S.flags.wave5 = true;
        wave += 14;
        log('【尸潮】第五夜，有史以来最大的一波尸潮压到了门外！', 'warn');
      }
      if (nightIndex >= 2) wave += 3;
    }

    const noise = (S.genOn ? (S.build.generator >= 2 ? 3 : 6) : 0) + 3;
    const target = clamp(10 + (after / 1440) * 5 + (night ? 12 : 0) + noise - trapsDefense() + wave, 0, 110);
    S.pressure += (target - S.pressure) * Math.min(1, 0.012 * step);

    const defense = boardsDefense() + trapsDefense();
    const overflow = S.pressure - defense;
    if (overflow > 0) {
      S.doorHP -= overflow * 0.032 * step;
      flashDoor = Math.max(flashDoor, Math.min(1, overflow / 40));
      if (S.doorHP <= 0) breach();
    } else if (S.doorHP < doorMaxHP()) {
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 0.06 * step);
    }
  }

  function breach() {
    S.flags.breached++;
    S.vitals.health = clamp(S.vitals.health - 16, 0, 100);
    S.vitals.morale = clamp(S.vitals.morale - 18, 0, 100);
    const lootable = ['food', 'water', 'meds', 'fuel', 'battery', 'wood'];
    let lost = [];
    for (let i = 0; i < 2; i++) {
      const k = pick(lootable);
      const n = Math.min(S.inv[k] || 0, Math.ceil(rnd(1, 3)));
      if (n > 0) { S.inv[k] -= n; lost.push(`${ITEMS[k].name}×${n}`); }
    }
    S.doorHP = Math.max(35, doorMaxHP() * 0.35);
    S.pressure = Math.max(0, S.pressure - 22);
    log(`【破门】门窗被撞开！你拼死封回去，受了伤${lost.length ? '，被抢走 ' + lost.join('、') : ''}。`, 'warn');
    toast('门被撞开了。我拼死把它重新封上，手在发抖，但还不能停。');
  }

  function die(reason) {
    S.phase = 'dead';
    S.speed = 0;
    log(`【死亡】${reason}。视野黑下去……`, 'warn');
    const survived = S.time >= PREP_MINUTES
      ? `灾变后 ${((S.time - PREP_MINUTES) / 60).toFixed(1)} 小时`
      : '还没等到灾变';
    showModal(`
      <h2>你又死了一次</h2>
      <p class="quote">${reason}。门窗的木屑混着血，窗外那些东西还在慢慢走。<br>然后，时间倒流了。</p>
      <div class="stat-big">死亡次数 ${S.deaths + 1}</div>
      <p>本次存活：${survived} · 累积情报：${S.totalIntel}</p>
      <p>但这一次，你带回了更完整的记忆。<b>又一条前世预言被点亮，且重生资金 +¥100。</b></p>
      <div class="modal-actions"><button id="btn-respawn">回到十小时前</button></div>
    `);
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
    log('【黎明】第七天清晨，救援直升机掠过楼顶，循着那盏没灭的灯找到了你。', 'good');
    showModal(`
      <h2>黎明 · 你活下来了</h2>
      <p class="quote">第七天清晨，地平线上传来螺旋桨的声音。<br>窗外仍是游荡的尸群，屋里有菜、有汤，还有一盏始终亮着的灯。</p>
      <p>死亡次数：${S.deaths} · 累积情报：${S.totalIntel} · 门窗加固：Lv.${S.build.boards}</p>
      <div class="modal-actions">
        <button class="ghost" id="btn-continue">继续无尽生存</button>
        <button id="btn-newgame">再活一次</button>
      </div>
    `);
    $('btn-continue').onclick = () => { S.phase = 'disaster'; S.speed = 1; closeModal(); renderAll(); };
    $('btn-newgame').onclick = () => { closeModal(); newGame({ deaths: S.deaths, extraNotes: S.extraNotes, bonusCash: 0 }); };
    save();
  }

  function countOpenNotes() {
    return PROPHECIES.filter(p => isNoteOpen(p)).length;
  }

  function isNoteOpen(p) {
    if (p.open || S.extraNotes.includes(p.id)) return true;
    if (p.need === 'intel1') return S.totalIntel >= 1;
    if (p.need === 'intel3') return S.totalIntel >= 3;
    if (p.need === 'intel5') return S.totalIntel >= 5;
    return false;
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
      toast(capacity() - usedCap() <= 0 ? '仓库满了，先摆货架！' : stock <= 0 ? '这里已经抢空了' : '现金不够或买不到');
      return;
    }
    const total = n * price;
    S.cash -= total;
    S.stock[locId][item] -= n;
    busyAction(`去${loc.name}搬回 ${ITEMS[item].name}×${n}`, loc.time, () => {
      S.inv[item] += n;
      S.vitals.energy = clamp(S.vitals.energy - 5, 0, 100);
      log(`从${loc.name}搬回 ${ITEMS[item].name}×${n}，花去 ¥${total}。`, 'good');
    });
  }

  function sweep(locId) {
    if (S.phase !== 'prep') { toast('城已经沦陷，没法扫货了。'); return; }
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const loc = LOCATIONS.find(l => l.id === locId);
    const priority = Object.keys(loc.buyPlan || loc.stock);
    const plan = [];
    let free = Math.max(0, capacity() - usedCap());
    let cash = S.cash;
    for (const item of priority) {
      const want = loc.buyPlan ? loc.buyPlan[item] : Math.ceil(free / priority.length);
      const n = Math.min(want, Math.floor(S.stock[locId][item] || 0), Math.floor(cash / loc.price[item]), free);
      if (n > 0) {
        plan.push({ item, n, cost: n * loc.price[item] });
        cash -= n * loc.price[item];
        free -= n;
      }
    }
    if (!plan.length) { toast('没有可买的东西，或仓库/现金已见底。'); return; }
    const total = plan.reduce((a, p) => a + p.cost, 0);
    const summary = plan.map(p => `${ITEMS[p.item].name}×${p.n}`).join('、');
    for (const p of plan) {
      S.cash -= p.cost;
      S.stock[locId][p.item] -= p.n;
    }
    busyAction(`在${loc.name}扫货：${summary}`, loc.time + 15, () => {
      for (const p of plan) S.inv[p.item] += p.n;
      S.vitals.energy = clamp(S.vitals.energy - 9, 0, 100);
      log(`从${loc.name}一口气搬回 ${summary}，花去 ¥${total}。`, 'good');
    });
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
    busyAction(`改造：${spec.label}`, spec.time, () => {
      S.build[id]++;
      if (id === 'boards') S.doorHP = doorMaxHP();
      if (id === 'generator') S.genOn = true;
      if (id === 'lamp') S.genOn = true;
      log(`【改造】${b.name}升至 Lv.${S.build[id]}（${spec.label}）：${spec.effect}`, 'good');
    });
  }

  function craft(id) {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    if (!S.build.workbench) { toast('先造一张工作台。'); return; }
    const r = RECIPES.find(x => x.id === id);
    if (!reqMet(r.req)) { toast('需要炉灶才能做这个。'); return; }
    if (usedCap() + Object.values(r.out).reduce((a, b) => a + b, 0) > capacity()) {
      toast('仓库放不下成品，先扩货架。'); return;
    }
    if (!canAfford(r.cost)) { toast('材料不够。'); return; }
    pay(r.cost);
    busyAction('合成：' + r.name, r.time, () => {
      for (const [k, v] of Object.entries(r.out)) S.inv[k] += v;
      const out = Object.entries(r.out).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
      log(`在工作台做出 ${out}。`, 'good');
    });
  }

  function consume(item) {
    const v = S.vitals;
    if ((S.inv[item] || 0) <= 0) { toast('没有' + ITEMS[item].name + '了'); return; }
    S.inv[item] -= 1;
    if (item === 'food')   { v.hunger = clamp(v.hunger + 26, 0, 100); v.morale = clamp(v.morale + 2, 0, 100); log('开了一罐罐头，勉强压下饥饿。'); }
    if (item === 'veg')    { v.hunger = clamp(v.hunger + 15, 0, 100); v.thirst = clamp(v.thirst + 4, 0, 100); log('嚼着自己种的菜，嘴里终于有了清新的味道。', 'good'); }
    if (item === 'soup')   { v.hunger = clamp(v.hunger + 42, 0, 100); v.thirst = clamp(v.thirst + 22, 0, 100); v.health = clamp(v.health + 8, 0, 100); v.morale = clamp(v.morale + 12, 0, 100); log('喝了一碗热汤，浑身都缓过来了。', 'good'); }
    if (item === 'water')  { v.thirst = clamp(v.thirst + 34, 0, 100); log('喝了水。'); }
    if (item === 'meds')   { v.health = clamp(v.health + 38, 0, 100); v.morale = clamp(v.morale + 5, 0, 100); log('服下药物，伤口和发烧都压住了。', 'good'); }
    if (item === 'molotov') {
      S.pressure = clamp(S.pressure - 32, 0, 110);
      S.doorHP = Math.min(doorMaxHP(), S.doorHP + 20);
      v.morale = clamp(v.morale + 8, 0, 100);
      log('一只燃烧瓶砸向窗外，火光把尸群逼退了几步。', 'good');
    }
    renderAll();
  }

  function rest() {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    busyAction('闭眼歇一会儿', 120, () => {
      S.vitals.energy = clamp(S.vitals.energy + 45, 0, 100);
      log('靠在椅子上眯了两小时，体力回来了些。');
    });
  }

  function repair() {
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    if (S.doorHP >= doorMaxHP() - 1) { toast('门窗还好好的，不用修。'); return; }
    const cost = { wood: 2, metal: 1 };
    if (!canAfford(cost)) { toast('修理需要 木材×2、金属×1'); return; }
    pay(cost);
    busyAction('抢修门窗', 30, () => {
      S.doorHP = doorMaxHP();
      log('把松动的木板重新钉死，门窗耐久恢复。', 'good');
    });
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

  function launchDrone(destId) {
    if (!S.build.drone) { toast('先造一架无人机。'); return; }
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const cost = S.build.drone >= 2 ? 1 : 2;
    if (S.inv.battery < cost) { toast(`无人机出勤需要电池 ×${cost}`); return; }
    const dest = DESTS.find(d => d.id === destId);
    S.inv.battery -= cost;
    const trip = S.build.drone >= 2 ? 40 : 60;
    busyAction(`无人机飞往${dest.name}`, trip, () => {
      const offers = dest.offers.slice().sort(() => Math.random() - 0.5).slice(0, S.build.drone >= 2 ? 3 : 2);
      S.drone.dest = destId;
      S.drone.offers = offers;
      const gotIntel = S.build.drone >= 2 ? 1 : (Math.random() < 0.55 ? 1 : 0);
      if (gotIntel) {
        S.inv.intel += 1;
        S.totalIntel += 1;
      }
      log(`无人机从${dest.name}返航，带回 ${offers.length} 条交易报价${gotIntel ? '与 1 份情报' : ''}。`, 'good');
    });
  }

  function doTrade(idx) {
    const o = S.drone.offers[idx];
    if (!o) return;
    if (S.busy) { toast('手头还有事没做完：' + S.busy.label); return; }
    const cap = capacity() - usedCap();
    const outCount = Object.values(o.give).reduce((a, b) => a + b, 0);
    if (cap < outCount) { toast('仓库放不下换回来的东西，先扩货架。'); return; }
    if (!canAfford(o.want)) { toast('换出去的东西不够。'); return; }
    pay(o.want);
    const summary = Object.entries(o.give).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
    const dest = DESTS.find(d => d.id === S.drone.dest);
    busyAction('与' + dest.name + '交接物资', 10, () => {
      for (const [k, v] of Object.entries(o.give)) S.inv[k] += v;
      S.drone.offers.splice(idx, 1);
      log(`和${dest.name}换回 ${summary}。`, 'good');
    });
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
    html += vitalHTML('士气', v.morale, 100, lampOn() ? '#f2a94b' : '#8892a0');
    html += statHTML('现金', '¥' + Math.floor(S.cash), '采购本钱');
    html += statHTML('仓库', `${usedCap()}/${capacity()}`, `货架 Lv.${S.build.shelves}`, usedCap() >= capacity() ? '#e05a52' : '#f2a94b');
    html += vitalHTML('门窗耐久', S.doorHP, doorMaxHP(), S.doorHP < doorMaxHP() * 0.4 ? '#e05a52' : '#c49766', `${Math.round(S.doorHP)}/${doorMaxHP()}`);
    html += statHTML('防御 / 尸压', `${boardsDefense() + trapsDefense()} / ${Math.round(S.pressure)}`,
      S.pressure > boardsDefense() + trapsDefense() ? '尸群正在压制门窗' : '防线尚稳',
      S.pressure > boardsDefense() + trapsDefense() ? '#e05a52' : '#74c17a');
    $('vitals').innerHTML = html;
  }

  function renderClock() {
    const el = $('clock-block');
    if (S.phase === 'prep') {
      const rem = Math.max(0, PREP_MINUTES - S.time);
      const h = Math.floor(rem / 60);
      const m = Math.floor(rem % 60);
      const s = Math.floor((rem % 1) * 60);
      $('clock-label').textContent = '距城市沦陷';
      $('clock-value').textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
      $('clock-sub').textContent = rem <= 60 ? '最后的一小时 · 街上已经不对劲了' : '准备阶段 · 抓紧时间';
      el.className = 'clock-block' + (rem <= 60 ? ' danger' : '');
      $('scene-badge').textContent = '准备阶段 · ' + timeLabel(S.time);
    } else {
      const after = Math.max(0, S.time - PREP_MINUTES);
      const d = Math.floor(after / 1440) + 1;
      const h = Math.floor((after % 1440) / 60);
      const m = Math.floor(after % 60);
      $('clock-label').textContent = '灾变后已存活';
      $('clock-value').textContent = `第 ${d} 天 ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
      $('clock-sub').textContent = S.phase === 'victory' ? '已等到黎明' : `距离黎明还有 ${Math.max(0, SURVIVE_GOAL_DAYS - d + 1)} 天`;
      el.className = 'clock-block ' + (S.phase === 'victory' ? 'safe' : 'danger');
      $('scene-badge').textContent = '灾变降临 · ' + timeLabel(S.time);
    }
    document.querySelectorAll('#speed-group button').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.speed) === S.speed);
    });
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
      { id: 'rest',     label: '休息',   cost: '120分钟', cond: true, fn: rest }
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
    $('scene-tip').textContent = S.busy
      ? `正在：${S.busy.label} · ${Math.round((1 - S.busy.remain / S.busy.total) * 100)}%`
      : '点击屋内设施可进行操作';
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
    $('scene-caption').textContent = cap;
  }

  function renderLogbar() {
    const last = S.logs[S.logs.length - 1];
    $('logbar-list').innerHTML = last
      ? `<span style="font-family:var(--mono);color:var(--dim)">[${last.t}]</span> <b>${escapeHTML(last.text)}</b>`
      : '……' ;
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  }

  function renderPanel() {
    const body = $('panel-body');
    const scroll = body.scrollTop;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === S.tab));
    let html = '';
    if (S.tab === 'shop') html = panelShop();
    else if (S.tab === 'build') html = panelBuild();
    else if (S.tab === 'craft') html = panelCraft();
    else if (S.tab === 'drone') html = panelDrone();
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
      return `<div class="panel-head"><h2>采购</h2><span>已封锁</span></div>
        <div class="hint">城市沦陷后无法再外出。物资只能靠屋内生产、合成，或派无人机与远方幸存者交换。</div>
        <div class="card"><div class="card-title">前世提醒</div><div class="card-desc">该囤的没囤够，现在就只能自己造。点「建造」「合成」「无人机」继续活下去。</div></div>`;
    }
    let h = `<div class="panel-head"><h2>外出采购</h2><span>剩余 ${Math.ceil(PREP_MINUTES - S.time)} 分钟 · 现金 ¥${Math.floor(S.cash)}</span></div>
      <div class="hint">库存会随倒计时被其他幸存者抢空。采购含往返搬运耗时；仓库容量由「储物货架」决定。</div>`;
    for (const loc of LOCATIONS) {
      h += `<div class="card">
        <div class="card-top"><div class="card-title">${loc.name}<span class="tag">${loc.time}分钟</span></div>
          <button class="act-btn alt" data-sweep="${loc.id}" ${S.busy ? 'disabled' : ''}>扫货</button></div>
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
    if (!S.build.workbench) {
      return `<div class="panel-head"><h2>合成</h2><span>未解锁</span></div>
        <div class="hint">缺东西就自己造 —— 但得先有一张工作台。去「建造」里找它。</div>`;
    }
    let h = `<div class="panel-head"><h2>工作台 · 合成</h2><span>手边材料变装备</span></div>
      <div class="hint">合成同样耗时。热汤、草药与净水需要先把炉灶搭起来。</div>`;
    for (const r of RECIPES) {
      const reqOK = reqMet(r.req);
      const out = Object.entries(r.out).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
      h += `<div class="card">
        <div class="card-top"><div class="card-title">${r.name}<span class="tag">${r.time}分钟</span></div><span class="tag good">${out}</span></div>
        <div class="card-desc">${r.desc}${!reqOK ? ` <span style="color:var(--red)">（${reqText(r.req)}）</span>` : ''}</div>
        <div class="card-foot"><div class="costs">${costText(r.cost)}</div>
          <button class="act-btn" data-craft="${r.id}" ${(reqOK && canAfford(r.cost) && !S.busy) ? '' : 'disabled'}>合成</button></div>
      </div>`;
    }
    return h;
  }

  function panelDrone() {
    if (!S.build.drone) {
      return `<div class="panel-head"><h2>无人机</h2><span>未解锁</span></div>
        <div class="hint">造出侦察无人机后，就能飞出围墙，用富余物资跟远方幸存者换东西，并带回情报。</div>`;
    }
    let h = `<div class="panel-head"><h2>无人机 · 幸存者联络</h2><span>电池 ${S.inv.battery} · 情报 ${S.inv.intel}</span></div>
      <div class="hint">出勤消耗电池 ${S.build.drone >= 2 ? 1 : 2} 枚与 ${S.build.drone >= 2 ? 40 : 60} 分钟。情报会点亮「前世笔记」里的预言。</div>`;
    for (const d of DESTS) {
      h += `<div class="card">
        <div class="card-top"><div class="card-title">${d.name}<span class="tag info">${d.tag}</span></div>
          <button class="act-btn alt" data-launch="${d.id}" ${!S.busy && S.inv.battery >= (S.build.drone >= 2 ? 1 : 2) ? '' : 'disabled'}>派无人机</button></div>
        <div class="card-desc">${d.desc}</div>
        ${S.drone.dest === d.id ? renderOffers(d) : ''}
      </div>`;
    }
    return h;
  }

  function renderOffers(dest) {
    if (!S.drone.offers.length) return `<div class="card-desc" style="color:var(--dim)">暂无报价，再派一次无人机吧。</div>`;
    return S.drone.offers.map((o, i) => {
      const give = Object.entries(o.give).map(([k, v]) => `${ITEMS[k].name}×${v}`).join('、');
      const can = canAfford(o.want) && !S.busy &&
        capacity() - usedCap() >= Object.values(o.give).reduce((a, b) => a + b, 0);
      return `<div class="stock-row">
        <span class="name">换回 <b style="color:var(--green)">${give}</b><br><span class="meta">付出：${costText(o.want)}</span></span>
        <button class="mini-btn" data-trade="${i}" ${can ? '' : 'disabled'}>交换</button>
      </div>`;
    }).join('');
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
    body.querySelectorAll('[data-buy]').forEach(el => el.onclick = () => {
      const [loc, item, qty] = el.dataset.buy.split('|');
      buy(loc, item, Number(qty));
    });
    body.querySelectorAll('[data-sweep]').forEach(el => el.onclick = () => sweep(el.dataset.sweep));
    body.querySelectorAll('[data-build]').forEach(el => el.onclick = () => build(el.dataset.build));
    body.querySelectorAll('[data-craft]').forEach(el => el.onclick = () => craft(el.dataset.craft));
    body.querySelectorAll('[data-launch]').forEach(el => el.onclick = () => launchDrone(el.dataset.launch));
    body.querySelectorAll('[data-trade]').forEach(el => el.onclick = () => doTrade(Number(el.dataset.trade)));
  }

  function renderAll() {
    renderClock();
    renderVitals();
    renderQuickbar();
    renderPanel();
    renderCaption();
    renderLogbar();
  }

  /* -------------------- 模态框 -------------------- */
  function showModal(html) {
    $('modal-card').innerHTML = html;
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); }

  function showNotes() {
    const notes = PROPHECIES.map(p => {
      const open = isNoteOpen(p);
      return `<div class="note-item ${open ? '' : 'locked'}"><span class="when">${p.when}</span>${open ? p.text : '尚未回想起这段记忆……（靠情报或一次死亡解锁）'}</div>`;
    }).join('');
    showModal(`
      <h2>前世笔记</h2>
      <p class="quote">「我已经死过一次。」<br>这些是上一世用命换来的时间点。已点亮 ${countOpenNotes()} / ${PROPHECIES.length} 条 · 死亡 ${S.deaths} 次 · 累积情报 ${S.totalIntel}</p>
      ${notes}
      <div class="modal-actions"><button id="btn-close-notes">合上笔记</button></div>
    `);
    $('btn-close-notes').onclick = closeModal;
  }

  function showIntro() {
    S.speed = 0;
    showModal(`
      <h2>最后十小时</h2>
      <p class="quote">十小时后，这座城市将被丧尸吞没。<br>只有我知道 —— 因为我已经死过一次。</p>
      <p>抓紧时间：<b>罐头、种子、药物、设备、燃料</b>，疯狂采购，全部搬回家。<br>钉死门窗，摆好货架，装上发电机，把小屋改造成末世堡垒。</p>
      <p>灾难降临后，窗外是游荡的尸群，屋里有我种的菜、炖的汤和一盏亮着的灯。<br>缺东西就自己造，用无人机和远方的幸存者交换物资和情报。</p>
      <h3>怎么玩</h3>
      <p>右侧标签页负责「采购 / 建造 / 合成 / 无人机 / 仓库 / 日志」；下方快捷栏吃喝、用药、开发电机、抢修、休息。<br>时间会自动流逝，可随时暂停或加速。进度自动保存在本机浏览器。</p>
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
      S.busy = null; // 不恢复未完成的动作
      if (S.phase === 'dead' || S.phase === 'victory') S.phase = 'disaster';
      return true;
    } catch (e) { return false; }
  }

  /* -------------------- Canvas 场景渲染 -------------------- */
  function renderScene(now) {
    const W = 900, H = 460;
    // 时间对应的天色：准备期 08:00 -> 18:00，灾变后 18:00 起昼夜循环
    let hour;
    if (S.phase === 'prep') hour = 8 + S.time / 60;
    else hour = (18 + (S.time - PREP_MINUTES) / 60) % 24;
    const daylight = clamp(Math.sin((hour - 6) / 12 * Math.PI), 0, 1); // 0 夜, 1 正午

    // 天空
    const sky = ctx.createLinearGradient(0, 0, 0, 330);
    const topNight = [10, 14, 24], topDay = [70, 86, 104];
    const botNight = [26, 30, 44], botDay = [126, 130, 132];
    const mix = (a, b, t) => `rgb(${Math.round(a[0]+(b[0]-a[0])*t)},${Math.round(a[1]+(b[1]-a[1])*t)},${Math.round(a[2]+(b[2]-a[2])*t)})`;
    sky.addColorStop(0, mix(topNight, topDay, daylight));
    sky.addColorStop(1, mix(botNight, botDay, daylight));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 远景建筑剪影
    const skyline = [
      [0, 165, 72], [66, 120, 60], [122, 190, 48], [166, 140, 44],
      [700, 150, 50], [744, 110, 62], [800, 175, 55], [850, 130, 50]
    ];
    for (const [x, top, w] of skyline) {
      ctx.fillStyle = `rgba(${Math.round(16+daylight*26)},${Math.round(19+daylight*28)},${Math.round(26+daylight*28)},0.95)`;
      ctx.fillRect(x, top, w, 420 - top);
      for (let wy = top + 14; wy < 300; wy += 22) {
        for (let wx = x + 10; wx < x + w - 10; wx += 18) {
          if (((wx * 7 + wy * 13) % 11) < 2 && daylight < 0.5) {
            ctx.fillStyle = 'rgba(242,169,75,0.22)';
            ctx.fillRect(wx, wy, 6, 9);
          }
        }
      }
    }

    // 街道
    ctx.fillStyle = mix([18, 21, 28], [60, 62, 64], daylight);
    ctx.fillRect(0, 315, W, 145);
    ctx.strokeStyle = 'rgba(200,200,190,0.06)';
    ctx.setLineDash([18, 22]);
    ctx.beginPath(); ctx.moveTo(0, 385); ctx.lineTo(W, 385); ctx.stroke();
    ctx.setLineDash([]);

    // 雾 / 灰烬
    ctx.fillStyle = `rgba(180,190,205,${0.03 + (1 - daylight) * 0.035})`;
    for (let i = 0; i < 5; i++) {
      const fx = ((now * 0.008 + i * 210) % (W + 200)) - 100;
      ctx.beginPath();
      ctx.ellipse(fx, 290 + i * 24, 130, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 尸群（准备期最后 1 小时出现零星黑影，灾变后成群）
    const showZeds = S.phase === 'disaster' || S.phase === 'victory' || S.time > PREP_MINUTES - 60;
    const zedCount = S.phase === 'prep'
      ? Math.min(3, Math.floor((S.time - (PREP_MINUTES - 60)) / 20) + 1)
      : clamp(Math.round(4 + S.pressure / 8), 4, zeds.length);
    if (showZeds) {
      for (let i = 0; i < zedCount; i++) {
        const z = zeds[i];
        const drift = Math.sin(now * 0.0005 * z.speed + z.phase) * 18;
        const zx = z.side < 0 ? clamp(z.x + drift, 18, 168) : clamp(z.x + drift, 750, 882);
        const sway = Math.sin(now * 0.003 * z.speed + z.phase) * 3;
        // 影子
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(zx, z.y + 26, 11, 3, 0, 0, Math.PI * 2); ctx.fill();
        // 身体
        ctx.fillStyle = `rgba(${Math.round(24+daylight*18)},${Math.round(28+daylight*18)},${Math.round(30+daylight*16)},0.95)`;
        ctx.fillRect(zx - 6 + sway * 0.3, z.y - 4, 12, 24);
        // 头
        ctx.beginPath(); ctx.arc(zx + sway * 0.5, z.y - 10, 6 * z.size, 0, Math.PI * 2); ctx.fill();
        // 伸出的手臂
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(zx + (z.side < 0 ? 5 : -5), z.y + 2);
        ctx.lineTo(zx + (z.side < 0 ? 17 : -17), z.y - 2 + sway);
        ctx.stroke();
        // 靠近窗口时拍打
        const nearWindow = (z.side < 0 && zx > 145) || (z.side > 0 && zx < 780);
        if (nearWindow && S.phase === 'disaster' && Math.sin(now * 0.008 + z.phase) > 0.85) {
          ctx.fillStyle = 'rgba(224,90,82,0.55)';
          ctx.fillRect(zx + (z.side < 0 ? 14 : -20), z.y - 4, 5, 5);
        }
      }
    }

    // ===== 小屋剖面 =====
    const RX = 175, RY = 155, RW = 550, RH = 275;
    // 屋面阴影
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(RX - 6, RY + 6, RW + 12, RH);
    // 屋顶
    ctx.fillStyle = '#332c2a';
    ctx.beginPath();
    ctx.moveTo(RX - 18, RY + 4); ctx.lineTo(RX + RW / 2, RY - 34); ctx.lineTo(RX + RW + 18, RY + 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5a4b45'; ctx.lineWidth = 3; ctx.stroke();

    // 屋内背景
    ctx.fillStyle = '#1b1d20';
    ctx.fillRect(RX, RY, RW, RH);
    // 木地板
    ctx.fillStyle = '#2a211b';
    ctx.fillRect(RX, 410, RW, 20);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1;
    for (let x = RX; x < RX + RW; x += 28) { ctx.beginPath(); ctx.moveTo(x, 410); ctx.lineTo(x, 430); ctx.stroke(); }

    // 灯光晕染
    const lit = lampOn();
    if (lit) {
      const g = ctx.createRadialGradient(465, 225, 18, 465, 290, 320);
      const strength = S.build.lamp >= 2 ? 0.42 : 0.32;
      g.addColorStop(0, `rgba(255,196,106,${strength})`);
      g.addColorStop(0.55, `rgba(240,150,60,${strength * 0.45})`);
      g.addColorStop(1, 'rgba(240,150,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(RX, RY, RW, RH);
      // 透窗暖光
      const wg = ctx.createRadialGradient(240, 265, 10, 240, 265, 130);
      wg.addColorStop(0, 'rgba(242,169,75,0.16)'); wg.addColorStop(1, 'rgba(242,169,75,0)');
      ctx.fillStyle = wg; ctx.fillRect(80, 175, 260, 230);
      const wg2 = ctx.createRadialGradient(690, 265, 10, 690, 265, 130);
      wg2.addColorStop(0, 'rgba(242,169,75,0.16)'); wg2.addColorStop(1, 'rgba(242,169,75,0)');
      ctx.fillStyle = wg2; ctx.fillRect(600, 175, 260, 230);
    }

    // 墙体（挖出左右窗户和门）
    const wallColor = '#403934';
    ctx.fillStyle = wallColor;
    // 上墙
    ctx.fillRect(RX, RY, RW, 60);
    // 下墙（门两侧）
    ctx.fillRect(RX, 215, 22, 195);
    ctx.fillRect(310, 215, 115, 195);
    ctx.fillRect(490, 215, 150, 195);
    ctx.fillRect(745, 215, 22, 195);
    // 窗上/窗下墙
    ctx.fillRect(197, 200, 113, 20);
    ctx.fillRect(197, 310, 113, 105);
    ctx.fillRect(635, 200, 110, 20);
    ctx.fillRect(635, 310, 110, 105);

    // 窗户
    drawWindow(197, 220, 113, 90, 'left', lit);
    drawWindow(635, 220, 110, 90, 'right', lit);
    // 门
    drawDoor(425, 300, 65, 110);

    // 设施
    drawShelves();
    drawGarden();
    drawStove(lit);
    drawWorkbench();
    drawPurifier();
    drawGenerator();
    drawLamp(lit, now);
    drawDronePad();
    drawTraps();

    // 冲击闪光
    if (flashDoor > 0.02) {
      ctx.fillStyle = `rgba(224,90,82,${flashDoor * 0.14})`;
      ctx.fillRect(RX, RY, RW, RH);
      flashDoor *= 0.94;
    }

    // 设施标签（悬停/已建提示）
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const tags = [
      [250, 336, S.build.shelves ? `货架 Lv.${S.build.shelves}` : '货架'],
      [370, 332, S.build.garden ? `菜圃 Lv.${S.build.garden}` : '种植箱'],
      [536, 332, S.build.stove ? '炉灶' : '炉灶'],
      [612, 332, S.build.workbench ? '工作台' : '工作台'],
      [688, 332, S.build.generator ? (S.genOn ? '发电机·运转' : '发电机·停机') : '发电机']
    ];
    for (const [x, y, t] of tags) {
      ctx.fillStyle = 'rgba(10,12,16,0.62)';
      const w = ctx.measureText(t).width + 10;
      ctx.fillRect(x - w / 2, y - 10, w, 14);
      ctx.fillStyle = '#b8b0a0';
      ctx.fillText(t, x, y);
    }
  }

  function drawWindow(x, y, w, h, side, lit) {
    const lv = S.build.boards;
    ctx.fillStyle = lit ? '#3a3a42' : '#141a26';
    ctx.fillRect(x, y, w, h);
    if (lv === 0) {
      ctx.strokeStyle = '#6b5d50'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
      // 裂纹
      if (S.phase === 'disaster') {
        ctx.strokeStyle = 'rgba(220,230,240,0.32)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 20, y + 10); ctx.lineTo(x + 45, y + 40); ctx.lineTo(x + 30, y + 75);
        ctx.stroke();
      }
    } else if (lv === 1) {
      ctx.fillStyle = '#8b6a45';
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.translate(x + 18 + i * 24, y + h / 2);
        ctx.rotate((i % 2 ? 0.24 : -0.18));
        ctx.fillRect(-4, -h / 2 - 6, 9, h + 12);
        ctx.restore();
      }
      ctx.strokeStyle = '#6b5d50'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    } else if (lv === 2) {
      ctx.fillStyle = '#5c6670';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#8a96a2'; ctx.lineWidth = 1;
      for (let yy = y + 12; yy < y + h; yy += 18) {
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
      }
      for (let xx = x + 20; xx < x + w; xx += 26) {
        ctx.beginPath(); ctx.arc(xx, y + 12, 2, 0, 7); ctx.fillStyle = '#b8c4d0'; ctx.fill();
        ctx.beginPath(); ctx.arc(xx, y + h - 12, 2, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = '#3b444d'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    } else {
      ctx.fillStyle = '#6e6c68';
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = '#575551';
      ctx.fillRect(x + 14, y + 18, w - 28, h - 36);
      ctx.strokeStyle = '#8b8984'; ctx.lineWidth = 2;
      ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    }
  }

  function drawDoor(x, y, w, h) {
    const lv = S.build.boards;
    ctx.fillStyle = lv >= 3 ? '#6c6964' : '#553d2c';
    ctx.fillRect(x, y, w, h);
    if (lv === 0) {
      ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 2; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
      ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.arc(x + w - 14, y + h / 2, 3, 0, 7); ctx.fill();
    } else if (lv === 1) {
      ctx.fillStyle = '#9a7448';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 4, y + 20 + i * 28, w - 8, 9);
    } else if (lv === 2) {
      ctx.fillStyle = '#5c6670'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.strokeStyle = '#98a4b0'; ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + 2, y + 14 + i * 20); ctx.lineTo(x + w - 2, y + 14 + i * 20); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#77746f'; ctx.fillRect(x - 3, y - 3, w + 6, h + 3);
      ctx.strokeStyle = '#a3a09a'; ctx.lineWidth = 2; ctx.strokeRect(x - 3, y - 3, w + 6, h + 3);
    }
    // 耐久条
    const hp = clamp(S.doorHP / doorMaxHP(), 0, 1);
    ctx.fillStyle = '#171a1f'; ctx.fillRect(x - 6, y - 12, w + 12, 5);
    ctx.fillStyle = hp < 0.4 ? '#e05a52' : '#74c17a';
    ctx.fillRect(x - 6, y - 12, (w + 12) * hp, 5);
  }

  function drawShelves() {
    const lv = S.build.shelves;
    const x = 197, y = 350;
    ctx.fillStyle = lv ? '#6d533a' : '#2b2724';
    ctx.fillRect(x + 8, y, 100, 4);
    ctx.fillRect(x + 8, y + 30, 100, 4);
    ctx.fillRect(x + 8, y + 56, 100, 4);
    if (!lv) {
      ctx.strokeStyle = '#3a3430'; ctx.lineWidth = 2; ctx.strokeRect(x + 8, y, 100, 60);
      return;
    }
    ctx.fillStyle = '#594331';
    ctx.fillRect(x + 8, y, 5, 60); ctx.fillRect(x + 103, y, 5, 60);
    // 码放的货物
    const goods = Math.min(1, usedCap() / Math.max(1, capacity()));
    const count = Math.round(goods * (lv * 4 + 2));
    const cols = ['#c49652', '#6ea8d8', '#74c17a', '#d78ce0', '#e07a52'];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 5), col = i % 5;
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(x + 16 + col * 18, y - 12 + row * 26, 13, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 16 + col * 18, y - 4 + row * 26, 13, 2);
    }
  }

  function drawGarden() {
    const lv = S.build.garden;
    const x = 320, y = 362;
    ctx.fillStyle = lv ? '#6b4b32' : '#2a2724';
    ctx.fillRect(x, y, 100, 42);
    ctx.strokeStyle = lv ? '#8b6645' : '#3a3530'; ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 100, 42);
    if (!lv) return;
    ctx.fillStyle = '#3b2b1e'; ctx.fillRect(x + 5, y + 4, 90, 10);
    const plants = [0, 2, 3, 4][lv];
    const prog = clamp(S.produce.garden / ([0,180,150,120][lv]), 0, 1);
    for (let i = 0; i < plants; i++) {
      const px = x + 16 + i * (72 / Math.max(1, plants - 1));
      const h = 8 + prog * 18;
      ctx.strokeStyle = '#6fae62'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, y + 6); ctx.lineTo(px, y + 6 - h); ctx.stroke();
      ctx.fillStyle = '#74c17a';
      ctx.beginPath(); ctx.ellipse(px - 4, y + 4 - h, 5, 3, -0.4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + 4, y + 2 - h, 5, 3, 0.4, 0, 7); ctx.fill();
    }
  }

  function drawStove(lit) {
    const on = S.build.stove > 0;
    const x = 500, y = 364;
    ctx.fillStyle = on ? '#464b50' : '#22252a';
    ctx.fillRect(x, y, 70, 40);
    ctx.strokeStyle = on ? '#6b7278' : '#333840'; ctx.lineWidth = 2; ctx.strokeRect(x, y, 70, 40);
    if (!on) return;
    // 炉火与锅
    ctx.fillStyle = '#e07a52';
    ctx.fillRect(x + 24, y + 28, 22, 6);
    ctx.fillStyle = '#2b2e32';
    ctx.fillRect(x + 18, y - 6, 34, 12);
    ctx.fillStyle = lit ? '#f0a860' : '#6a5a50';
    ctx.fillRect(x + 20, y - 6, 30, 4);
    // 热气
    ctx.strokeStyle = 'rgba(230,225,210,0.35)'; ctx.lineWidth = 2;
    const t = performance.now() * 0.002;
    for (let i = 0; i < 3; i++) {
      const sx = x + 27 + i * 10;
      ctx.beginPath();
      ctx.moveTo(sx, y - 10);
      ctx.quadraticCurveTo(sx + Math.sin(t + i) * 6, y - 26, sx + Math.cos(t + i) * 4, y - 40);
      ctx.stroke();
    }
  }

  function drawWorkbench() {
    const on = S.build.workbench > 0;
    const x = 582, y = 368;
    ctx.fillStyle = on ? '#6b5138' : '#272421';
    ctx.fillRect(x, y, 62, 6);
    ctx.fillRect(x + 5, y + 6, 6, 30); ctx.fillRect(x + 51, y + 6, 6, 30);
    if (!on) return;
    ctx.fillStyle = '#9aa8b8'; ctx.fillRect(x + 14, y - 5, 16, 5);
    ctx.fillStyle = '#d9d46a'; ctx.fillRect(x + 38, y - 4, 8, 4);
  }

  function drawPurifier() {
    const on = S.build.purifier > 0;
    const x = 420, y = 366;
    ctx.fillStyle = on ? '#5a6a72' : '#25292e';
    ctx.fillRect(x, y, 56, 38);
    if (!on) return;
    ctx.fillStyle = '#6ea8d8'; ctx.fillRect(x + 10, y + 6, 36, 8);
    ctx.fillStyle = '#9aa8b8'; ctx.fillRect(x + 42, y + 20, 8, 4);
    const drop = (performance.now() * 0.03) % 14;
    ctx.fillStyle = '#6ea8d8';
    ctx.beginPath(); ctx.arc(x + 46, y + 26 + drop, 2, 0, 7); ctx.fill();
  }

  function drawGenerator() {
    const on = S.build.generator > 0;
    const x = 652, y = 362;
    ctx.fillStyle = on ? '#4d5350' : '#24272a';
    ctx.fillRect(x, y, 72, 42);
    ctx.strokeStyle = on ? '#767d78' : '#333840'; ctx.lineWidth = 2; ctx.strokeRect(x, y, 72, 42);
    if (!on) return;
    ctx.fillStyle = '#e07a52';
    ctx.fillRect(x + 54, y + 12, 8, 8);
    if (S.genOn) {
      const shake = Math.sin(performance.now() * 0.04) * 1.5;
      ctx.strokeStyle = 'rgba(180,190,180,0.3)'; ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath(); ctx.arc(x + 36 + shake, y + 22, 12 + i * 7, 0, 7); ctx.stroke();
      }
    }
  }

  function drawLamp(lit, now) {
    const x = 465, y = 212;
    ctx.strokeStyle = '#6b625a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 155); ctx.lineTo(x, y); ctx.stroke();
    if (!S.build.lamp) {
      ctx.fillStyle = '#3a3836';
      ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.lineTo(x + 6, y + 8); ctx.lineTo(x - 6, y + 8); ctx.fill();
      return;
    }
    ctx.fillStyle = '#5a4b3d';
    ctx.beginPath(); ctx.moveTo(x - 14, y); ctx.lineTo(x + 14, y); ctx.lineTo(x + 9, y + 10); ctx.lineTo(x - 9, y + 10); ctx.fill();
    if (lit) {
      const flicker = 1 + Math.sin(now * 0.006) * 0.03;
      ctx.fillStyle = '#ffe0a0';
      ctx.beginPath(); ctx.ellipse(x, y + 11, 7 * flicker, 3, 0, 0, 7); ctx.fill();
      const g = ctx.createRadialGradient(x, y + 12, 2, x, y + 12, 48);
      g.addColorStop(0, 'rgba(255,214,140,0.45)'); g.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + 12, 48, 0, 7); ctx.fill();
    }
  }

  function drawDronePad() {
    const on = S.build.drone > 0;
    const x = 692, y = 138;
    ctx.strokeStyle = on ? '#6ea8d8' : '#383c42'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y + 16, 26, 7, 0, 0, 7); ctx.stroke();
    if (!on) return;
    ctx.fillStyle = '#8d99a5';
    ctx.fillRect(x - 10, y, 20, 6);
    ctx.strokeStyle = '#8d99a5'; ctx.lineWidth = 1.5;
    for (const d of [-14, 14]) {
      ctx.beginPath(); ctx.moveTo(x + d, y + 2); ctx.lineTo(x + d * 1.3, y - 6); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x + d * 1.3, y - 7, 7, 2, 0, 0, 7); ctx.stroke();
    }
  }

  function drawTraps() {
    if (!S.build.traps) return;
    for (const tx of [140, 780]) {
      ctx.strokeStyle = 'rgba(224,122,82,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(tx, 388); ctx.lineTo(tx + (tx < 400 ? 30 : -30), 405); ctx.stroke();
      ctx.fillStyle = '#e07a52';
      ctx.beginPath(); ctx.arc(tx, 388, 3, 0, 7); ctx.fill();
    }
  }

  /* -------------------- 点击交互 -------------------- */
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * canvas.width;
    const y = (e.clientY - rect.top) / rect.height * canvas.height;
    for (const b of BUILDINGS) {
      const [bx, by, bw, bh] = b.pos;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) {
        if (b.id === 'generator') { toggleGen(); return; }
        if (b.id === 'stove' || b.id === 'workbench') {
          S.tab = 'craft'; toast(b.name + '：打开合成台'); renderPanel(); return;
        }
        if (b.id === 'drone') { S.tab = 'drone'; toast('无人机：查看幸存者联络'); renderPanel(); return; }
        S.tab = 'build';
        toast(`${b.name} Lv.${S.build[b.id]}：${b.levels[Math.min(S.build[b.id], b.max - 1)].label}`);
        renderPanel();
        return;
      }
    }
  });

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
    // 开场、死亡、胜利弹窗不允许点遮罩关闭
    if ($('btn-start') || $('btn-respawn') || $('btn-continue')) return;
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
        renderCaption();
        renderPanel();
      }
      saveAcc += realDt;
      if (saveAcc >= 20) { saveAcc = 0; save(); }
    }
    requestAnimationFrame(loop);
  }

  /* -------------------- 启动 -------------------- */
  if (load()) {
    renderAll();
  } else {
    newGame();
    showIntro();
  }
  requestAnimationFrame(loop);
})();

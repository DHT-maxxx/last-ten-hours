/* ============================================================
   最后十小时 · 静态数据配置
   ============================================================ */

const PREP_MINUTES = 600;          // 10 小时准备期
const START_CASH = 3600;
const BASE_CAP = 100;
const SURVIVE_GOAL_DAYS = 7;       // 灾变后存活 7 天达成「黎明」

const ITEMS = {
  cash:    { name: '现金',   short: '¥',  color: '#f2a94b', kind: 'money' },
  food:    { name: '罐头',   short: '罐', color: '#e0b060', kind: 'supply' },
  water:   { name: '饮用水', short: '水', color: '#6ea8d8', kind: 'supply' },
  seeds:   { name: '种子',   short: '种', color: '#8fc879', kind: 'material' },
  veg:     { name: '鲜菜',   short: '菜', color: '#74c17a', kind: 'supply' },
  soup:    { name: '热汤',   short: '汤', color: '#f09a60', kind: 'supply' },
  meds:    { name: '药物',   short: '药', color: '#d78ce0', kind: 'supply' },
  wood:    { name: '木材',   short: '木', color: '#c49766', kind: 'material' },
  metal:   { name: '金属',   short: '铁', color: '#9aa8b8', kind: 'material' },
  fuel:    { name: '燃料',   short: '油', color: '#e07a52', kind: 'material' },
  parts:   { name: '零件',   short: '件', color: '#b8c4d0', kind: 'material' },
  battery: { name: '电池',   short: '电', color: '#d9d46a', kind: 'material' },
  molotov: { name: '燃烧瓶', short: '焰', color: '#ef6c4d', kind: 'tool' }
};

const MATERIAL_KEYS = ['food','water','seeds','veg','soup','meds','wood','metal','fuel','parts','battery','molotov'];

/* 采购地点：stock 随时间流逝会被其他幸存者抢购（decay 为每 60 分钟减少量） */
const LOCATIONS = [
  {
    id: 'market', name: '连锁超市', icon: '超', time: 35,
    desc: '罐头与饮用水的主来源。人最多，去得越晚货架越空。',
    stock: { food: 36, water: 30, seeds: 4 },
    price: { food: 18, water: 10, seeds: 14 },
    decay: { food: 4, water: 3, seeds: 0.4 },
    buyPlan: { food: 24, water: 20, seeds: 3 }
  },
  {
    id: 'hardware', name: '五金建材店', icon: '五', time: 40,
    desc: '木材、金属与紧固件。封窗、搭货架全靠这里。',
    stock: { wood: 60, metal: 42, parts: 10 },
    price: { wood: 5, metal: 9, parts: 26 },
    decay: { wood: 3, metal: 2, parts: 0.6 },
    buyPlan: { wood: 30, metal: 30, parts: 10 }
  },
  {
    id: 'pharmacy', name: '街角药店', icon: '药', time: 30,
    desc: '药物与净水片。灾变后受伤、感染只能靠它。',
    stock: { meds: 20, water: 12, battery: 4 },
    price: { meds: 35, water: 12, battery: 32 },
    decay: { meds: 1.4, water: 1, battery: 0.4 },
    buyPlan: { meds: 12, battery: 4, water: 6 }
  },
  {
    id: 'gas', name: '城西加油站', icon: '油', time: 45,
    desc: '燃料与电池。前世记忆：这里的油撑不过第三小时。',
    stock: { fuel: 22, battery: 10, metal: 8 },
    price: { fuel: 22, battery: 30, metal: 10 },
    decay: { fuel: 3.2, battery: 1, metal: 0.6 },
    buyPlan: { fuel: 20, battery: 8, metal: 6 }
  },
  {
    id: 'garden', name: '农资市场', icon: '农', time: 40,
    desc: '菜种、木料与工具。想活过第一周，得学会自己种菜。',
    stock: { seeds: 24, wood: 18, water: 10 },
    price: { seeds: 14, wood: 6, water: 10 },
    decay: { seeds: 1.2, wood: 1, water: 0.8 },
    buyPlan: { seeds: 16, wood: 16, water: 6 }
  },
  {
    id: 'electronics', name: '电子城', icon: '电', time: 50,
    desc: '发电机零件、电池与工具模块。关门最早的一处。',
    stock: { parts: 30, battery: 14, metal: 12, fuel: 4 },
    price: { parts: 22, battery: 30, metal: 10, fuel: 24 },
    decay: { parts: 1.6, battery: 1, metal: 0.8, fuel: 0.4 },
    buyPlan: { parts: 24, battery: 10, metal: 10, fuel: 4 }
  }
];

/* 小屋改造项：levels 逐级升级，pos 为 Canvas 点击热区 */
const BUILDINGS = [
  {
    id: 'boards', name: '门窗加固', max: 3, pos: [188, 205, 130, 125],
    desc: '钉死中间那道剖面门，右侧室外废墟始终留在画里：半封钉横木板留大缝、全封加交叉木撑与锈铁门闩、加固钉锈铁门板留一枚窥孔。无论封到哪一级，都能看见室外随时间越来越浓的火海、血月与尸群；加固后按住门上猫眼可放大窥视。等级越高，尸群越难撞开。',
    levels: [
      { cost: { wood: 6, metal: 2 }, time: 30, label: '半封 · 木板护门', effect: '上下钉横木板留大缝，防御 +18，耐久上限 140' },
      { cost: { wood: 4, metal: 10, parts: 2 }, time: 45, label: '全封 · 交叉撑加固', effect: '交叉粗木撑+锈铁门闩把门钉死，防御 +27（累计 45），耐久上限 180' },
      { cost: { wood: 6, metal: 14, parts: 3 }, time: 70, label: '加固 · 锈铁门窥孔', effect: '锈铁门板+门上猫眼，防御 +30（累计 75），耐久上限 220' }
    ]
  },
  {
    id: 'shelves', name: '储物货架', max: 3, pos: [195, 320, 120, 92],
    desc: '把采购来的东西分门别类码好，提高仓库容量。',
    levels: [
      { cost: { wood: 8, metal: 2 }, time: 25, label: '简易货架', effect: '仓库容量 100 → 160' },
      { cost: { wood: 10, metal: 6, parts: 1 }, time: 35, label: '双层铁架', effect: '仓库容量 → 220' },
      { cost: { wood: 12, metal: 10, parts: 2 }, time: 45, label: '满载仓储', effect: '仓库容量 → 300' }
    ]
  },
  {
    id: 'generator', name: '发电机', max: 2, pos: [650, 340, 78, 74],
    desc: '屋子里所有电器与灯的心脏。运转需要燃料，也会制造噪音。',
    levels: [
      { cost: { parts: 4, metal: 8, fuel: 4 }, time: 50, label: '柴油发电机', effect: '解锁供电；每 4 小时耗燃料 1，噪音 +12' },
      { cost: { parts: 5, metal: 6 }, time: 40, label: '静音消音器', effect: '噪音减半，油耗降至每 6 小时 1' }
    ]
  },
  {
    id: 'lamp', name: '室内灯', max: 2, pos: [430, 190, 70, 50], req: { generator: 1 },
    desc: '一盏亮着的灯。它是这屋里还没变成地狱的唯一证明。',
    levels: [
      { cost: { parts: 1, battery: 1 }, time: 15, label: '暖光吊灯', effect: '点亮屋子，士气持续回升' },
      { cost: { parts: 2, battery: 2 }, time: 20, label: '双灯照明', effect: '士气回升翻倍 · 种植更快且每茬多收 1 棵鲜菜 · 休息多回体力' }
    ]
  },
  {
    id: 'garden', name: '种植箱', max: 3, pos: [318, 338, 105, 78], req: { lamp: 1 },
    desc: '用种子、水和一点灯光，在末世里种出真正的蔬菜。',
    levels: [
      { cost: { wood: 6, seeds: 2, water: 3 }, time: 30, label: '木制种植箱', effect: '每 180 分钟产鲜菜 2（耗水 1）' },
      { cost: { wood: 6, metal: 4, seeds: 4, water: 6 }, time: 40, label: '高架菜圃', effect: '每 150 分钟产鲜菜 3' },
      { cost: { wood: 8, metal: 6, seeds: 5, water: 8 }, time: 50, label: '温室灯架', effect: '每 120 分钟产鲜菜 4' }
    ]
  },
  {
    id: 'stove', name: '炉灶', max: 1, pos: [498, 340, 76, 76],
    desc: '有火，就有热汤。炖一锅汤能顶过最冷最长的夜。',
    levels: [
      { cost: { metal: 8, parts: 2, fuel: 2 }, time: 35, label: '铸铁炉灶', effect: '解锁炖汤、草药制剂、明火净水（动火熬煮）' }
    ]
  },
  {
    id: 'workbench', name: '工作台', max: 1, pos: [580, 342, 66, 74],
    desc: '缺什么就自己造。有了工作台，废料才能变成装备。',
    levels: [
      { cost: { wood: 8, metal: 6, parts: 1 }, time: 30, label: '手工工作台', effect: '解锁拆解零件、手工电池、燃烧瓶、木煤气（打造合成）' }
    ]
  },
  {
    id: 'purifier', name: '净水器', max: 1, pos: [346, 286, 62, 50], req: { generator: 1 },
    desc: '把浑浊的水过滤成能喝的水，减少外出与交易依赖。',
    levels: [
      { cost: { metal: 6, parts: 2 }, time: 35, label: '过滤净水器', effect: '每 150 分钟产饮用水 3（重力过滤，不耗电）' }
    ]
  },
  {
    id: 'traps', name: '警戒陷阱', max: 2, pos: [760, 315, 90, 100],
    desc: '在屋外布下噪音与火油陷阱，削弱逼近的尸群。',
    levels: [
      { cost: { metal: 10, fuel: 3, parts: 1 }, time: 40, label: '绊线油罐', effect: '尸群压力 -10，破门概率降低' },
      { cost: { metal: 14, fuel: 4, parts: 2 }, time: 50, label: '双层警戒线', effect: '尸群压力再 -10' }
    ]
  },
  {
    id: 'pack', name: '随身口袋', max: 3, pos: [396, 248, 48, 58],
    desc: '出门前挂在门边的挎包。缝得越结实、口袋越多，一趟就能多背回些物资 —— 灾变后外出搜刮的背包格数全看它。',
    levels: [
      { cost: { wood: 4, metal: 2 }, time: 20, label: '帆布挎包', effect: '搜刮背包 谨慎 12→18 格 · 深搜 18→26 格' },
      { cost: { metal: 6, parts: 2, wood: 4 }, time: 30, label: '加固行军包', effect: '搜刮背包 谨慎→26 格 · 深搜→36 格' },
      { cost: { metal: 10, parts: 4, wood: 6 }, time: 40, label: '战术搜刮背架', effect: '搜刮背包 谨慎→36 格 · 深搜→48 格' }
    ]
  }
];

/* 随身装备：在工作台一次性打造、永久拥有（无耐久、不占仓库格），出门前在搜刮页勾选携带 */
const GEAR = [
  { id: 'gloves', icon: '🧤', name: '防割手套', cost: { metal: 3, parts: 2 }, time: 20,
    effect: '翻找划伤免疫（不再掉血）',
    desc: '厚帆布内衬铁皮的旧手套。翻箱倒柜时划破手是常事，戴上它就能放心往里摸。' },
  { id: 'torch', icon: '🔦', name: '强光手电', cost: { parts: 3, battery: 2 }, time: 20,
    effect: '深搜多翻 2 处 · 夹层惊喜更多 · 但动静大（尸压 +6）',
    desc: '光束能照到货架最里层，多翻出两处物资、更容易发现夹层；只是光柱太晃眼，容易招来外面的东西。' },
  { id: 'mask', icon: '😷', name: '防毒面具', cost: { metal: 4, parts: 2, meds: 1 }, time: 25,
    effect: '腐雾词条尸压抬升减半 · 搜刮惊动尸群减半',
    desc: '滤罐还能用几回。腐雾天呼吸发沉、翻找的响动也传得远，戴上它能压下一大半。' }
];

/* 合成配方：station 区分「工作台 bench」与「炉灶 stove」两个站点 */
const RECIPES = [
  // 工作台：打造 / 装配 / 拆解类
  { id: 'parts',   name: '拆解再造零件', out: { parts: 3 },  cost: { metal: 1, wood: 4 }, time: 20, station: 'bench', desc: '拆下旧木料、凑点废铁，拼出能用的零件。守门「零件加固」、修发电机、做电池都要靠它，灾变后没法采购时尤其顶用。' },
  { id: 'battery', name: '手工电池',     out: { battery: 1 }, cost: { metal: 1, parts: 1, fuel: 1 }, time: 25, station: 'bench', desc: '给灯和电台续命。' },
  { id: 'molotov', name: '燃烧瓶',       out: { molotov: 1 }, cost: { fuel: 2, metal: 1 }, time: 15, station: 'bench', desc: '尸潮压上来时，往窗外扔一只。' },
  { id: 'fuel',    name: '木煤气',       out: { fuel: 4 },   cost: { wood: 3 }, time: 30, station: 'bench', desc: '在工棚里干馏木料制取燃气，给发电机续命，让灯一直亮着。' },
  // 炉灶：用火 / 加热 / 熬煮类
  { id: 'soup',    name: '炖一锅热汤',   out: { soup: 2 },   cost: { veg: 2, water: 2, fuel: 1 }, time: 25, station: 'stove', req: { stove: 1 }, desc: '蔬菜、清水与一点火，是末世最奢侈的东西。' },
  { id: 'meds',    name: '草药制剂',     out: { meds: 1 },   cost: { veg: 3, water: 1 }, time: 30, station: 'stove', req: { stove: 1 }, desc: '用自己种的菜在灶上慢慢熬出应急药剂。' },
  { id: 'water',   name: '明火净水',     out: { water: 4 },  cost: { fuel: 2, metal: 1 }, time: 20, station: 'stove', req: { stove: 1 }, desc: '架起铁壶煮沸一切可饮用的水。' }
];

/* 前世笔记：开局已知前 4 条，其余随存活天数回想起，或一次死亡后解锁 */
const PROPHECIES = [
  { id: 'p1', when: '第 1 小时', text: '超市的罐头在第四小时就会被抢空一半。先搬食物和水 —— 但记得早点搭「储物货架」扩容，仓库塞满就什么都搬不回来了。', open: true },
  { id: 'p2', when: '第 3 小时', text: '加油站剩下的燃料撑不到下午。油必须在三小时内拉回家，一升都别留。', open: true },
  { id: 'p3', when: '第 1 夜',   text: '第一夜不会有大事。别通宵钉窗，把力气留给发电机和灯。', open: true },
  { id: 'p4', when: '第 3 夜',   text: '第三夜北面的尸群会撞后窗，门窗二级才扛得住 —— 但这只是开始。第五夜、第七夜黎明前还有一波比一波凶的大尸潮：门窗要冲到三级、布下警戒陷阱，再存几只燃烧瓶压阵，别把家底全砸在第三夜。', open: true },
  { id: 'p5', when: '第 2 天',   text: '第二天起，门外偶尔会有活人叩门，电台里也会挤出断续的求救声。帮一把能换来心安，也换得一线外界的消息，但别把过冬的口粮全送出去。', open: false, need: 'day2' },
  { id: 'p6', when: '第 4 天',   text: '第五夜和第七夜黎明前各有一波大尸潮，第七夜最凶。燃烧瓶、抢修用的木料和金属都留到这两夜，别提前耗光。', open: false, need: 'day4' },
  { id: 'p7', when: '第 6 天',   text: '撑到第七天，北边的救援队会沿着亮灯的屋子找过来。灯别灭。', open: false, need: 'day6' }
];

/* 氛围文案 */
const CAPTIONS = {
  prepEarly: '窗外还很安静。可我知道，十小时后这里会变成地狱。这一次，我先把家填满。',
  prepMid:   '货架一格格满起来，木板一块块钉上去。街上的喊叫已经开始变味了。',
  prepLate:  '最后一小时。远处传来第一声尖叫，我把门窗又检查了一遍。',
  disaster:  '城市陷落了。窗外是游荡的尸群，屋里有我种的菜、炖的汤和一盏亮着的灯。',
  dark:      '灯灭了。黑暗里只剩窗外的脚步声，一下一下擦着玻璃。',
  breach:    '门被撞开了。我拼死把它重新封上，手在发抖，但还不能停。',
  victory:   '第七天清晨，地平线上升起螺旋桨的声音。我活下来了——这一次。'
};

/* 灾变期空窗氛围播报：纯环境描写，让「没事干等」时也有呼吸感，不改任何数值 */
const AMBIENT_LINES = [
  '远处传来一声闷响，像是什么东西撞翻了街角的车。',
  '窗外的脚步声慢了下来，又有一群影子从街口晃过。',
  '风裹着焦糊味钻进门缝，你顺手把布条又塞紧了些。',
  '楼上传来木板断裂的咯吱声，随后归于安静。',
  '一只乌鸦停在窗台外，歪头看了你一眼，又飞走了。',
  '雨点打在铁皮上，滴答声里混着某种含糊的低吼。',
  '配电箱早就停了，整条街只剩火光在墙上一跳一跳。',
  '灯下浮起一层细灰，你擦了擦玻璃，外面还是那些影子。',
  '隔壁 unit 的门被挠了几下，挠着挠着就没了动静。',
  '闹钟还在走。滴答、滴答，提醒你离黎明又近了一点。'
];

/* ============================================================
   玩法深化配置（v2）：守门 / 外出搜刮 / 生存目标 / 幸存者 / 多结局
   ============================================================ */

/* 灾变后白天外出搜刮地点：各主打一种灾变后真稀缺的物资（木/油+焰/药+电/件+铁），
   对应守门补钉、发电机与举灯、电台与疗伤、零件加固与造燃烧瓶等不同缺口，避免都奔着金属去 */
const SCOUT_LOCATIONS = [
  {
    id: 'sc_lumber', name: '家居建材仓', icon: '木', risk: 1, time: 60, energy: 12,
    desc: '离得近、地形熟，建材货架下压着成捆木料与板材，附设的园艺区还留着几包没开封的菜种 —— 钉门与种菜都靠它。',
    haul: { wood: [4, 8], seeds: [1, 3], metal: [0, 2], food: [0, 2] }, noise: 4
  },
  {
    id: 'sc_gas', name: '城西加油站', icon: '油', risk: 2, time: 80, energy: 16,
    desc: '地下油罐还剩些底油，顺手能勾兑燃烧瓶；空旷地带最容易撞上游荡的尸群。',
    haul: { fuel: [3, 6], molotov: [0, 1], battery: [0, 1] }, noise: 8
  },
  {
    id: 'sc_pharmacy', name: '街角药店', icon: '药', risk: 2, time: 75, energy: 14,
    desc: '药柜被砸开过，里间库房还留着应急药、仪器电池和几盒精密零件。',
    haul: { meds: [1, 3], battery: [1, 2], parts: [1, 3], water: [0, 2] }, noise: 6
  },
  {
    id: 'sc_electronics', name: '电子城后仓', icon: '电', risk: 3, time: 100, energy: 20,
    desc: '零件与金属最全，也是整片街区尸群最密的地方，去一趟得赌命。',
    haul: { parts: [2, 5], metal: [3, 6], battery: [0, 2] }, noise: 12
  }
];

/* 生存目标：达成即一次性领奖，给每个阶段一个明确的小奔头 */
const GOALS = [
  { id: 'g_board2',  name: '把门钉死',     hint: '门窗加固升到 Lv.2',      check: s => s.build.boards >= 2, reward: { morale: 8 },   rtext: '士气 +8' },
  { id: 'g_soup',    name: '好好吃顿饭',   hint: '喝上一碗热汤',            check: s => (s.flags.ateSoup || 0) > 0, reward: { morale: 6 }, rtext: '士气 +6' },
  { id: 'g_veg',     name: '屋里有绿意',   hint: '收获第一茬自种鲜菜',      check: s => (s.flags.gotVeg || 0) > 0, reward: { morale: 8, water: 2 }, rtext: '士气 +8、水 +2' },
  { id: 'g_clean',   name: '安稳的一夜',   hint: '守住一夜且没有破门',      check: s => (s.flags.cleanNight || 0) > 0, reward: { morale: 10 }, rtext: '士气 +10' },
  { id: 'g_scout',   name: '敢出门的人',   hint: '灾变后外出搜刮一次',      check: s => (s.flags.scouts || 0) > 0, reward: { morale: 5 }, rtext: '士气 +5' },
  { id: 'g_molotov', name: '留一手',       hint: '手里攒够 2 只燃烧瓶',     check: s => (s.inv.molotov || 0) >= 2, reward: { metal: 2 }, rtext: '金属 +2' },
  { id: 'g_surv',    name: '不再是一个人', hint: '收留一名幸存者',          check: s => !!s.survivor, reward: { morale: 12 }, rtext: '士气 +12' },
  { id: 'g_board3',  name: '铁门堡垒',     hint: '门窗加固冲到满级 Lv.3',   check: s => s.build.boards >= 3, reward: { morale: 10 }, rtext: '士气 +10' },
  { id: 'g_radio',   name: '北岭的回音',   hint: '接通并解码北岭信号 3 次', check: s => (s.radioChain || 0) >= 3, reward: { morale: 10 }, rtext: '士气 +10' }
];

/* 可收留的幸存者 */
const SURVIVOR = {
  name: '陈默', role: '电网技工',
  desc: '半路收留的技工，话不多，手上却有劲儿。他帮你看门、顺手修修补补，但每天要分走一份口粮和水。',
  perk: '尸压 -14 · 发电机噪音减半 · 自动抢修门窗 · 守门喊他搭手抵御 +24',
  upkeep: { food: 1, water: 1 }
};

/* 多结局：按玩家这一世的抉择挑一个，给「再活一次」一个奔头 */
const ENDINGS = [
  {
    id: 'northridge', title: '北岭的回音',
    cond: s => (s.radioChain || 0) >= 3 && !!s.survivor,
    text: '救援队循着北岭的坐标找来时，门口站着两个人。陈默把工具包往肩上一甩，回头看了你一眼：「走吧，这回不回来了。」<br>这一次，你不是独自熬到天亮的。'
  },
  {
    id: 'together', title: '并肩的黎明',
    cond: s => !!s.survivor,
    text: '直升机掠过楼顶，陈默先替你把灯拧灭，又扶着门框往楼上望。「活下来了，」他难得笑了一下。<br>屋里那盏灯亮了七天，也照着两个人。'
  },
  {
    id: 'scarred', title: '伤痕累累的黎明',
    cond: s => (s.flags.breached || 0) >= 3,
    text: '门上密密麻麻全是抓痕，好几块木板换过三四遍。你靠着墙，听着螺旋桨一点点逼近，手还在抖。<br>活下来了——虽然这屋子几乎被撕开过太多次。'
  },
  {
    id: 'reborn', title: '轮回的黎明',
    cond: s => (s.deaths || 0) >= 3,
    text: '你死过太多次，久到背得出每一夜的钟声。可这一回，日历终于翻过了第七天。<br>时间倒流的那一端，第一次不用再重来。'
  },
  {
    id: 'alone', title: '孤灯黎明',
    cond: () => true,
    text: '第七天清晨，地平线上传来螺旋桨的声音。你没开过门，也没让任何人进来。<br>窗外仍是游荡的尸群，屋里有菜、有汤，还有一盏始终亮着的灯——和你自己。'
  }
];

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
  molotov: { name: '燃烧瓶', short: '焰', color: '#ef6c4d', kind: 'tool' },
  intel:   { name: '情报',   short: '情', color: '#a98cd8', kind: 'info' }
};

const MATERIAL_KEYS = ['food','water','seeds','veg','soup','meds','wood','metal','fuel','parts','battery','molotov','intel'];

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
    desc: '发电机零件、电池与无人机模块。关门最早的一处。',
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
    desc: '钉死门窗，把家变成第一道防线。等级越高，尸群越难撞开。',
    levels: [
      { cost: { wood: 6, metal: 2 }, time: 30, label: '木板封窗', effect: '防御 +18，门窗耐久上限 140' },
      { cost: { wood: 4, metal: 10, parts: 2 }, time: 45, label: '铁皮铆接', effect: '防御 +27（累计 45），耐久上限 180' },
      { cost: { wood: 6, metal: 14, parts: 3 }, time: 70, label: '混凝土掩体', effect: '防御 +30（累计 75），耐久上限 220' }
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
      { cost: { parts: 2, battery: 2 }, time: 20, label: '双灯照明', effect: '更亮，士气与种植效率提升' }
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
      { cost: { metal: 8, parts: 2, fuel: 2 }, time: 35, label: '铸铁炉灶', effect: '解锁炖汤与应急净水配方' }
    ]
  },
  {
    id: 'workbench', name: '工作台', max: 1, pos: [580, 342, 66, 74],
    desc: '缺什么就自己造。有了工作台，废料才能变成装备。',
    levels: [
      { cost: { wood: 8, metal: 6, parts: 1 }, time: 30, label: '手工工作台', effect: '解锁合成系统' }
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
    id: 'drone', name: '侦察无人机', max: 2, pos: [692, 135, 74, 60], req: { workbench: 1 },
    desc: '飞出围墙，与远方的幸存者交换物资和情报。',
    levels: [
      { cost: { parts: 5, metal: 4, battery: 2 }, time: 60, label: '短距无人机', effect: '解锁幸存者交易，单次耗电池 2' },
      { cost: { parts: 5, battery: 3, metal: 4 }, time: 45, label: '增程改装', effect: '航程更短、耗电池 1，带回更多情报' }
    ]
  },
  {
    id: 'traps', name: '警戒陷阱', max: 2, pos: [760, 315, 90, 100],
    desc: '在屋外布下噪音与火油陷阱，削弱逼近的尸群。',
    levels: [
      { cost: { metal: 10, fuel: 3, parts: 1 }, time: 40, label: '绊线油罐', effect: '尸群压力 -10，破门概率降低' },
      { cost: { metal: 14, fuel: 4, parts: 2 }, time: 50, label: '双层警戒线', effect: '尸群压力再 -10' }
    ]
  }
];

/* 合成配方 */
const RECIPES = [
  { id: 'parts',   name: '拆解再造零件', out: { parts: 2 },  cost: { metal: 4, wood: 2 }, time: 20, desc: '把废料和木料拆成能用的零件。' },
  { id: 'battery', name: '手工电池',     out: { battery: 1 }, cost: { metal: 1, parts: 1, fuel: 1 }, time: 25, desc: '给灯和无人机续命。' },
  { id: 'soup',    name: '炖一锅热汤',   out: { soup: 2 },   cost: { veg: 2, water: 2, fuel: 1 }, time: 25, req: { stove: 1 }, desc: '蔬菜、清水与一点火，是末世最奢侈的东西。' },
  { id: 'molotov', name: '燃烧瓶',       out: { molotov: 1 }, cost: { fuel: 2, metal: 1 }, time: 15, desc: '尸潮压上来时，往窗外扔一只。' },
  { id: 'meds',    name: '草药制剂',     out: { meds: 1 },   cost: { veg: 3, water: 1 }, time: 30, req: { stove: 1 }, desc: '用自己种的菜熬出应急药剂。' },
  { id: 'water',   name: '明火净水',     out: { water: 4 },  cost: { fuel: 2, metal: 1 }, time: 20, req: { stove: 1 }, desc: '煮沸一切可饮用的水。' },
  { id: 'fuel',    name: '木煤气',       out: { fuel: 4 },   cost: { wood: 3 }, time: 30, req: { stove: 1 }, desc: '缺油就自己造：闷烧木料，给发电机续命，让灯一直亮着。' }
];

/* 远方幸存者据点 */
const DESTS = [
  {
    id: 'north', name: '北岭中继站', tag: '燃料 / 零件',
    desc: '一群昔日的电网工程师守着山头的中继塔。他们缺食物，不缺金属。',
    likes: ['food', 'meds'],
    offers: [
      { give: { fuel: 5 }, want: { food: 3 } },
      { give: { parts: 3 }, want: { food: 2, meds: 1 } },
      { give: { battery: 2 }, want: { meds: 1 } },
      { give: { metal: 5 }, want: { food: 3 } }
    ]
  },
  {
    id: 'harbor', name: '旧港渔村', tag: '食物 / 水 / 种子',
    desc: '靠渔船和雨水活着的人家。他们愿意用粮换金属工具。',
    likes: ['metal', 'wood'],
    offers: [
      { give: { food: 4 }, want: { metal: 4 } },
      { give: { water: 5 }, want: { wood: 6 } },
      { give: { seeds: 4 }, want: { metal: 3 } },
      { give: { metal: 5 }, want: { veg: 4 } },
      { give: { wood: 8 }, want: { veg: 3 } },
      { give: { wood: 10 }, want: { food: 3 } }
    ]
  },
  {
    id: 'lab', name: '地下实验室', tag: '药物 / 情报',
    desc: '穿白大褂的人还留在地下三层。他们对新鲜蔬菜兴趣大得反常。',
    likes: ['veg', 'seeds'],
    offers: [
      { give: { meds: 2 }, want: { veg: 3 } },
      { give: { parts: 4 }, want: { seeds: 3 } },
      { give: { intel: 1, battery: 1 }, want: { veg: 2 } },
      { give: { battery: 2 }, want: { veg: 3 } }
    ]
  }
];

/* 前世笔记：部分预言一开始就知道，其余靠情报或死亡解锁 */
const PROPHECIES = [
  { id: 'p1', when: '第 1 小时', text: '超市的罐头在第四小时就会被抢空一半。先搬食物和水 —— 但记得早点搭「储物货架」扩容，仓库塞满就什么都搬不回来了。', open: true },
  { id: 'p2', when: '第 3 小时', text: '加油站剩下的燃料撑不到下午。油必须在三小时内拉回家，一升都别留。', open: true },
  { id: 'p3', when: '第 1 夜',   text: '第一夜不会有大事。别通宵钉窗，把力气留给发电机和灯。', open: true },
  { id: 'p4', when: '第 3 夜',   text: '第三夜北面的尸群会撞后窗，门窗二级才扛得住 —— 但这只是开始。第五夜、第七夜黎明前还有一波比一波凶的大尸潮：门窗要冲到三级、布下警戒陷阱，再存几只燃烧瓶压阵，别把家底全砸在第三夜。', open: true },
  { id: 'p5', when: '交易',      text: '北岭中继站只认罐头和药，拿金属去换会被直接赶回来。', open: false, need: 'intel1' },
  { id: 'p6', when: '第 5 夜',   text: '第五夜和第七夜黎明前各有一波大尸潮，第七夜最凶。燃烧瓶、抢修用的木料和金属都留到这两夜，别提前耗光。', open: false, need: 'intel3' },
  { id: 'p7', when: '第 7 天',   text: '撑到第七天，北边的救援队会沿着亮灯的屋子找过来。灯别灭。', open: false, need: 'intel5' }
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

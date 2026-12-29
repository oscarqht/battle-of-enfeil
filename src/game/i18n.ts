/** Languages in menu order: code, own name, and the tag the page carries. */
export const LANGS = [
  ['en', 'English', 'en'],
  ['yue', '繁體粵語', 'yue-Hant'],
  ['zh', '简体中文', 'zh-Hans'],
] as const;
export type Lang = (typeof LANGS)[number][0];

/** Every line the player can read, as [English, Cantonese in traditional characters, simplified Chinese]. */
export const TEXT = {
  doc: ['STONE BURNER: The Landing', 'STONE BURNER 登陸戰', 'STONE BURNER 登陆战'],
  loading: ['Loading the battlefield', '載入緊戰場', '正在载入战场'],
  language: ['Language', '語言', '语言'],
  noGl: [
    'This browser has no WebGL 2. Use the latest Chrome, Edge or Safari, with hardware acceleration turned on.',
    '呢個瀏覽器冇 WebGL 2。請用最新版 Chrome、Edge 或者 Safari，並且開返硬件加速。',
    '此浏览器不支持 WebGL 2。请使用最新版 Chrome、Edge 或 Safari，并开启硬件加速。',
  ],
  loadFail: ['Loading failed: {e}', '載入失敗：{e}', '载入失败：{e}'],
  cantStart: ["The game can't start", '開唔到遊戲', '无法启动游戏'],

  // controls
  k_mouse: ['Mouse', '滑鼠', '鼠标'],
  k_left: ['Left click', '左鍵', '左键'],
  c_move: ['Move', '移動', '移动'],
  c_look: ['Look', '視角', '视角'],
  c_sprint: ['Sprint, or pull harder', '衝刺，拖行時發力', '冲刺，拖行时发力'],
  c_crouch: ['Crouch or stand up', '蹲低或者企返起身', '蹲下或站起'],
  c_dive: ['Dive', '飛撲', '飞扑'],
  c_use: ['Use, pick up or drop', '互動、拾起或者放低', '互动、拾起或放下'],
  c_fire: ['Fire, or hold to charge', '開火，破盾炮充能', '开火，破盾炮充能'],
  c_pause: ['Pause', '暫停', '暂停'],

  // menus
  brief: [
    'First wave onto Enfeil. Okimora hovers at the far end of the beach, behind a shield that stops even orbital nukes. You have to get the Stone Burner to the ground directly beneath it.',
    '第一波登陸 Enfeil。Okimora 浮喺灘頭盡頭，護盾連軌道核彈都擋得住。你要帶住 Stone Burner 行到佢正下方。',
    '第一波登陆 Enfeil。Okimora 悬浮在滩头尽头，护盾连轨道核弹都挡得住。你要带着 Stone Burner 走到它正下方。',
  ],
  start: ['Start mission', '開始任務', '开始任务'],
  paused: ['Paused', '已暫停', '已暂停'],
  quality: ['Graphics', '畫質', '画质'],
  q_auto: ['Auto', '自動', '自动'],
  q_high: ['High', '高', '高'],
  q_medium: ['Medium', '中', '中'],
  q_low: ['Low', '低', '低'],
  bright: ['Brightness', '亮度', '亮度'],
  volume: ['Volume', '音量', '音量'],
  sens: ['Mouse sensitivity', '滑鼠靈敏度', '鼠标灵敏度'],
  subs: ['Radio subtitles', '無線電文字', '无线电字幕'],
  resume: ['Resume', '繼續', '继续'],
  retry: ['Retry from checkpoint', '由檢查點重試', '从检查点重试'],
  restart: ['Restart mission', '重新開始', '重新开始'],
  dead: ['Killed in action', '你陣亡咗', '你阵亡了'],
  won: ['Okimora destroyed', 'Okimora 已摧毀', 'Okimora 已摧毁'],
  wonText: [
    'The shield held the blast in. It could stop anything from the sky, but not the one soldier at its feet.',
    '護盾困住咗爆炸。佢擋得住天上嘅一切，擋唔住腳下嗰個人。',
    '护盾困住了爆炸。它挡得住天上的一切，却挡不住脚下的那个人。',
  ],
  s_time: ['Mission time', '任務時間', '任务时间'],
  s_retries: ['Retries', '重試次數', '重试次数'],
  s_lost: ['Comrades lost', '陣亡戰友', '阵亡战友'],
  again: ['Play again', '再玩一次', '再玩一次'],

  // what killed the player, and how to avoid it
  why_direct: ['Direct hit from the main gun.', '主炮直擊。', '被主炮直接击中。'],
  tip_direct: [
    'When you see "Main gun charging", stop and hide until the bolts have swept past.',
    '見到「主炮充能」就停低匿埋，等光彈掃過先再跑。',
    '看到“主炮充能”就停下躲好，等光弹扫过再跑。',
  ],
  why_burn: ['Burned by laser fire.', '激光灼傷。', '被激光灼伤。'],
  tip_burn: [
    'The ground is scorching wherever the bolts land. Keep your whole body behind cover.',
    '光彈落點附近都好熱，要成個人匿喺掩體後面。',
    '光弹落点附近温度极高，整个人都要躲在掩体后面。',
  ],
  why_craft: ['Caught in a landing craft explosion.', '登陸艇爆炸。', '被登陆艇的爆炸波及。'],
  tip_craft: ['Get clear of the craft as soon as you land.', '落地之後即刻離開登陸艇。', '落地后立刻离开登陆艇。'],
  why_shock: ['Hit by the shock wave of the orbital strike.', '軌道打擊嘅衝擊波。', '被轨道打击的冲击波击中。'],
  tip_shock: ['Press C to get down, close against the front wall of the trench.', '撳 C 伏低，貼住戰壕前壁。', '按 C 伏低，贴紧战壕前壁。'],
  why_cannon: ['The main gun hit the shield breaker.', '炮位被主炮擊中。', '炮位被主炮击中。'],
  tip_cannon: ['Press E to get off it right after the third shot.', '第三發之後即刻撳 E 離開。', '第三发之后立刻按 E 离开。'],
  why_blast: ['Caught in an explosion.', '爆炸。', '被爆炸波及。'],
  tip_blast: ['Run well clear once the cannon is targeted.', '炮位被鎖定之後要走遠啲。', '炮位被锁定后要跑远一些。'],
  why_discharge: ['Struck by an energy discharge.', '能量放電。', '被放电击中。'],
  tip_discharge: ['Move away when sparks gather at your feet.', '見到腳下火花聚埋就行開。', '看到脚下火花聚拢就走开。'],
  why_rebound: ['Thrown back by the shield.', '護盾反彈。', '被护盾弹开。'],
  tip_rebound: ["Don't press Shift while you cross the shield.", '穿盾嗰陣唔好撳 Shift。', '穿过护盾时不要按 Shift。'],
  why_overload: ['Core overload. The main gun fired straight down.', '核心過載，主炮直射落嚟。', '核心过载，主炮向正下方直射。'],
  tip_overload: [
    'Once it finds you, you have less than a minute. Haul faster.',
    '畀佢發現之後得唔夠一分鐘，要拖快啲。',
    '被它发现后只剩不到一分钟，要拖快一点。',
  ],

  // readouts
  safe: ['In cover', '有掩護', '有掩护'],
  open: ['Exposed', '暴露', '暴露'],
  w_charge: ['Main gun charging', '主炮充能', '主炮充能'],
  w_fire: ['Main gun firing', '主炮開火', '主炮开火'],
  w_strike: ['Orbital strike', '軌道打擊', '轨道打击'],
  w_locked: ['Targeted', '已被鎖定', '已被锁定'],
  w_core: ['Core overload', '核心過載', '核心过载'],
  p_sprint: ['Hold to sprint', '撳住衝刺', '按住冲刺'],
  p_down: ['Get down', '伏低', '伏低'],
  p_man: ['Use the shield breaker', '操作破盾炮', '操作破盾炮'],
  p_leave: ['Get off the shield breaker!', '離開破盾炮！', '离开破盾炮！'],
  p_drop: ['Drop the tow line', '放低拖帶', '放下拖带'],
  p_grab: ['Pick up the tow line', '拾起拖帶', '拾起拖带'],
  p_arm: ['Hold to detonate', '撳實引爆', '按住引爆'],

  // objectives
  o_beach: ['Follow your unit up the beach', '跟部隊衝上灘頭', '跟随部队冲上滩头'],
  o_beach2: [
    'When the main gun charges, hide behind rocks or wreckage',
    '主炮充能嗰陣，匿喺岩石或者殘骸後面',
    '主炮充能时，躲到岩石或残骸后面',
  ],
  o_trench: ['Get into the trench and stay down', '匿入戰壕，伏低', '躲进战壕，伏低'],
  o_trench2: ['Orbital nuclear strike incoming', '軌道核打擊就到', '轨道核打击即将到达'],
  o_watch: ['Watch Okimora', '望住 Okimora', '看向 Okimora'],
  o_watch2: ["The nukes didn't get through the shield", '核打擊打唔穿護盾', '核打击没能打穿护盾'],
  o_cannon: ['Reach the shield breaker', '去到破盾炮', '前往破盾炮'],
  o_cannon2: ['Leave by the gap on the left, then go right', '由左邊缺口出去，炮位喺右前方', '从左边缺口出去，炮位在右前方'],
  o_break: ['Break through the shield', '打穿護盾', '打穿护盾'],
  o_break2: [
    'Hold left click to charge, and put all three shots on one spot',
    '撳實左鍵充能，三發打同一點',
    '按住左键充能，三发打在同一点',
  ],
  o_leave: ['Get off the shield breaker', '離開破盾炮', '离开破盾炮'],
  o_leave2: ['Okimora has targeted it', 'Okimora 已經鎖定炮位', 'Okimora 已锁定炮位'],
  o_haul: ['Haul the Stone Burner through the shield', '拖 Stone Burner 穿過護盾', '拖着 Stone Burner 穿过护盾'],
  o_haul2: ['The bomb is beside the crashed landing craft', '炸彈喺撞毀嘅登陸艇旁邊', '炸弹在坠毁的登陆艇旁边'],
  o_haulOn: ['Keep hauling towards the shield', '繼續拖去護盾', '继续拖向护盾'],
  o_haulOn2: ['Drop it and hide when the main gun charges', '主炮充能就放低，匿埋', '主炮充能就放下，躲好'],
  o_dist: ['{n} m to the shield', '距離護盾 {n} m', '距离护盾 {n} m'],
  o_breach: ['Walk slowly through the shield', '慢慢穿過護盾', '慢慢穿过护盾'],
  o_breach2: ["Don't press Shift. Go too fast and it throws you back", '唔好撳 Shift，太快會被彈開', '不要按 Shift，太快会被弹开'],
  o_under: ['Get directly beneath Okimora', '去到 Okimora 正下方', '到达 Okimora 正下方'],
  o_left: ['{n} m to go', '仲有 {n} m', '还有 {n} m'],
  o_arm: ['Detonate the Stone Burner', '引爆 Stone Burner', '引爆 Stone Burner'],
  o_arm2: ['Hold E', '撳實 E', '按住 E'],

  // radio
  command: ['Command', '指揮部', '指挥部'],
  lead: ['Squad leader', '小隊長', '小队长'],
  pilot: ['Pilot', '駕駛員', '驾驶员'],
  you: ['You', '你', '你'],
  r1: ['All landing craft, sixty seconds to Enfeil.', '所有登陸艇，六十秒後降落 Enfeil。', '所有登陆艇，六十秒后降落 Enfeil。'],
  r2: [
    'Heavy hover weapon on the beachhead: Okimora. Take the beach and bring it down.',
    '灘頭有部重型懸浮武器，叫 Okimora。搶灘，拆咗佢。',
    '滩头有一座重型悬浮武器，叫 Okimora。抢滩，拆了它。',
  ],
  r3: ['Entering the atmosphere. Hold on tight.', '入大氣層。捉實扶手。', '进入大气层。抓紧扶手。'],
  r4: ["Coming through the clouds. When we land, run, and don't stop.", '穿雲。一落地就跑，唔好停。', '穿云了。一落地就跑，别停。'],
  r5: ["It's firing! Break right!", '佢開火！右邊散開！', '它开火了！向右散开！'],
  r6: ['Ramp opening! Get ready!', '開艙門！準備！', '开舱门！准备！'],
  a1: ['Go! Get clear of the craft!', '衝！離開登陸艇！', '冲！离开登陆艇！'],
  a2: ["It's charging! Find cover!", '佢充能緊！搵掩護！', '它在充能！找掩护！'],
  a3: ['Run when it stops firing. Go from cover to cover.', '佢停火就跑。一個掩體跟一個掩體。', '它一停火就跑。一个掩体接一个掩体。'],
  a4: [
    'Everyone to the trench ahead. The orbital strike is being readied.',
    '全部去前面戰壕集合。軌道打擊準備緊。',
    '全体到前方战壕集合。轨道打击正在准备。',
  ],
  a5: ["We're hit!", '我哋中咗——', '我们被击中了——'],
  s1: [
    "Orbital strike in ten seconds. Everyone get down, and don't look.",
    '軌道打擊十秒後到。全部伏低，唔好望。',
    '轨道打击十秒后到。全体伏低，不要看。',
  ],
  s2: ['All three on target.', '三發全中。', '三发全中。'],
  s3: ["Smoke's clearing... It's still there.", '煙散緊……佢仲喺度。', '烟在散……它还在。'],
  s4: ['Shield intact. I repeat, shield intact.', '護盾完好。重複，護盾完好。', '护盾完好。重复，护盾完好。'],
  c1: [
    'The gunners are dead. The shield breaker has three charges left. Go and fire it!',
    '炮手死晒。破盾炮仲有三格電，去開佢！',
    '炮手都死了。破盾炮还有三格电，去开炮！',
  ],
  c2: ['Put all three on the same spot. Hold to charge!', '三發打同一點。撳實充能！', '三发打在同一点。按住充能！'],
  c3: ['Missed! Aim at the shield!', '打唔中！瞄準護盾！', '没打中！瞄准护盾！'],
  c4: ['The outer layer cracked! Again!', '外層裂咗！再嚟！', '外层裂了！再来！'],
  c5: ['The second layer is gone! Last shot!', '第二層爆埋！最後一發！', '第二层也破了！最后一发！'],
  c6: ["We're through... No, it's closing up again!", '穿咗——唔係，佢自己埋返口！', '穿了——不对，它自己合上了！'],
  c7: ["It's aiming at you! Move!", '佢瞄緊你！走！', '它在瞄准你！快走！'],
  h1: [
    'The shield only stops what moves fast. Walk slowly and you can get in.',
    '護盾淨係擋快嘅嘢。慢慢行，入得去。',
    '护盾只挡快的东西。慢慢走，进得去。',
  ],
  h2: [
    'Haul the Stone Burner to the spot right beneath it, and set it off.',
    '將 Stone Burner 拖到佢正下方引爆。',
    '把 Stone Burner 拖到它正下方引爆。',
  ],
  h3: ["No one else can get across. It's down to you.", '其他人過唔到嚟。得返你一個。', '其他人过不来。只剩你一个了。'],
  h4: ['A hundred metres left. Keep going.', '仲有一百米。繼續。', '还有一百米。继续。'],
  h5: ["It's charging! Drop it and hide!", '佢充能！放低，匿埋！', '它在充能！放下，躲好！'],
  b1: ['Walk slowly. Let go of Shift.', '慢慢行。放開 Shift。', '慢慢走。松开 Shift。'],
  b2: ['Too fast! Slow down!', '太快！慢啲！', '太快了！慢一点！'],
  u1: ["You're inside. It can't hit what's right beneath it.", '你入咗去。佢打唔到自己腳下。', '你进去了。它打不到自己脚下。'],
  u2: ["It's found you. It's pulling all its power back in.", '佢發現你。全部能量收緊返嚟。', '它发现你了。它在收回全部能量。'],
  u3: ["It's halfway there. Hurry.", '一半。快啲。', '一半了。快点。'],
} as const satisfies Record<string, readonly [string, string, string]>;

export type Key = keyof typeof TEXT;
type CauseOf<K> = K extends `why_${infer C}` ? C : never;
/** What can kill the player. */
export type Cause = CauseOf<Key>;

let now = 0;
export const setLang = (l: Lang) => {
  now = Math.max(
    0,
    LANGS.findIndex(([code]) => code === l),
  );
  document.documentElement.lang = LANGS[now][2];
  document.title = t('doc');
};
export const lang = (): Lang => LANGS[now][0];
/** A line in the language in use, with {name} filled in. */
export const t = (k: Key, vars: Record<string, string | number> = {}) =>
  TEXT[k][now].replace(/\{(\w+)\}/g, (_, n: string) => String(vars[n] ?? ''));
/** Sentences side by side: spaced in English, run together in Chinese. */
export const run = (...s: string[]) => s.join(now ? '' : ' ');
/** Roughly how many syllables a line takes to say: one per Chinese character or cluster of vowels. */
export const syllables = (s: string) => s.match(/[\u3400-\u9fff]|[aeiouy]+/gi)?.length ?? 0;

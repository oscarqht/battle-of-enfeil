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
  c_use: ['Pick up gun, tow or arm', '拾槍、拖行或引爆', '拾枪、拖行或引爆'],
  c_fire: ['Fire, hold to charge Shield Breaker', '開火，撳實為破盾槍充能', '开火，按住给破盾枪充能'],
  c_pause: ['Pause', '暫停', '暂停'],

  // menus
  brief: [
    'First wave onto Enfeil. Okimora hovers at the far end of the beach, behind a shield that can stop an orbital warhead. You have to get the Stone Burner to the ground directly beneath it.',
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
  why_cannon: ['Okimora struck your last firing position.', 'Okimora 擊中咗你最後開火嘅位置。', 'Okimora 击中了你最后开火的位置。'],
  tip_cannon: ['Sprint clear after the third hit. Your rifle comes back automatically.', '第三發打中就即刻跑，會自動換返步槍。', '第三发命中后立即跑开，会自动换回步枪。'],
  why_blast: ['Caught in an explosion.', '爆炸。', '被爆炸波及。'],
  tip_blast: ['Sprint away from the impact zone.', '衝出爆炸範圍。', '冲出爆炸范围。'],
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
  w_strike: ['Orbital warhead inbound', '軌道核彈就到', '轨道核弹来袭'],
  w_locked: ['Firing position locked', '開火位置已被鎖定', '开火位置已被锁定'],
  w_core: ['Core overload', '核心過載', '核心过载'],
  p_sprint: ['Hold to sprint', '撳住衝刺', '按住冲刺'],
  p_down: ['Get down', '伏低', '伏低'],
  p_pickup: ['Pick up the Shield Breaker', '執起破盾槍', '拾取破盾枪'],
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
  o_trench2: ['One orbital warhead inbound', '一枚軌道核彈就到', '一枚轨道核弹即将命中'],
  o_wave: ['Stay low until the shockwave passes', '繼續伏低，等衝擊波過去', '保持低姿，等冲击波过去'],
  o_watch: ['Watch Okimora', '望住 Okimora', '看向 Okimora'],
  o_watch2: ['The shield stopped the warhead', '護盾擋住咗枚核彈', '护盾挡住了核弹'],
  o_cannon: ['Collect the Shield Breaker', '去執破盾槍', '拾取破盾枪'],
  o_cannon2: ['Through the left gap, then right to the supply crate', '由左邊缺口出去，再去右邊嘅補給箱', '穿过左侧缺口，前往右侧的补给箱'],
  o_break: ['Hit the shield three times', '用破盾槍打中護盾三次', '用破盾枪命中护盾三次'],
  o_break2: ['Hold left click to charge. You can walk while aiming.', '撳實左鍵充能，瞄準嗰陣可以慢行', '按住左键充能，瞄准时可以慢行'],
  o_leave: ['Sprint away from your firing position', '即刻跑離射擊位置', '立即跑离射击位置'],
  o_leave2: ['Rifle ready. Get outside the amber ring before Okimora fires.', '已換返步槍。趁 Okimora 開火前跑出橙色圈。', '已换回步枪。在 Okimora 开火前跑出橙色圈。'],
  o_clear: ['Stay clear of the barrage', '避開炮火', '避开炮火'],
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
  r1: ['All craft. Sixty seconds to Enfeil.', '各艇聽住。六十秒後到 Enfeil。', '各艇注意。六十秒后抵达 Enfeil。'],
  r2: [
    'Okimora holds the beach. In the names of our dead... bring it down.',
    'Okimora 守住灘頭。以陣亡手足之名……摧毀佢！',
    'Okimora 扼守滩头。以阵亡同胞之名……摧毁它！',
  ],
  r3: ["Hold fast! We're hitting atmosphere!", '捉實！入大氣層喇！', '抓紧！进入大气层了！'],
  r4: ["Through the clouds! When that ramp drops, run! Don't look back!", '穿過雲層喇！艙門一落就跑！唔好回頭！', '穿过云层了！舱门一落就跑！别回头！'],
  r5: ['Incoming! Break right! Right!', '炮火嚟喇！向右閃！右邊！', '炮火来袭！向右避开！右边！'],
  r6: ['Ramp opening! Get ready!', '開艙門！準備！', '开舱门！准备！'],
  a1: ['Go! Get clear of the craft!', '衝！離開登陸艇！', '冲！离开登陆艇！'],
  a2: ["It's charging! Cover! Cover!", '佢充能緊！搵掩護！快！', '它在充能！找掩护！快！'],
  a3: [
    'Wait for the guns to fall silent. Then run. Rock to rock.',
    '等炮聲一停就跑。由一嚿岩石跑去下一嚿。',
    '等炮声一停就跑。从一块岩石冲向下一块。',
  ],
  a4: [
    'The trench! Everyone in the trench! Orbital strike inbound!',
    '戰壕！全部入戰壕！軌道打擊就到！',
    '战壕！全体进战壕！轨道打击就要到了！',
  ],
  a5: ["We're hit!", '我哋中咗！', '我们被击中了！'],
  s1: [
    'Orbital strike! Ten seconds! Heads down! Shield your eyes!',
    '軌道打擊！仲有十秒！伏低！遮住對眼！',
    '轨道打击！还有十秒！低头！护住眼睛！',
  ],
  s2: ['On target.', '核彈命中。', '核弹命中。'],
  s3: ["Smoke's clearing... It still stands.", '煙散緊……佢仲未冧。', '烟散了……它还屹立着。'],
  s4: ['The shield held. I repeat, the shield held.', '護盾頂得住。重複，護盾頂得住。', '护盾撑住了。重复，护盾撑住了。'],
  c1: ['Get that Shield Breaker! Three shots left!', '執起支破盾槍！淨返三發！', '拿起那把破盾枪！只剩三发！'],
  c2: ['Hold to charge!', '撳實充能！', '按住充能！'],
  c3: ['Missed! Aim at the shield!', '打唔中！瞄準護盾！', '没打中！瞄准护盾！'],
  c4: ['It cracked! Hit it again!', '裂咗！再打！', '裂了！再打！'],
  c5: ["Second layer's gone! Last shot!", '第二層爆埋！最後一發！', '第二层也破了！最后一发！'],
  c6: ["We're through! No, it's closing!", '穿咗！唔係，佢埋緊口！', '穿了！不对，缺口在合上！'],
  c7: ['Move!', '快走！', '快跑！'],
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
  b1: ['Walk slowly.', '慢慢行。', '慢慢走。'],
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

// Side-by-side boards of the three hero models and the weapon's fire: reference film stills above, in-game captures below.
//   node tools/compare.mjs /path/to/battle.mov   -> outputs/compare/{soldier,landing-craft,weapon,bolts}.png
// Film stills are cropped above the caption and watermark band. Needs the built game on http://localhost:4273.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';

const film = process.argv[2];
if (!film) {
  console.error('usage: node tools/compare.mjs <film.mov>');
  process.exit(1);
}
const url = process.env.SB_URL ?? 'http://localhost:4273/',
  tmp = 'outputs/compare/.tmp';
mkdirSync(tmp, { recursive: true });
/** time, then crop as fractions x, y, w, h of the frame */
const SETS = [
  {
    id: 'soldier',
    title: '全罩装甲士兵',
    film: [
      [82.625, 0.395, 0.1, 0.46, 0.57],
      [114.125, 0.51, 0.1, 0.46, 0.57],
      [147.125, 0.215, 0.1, 0.46, 0.57],
    ],
    cams: ['s1', 's2', 's3'],
  },
  {
    id: 'landing-craft',
    title: '登陆艇',
    film: [
      [3.75, 0.06, 0.08, 0.62, 0.6],
      [8, 0.02, 0.06, 0.62, 0.61],
      [34, 0.06, 0.06, 0.62, 0.61],
    ],
    cams: ['c1', 'c2', 'c3'],
  },
  {
    id: 'weapon',
    title: '巨型悬浮武器 Okimora',
    film: [
      [262.5, 0.12, 0.02, 0.62, 0.65],
      [264, 0.08, 0.02, 0.62, 0.65],
      [295, 0.06, 0.02, 0.62, 0.65],
    ],
    cams: ['w1', 'w2', 'w3'],
  },
  {
    id: 'bolts',
    title: 'Okimora 光弹',
    film: [
      [72.75, 0.1, 0.02, 0.62, 0.65],
      [142.5, 0.06, 0.02, 0.62, 0.65],
      [144.5, 0.02, 0.02, 0.62, 0.65],
    ],
    cams: ['b1', 'b2', 'b3'],
  },
];
const b = await chromium.launch({
  channel: process.env.SB_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${url}?telemetry`);
await page.waitForFunction(() => '__sb' in window);
await page.waitForTimeout(500);
await page.getByRole('button', { name: 'Start mission' }).click();
await page.evaluate(() => {
  const g = window.__sb,
    V = g.world.cam.position.constructor;
  g.begin('advance');
  const S = g.world.soldiers;
  S.clear(1);
  S.target = 0;
  for (const c of g.world.ships.list) if (c !== g.mission.craft.c) c.active = false;
  g.hud.show(false);
  g.mission.update = () => {};
  const fire = g.director.update.bind(g.director);
  g.director.update = (dt) => fire(dt, null);
  g.director.harass = 0;
  g.director.coolRange = [99, 99];
  g.player.stance = 'locked';
  g.world.pipe.post.uLens.value = 0;
  const me = S.all[0],
    cool = { r: 0.62, g: 0.74, b: 1 },
    warm = { r: 1, g: 0.52, b: 0.22 };
  const cam = (p, l, fov) => {
    g.cam.cine = { p: new V(...p), look: new V(...l), fov };
    g.world.shake.reset();
  };
  /** Start a sweep past (x, z) and frame it once the bolts are crossing. */
  const volley = (p, l, at) => {
    const d = g.director;
    cam([p[0], g.world.terrain.at(p[0], p[2]) + p[1], p[2]], l, 58);
    d.active = true;
    d.begin(new V(...at));
    d.t = d.chargeTime - 0.15;
  };
  window.__view = (k) => {
    const y = g.world.terrain.at(0, -9),
      ly = g.world.terrain.at(0, 14);
    me.visible = k[0] === 's';
    S.clear(1);
    S.target = 0;
    g.world.lights.clear();
    g.director.harass = k[0] === 'b' ? 3 : 0; // the ports above the main gun join in
    const lamp = (x, h, z, c, r, i) => g.world.lights.steady(new V(x, h, z), c, r, () => i);
    if (k[0] === 's') {
      lamp(2.6, y + 2.6, -12.6, cool, 0.7, 34);
      lamp(-3.4, y + 1.9, -8.2, warm, 0.7, 46);
    }
    if (k[0] === 's') {
      S.place(me, 0, -9, 2.6);
      me.tag = 1;
      g.player.pos.set(0, 0, -9);
    }
    ({
      s1: () => cam([1.0, y + 1.55, -12.3], [0, y + 1.02, -9], 42),
      s2: () => cam([0.55, y + 1.78, -10.4], [0.02, y + 1.6, -9], 40),
      s3: () => cam([-1.7, y + 1.5, -6.2], [0.3, y + 1.15, -9.4], 46),
      c1: () => cam([17, ly + 11, 34], [-1, ly + 1.4, 13], 44),
      c2: () => cam([-19, ly + 9, 36], [2, ly + 1, 14], 46),
      c3: () => cam([-19, ly + 4.2, -4], [2, ly + 1.8, 14], 48),
      w1: () => cam([8, 3, -196], [0, 66, -345], 50),
      w2: () => cam([-16, 3, -214], [6, 58, -345], 54),
      w3: () => cam([26, 3, -252], [-14, 56, -345], 66),
      b1: () => volley([6, 1.9, -34], [-10, 12, -130], [4, 0, -62]),
      b2: () => volley([-26, 2.2, -58], [8, 12, -120], [0, 0, -82]),
      b3: () => volley([20, 2.4, -70], [-16, 13, -140], [0, 0, -96]),
    })[k]();
  };
});
const shots = {};
for (const set of SETS)
  for (const k of set.cams) {
    await page.evaluate((k) => window.__view(k), k);
    await page.waitForTimeout(k[0] === 'b' ? 1250 : 1500);
    shots[k] = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
  }
const still = (t, x, y, w, h) => {
  const f = `${tmp}/${t}.png`;
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    String(t),
    '-i',
    film,
    '-frames:v',
    '1',
    '-vf',
    `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`,
    f,
  ]);
  return `data:image/png;base64,${readFileSync(f).toString('base64')}`;
};
const board = await b.newPage({ viewport: { width: 1920, height: 900 }, deviceScaleFactor: 1 });
for (const s of SETS) {
  await board.setContent(
    `<style>*{box-sizing:border-box}body{margin:0;background:#101217;color:#e9ecf2;font:20px/1.4 "PingFang SC",sans-serif;padding:28px 32px}h1{font-size:30px;margin:0 0 18px}h2{font-size:20px;font-weight:500;margin:0 0 10px;color:#b9bfcc}.r{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:22px}img{width:100%;aspect-ratio:16/9.6;object-fit:cover;display:block}span{font-size:16px;color:#9aa1b0}</style><h1>${s.title}</h1><h2>原片代表画面</h2><div class="r">${s.film.map((f) => `<div><img src="${still(...f)}"><span>${f[0].toFixed(1)} 秒</span></div>`).join('')}</div><h2>游戏实机</h2><div class="r">${s.cams.map((k) => `<div><img src="${shots[k]}"></div>`).join('')}</div>`,
  );
  await board.waitForTimeout(300);
  await board.screenshot({ path: `outputs/compare/${s.id}.png`, fullPage: true });
  console.log(s.id);
}
await b.close();
rmSync(tmp, { recursive: true });

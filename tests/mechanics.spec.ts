import { expect, type Page } from '@playwright/test';
import { Bot, snap } from './bot';
import type { Game } from '../src/game/game';
import { B } from '../src/actors/rig';
import { RETALIATION, SHELL, STONE, WEAPON_Z } from '../src/world/layout';
import { LANGS, TEXT, syllables } from '../src/game/i18n';
import { test, launch, pass, retry, until, watch } from './harness';

const shield = (p: Page) =>
  p.evaluate(() => {
    const u = (
      window as unknown as {
        __sb: { world: { shield: { u: { uBreak: { value: number }; uPower: { value: number } } }; weapon: { alive: boolean } } };
      }
    ).__sb.world;
    return { crack: u.shield.u.uBreak.value, power: u.shield.u.uPower.value, weapon: u.weapon.alive };
  });
let issues: string[] = [];
test.beforeEach(({ page }) => {
  issues = watch(page);
});
test.afterEach(() => {
  expect(issues, '瀏覽器錯誤').toEqual([]);
});

test('鍵鼠：行、衝、蹲、撲、轉視角、開火', async ({ page }) => {
  await launch(page, 'advance');
  const k = page.keyboard;
  const a = await snap(page);
  await k.down('KeyW');
  await pass(page, 0.7);
  const walk = await snap(page);
  await k.down('ShiftLeft');
  await pass(page, 0.7);
  const run = await snap(page);
  await k.up('ShiftLeft');
  await k.up('KeyW');
  expect(a.pos[2] - walk.pos[2]).toBeGreaterThan(1.5);
  expect(walk.speed).toBeGreaterThan(3);
  expect(run.speed).toBeGreaterThan(walk.speed + 1);
  expect(run.stamina).toBeLessThan(1);
  await k.press('KeyC');
  await pass(page, 0.12);
  expect((await snap(page)).crouched).toBe(true);
  await k.press('KeyC');
  await pass(page, 0.12);
  expect((await snap(page)).crouched).toBe(false);
  const y0 = (await snap(page)).yaw;
  await page.mouse.move(700, 360);
  await page.mouse.move(900, 330, { steps: 8 });
  await pass(page, 0.08);
  const y1 = await snap(page);
  expect(y0 - y1.yaw).toBeGreaterThan(0.2);
  await k.down('KeyD');
  await pass(page, 0.5);
  await k.up('KeyD');
  const side = await snap(page);
  expect(Math.hypot(side.pos[0] - y1.pos[0], side.pos[2] - y1.pos[2])).toBeGreaterThan(0.8);
  await pass(page, 0.3);
  const b = await snap(page);
  await k.press('Space');
  await pass(page, 0.5);
  const dive = await snap(page);
  expect(Math.hypot(dive.pos[0] - b.pos[0], dive.pos[2] - b.pos[2])).toBeGreaterThan(1.2);
  const fired = await page.evaluate(() => {
    const g = (window as unknown as { __sb: { world: { soldiers: { hooks: { muzzle: (s: { id: number }) => void } } } } }).__sb;
    let n = 0;
    const f = g.world.soldiers.hooks.muzzle;
    g.world.soldiers.hooks.muzzle = (s) => {
      if (s.id === 0) n++;
      f(s);
    };
    Object.assign(window, { __shots: () => n });
    return n;
  });
  expect(fired).toBe(0);
  await page.mouse.down();
  await pass(page, 0.9);
  await page.mouse.up();
  expect(await page.evaluate(() => (window as unknown as { __shots(): number }).__shots())).toBeGreaterThan(3);
});

test('掩體避傷：匿喺掩體無損，企喺空地會死，再由檢查點重試', async ({ page }) => {
  await launch(page, 'advance');
  const bot = new Bot(page);
  // reach cover on foot, crouch, and ride out a whole sweep
  let s = await bot.run((q) => q.beam.state === 'sweep' && q.crouched && q.exposure < 0.01, 40);
  expect(s.beam.state).toBe('sweep');
  const hp = s.hp;
  await until(page, '掃射完結', (q) => q.beam.state === 'idle', 8);
  s = await snap(page);
  expect(s.exposure, '全身喺掩體後面').toBeLessThan(0.01);
  expect(s.hp, '掩體後面唔應該受傷').toBeGreaterThanOrEqual(hp);
  // step out into the open and wait for the next one
  await page.keyboard.press('KeyC');
  await until(
    page,
    '離開掩體',
    (q) => q.exposure > 0.6,
    20,
    async (q) => {
      await bot.go(q, -1 + (q.pos[0] > 0 ? -1 : 1) * 1.5, q.pos[2] + 5, { sprint: true });
    },
  );
  await bot.hold([]);
  s = await until(page, '空地中光束陣亡', (q) => q.state === 'dead' || q.hp < 60, 30);
  await until(page, '陣亡', (q) => q.state === 'dead', 45);
  s = await snap(page);
  expect(['direct', 'burn']).toContain(s.why);
  await expect(page.getByRole('heading', { name: 'Killed in action' })).toBeVisible({ timeout: 8000 });
  await retry(page);
  await pass(page, 0.2);
  s = await snap(page);
  expect(s).toMatchObject({ state: 'play', phase: 'advance', checkpoint: 'advance', retries: 1 });
  expect(s.hp).toBe(100);
});

test('軌道核彈由護盾正上方直落，彈身細，尾煙幼', async ({ page }) => {
  await launch(page, 'strike');
  const { path, size, smoke } = await page.evaluate(() => {
    const { warhead, particles } = (window as unknown as { __sb: Game }).__sb.world;
    const { body } = warhead;
    body.geometry.computeBoundingBox();
    const size = body.geometry.boundingBox!.getSize(body.position.clone()).multiply(body.scale);
    const smoke: number[] = [], puff = particles.puff;
    particles.puff = (kind, _p, _v, _life, start, end) => {
      if (kind === 'smoke') smoke.push(Math.max(start, end));
    };
    const path = [1, 0.5, 0].map((remaining) => {
      warhead.approach(remaining, 0.05);
      return body.position.toArray();
    });
    particles.puff = puff;
    warhead.hide();
    return { path, size: size.toArray(), smoke };
  });
  for (const [x, , z] of path) expect([x, z]).toEqual([0, WEAPON_Z]);
  expect(path[0][1]).toBeGreaterThan(path[1][1]);
  expect(path[1][1]).toBeGreaterThan(path[2][1]);
  expect(path[2][1]).toBeCloseTo(SHELL.y + SHELL.c);
  expect(Math.max(size[0], size[2])).toBeLessThan(1.5);
  expect(size[1]).toBeLessThan(4);
  expect(Math.max(...smoke)).toBeGreaterThan(0);
  expect(Math.max(...smoke)).toBeLessThan(2);
});

test('一次一枚軌道核彈，背向都全屏閃黃，重試重設，伏低先冇事', async ({ page }) => {
  await launch(page, 'strike');
  const trace = await page.evaluateHandle(() => {
    const g = (window as unknown as { __sb: Game }).__sb;
    const w = g.world, head = w.warhead;
    const approach = head.approach.bind(head), detonate = g.audio.orbitalStrike.bind(g.audio);
    const wave = g.mission['shockRing'].bind(g.mission), render = w.render.bind(w);
    const record = { inbound: 0, explosions: 0, waves: 0, yellow: [] as number[], hud: [] as string[] };
    head.approach = (remaining, dt) => {
      if (!head.body.visible) record.inbound++;
      approach(remaining, dt);
    };
    g.audio.orbitalStrike = () => {
      record.explosions++;
      detonate();
    };
    g.mission['shockRing'] = (radius) => {
      record.waves++;
      wave(radius);
    };
    w.render = () => {
      render();
      if (w.pipe.post.uStrike.value < 1 || record.yellow.length === record.explosions) return;
      const gl = w.pipe.renderer.getContext(), x = gl.drawingBufferWidth, y = gl.drawingBufferHeight;
      const pixels = new Uint8Array(x * y * 4);
      gl.readPixels(0, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let n = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 245 && pixels[i + 1] > 225 && pixels[i + 2] < 150) n++;
      record.yellow.push(n / (x * y));
      record.hud.push(getComputedStyle(document.querySelector('.cover')!).visibility);
    };
    return record;
  });
  const bot = new Bot(page);
  const s = await bot.run((q) => q.t > 13, 30);
  expect(s.hp, '伏喺戰壕').toBe(100);
  expect(s.crouched).toBe(true);
  await pass(page, 6);
  expect(await shield(page)).toMatchObject({ power: 1, weapon: true });
  expect(await trace.jsonValue()).toEqual({ inbound: 1, explosions: 1, waves: 1, yellow: [1], hud: ['hidden'] });
  await page.evaluate(() => (window as unknown as { __sb: Game }).__sb.pause());
  await retry(page);
  expect(await snap(page)).toMatchObject({ phase: 'strike', hp: 100, retries: 1 });
  await page.keyboard.down('KeyS');
  await pass(page, 1.5);
  await page.keyboard.up('KeyS');
  await page.evaluate(() => {
    (window as unknown as { __sb: Game }).__sb.cam.yaw = Math.PI;
  });
  const hit = await until(page, '衝擊波', (q) => q.t > 11.6 || q.state === 'dead', 20);
  expect(hit.hp, '企喺空地會畀衝擊波打傷').toBeLessThan(80);
  expect(Math.cos(hit.yaw)).toBeLessThan(-0.95);
  expect(await trace.jsonValue()).toEqual({ inbound: 2, explosions: 2, waves: 2, yellow: [1, 1], hud: ['hidden', 'hidden'] });
});

test('三個模型精度都保留面罩、護甲同識別燈，企定同蹲低瞄準時雙手扣實握把', async ({ page }) => {
  await launch(page, 'cannon');
  const result = await page.evaluate(({ handL, handR }) => {
    const { world: w, player, cam } = (window as unknown as { __sb: Game }).__sb;
    const soldiers = w.soldiers;
    const materials = soldiers['lods'].slice(0, 3).map(({ geo }) => {
      const data = geo.getAttribute('aData'), ids = new Set<number>();
      for (let i = 0; i < data.count; i++) ids.add(Math.round(data.getW(i) * 255 / 16));
      return [...ids].sort();
    });
    player.spawn(8.5, -136.5, 0);
    player.collectBreaker();
    const pose = player.body.pose, wrist = player.pos.clone(), offset = player.pos.clone();
    let maxGap = 0;
    for (const crouch of [false, true]) {
      player.crouched = crouch;
      for (const pitch of [cam.pitchMin, -0.67, -0.18, 0, 0.36, cam.pitchMax]) {
        cam.pitch = pitch;
        for (let i = 0; i < 50; i++) player.update(1 / 60);
        soldiers.solve(player.body);
        for (const [bone, grip] of [[handL, pose.gripL!], [handR, pose.gripR!]] as const) {
          wrist.fromArray(soldiers.rig.P[bone]).add(offset.fromArray(grip.hand).setLength(0.092));
          maxGap = Math.max(maxGap, wrist.distanceTo(offset.fromArray(grip.p)));
        }
      }
    }
    return { materials, maxGap };
  }, B);
  for (const ids of result.materials) expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(result.maxGap, '掌心同握把相差少過一厘米').toBeLessThan(0.01);
});

test('要行近先可以攞槍，鬆手取消蓄力，射失唔扣電池', async ({ page }) => {
  await launch(page, 'cannon');
  await page.keyboard.press('KeyE');
  await pass(page, 0.2);
  expect((await snap(page)).stance).toBe('free');
  await page.evaluate(() => {
    const g = (window as unknown as { __sb: Game }).__sb;
    const pickup = g.world.breaker.pickup;
    g.player.spawn(pickup.x, pickup.z + 1.7, Math.PI);
    g.cam.pitch = 0.4;
  });
  await page.keyboard.press('KeyE');
  await until(page, '攞破盾槍', (q) => q.stance === 'breaker', 2);
  await page.mouse.down();
  await until(page, '充緊電', (q) => q.cannon.charge > 0.4, 2);
  await page.mouse.up();
  await until(page, '取消充電', (q) => q.cannon.charge === 0, 2);
  expect((await snap(page)).cannon.recoil).toBe(0);
  await page.mouse.down();
  await until(page, '背住護盾開火', (q) => q.cannon.recoil > 0, 3);
  await page.mouse.up();
  const battery = () => page.evaluate(() => (window as unknown as { __sb: Game }).__sb.world.breaker.cells);
  await expect(page.locator('.cells i.full')).toHaveCount(2);
  expect(await battery()).toBe(2);
  await expect(page.locator('.cells i.full')).toHaveCount(3);
  expect(await battery()).toBe(3);
  const q = await snap(page);
  expect(q.stance).toBe('breaker');
  expect(q.cannon.shots).toBe(0);
  expect(q.cannon.target).toBeFalsy();
  expect((await shield(page)).crack).toBe(0);
});

test('手提破盾槍：邊行邊充能，三發命中後護盾再埋口，避開反擊', async ({ page }) => {
  await launch(page, 'cannon');
  const bot = new Bot(page);
  let peak = 0, recoil = 0, charge = 0, speed = 0;
  const s = await bot.run(
    (q) => q.cannon.shots >= 3 && q.beam.lock,
    60,
    async (q) => {
      if (q.stance === 'breaker' && q.cannon.charge > 0.55) speed = Math.max(speed, q.speed);
      charge = Math.max(charge, q.cannon.charge);
      recoil = Math.max(recoil, q.cannon.recoil);
      peak = Math.max(peak, (await shield(page)).crack);
    },
  );
  expect(s.cannon.shots).toBe(3);
  expect(s.stance, '第三發命中即刻換返步槍').toBe('free');
  expect(charge).toBeGreaterThan(0.9);
  expect(recoil).toBeGreaterThan(0.72);
  expect(speed).toBeGreaterThan(1);
  expect(speed).toBeLessThan(1.8);
  const target = s.cannon.target!;
  const rings = () => page.evaluate(() => (window as unknown as { __sb: Game }).__sb.world.terrain.retaliation.toArray());
  const projected = await rings();
  expect(projected.slice(0, 3)).toEqual(target);
  expect(projected[3]).toBeGreaterThan(0);
  expect(Math.hypot(target[0] - s.cannon.x, target[2] - s.cannon.z)).toBeGreaterThan(2.35);
  peak = Math.max(peak, (await shield(page)).crack);
  expect(peak, '第三發要打到護盾裂開').toBeGreaterThan(0.9);
  expect((await shield(page)).crack, '護盾自己埋返口').toBeLessThan(0.7);
  const e = await bot.run((q) => q.phase === 'haul' || q.state === 'dead', 25);
  expect(e.state).toBe('play');
  expect(e.phase).toBe('haul');
  expect(e.cannon.wrecked).toBe(true);
  expect(e.cannon.target).toEqual(target);
  expect(Math.hypot(e.pos[0] - target[0], e.pos[2] - target[2])).toBeGreaterThan(RETALIATION.reach);
  expect((await rings())[3]).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __sb: Game }).__sb.player.body.pose.gun)).toBe(true);
  expect((await shield(page)).crack).toBeLessThan(0.05);
  await page.mouse.down();
  await page.waitForFunction(() => (window as unknown as { __sb: Game }).__sb.player['shotT'] > 0, null, { timeout: 5000 });
  await page.mouse.up();
});

test('留喺最後開火位置會畀主炮炸死，重試就重設破盾槍', async ({ page }) => {
  await launch(page, 'cannon');
  const bot = new Bot(page);
  await bot.run((q) => q.beam.lock, 60);
  await bot.hold([]);
  const s = await until(page, '反擊', (q) => q.state === 'dead', 15);
  expect(s.why).toBe('cannon');
  await retry(page);
  await pass(page, 0.2);
  expect(await snap(page)).toMatchObject({
    state: 'play', checkpoint: 'cannon', hp: 100, stance: 'free',
    cannon: { shots: 0, charge: 0, recoil: 0, wrecked: false }, beam: { lock: false },
  });
});

test('護盾同武器係同一個豎直橄欖形輪廓，唔係球形', async ({ page }) => {
  await launch(page, 'haul');
  const r = await page.evaluate(() => {
    type P = { x: number; y: number; z: number };
    type Pos = { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number };
    const w = (
        window as unknown as {
          __sb: {
            world: {
              weapon: { near: { geometry: { attributes: { position: Pos } } }; body: { scale: P; position: P } };
              shield: { constructor: { at(b: number, y: number): P; depth(p: P): number; cast(o: P, d: P): number | null } };
            };
          };
        }
      ).__sb.world,
      S = w.shield.constructor,
      model = w.weapon.near.geometry.attributes.position,
      { scale: size, position: offset } = w.weapon.body,
      p = {
        count: model.count,
        getX: (i: number) => model.getX(i) * size.x,
        getY: (i: number) => model.getY(i) * size.y + offset.y,
        getZ: (i: number) => model.getZ(i) * size.z,
      },
      axis = S.at(0, 1e4).z;
    // half widths at the same fractions of height, stone against shield
    const wall = (y: number) => S.at(0, y).z - axis;
    let lo = 1e9,
      hi = -1e9,
      a = 1e9,
      b = -1e9;
    for (let i = 0; i < p.count; i++) {
      lo = Math.min(lo, p.getY(i));
      hi = Math.max(hi, p.getY(i));
    }
    for (let y = -300; y < 500; y += 0.5)
      if (wall(y) > 0) {
        a = Math.min(a, y);
        b = Math.max(b, y);
      }
    const rows = [-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8].map((u) => {
      let w0 = 0;
      for (const t of [0, 0.8, 1.6, 2.4]) {
        let m = 1e9,
          n = -1e9;
        for (let i = 0; i < p.count; i++)
          if (Math.abs(p.getY(i) - (lo + hi) / 2 - (u * (hi - lo)) / 2) < 0.8) {
            const d = p.getX(i) * Math.cos(t) + p.getZ(i) * Math.sin(t);
            m = Math.min(m, d);
            n = Math.max(n, d);
          }
        w0 += (n - m) / 8;
      }
      return [w0, wall((a + b) / 2 + (u * (b - a)) / 2)];
    });
    const scale = (b - a) / (hi - lo),
      o = { x: 10, y: 3, z: -138 },
      aim = (x: number, y: number) => {
        const d = { x: x - o.x, y: y - o.y, z: axis - o.z },
          l = Math.hypot(d.x, d.y, d.z);
        return S.cast(o, { x: d.x / l, y: d.y / l, z: d.z / l });
      };
    return {
      scale,
      height: hi - lo,
      tall: (b - a) / (2 * wall((a + b) / 2)),
      rows: rows.map(([s, h]) => h / s / scale),
      ground: wall(0),
      flank: S.depth({ x: 100, y: 110, z: axis }),
      core: S.depth({ x: 0, y: 100, z: axis }),
      hit: aim(0, 60),
      wide: aim(115, 60),
    };
  });
  for (const k of r.rows) expect(k, '每個高度嘅闊度都係武器嘅同一倍數').toBeCloseTo(1, 1);
  expect(r.height, '放大後武器高度').toBeGreaterThan(250);
  expect(r.scale).toBeGreaterThan(1.4);
  expect(r.tall, '高度係闊度兩倍半以上').toBeGreaterThan(2.5);
  expect(r.core, '武器成個喺盾入面').toBeGreaterThan(30);
  expect(r.flank, '以前球形包住嘅兩側而家喺盾外').toBeLessThan(-20);
  expect(r.ground, '盾腳落到地，炸彈要由地面拖過').toBeGreaterThan(25);
  expect(r.hit).toBeGreaterThan(100);
  expect(r.wide, '瞄偏就打唔中').toBeNull();
});

interface Vec {
  x: number;
  y: number;
  z: number;
  clone(): Vec;
  set(x: number, y: number, z: number): Vec;
  add(v: Vec): Vec;
  sub(v: Vec): Vec;
  addScaledVector(v: Vec, k: number): Vec;
  divideScalar(k: number): Vec;
  normalize(): Vec;
  distanceTo(v: Vec): number;
  applyQuaternion(q: object): Vec;
  project(c: object): Vec;
  unproject(c: object): Vec;
}

test('名稱：行星叫 Enfeil，武器叫 Okimora', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('First wave onto Enfeil. Okimora hovers at the far end of the beach')).toBeVisible({ timeout: 60_000 });
});

test('文字表：三種語言齊全，冇溝亂', () => {
  const han = /[\u3400-\u9fff]/;
  // characters that only turn up when one Chinese column has leaked into the other
  const spoken = /[佢嘅喺咗唔嗰啲嚟冇搵撳攞嘢淨係畀]/,
    simplified = /[们这说时对开战载护达轨击发队热动离紧轻]/,
    traditional = /[們這說時對開戰載護達軌擊發隊熱動離緊輕]/;
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).join();
  for (const [key, [en, yue, zh]] of Object.entries(TEXT)) {
    for (const s of [en, yue, zh]) expect(s.trim().length, key).toBeGreaterThan(0);
    expect(en, key).not.toMatch(han);
    expect(yue, key).not.toMatch(simplified);
    expect(zh, key).not.toMatch(traditional);
    expect(zh, key).not.toMatch(spoken);
    expect([holes(yue), holes(zh)], key).toEqual([holes(en), holes(en)]);
  }
  expect(syllables('Hold on tight.')).toBe(3);
  expect(syllables('捉實扶手。')).toBe(4);
});

test('語言：預設英文，可以轉繁體粵語同簡體中文，即時轉晒，重開都記得', async ({ page }) => {
  await page.goto('/?telemetry');
  await page.waitForFunction(() => '__sb' in window, null, { timeout: 60_000 });
  const root = page.locator('html'),
    pick = (name: string) => page.getByRole('group').getByRole('button', { name }).click(),
    // everything on screen except the names of the languages themselves
    seen = async () => LANGS.reduce((s, [, name]) => s.replace(name, ''), await page.locator('#ui').innerText());
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('STONE BURNER: The Landing');
  expect(await seen()).not.toMatch(/[\u3400-\u9fff]/);
  const words = [
    ['繁體粵語', 'yue-Hant', '開始任務', '已暫停', '跟部隊衝上灘頭', '有掩護'],
    ['简体中文', 'zh-Hans', '开始任务', '已暂停', '跟随部队冲上滩头', '有掩护'],
    ['English', 'en', 'Start mission', 'Paused', 'Follow your unit up the beach', 'In cover'],
  ];
  for (const [name, tag, start] of words) {
    await pick(name);
    await expect(root).toHaveAttribute('lang', tag);
    await expect(page.getByRole('button', { name: start })).toBeVisible();
    await expect(page.getByRole('button', { name })).toBeFocused();
  }
  // in the middle of the mission: the menu, the readouts behind it and the radio all follow
  await page.getByRole('button', { name: 'Start mission' }).click();
  await page.evaluate(() => (window as unknown as { __sb: { begin(c: string): void } }).__sb.begin('advance'));
  await expect(page.locator('.radio')).toHaveText('Squad leaderGo! Get clear of the craft!');
  await page.evaluate(() => (window as unknown as { __sb: { pause(): void } }).__sb.pause());
  await page.getByLabel('Volume').fill('0.35');
  for (const [name, , , paused, goal] of words) {
    await pick(name);
    await expect(page.getByRole('heading', { name: paused })).toBeVisible();
    await expect(page.locator('.obj b')).toHaveText(goal);
    await expect(page.locator('#v')).toHaveValue('0.35');
  }
  await pick('简体中文');
  await expect(page.locator('.radio')).toHaveText('小队长冲！离开登陆艇！');
  await page.reload();
  await expect(page.getByRole('button', { name: '开始任务' })).toBeVisible({ timeout: 60_000 });
  await expect(root).toHaveAttribute('lang', 'zh-Hans');
});

/** Mean brightness 0-255 of boxes of the finished picture, given by world points at their middles and a half size in metres; three numbers each. */
const patches = (p: Page, at: [number, number, number, number][]) =>
  p.evaluate((at) => {
    const g = (window as any).__sb,
      cam = g.world.cam,
      V = cam.position.constructor,
      k = document.createElement('canvas'),
      x = k.getContext('2d', { willReadFrequently: true })!;
    g.last = performance.now();
    Object.getPrototypeOf(g).frame.call(g, performance.now());
    k.width = g.canvas.width;
    k.height = g.canvas.height;
    x.drawImage(g.canvas, 0, 0);
    return at.map(([a, b, c, r]) => {
      const v = new V(a, b, c),
        half = Math.max(2, Math.round((r * k.height) / 2 / Math.tan((cam.fov * Math.PI) / 360) / v.distanceTo(cam.position)));
      v.project(cam);
      const d = x.getImageData(
          Math.round((v.x * 0.5 + 0.5) * k.width) - half,
          Math.round((0.5 - v.y * 0.5) * k.height) - half,
          half * 2,
          half * 2,
        ).data,
        s = [0, 0, 0];
      for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += (d[i] * 4) / d.length;
      return s;
    });
  }, at);
/** Fix the camera on the field with nobody shooting and no mission running. */
const pose = (p: Page, eye: [number, number, number], look: [number, number, number], fov: number) =>
  p.evaluate(
    ([eye, look, fov]) => {
      const g = (window as any).__sb,
        V = g.world.cam.position.constructor;
      g.mission.update = () => {};
      g.player.stance = 'locked';
      g.player.invulnerable = true;
      g.world.soldiers.all[0].visible = false;
      g.director.active = false;
      g.director.harass = 0;
      g.world.pipe.post.uLens.value = 0;
      g.cam.cine = { p: new V(...eye), look: new V(...look), fov };
      const aim = Object.getPrototypeOf(g.cam).update.bind(g.cam);
      g.cam.update = (dt: number, m: number) => {
        g.world.shake.reset();
        aim(dt, m);
      };
    },
    [eye, look, fov] as const,
  );
const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The smoke at the ports by itself: one instant drawn with it and without it. Its steepest edge against its own brightness, the share of it that is one solid slab, and where its middle lies, in picture heights. */
const plume = (p: Page) =>
  p.evaluate(() => {
    const g = (window as any).__sb,
      { pipe, smoke } = g.world,
      k = document.createElement('canvas'),
      x = k.getContext('2d', { willReadFrequently: true })!,
      W = (k.width = g.canvas.width),
      H = (k.height = g.canvas.height);
    const grab = (on: boolean) => {
      smoke.mesh.visible = on;
      pipe.frame = 0;
      g.world.render();
      x.drawImage(g.canvas, 0, 0);
      return x.getImageData(0, 0, W, H).data;
    };
    const a = grab(true),
      b = grab(false),
      d = new Float32Array(W * H),
      on: number[] = [];
    smoke.mesh.visible = true;
    for (let i = 0; i < d.length; i++) {
      d[i] = a[i * 4 + 1] - b[i * 4 + 1];
      if (d[i] > 4 && i > W && i < d.length - W && i % W && (i + 1) % W) on.push(i);
    }
    const at = (v: number[], q: number) => v.sort((m, n) => m - n)[Math.floor(v.length * q)],
      full = at(
        on.map((i) => d[i]),
        0.98,
      );
    const slope = on.map((i) => {
      let u = 0,
        v = 0;
      for (const o of [-1, 0, 1]) {
        u += d[i + o * W + 1] - d[i + o * W - 1];
        v += d[i + W + o] - d[i - W + o];
      }
      return Math.hypot(u, v) / 6;
    });
    const all = on.reduce((m, i) => m + d[i], 0) * H;
    return {
      edge: at(slope, 0.99) / full,
      solid: on.filter((i) => d[i] > full * 0.6).length / on.length,
      x: on.reduce((m, i) => m + (i % W) * d[i], 0) / all,
      y: on.reduce((m, i) => m + Math.floor(i / W) * d[i], 0) / all,
    };
  });

test('炮口：開火有強光同火花，停火之後煙霧輕柔半透，隨風飄走，幾秒先散', async ({ page }) => {
  await launch(page, 'advance');
  await pose(page, [8, 3, -196], [0, 50, -345], 24);
  await page.waitForTimeout(2500);
  const port = await page.evaluate(() => {
    const g = (window as any).__sb,
      p = g.world.weapon.ports[0].at,
      fx = g.world.particles,
      spark = fx.spark.bind(fx);
    const n = { sparks: 0 };
    Object.assign(window, { __n: n });
    fx.spark = (at: { distanceTo(q: unknown): number }, ...rest: unknown[]) => {
      if (at.distanceTo(p) < 1) n.sparks++;
      spark(at, ...rest);
    };
    return [p.x, p.y, p.z] as [number, number, number];
  });
  const mouth = [...port, 3] as [number, number, number, number],
    above = [port[0], port[1] + 9, port[2] + 3, 5] as [number, number, number, number];
  const calm = (await patches(page, [mouth, above])).map(lum);
  await page.evaluate(() => {
    const g = (window as any).__sb,
      d = g.director;
    d.active = true;
    d.coolRange = [60, 60];
    d.begin(new g.world.cam.position.constructor(20, 0, -90));
    d.t = d.chargeTime - 0.05;
  });
  let peak = 0;
  const state = () => page.evaluate(() => (window as any).__sb.director.state as string);
  while ((await state()) !== 'idle') peak = Math.max(peak, lum((await patches(page, [mouth]))[0]));
  expect(peak - calm[0], '開火嗰陣炮口光過平時幾多（0–255）').toBeGreaterThan(110);
  expect(await page.evaluate(() => (window as any).__n.sparks), '火花').toBeGreaterThan(150);
  const smoke: number[] = [];
  let soft = await plume(page);
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(700);
    smoke.push(lum((await patches(page, [above]))[0]) - calm[1]);
    if (i === 2) soft = await plume(page);
  }
  expect(smoke[1], `停火一秒半，炮口上面已經有煙：${smoke.map((v) => v.toFixed(0))}`).toBeGreaterThan(9);
  expect(Math.max(...smoke), `煙要夠濃先見到：${smoke.map((v) => v.toFixed(0))}`).toBeGreaterThan(14);
  expect(soft.edge, '煙嘅邊緣要柔和').toBeLessThan(0.1);
  expect(soft.solid, '煙係一絲絲，唔係一嚿實心').toBeLessThan(0.5);
  await page.waitForTimeout(4000);
  const later = await plume(page);
  expect(Math.hypot(later.x - soft.x, later.y - soft.y), '煙會隨風飄').toBeGreaterThan(0.03);
  await page.waitForTimeout(10_000);
  expect(Math.abs(lum((await patches(page, [above]))[0]) - calm[1]), '煙最後會散').toBeLessThan(6);
});

test('灰霧：灰色，近地最濃，遠處嘅 Okimora 朦朧但係仲睇到，腳下同掩體清楚', async ({ page }) => {
  await launch(page, 'advance');
  await pose(page, [-1, 3.2, 6], [0, 46, -345], 59);
  await page.waitForTimeout(2500);
  const heights = [36, 60, 100, 140],
    z = -345 + 27;
  // the stone and the open sky beside it, at a few heights; then fog on the horizon and mud close by
  const s = await patches(page, [
    ...heights.map((y) => [0, y, z, 5] as [number, number, number, number]),
    ...heights.map((y) => [-78, y, z, 5] as [number, number, number, number]),
    [-150, 8, z, 4],
    [0.5, 0.4, -4, 0.8],
  ]);
  const l = s.map(lum),
    contrast = heights.map((_, i) => 1 - l[i] / l[i + 4]);
  expect(contrast[0], '底部沒入霧入面').toBeLessThan(0.15);
  expect(contrast[3], '上半截仲認得出輪廓').toBeGreaterThan(0.15);
  expect(contrast[2]).toBeGreaterThan(contrast[1]);
  expect(contrast[1]).toBeGreaterThan(contrast[0]);
  expect(contrast[3], '隔住霧唔會係全黑剪影').toBeLessThan(0.6);
  const fog = s[8];
  expect((Math.max(...fog) - Math.min(...fog)) / lum(fog), '霧係灰色').toBeLessThan(0.12);
  expect(l[8] - l[9], '腳下嘅泥地冇畀霧遮住').toBeGreaterThan(40);
});

test('降落：艙門打開之前，火同雨都入唔到登陸艇，鏡頭唔會穿牆', async ({ page }) => {
  await launch(page);
  await expect(page.getByText('sixty seconds to Enfeil')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(TEXT.r2[0])).toBeVisible({ timeout: 20_000 });
  /** Draws only fire, sparks, bolts and rain, then counts how much of the closed bay's walls they cover. `bare` takes the shelter away, to prove the measure would notice. */
  const look = (yaw: number, bare = false, step = 5) =>
    page.evaluate(
      ([yaw, bare, step]) => {
        type Target = object;
        const g = (
            window as unknown as {
              __sb: {
                cam: { yaw: number; update(dt: number, moving: number): void };
                mission: { craft: { c: { p: Vec; q: { clone(): { invert(): object } }; ramp: number } } };
                world: {
                  cam: { position: Vec };
                  scene: object;
                  focus: object;
                  rain: { update(p: Vec, dt: number): void };
                  pipe: {
                    width: number;
                    height: number;
                    hdr: Target;
                    fxScene: { traverse(f: (o: { material?: { uniforms?: { uRoof?: { value: Vec } } } }) => void): void };
                    render(scene: object, cam: object, focus: object): void;
                    renderer: {
                      setRenderTarget(t: Target): void;
                      clear(color: boolean, depth: boolean, stencil: boolean): void;
                      render(scene: object, cam: object): void;
                      readRenderTargetPixels(t: Target, x: number, y: number, w: number, h: number, out: Uint16Array): void;
                    };
                  };
                };
              };
            }
          ).__sb,
          w = g.world,
          p = w.pipe,
          c = g.mission.craft.c,
          facing = g.cam.yaw;
        let roof: Vec | undefined;
        p.fxScene.traverse((o) => (roof ??= o.material?.uniforms?.uRoof?.value));
        const was = roof!.clone();
        if (bare) roof!.set(0, 0, 1);
        g.cam.yaw = yaw;
        g.cam.update(0, 0);
        w.rain.update(w.cam.position, 0);
        p.render(w.scene, w.cam, w.focus);
        p.renderer.setRenderTarget(p.hdr);
        p.renderer.clear(true, true, false);
        p.renderer.render(p.fxScene, w.cam);
        const W = p.width,
          H = p.height,
          px = new Uint16Array(W * H * 4);
        p.renderer.readRenderTargetPixels(p.hdr, 0, 0, W, H, px);
        const half = (h: number) => {
          const e = (h >> 10) & 31,
            m = h & 1023;
          return e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24;
        };
        const inv = c.q.clone().invert(),
          eye = w.cam.position.clone().sub(c.p).applyQuaternion(inv);
        let wall = 0,
          lit = 0;
        for (let y = 1; y < H; y += step)
          for (let x = 1; x < W; x += step) {
            const d = w.cam.position
              .clone()
              .set(((x + 0.5) / W) * 2 - 1, ((y + 0.5) / H) * 2 - 1, 0.5)
              .unproject(w.cam)
              .sub(w.cam.position)
              .normalize()
              .applyQuaternion(inv);
            const t = Math.min(
                ((d.x > 0 ? 1.95 : -1.95) - eye.x) / d.x,
                ((d.y > 0 ? 3.88 : 1.02) - eye.y) / d.y,
                ((d.z > 0 ? 4.1 : -7.55) - eye.z) / d.z,
              ),
              at = eye.clone().addScaledVector(d, t);
            if (at.z < -7.3 && at.y > 2.9) continue; // the window above the hatch
            const i = (y * W + x) * 4;
            wall++;
            if (0.3 * half(px[i]) + 0.6 * half(px[i + 1]) + 0.1 * half(px[i + 2]) > 0.004) lit++;
          }
        roof!.set(was.x, was.y, was.z);
        g.cam.yaw = facing;
        g.cam.update(0, 0);
        return { share: lit / wall, lit, wall, eye: [eye.x, eye.y, eye.z], ramp: c.ramp };
      },
      [yaw, bare, step] as const,
    );
  /** Set the bay alight, the way sparks and fire used to blow through the hull. */
  const kindle = () =>
    page.evaluate(() => {
      const g = (
          window as unknown as {
            __sb: {
              mission: { craft: { c: { p: Vec; q: object; vel: Vec } } };
              world: { particles: { puff(kind: string, p: Vec, v: Vec, life: number, a: number, b: number, o: object): void } };
            };
          }
        ).__sb,
        c = g.mission.craft.c;
      for (let i = 0; i < 12; i++) {
        const p = c.p
          .clone()
          .set((i % 3) - 1, 1.6 + (i % 4) * 0.4, -3.5 - (i % 5) * 0.6)
          .applyQuaternion(c.q)
          .add(c.p);
        g.world.particles.puff('fire', p, c.vel.clone(), 2.5, 0.8, 1.2, { drag: 0, heat: 1.2, alpha: 0.9 });
      }
    });
  let worst = 0;
  // plasma until 24 s, then storm; the hatch starts to drop at 38
  for (const t of [16, 19, 22, 29, 32, 35, 37.4]) {
    await until(page, `降落第 ${t} 秒`, (s) => s.t >= t, 60);
    for (const yaw of [0, -0.6, 0.5, 1.4]) {
      const q = await look(yaw);
      expect(q.ramp, '艙門仲未開').toBe(0);
      expect(q.wall, '睇到嘅艙壁夠多先量得準').toBeGreaterThan(5000);
      expect(Math.abs(q.eye[0]), '鏡頭喺兩邊艙壁之間').toBeLessThan(1.6);
      expect(q.eye[1]).toBeLessThan(3.3);
      worst = Math.max(worst, q.share);
    }
    // what the same frame would show without the shelter
    if (t === 19) {
      await kindle();
      await pass(page, 0.2);
      expect((await look(0)).share, '艙內起火都唔會畫出嚟').toBeLessThan(0.0005);
      expect((await look(0, true)).share, '冇遮擋就見到火，證明量度有效').toBeGreaterThan(0.05);
    }
    if (t === 32) {
      expect((await look(0, true, 2)).lit, '冇遮擋就見到雨，證明量度有效').toBeGreaterThan(10);
      expect((await look(0, false, 2)).lit, '有遮擋就一滴雨都冇').toBe(0);
    }
  }
  expect(worst, '艙壁上面有火或者雨嘅面積').toBeLessThan(0.0005);
});

test('Okimora：六個細小發射口上下排開，光束離口先散開，同時打地面部隊同後續登陸艇', async ({ page }) => {
  await launch(page, 'advance');
  await page.evaluate(() => {
    interface Bolt {
      a: Vec;
      d: Vec;
      range: number;
      port: number;
    }
    const g = (
        window as unknown as {
          __sb: {
            player: { invulnerable: boolean };
            director: {
              shoot(group: number, port: number, aim: Vec, k: { deep: number }, delay?: number): void;
              wreck(c: { p: Vec }): void;
              update(dt: number, v: object | null): void;
            };
            world: {
              cam: object;
              bolts: { live: Bolt[] };
              weapon: {
                ports: { at: Vec }[];
                body: { scale: { x: number } };
                bores: { mesh: { geometry: { boundingSphere: { radius: number } | null; computeBoundingSphere(): void } } }[];
              };
            };
          };
        }
      ).__sb,
      w = g.world,
      { ports, bores } = w.weapon,
      far = 9e9,
      air = ports.map(() => far),
      ground = ports.map(() => far);
    /** The last few bolts each port has sent at one spot, and that spot. */
    const burst: Bolt[][] = ports.map(() => []),
      mark: (Vec | undefined)[] = ports.map(() => undefined);
    let newest: Bolt | undefined;
    for (const b of bores) b.mesh.geometry.computeBoundingSphere();
    const R = {
      at: ports.map((p) => [p.at.x, p.at.y]),
      bore: w.weapon.body.scale.x * Math.max(...bores.map((b) => b.mesh.geometry.boundingSphere!.radius)),
      off: 0,
      near: ports.map(() => 0),
      wide: ports.map(() => 0),
      most: 0,
      both: 0,
      downed: 0,
      seen: 0,
    };
    Object.assign(window, { __fire: R });
    g.player.invulnerable = true;
    const shoot = g.director.shoot.bind(g.director),
      wreck = g.director.wreck.bind(g.director),
      update = g.director.update.bind(g.director);
    g.director.shoot = (group, port, aim, k, delay) => {
      (k.deep ? ground : air)[port] = 0;
      const to = aim.clone();
      shoot(group, port, aim, k, delay);
      const b = w.bolts.live[w.bolts.live.length - 1];
      if (!b || b === newest || b.port !== port) return;
      newest = b;
      R.off = Math.max(R.off, b.a.distanceTo(ports[port].at));
      if ((mark[port]?.distanceTo(to) ?? 0) > 12) burst[port] = []; // swung on to something else
      mark[port] = to;
      const q = burst[port];
      q.push(b);
      if (q.length > 9) q.shift();
      if (q.length < 7) return;
      // how far apart they are, just out of the bore and at the far end
      const spread = (r: number) => {
        const p = q.map((b) => b.a.clone().addScaledVector(b.d, r)),
          mid = p.reduce((m, v) => m.add(v), to.clone().set(0, 0, 0)).divideScalar(p.length);
        return Math.max(...p.map((v) => v.distanceTo(mid)));
      };
      R.near[port] = Math.max(R.near[port], spread(8));
      R.wide[port] = Math.max(R.wide[port], spread(Math.min(...q.map((b) => b.range))));
    };
    g.director.wreck = (c) => {
      if (c.p.y > 8) {
        R.downed++;
        const v = c.p.clone().project(w.cam);
        if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) R.seen++;
      }
      wreck(c);
    };
    g.director.update = (dt, v) => {
      update(dt, v);
      ports.forEach((_, i) => {
        air[i] += dt;
        ground[i] += dt;
      });
      const up = air.filter((t) => t < 0.1).length,
        down = ground.filter((t) => t < 0.1).length;
      R.most = Math.max(R.most, up + down);
      if (up && down) R.both += dt;
    };
  });
  const read = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __fire: {
              at: number[][];
              bore: number;
              off: number;
              near: number[];
              wide: number[];
              most: number;
              both: number;
              downed: number;
              seen: number;
            };
          }
        ).__fire,
    );
  const before = await snap(page);
  await page.keyboard.down('KeyW');
  await pass(page, 5);
  await page.keyboard.up('KeyW');
  let r = await read();
  await until(
    page,
    '所有發射口開過火，兩架登陸艇喺眼前畀佢打落',
    () => r.seen >= 2 && r.both > 6 && r.wide.every((v) => v > 0),
    70,
    async () => void (r = await read()),
  );
  const x = r.at.map((p) => p[0]),
    y = r.at.map((p) => p[1]);
  expect(y).toHaveLength(6);
  for (let i = 1; i < y.length; i++) expect(y[i] - y[i - 1], '一個疊一個').toBeGreaterThan(12);
  expect(Math.max(...x) - Math.min(...x)).toBeLessThan((y[5] - y[0]) / 4);
  expect(r.bore, '發射口半徑要細過武器闊度嘅 4%').toBeLessThan(STONE.a * 2 * 0.04);
  expect(r.off, '每一發都由發射口同一點出嚟').toBeLessThan(0.3);
  r.near.forEach((n, i) => {
    expect(n, `發射口 ${i} 出口位未散開`).toBeLessThan(1.5);
    expect(r.wide[i], `發射口 ${i} 去到遠處先散開`).toBeGreaterThan(n * 6);
  });
  expect(r.most, '幾個發射口一齊開火').toBeGreaterThanOrEqual(3);
  expect((await snap(page)).casualties - before.casualties, '地面部隊傷亡').toBeGreaterThan(8);
});

test('放大後六個炮口同模型對位，碎片由原位散開再落地', async ({ page }) => {
  await launch(page, 'haul');
  const r = await page.evaluate(() => {
    const w = (window as unknown as { __sb: Game }).__sb.world;
    const stone = w.weapon, body = stone['body'], shards = stone['shards'];
    const errors = stone.ports.map((p, i) => p.at.distanceTo(stone['bores'][i].mesh.getWorldPosition(p.at.clone())));
    let hits = 0;
    stone.onImpact = () => hits++;
    stone.breakUp();
    stone.update(0, w.cam.position);
    const aligned = shards.every((s) => s.mesh.scale.equals(body.scale) &&
      s.mesh.position.distanceTo(s.home.clone().applyMatrix4(body.matrix)) < 1e-5);
    for (let i = 0; i < 720; i++) stone.update(1 / 60, w.cam.position);
    return { errors, aligned, hits, count: shards.length, landed: shards.every((s) => s.landed) };
  });
  expect(r.errors).toHaveLength(6);
  expect(Math.max(...r.errors)).toBeLessThan(1e-5);
  expect(r.aligned).toBe(true);
  expect(r.count).toBe(12);
  expect(r.hits).toBe(r.count);
  expect(r.landed).toBe(true);
});

test('激光火點跟住艇身同護甲走，重複命中合併，回收艇位唔會帶火', async ({ page }) => {
  await launch(page, 'advance');
  const r = await page.evaluate(() => {
    const { world: w, director: d, player } = (window as unknown as { __sb: Game }).__sb;
    w.soldiers.clear(1);
    w.ships.clear();
    w.blasts.reset();
    w.particles.reset();
    const c = w.ships.spawn()!;
    c.p.copy(player.pos);
    c.p.z += 30;
    c.q.identity();
    const a = w.weapon.ports[2].at, at = c.p.clone().add(c.p.clone().set(6, 3, -7.95));
    const ray = at.clone().sub(a).normalize();
    d['cook'] = 10;
    for (let i = 0; i < 5; i++) d['land'](at, a, ray, 1, c, false);
    const fires = w.blasts['fires'], spots = fires.length, scar = fires[0];
    c.p.y += 3;
    c.q.setFromAxisAngle(ray.clone().set(0, 1, 0), 0.6);
    const local = ray.clone().set(6, 3, -8.11);
    const s = w.soldiers.all[1];
    w.soldiers.place(s, player.pos.x + 2, player.pos.z, 0);
    w.soldiers.down(s, 3, 5, 2);
    d['armourHit'](s, ray);
    const soldier = fires.find((f) => f.owner === s)!;
    const before = soldier.p.clone();
    const initial = [w.particles.sparks.next, w.particles.puffs.next];
    for (let i = 0; i < 15; i++) {
      w.soldiers.update(1 / 60, player.pos, d.threat);
      w.blasts.update(1 / 60);
    }
    const follow = scar.p.distanceTo(local.applyQuaternion(c.q).add(c.p));
    const moved = before.distanceTo(soldier.p);
    const evolving = w.particles.sparks.next > initial[0] && w.particles.puffs.next > initial[1];
    for (let i = 0; i < 180; i++) w.blasts.update(1 / 60);
    const onlyShip = fires.length === 1 && fires[0] === scar;
    c.active = false;
    const reused = w.ships.spawn() === c;
    w.blasts.update(1 / 60);
    return { spots, follow, moved, evolving, onlyShip, reused, left: fires.length };
  });
  expect(r).toMatchObject({ spots: 1, evolving: true, onlyShip: true, reused: true, left: 0 });
  expect(r.follow).toBeLessThan(1e-5);
  expect(r.moved).toBeGreaterThan(0.1);
});

test('拖行：拾起、變慢、放低，太快穿盾會彈開，慢行先過到', async ({ page }) => {
  await launch(page, 'haul2');
  const k = page.keyboard;
  await page.evaluate(
    (edge) => {
      const g = (
        window as unknown as {
          __sb: {
            world: { sled: { place(x: number, z: number): void } };
            player: { spawn(x: number, z: number, y: number): void };
            director: { harass: number; cool: number; active: boolean };
          };
        }
      ).__sb;
      g.world.sled.place(0.4, edge + 7);
      g.player.spawn(0.6, edge + 9.4, 0);
      g.director.cool = 60;
    },
    (await snap(page)).shield,
  );
  await pass(page, 0.15);
  await k.press('KeyE');
  let s = await until(page, '拾起拖帶', (q) => q.stance === 'haul', 3);
  await pass(page, 0.9);
  const z0 = (await snap(page)).sled.z;
  await k.down('KeyW');
  await pass(page, 1.8);
  s = await snap(page);
  expect(s.speed, '拖住炸彈行得慢').toBeLessThan(2.6);
  expect(s.sled.z, '炸彈跟住行').toBeLessThan(z0 - 1);
  await k.up('KeyW');
  await k.press('KeyE');
  await pass(page, 0.1);
  s = await snap(page);
  expect(s.stance).toBe('free');
  const rest = s.sled.z;
  await pass(page, 0.5);
  expect((await snap(page)).sled.z).toBeCloseTo(rest, 1);
  await k.press('KeyE');
  await until(page, '再拾起', (q) => q.stance === 'haul', 3);
  await k.down('KeyW');
  await k.down('ShiftLeft');
  const hurt = await until(page, '衝盾反彈', (q) => q.hp < 95, 25);
  expect(hurt.phase).toBe('breach');
  await k.up('ShiftLeft');
  s = await until(
    page,
    '慢行穿盾',
    (q) => q.phase === 'under',
    40,
    async (q) => {
      if (q.stance === 'free') await k.press('KeyE');
    },
  );
  await k.up('KeyW');
  expect(s.sled.z).toBeLessThan(s.shield);
});

test('武器底部：拖得太耐會失敗，可以由護盾入面重試', async ({ page }) => {
  await launch(page, 'under');
  const s = await until(page, '放電或者過載', (q) => q.state === 'dead', 120);
  expect(['discharge', 'overload']).toContain(s.why);
  await retry(page);
  await pass(page, 0.2);
  expect(await snap(page)).toMatchObject({ state: 'play', phase: 'under', checkpoint: 'under', hp: 100, retries: 1 });
});

test('暫停、設定同繼續', async ({ page }) => {
  await launch(page, 'advance');
  const esc = async () => {
    await page.evaluate(() => document.exitPointerLock());
    await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  };
  await pass(page, 0.3);
  if (await page.evaluate(() => !!document.pointerLockElement)) await esc();
  else {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  }
  const t = (await snap(page)).t;
  await page.waitForTimeout(500);
  expect((await snap(page)).t).toBe(t);
  await page.getByLabel('Graphics').selectOption('low');
  await page.getByLabel('Volume').fill('0.4');
  await page.getByLabel('Mouse sensitivity').fill('1.5');
  await page.getByLabel('Brightness').fill('1.2');
  const low = await snap(page);
  expect(low.scale).toBeCloseTo(0.66, 2);
  await page.getByRole('button', { name: 'Resume' }).click();
  await pass(page, 0.4);
  expect((await snap(page)).t).toBeGreaterThan(t);
  await page.reload();
  await page.waitForFunction(() => '__sb' in window);
  expect((await snap(page)).scale).toBeCloseTo(0.66, 2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sb-settings')!))).toMatchObject({
    quality: 'low',
    volume: 0.4,
    sens: 1.5,
    bright: 1.2,
  });
  expect(
    await page.evaluate(
      () => (window as unknown as { __sb: { world: { pipe: { post: { uGamma: { value: number } } } } } }).__sb.world.pipe.post.uGamma.value,
    ),
    '亮度要即時生效',
  ).toBe(1.2);
});

test('攞唔到 pointer lock 都轉到視角，滑鼠停喺畫面邊會繼續轉', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
  });
  await launch(page, 'haul');
  await page.mouse.move(640, 360);
  await page.mouse.move(760, 360, { steps: 6 });
  await pass(page, 0.08);
  const a = await snap(page);
  await page.mouse.move(1278, 360, { steps: 12 });
  await pass(page, 0.08);
  const b = await snap(page);
  expect(a.yaw - b.yaw).toBeGreaterThan(0.5);
  await pass(page, 0.7);
  expect(b.yaw - (await snap(page)).yaw).toBeGreaterThan(0.4);
  await page.mouse.move(640, 360, { steps: 10 });
  await pass(page, 0.08);
  const c = await snap(page);
  await pass(page, 0.4);
  expect((await snap(page)).yaw).toBeCloseTo(c.yaw, 2);
});

test.describe('高密度螢幕', () => {
  test.use({ viewport: { width: 1728, height: 990 }, deviceScaleFactor: 2 });
  test('自動畫質：高密度螢幕會加清，畫面慢就降低解像度', async ({ page }) => {
    await launch(page, 'advance');
    const s = await snap(page);
    const ratio = s.size[0] / 1728 / s.scale;
    expect(ratio, '比螢幕嘅 CSS 尺寸更清').toBeGreaterThan(1.1);
    expect(ratio).toBeLessThanOrEqual(1.5);
    await page.evaluate(() => {
      const g = (window as unknown as { __sb: { adapt(ms: number): void } }).__sb;
      for (let i = 0; i < 1000; i++) g.adapt(40);
    });
    const slow = await snap(page);
    expect(slow.size[0], '慢機最低去到六成').toBeLessThan(1728 * 0.62);
    expect(slow.size[0]).toBeGreaterThan(1728 * 0.58);
  });
});

test('掩體鏡頭：見到士兵同武器，岩石貼住鏡頭就轉另一邊膊頭', async ({ page }) => {
  await launch(page, 'advance');
  const r = await page.evaluate(() => {
    const g = (window as any).__sb,
      { world: w, player: p, cam: c } = g,
      V = w.cam.position.constructor;
    g.frame = () => {}; // hold the game still while the camera is posed at every cover spot on the way
    const views: { off: number; near: number; hidden: boolean; weapon: number; left: boolean }[] = [];
    for (const spot of w.field.spots.filter((q: any) => q.path))
      for (const off of [-100, -70, -40, 0, 40, 70, 100]) {
        p.spawn(spot.x, spot.z, 0);
        p.crouched = true;
        for (let i = 0; i < 120; i++) {
          c.want = { side: 0.8, up: 1.45, back: 3, fov: 59 };
          c.yaw = Math.atan2(spot.x, spot.z - w.weapon.eye.z) + (off * Math.PI) / 180;
          c.pitch = off ? 0.05 : 0.16;
          c.target.copy(p.pos);
          c.update(1 / 60, 0);
        }
        const o = w.cam.position.clone();
        let near = 0,
          seen = 0;
        for (let j = 0; j < 9; j++)
          for (let i = 0; i < 16; i++) {
            const d = new V((i + 0.5) / 8 - 1, 1 - (j + 0.5) / 4.5, 0.5).unproject(w.cam).sub(o).normalize();
            if (w.field.ray(o, d, 1.8, 0.03) >= 0) near++;
          }
        for (const y of [20, 45, 70, 95, 120, 145, 165])
          if (w.field.ray(o, new V(0, y, w.weapon.eye.z).sub(o).normalize(), 60, 0.03) < 0) seen++;
        views.push({ off, near: near / 144, hidden: c.cramped, weapon: seen / 7, left: c.shoulder < 0 });
      }
    const share = (f: (v: (typeof views)[0]) => boolean) => views.filter(f).length / views.length,
      facing = views.filter((v) => v.off === 0);
    return {
      crowded: share((v) => v.near > 0.4),
      hidden: share((v) => v.hidden),
      left: share((v) => v.left),
      weapon: facing.reduce((a, v) => a + v.weapon, 0) / facing.length,
    };
  });
  expect(r.crowded, '岩石遮住四成畫面嘅情況').toBeLessThan(0.05);
  expect(r.hidden, '見唔到士兵嘅情況').toBeLessThan(0.04);
  expect(r.weapon, '望向武器時見到嘅部分').toBeGreaterThan(0.6);
  expect(r.left, '有需要先轉左邊').toBeGreaterThan(0.03);
  expect(r.left).toBeLessThan(0.3);
});

test('主炮：企喺空地或者向前衝都避唔到，掩體後面零傷害', async ({ page }) => {
  await launch(page, 'advance');
  const r = await page.evaluate(() => {
    const g = (window as any).__sb,
      { world: w, player: p, director: d } = g,
      step = g.frame.bind(g);
    // the real game logic at 60 steps a second, without drawing it
    g.frame = () => {};
    w.pipe.render = () => {};
    g.input.capture = () => {};
    let clock = 1e7;
    /** One sweep against a soldier who stands still, runs at the gun or crouches; returns the lowest his health went. */
    const sweep = (x: number, z: number, how: 'stand' | 'run' | 'crouch') => {
      g.begin('advance');
      p.spawn(x, z, 0);
      p.crouched = how === 'crouch';
      d.cool = 0.2;
      const n = d.sweeps;
      let low = 100;
      if (how === 'run') for (const k of ['KeyW', 'ShiftLeft']) g.input.down.add(k);
      for (let i = 0; i < 900 && d.sweeps === n && g.state === 'play'; i++) {
        if (how !== 'run') [p.pos.x, p.pos.z] = [x, z];
        g.last = clock;
        step((clock += 1000 / 60));
        low = Math.min(low, p.hp);
      }
      g.input.down.clear();
      return g.state === 'dead' ? 0 : low;
    };
    const sees = (x: number, z: number, crouched: boolean) => {
      p.spawn(x, z, 0);
      p.crouched = crouched;
      return p.look(w.weapon.eye);
    };
    const open: [number, number][] = [];
    for (let z = -24; z > -100; z -= 3)
      for (const x of [-3, 0, 3]) if (sees(x, z, false) > 0.99 && w.field.dist(x, w.terrain.at(x, z) + 0.9, z) > 1.5) open.push([x, z]);
    const cover = w.field.spots.filter((q: any) => q.path && q.z > -110 && sees(q.x, q.z, true) < 0.01);
    const pick = (i: number) => open[Math.floor((i / 24) * open.length)];
    return {
      stand: Array.from({ length: 24 }, (_, i) => sweep(...pick(i), 'stand')),
      run: Array.from({ length: 24 }, (_, i) => sweep(...pick(i), 'run')),
      cover: cover.map((q: any) => sweep(q.x, q.z, 'crouch')) as number[],
    };
  });
  const dead = (a: number[]) => a.filter((v) => v === 0).length / a.length;
  expect(dead(r.stand), '企喺空地陣亡比例').toBeGreaterThan(0.7);
  expect(dead(r.run), '向前衝陣亡比例').toBeGreaterThan(0.1);
  expect(r.cover.length, '灘頭可以匿嘅位').toBeGreaterThan(10);
  expect(Math.min(...r.cover), '掩體後面嘅生命值').toBe(100);
});

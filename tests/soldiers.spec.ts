import { expect } from '@playwright/test';
import type { Game } from '../src/game/game';
import { launch, test, watch } from './harness';

let issues: string[] = [];
test.beforeEach(async ({ page }) => {
  issues = watch(page);
  await launch(page, 'advance');
  await page.evaluate(() => {
    const game = (window as unknown as { __sb: Game }).__sb;
    // Step a single soldier against the beach geometry without combat or reinforcements.
    game.frame = () => {};
    const { soldiers } = game.world;
    soldiers.clear(1);
    soldiers.target = 0;
    soldiers.hooks.step = () => {};
  });
});
test.afterEach(() => {
  expect(issues).toEqual([]);
});

test('衝鋒：繞過岩石、殘骸同停低嘅登陸艇，再行到原定目標', async ({ page }) => {
  const runs = await page.evaluate(() => {
    const { world, player } = (window as unknown as { __sb: Game }).__sb;
    const { soldiers, field, ships } = world;
    const s = soldiers.all[1];
    const run = (name: string, x: number, start: number, goal: number, hz: number) => {
      soldiers.place(s, x, start);
      s.mode = 'advance';
      s.tx = s.lane = x;
      s.tz = goal;
      s.pace = 4.4;
      s.timer = 1;
      let left = 0, right = 0, penetration = 0, stride = 0, frames = 0;
      while (frames < 16 * hz && s.mode === 'advance' && s.tx === x && s.tz === goal) {
        const px = s.x, pz = s.z;
        soldiers.update(1 / hz, player.pos, { on: false, x: 0, z: 0 });
        frames++;
        const q = { x: s.x, z: s.z };
        field.collide(q, s.pose.y, 1.8, 0.36);
        ships.collide(q, 0.36);
        penetration = Math.max(penetration, Math.hypot(q.x - s.x, q.z - s.z));
        stride = Math.max(stride, Math.hypot(s.x - px, s.z - pz));
        left = Math.max(left, x - s.x);
        right = Math.max(right, s.x - x);
      }
      return { name, hz, left, right, stride, penetration, mode: s.mode, same: s.tx === x && s.tz === goal, distance: Math.hypot(s.x - x, s.z - goal) };
    };
    return [60, 20].flatMap((hz) => [
      run('rockA', -3.6, -9, -25, hz),
      run('wreckWall', 5.4, -26, -42, hz),
      run('craft', 0, 32, 0, hz),
    ]);
  });
  for (const r of runs) {
    const label = `${r.name} @ ${r.hz} Hz`;
    expect.soft(r.distance, label).toBeLessThan(0.75);
    expect.soft(r, label).toMatchObject({ same: true, mode: 'cover' });
    expect(Math.max(r.left, r.right), label).toBeGreaterThan(r.name === 'craft' ? 10 : 1);
    expect(Math.min(r.left, r.right), label).toBeLessThan(0.5);
    expect(r.stride, label).toBeLessThan(4.5 / r.hz);
    expect(r.penetration, label).toBeLessThan(0.02);
  }
});

test('預留位置畀艇身擋住，會放返個位出嚟，另揀行得到嘅目標', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { world, player } = (window as unknown as { __sb: Game }).__sb;
    const { soldiers, field, ships } = world;
    // The stern of the craft parked at the landing covers this previously available spot.
    const spot = { x: 0, z: 22, solid: null, low: false, path: false, taken: -1 };
    field.spots.splice(0, field.spots.length, spot);
    soldiers.spawnWave(1, () => [0, 32]);
    const s = soldiers.all[1];
    s.pace = 4.4;
    const reserved = spot.taken === s.id;
    const step = () => soldiers.update(1 / 60, player.pos, { on: false, x: 0, z: 0 });
    for (let i = 0; i < 480 && spot.taken >= 0; i++) step();
    const x = s.tx, z = s.tz;
    for (let i = 0; i < 240 && s.mode === 'advance'; i++) step();
    return {
      reserved, released: spot.taken === -1, blocked: ships.collide({ x, z }, 0.36),
      arrived: s.mode === 'cover' && Math.hypot(s.x - x, s.z - z) < 0.75,
    };
  });
  expect(result).toEqual({ reserved: true, released: true, blocked: false, arrived: true });
});

test('完全郁唔到就唔會原地跑，亦唔會每幀重試繞路', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { world, player } = (window as unknown as { __sb: Game }).__sb;
    const { soldiers } = world;
    soldiers.spawnWave(1, () => [0, 0]);
    const s = soldiers.all[1];
    let checks = 0, steps = 0;
    soldiers.hooks.step = () => steps++;
    soldiers.hulls = (q) => {
      checks++;
      q.x = q.z = 0;
      return true;
    };
    for (let i = 0; i < 60; i++) soldiers.update(1 / 60, player.pos, { on: false, x: 0, z: 0 });
    return { speed: s.pose.speed, steps, checks, moving: Math.hypot(s.vx, s.vz) };
  });
  expect(result.moving).toBeGreaterThan(1);
  expect(result.speed).toBe(0);
  expect(result.steps).toBe(0);
  expect(result.checks).toBeLessThan(60 * 3);
});

test('士兵行到預留嘅掩護位會蹲低，再向敵人開火', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { world, player } = (window as unknown as { __sb: Game }).__sb;
    const { soldiers, field } = world;
    soldiers.front = -20;
    const spot = field.spots.find((c) => c.path && c.solid?.place.kind === 'rockA')!;
    field.spots.splice(0, field.spots.length, spot);
    soldiers.spawnWave(1, () => [spot.x, spot.z + 7]);
    const s = soldiers.all[1];
    let crouched = false, shots = 0;
    soldiers.hooks.muzzle = () => shots++;
    for (let i = 0; i < 720 && !shots; i++) {
      soldiers.update(1 / 60, player.pos, { on: false, x: 0, z: 0 });
      if (s.mode === 'cover' && s.pose.crouch > 0.9) crouched = true;
    }
    return { crouched, shots, reserved: spot.taken === s.id && s.spot === spot, distance: Math.hypot(s.x - spot.x, s.z - spot.z) };
  });
  expect(result).toMatchObject({ crouched: true, shots: 1, reserved: true });
  expect(result.distance).toBeLessThan(1);
});

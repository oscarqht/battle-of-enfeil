import { expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { Bot, snap } from './bot';
import { test, launch, retry, timing, watch, type Timing } from './harness';

test('由太空降落玩到引爆結局，全程真鍵鼠', async ({ page }) => {
  const issues = watch(page);
  const size = process.env.SB_SIZE?.split('x').map(Number),
    quality = process.env.SB_QUALITY;
  if (size) await page.setViewportSize({ width: size[0], height: size[1] });
  if (quality) await page.addInitScript((q) => localStorage.setItem('sb-settings', JSON.stringify({ quality: q })), quality);
  await launch(page);
  const view = page.viewportSize()!;
  const bot = new Bot(page, view.width, view.height);
  const seen: string[] = [];
  const perf: Record<string, Timing & { scale: number }> = {};
  const deaths: { phase: string; why: string }[] = [];
  const t0 = Date.now();
  let shots = 0,
    inside = false,
    towed = 0,
    last = { x: 0, z: 0 };
  const frames = () =>
    page.evaluate(() => {
      const g = (window as unknown as { __sb: { frames: number[] } }).__sb;
      return g.frames.splice(0);
    });
  const close = async (p: string, scale: number) => {
    const f = await frames();
    if (f.length > 30) {
      const old = perf[p];
      if (!old || f.length > old.frames) perf[p] = { ...timing(f), scale };
    }
  };
  await frames();
  for (;;) {
    const s = await bot.run(
      (q) => q.state === 'dead' || q.phase === 'end',
      600,
      async (q) => {
        if (seen[seen.length - 1] !== q.phase) {
          if (seen.length) await close(seen[seen.length - 1], q.scale);
          seen.push(q.phase);
        }
        shots = Math.max(shots, q.cannon.shots);
        if (q.stance === 'haul') towed += Math.hypot(q.sled.x - last.x, q.sled.z - last.z) * (last.z ? 1 : 0);
        last = q.sled;
        inside ||= q.phase === 'under' && q.sled.z < q.shield;
      },
    );
    if (s.state === 'dead') {
      deaths.push({ phase: s.phase, why: s.why });
      expect(deaths.length, `連續陣亡：${JSON.stringify(deaths)}`).toBeLessThan(6);
      await retry(page);
      bot.reset();
      continue;
    }
    await close(s.phase === 'end' ? 'ending' : s.phase, s.scale);
    break;
  }
  const order = seen.filter((p, i) => seen.indexOf(p) === i);
  expect(order).toEqual(['drop', 'advance', 'strike', 'cannon', 'haul', 'breach', 'under', 'ending']);
  expect(shots, '破盾槍三發都要親手命中護盾').toBe(3);
  expect(inside, 'Stone Burner 要由地面穿過護盾').toBe(true);
  expect(towed, '拖行距離').toBeGreaterThan(150);
  await expect(page.getByRole('heading', { name: 'Okimora destroyed' })).toBeVisible({ timeout: 10_000 });
  const s = await snap(page);
  expect(s.state).toBe('end');
  expect(s.retries).toBe(deaths.length);
  const gpu = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2')!;
    const e = g.getExtension('WEBGL_debug_renderer_info');
    return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  mkdirSync('outputs', { recursive: true });
  writeFileSync(
    `outputs/mission-run${size || quality ? `-${view.width}x${view.height}-${quality ?? 'auto'}` : ''}.json`,
    JSON.stringify(
      {
        when: new Date().toISOString(),
        browser: `Chrome ${page.context().browser()?.version()}`,
        headless: process.env.SB_HEADED !== '1',
        gpu,
        cpu: cpus()[0].model,
        memoryGB: Math.round(totalmem() / 2 ** 30),
        viewport: view,
        quality: quality ?? 'auto',
        render: s.size,
        wallSeconds: Math.round((Date.now() - t0) / 1000),
        phases: order,
        shieldHits: shots,
        crossedWithSled: inside,
        outcome: s.state,
        deaths,
        towedMetres: Math.round(towed),
        casualties: s.casualties,
        perf,
        log: bot.log,
      },
      null,
      1,
    ),
  );
  expect(issues).toEqual([]);
});

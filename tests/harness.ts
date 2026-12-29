import { expect, test as base, type Page } from '@playwright/test';
import { scopedBrowser, serveBuild } from './scoped';
import { budget, snap, type Snap } from './bot';

export const test = process.env.ALPHA_BRO_BROWSER_LAUNCHER
  ? base.extend({
      context: async ({ baseURL, viewport, deviceScaleFactor }, use) => {
        const { context, close } = await scopedBrowser({ baseURL, viewport, deviceScaleFactor });
        try {
          await serveBuild(context, baseURL!);
          await use(context);
        } finally {
          await close();
        }
      },
    })
  : base;

/** Collects anything the browser complains about, so every test can assert a clean console. */
export function watch(page: Page) {
  const issues: string[] = [];
  page.on('pageerror', (e) => issues.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') issues.push(`${m.type()} ${m.text().slice(0, 300)}`);
  });
  page.on('requestfailed', (r) => issues.push(`failed ${r.url()}`));
  return issues;
}

/** Load the game and press the real start button; `from` then jumps to a checkpoint for focused tests. */
export async function launch(page: Page, from?: string) {
  await page.goto('/?telemetry');
  await page.waitForFunction(() => '__sb' in window, null, { timeout: 60_000 });
  const start = page.getByRole('button', { name: 'Start mission' });
  await expect(start).toBeVisible();
  await page.waitForTimeout(400);
  await start.click();
  await expect.poll(async () => (await snap(page)).state).toBe('play');
  if (from) await page.evaluate((c) => (window as unknown as { __sb: { begin(c: string): void } }).__sb.begin(c), from);
  await page.waitForTimeout(150);
}
/** Poll the snapshot until it satisfies a condition. */
export async function until(page: Page, what: string, ok: (s: Snap) => boolean, seconds: number, tick?: (s: Snap) => Promise<void> | void) {
  const spent = budget(seconds);
  for (;;) {
    const s = await snap(page);
    if (ok(s)) return s;
    if (spent(s)) throw new Error(`等唔到：${what}（${s.state}/${s.phase}/${s.stance} t=${s.t.toFixed(1)} hp=${s.hp.toFixed(0)}）`);
    await tick?.(s);
    await page.waitForTimeout(16);
  }
}
/** Let the game run for a while by its own clock, so a busy machine only makes the test slower. */
export async function pass(page: Page, seconds: number) {
  const t = (await snap(page)).t;
  await until(page, `${seconds} 秒遊戲時間`, (s) => s.t >= t + seconds, 5 + seconds);
}
export const retry = async (page: Page) => {
  const b = page.getByRole('button', { name: 'Retry from checkpoint' });
  await expect(b).toBeVisible({ timeout: 8000 });
  await b.click();
};

export interface Timing {
  frames: number;
  fps: number;
  p50: number;
  p95: number;
  p99: number;
  worst: number;
}
export function timing(ms: number[]): Timing {
  const a = [...ms].sort((x, y) => x - y);
  const q = (p: number) => +(a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0).toFixed(1);
  return {
    frames: a.length,
    fps: +(1000 / (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length))).toFixed(1),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    worst: q(1),
  };
}

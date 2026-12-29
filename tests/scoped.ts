import { chromium, type BrowserContext, type BrowserContextOptions } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';

/** Build once when the browser harness serves the production bundle without a listening port. */
export default async function buildGame() {
  const { build } = await import('vite');
  await build({ logLevel: 'warn' });
}

export async function scopedBrowser(options: BrowserContextOptions, mode = process.env.ALPHA_BRO_BROWSER_MODE ?? 'quick') {
  const { launchBrowser } = await import(process.env.ALPHA_BRO_BROWSER_LAUNCHER!);
  return launchBrowser(chromium, { webgl: true, mode, context: { reducedMotion: 'no-preference', ...options } }) as Promise<{
    context: BrowserContext;
    close: () => Promise<void>;
  }>;
}

export async function serveBuild(context: BrowserContext, origin: string) {
  const root = resolve('dist');
  await context.route(new URL('/**', origin).href, async (route) => {
    const url = new URL(route.request().url());
    const path = resolve(root, url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
    if (!path.startsWith(root + sep) || !existsSync(path)) return route.fulfill({ status: 404 });
    await route.fulfill({ path });
  });
}

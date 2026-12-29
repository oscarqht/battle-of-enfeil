import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { radioCues } from '../src/audio/radio';
import type { Game } from '../src/game/game';
import { TEXT } from '../src/game/i18n';
import { launch, pass, watch } from './harness';

test('the mission decodes every effect and the recording follows the volume control', async ({ page }) => {
  const issues = watch(page);
  await launch(page);
  const files = readdirSync('public/assets/audio')
    .filter((f) => f.endsWith('.flac'))
    .sort();
  const clips = await page.evaluate(() => {
    const { audio } = (window as unknown as { __sb: Game }).__sb;
    return Object.entries(audio['bank']).map(([name, buffer]) => ({
      file: name + '.flac',
      duration: buffer.duration,
      audible: buffer.getChannelData(0).some((v) => Math.abs(v) > 0.01),
    }));
  });
  expect(clips.map((c) => c.file).sort()).toEqual(files);
  expect(clips.every((c) => c.audible)).toBe(true);
  expect(clips.find((c) => c.file === 'riser.flac')?.duration).toBeCloseTo(2.6, 2);

  // Measure the same mix that recordings receive, including the master gain and limiter.
  const meter = await page.evaluateHandle(() => {
    const { audio } = (window as unknown as { __sb: Game }).__sb;
    const analyser = audio.ctx!.createAnalyser();
    audio.ctx!.createMediaStreamSource(audio.stream!).connect(analyser);
    return analyser;
  });
  const peak = () =>
    meter.evaluate((a) => {
      const samples = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(samples);
      return Math.max(...samples.map(Math.abs));
    });
  await expect.poll(peak).toBeGreaterThan(0.001);
  for (const volume of ['0', '0.75']) {
    await page.evaluate(() => (window as unknown as { __sb: Game }).__sb.pause());
    await expect.poll(() => meter.evaluate((a) => a.context.state)).toBe('suspended');
    await page.getByLabel('Volume').fill(volume);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect.poll(() => meter.evaluate((a) => a.context.state)).toBe('running');
    await pass(page, 0.6); // Allow the gain ramp and the recording stream to settle after resume.
    if (volume === '0') await expect.poll(peak).toBeLessThan(0.0001);
    else await expect.poll(peak).toBeGreaterThan(0.001);
  }
  expect(issues).toEqual([]);
});

test('each radio subtitle has its own English recording and disabling captions leaves speech on', async ({ page }) => {
  const issues = watch(page);
  await page.addInitScript(() => localStorage.setItem('sb-settings', JSON.stringify({ radio: false })));
  await launch(page);
  expect(Object.keys(radioCues).sort()).toEqual(Object.keys(TEXT).filter((key) => /^[raschbu]\d+$/.test(key)).sort());
  const segments = await page.evaluate((cues) => {
    const { audio } = (window as unknown as { __sb: Game }).__sb;
    const bank = audio['bank'].radio!;
    const samples = bank.getChannelData(0);
    return cues.map(([offset, duration]) => {
      const start = Math.round(offset * bank.sampleRate);
      const end = start + Math.round(duration * bank.sampleRate);
      const audible = samples.subarray(start, end).some((v) => Math.abs(v) > 0.1);
      return { start, end, audible, fits: end <= bank.length };
    });
  }, Object.values(radioCues));
  for (const [i, segment] of segments.entries()) {
    expect(segment.start).toBe(segments[i - 1]?.end ?? 0);
    expect(segment.audible && segment.fits).toBe(true);
  }

  const subtitle = page.locator('.radio');
  await expect(subtitle).toContainText(TEXT.r1[0]);
  await expect(subtitle).not.toHaveClass(/\bon\b/);
  const first = await page.evaluateHandle(() => {
    const game = (window as unknown as { __sb: Game }).__sb;
    game.pause();
    return game.audio['transmission']!;
  });
  expect(await first.evaluate((s) => [s.playbackRate.value, s.loop])).toEqual([1, false]);
  await page.getByLabel('Radio subtitles').check();
  await expect(subtitle).toHaveClass(/\bon\b/);
  await page.getByRole('button', { name: '繁體粵語' }).click();
  await expect(subtitle).toContainText(TEXT.r1[1]);
  expect(await first.evaluate((s) => s === (window as unknown as { __sb: Game }).__sb.audio['transmission'])).toBe(true);
  await page.getByRole('button', { name: TEXT.retry[1] }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sb: Game }).__sb.audio['transmission'] === null)).toBe(true);
  await expect(subtitle).not.toHaveClass(/\bon\b/);
  expect(issues).toEqual([]);
});

test('a damaged effect leaves the rest of the audio available', async ({ page }) => {
  const issues = watch(page);
  await page.route('**/assets/audio/engine.flac', (route) => route.fulfill({ contentType: 'audio/flac', body: 'broken' }));
  await launch(page);
  const state = await page.evaluate(() => {
    const { audio } = (window as unknown as { __sb: Game }).__sb;
    return { engine: !!audio['bank'].engine, wind: !!audio['bank'].wind, state: audio.ctx?.state };
  });
  expect(state).toEqual({ engine: false, wind: true, state: 'running' });
  expect(issues).toEqual([expect.stringMatching(/warning Cannot load .*engine\.flac/)]);
});

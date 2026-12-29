import { expect } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { radioCues } from '../src/audio/radio';
import type { Game } from '../src/game/game';
import { TEXT } from '../src/game/i18n';
import { test, launch, pass, watch } from './harness';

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

test('one orbital transient reaches the limiter with deep bass, then the mix clears', async ({ page }) => {
  const issues = watch(page);
  await launch(page, 'strike');
  const levels = await page.evaluate(async () => {
    const { audio, mission, player } = (window as unknown as { __sb: Game }).__sb;
    const ctx = audio.ctx!, source = ctx.createMediaStreamSource(audio.stream!);
    const meter = ctx.createAnalyser();
    meter.fftSize = 8192;
    meter.smoothingTimeConstant = 0;
    source.connect(meter);
    const time = new Float32Array(meter.fftSize), bins = new Float32Array(meter.frequencyBinCount);
    const hz = ctx.sampleRate / meter.fftSize;
    const filter = audio['filter'].frequency;
    let peak = 0, bass = -Infinity, low = 19000;
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    audio.setVolume(1);
    player.crouched = true;
    mission.t = 8.8;
    while (mission.t < 14.2) {
      await frame();
      if (mission.t < 9.7) continue;
      meter.getFloatTimeDomainData(time);
      for (const sample of time) peak = Math.max(peak, Math.abs(sample));
      if (mission.t < 11) {
        meter.getFloatFrequencyData(bins);
        for (let i = Math.ceil(25 / hz); i <= Math.floor(60 / hz); i++) bass = Math.max(bass, bins[i]);
      }
      low = Math.min(low, filter.value);
    }
    source.disconnect();
    return { peak, bass, low, recovered: filter.value, muffle: audio.mix.muffle };
  });
  console.log('Orbital mix', levels);
  expect(levels.peak).toBeGreaterThan(0.1);
  expect(levels.peak).toBeLessThan(1);
  expect(levels.bass).toBeGreaterThan(-35);
  expect(levels.low).toBeLessThan(500);
  expect(levels.recovered).toBeGreaterThan(17500);
  expect(levels.muffle).toBe(0);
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

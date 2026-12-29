// Plays the mission with real key and mouse events and captures it.
//   node tools/capture.mjs video   -> outputs/full-mission.mp4 (60 fps tab capture with game audio; stays .webm without ffmpeg)
//   node tools/capture.mjs shots   -> outputs/screens/*.png (one per scene and mission state; SB_OUT sets another folder)
//   node tools/capture.mjs extras  -> only the stills a clean run never shows: paused, killed, six ports firing, their smoke, a craft shot down
// Uses dist/ with the scoped launcher, otherwise the preview on http://localhost:4273.
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { Bot, snap } from '../tests/bot.ts';

const extras = process.argv[2] === 'extras',
  mode = extras ? 'shots' : (process.argv[2] ?? 'video'),
  url = process.env.SB_URL || 'http://localhost:4273/';
const [W, H] = mode === 'shots' ? [1920, 1080] : [1280, 720];
const file = 'outputs/full-mission.webm',
  screens = process.env.SB_OUT ?? 'outputs/screens';
mkdirSync(screens, { recursive: true });
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
let t0 = Date.now();
const viewport = { width: W, height: H };
const scoped = !!process.env.ALPHA_BRO_BROWSER_LAUNCHER;

if (scoped) {
  const { scopedBrowser, serveBuild } = await import('../tests/scoped.ts');
  const { context, close } = await scopedBrowser({ viewport }, 'full');
  try {
    if (!process.env.SB_URL) await serveBuild(context, url);
    await capture(await context.newPage());
  } finally {
    await close();
  }
} else {
  const browser = await chromium.launch({
    channel: process.env.SB_CHANNEL ?? 'chrome',
    headless: process.env.SB_HEADED !== '1',
    ignoreDefaultArgs: ['--mute-audio'],
    args: [
      '--use-angle=metal',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-accept-this-tab-capture',
    ],
  });
  try {
    await capture(await browser.newPage({ viewport }));
  } finally {
    await browser.close();
  }
}

async function capture(page) {
  // stills keep full resolution even when something else is using the graphics card
  if (mode === 'shots') await page.addInitScript(() => localStorage.setItem('sb-settings', JSON.stringify({ quality: 'high' })));
  const issues = [];
  page.on('pageerror', (e) => issues.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text());
  });
  await page.goto(`${url}?telemetry`);
  await page.waitForFunction(() => '__sb' in window, null, { timeout: 60000 });
  await page.waitForTimeout(1200);

  if (mode === 'video') {
    writeFileSync(file, '');
    await page.exposeFunction('__chunk', (s) => appendFileSync(file, Buffer.from(s, 'base64')));
    if (scoped) await page.getByRole('button', { name: 'Start mission' }).click();
    const started = await page.evaluate(async (scoped) => {
      // The shared headless browser has no tab picker. Record the WebGL canvas and
      // the game's post-limiter audio track directly, without the DOM overlay.
      const s = scoped
        ? document.querySelector('#view').captureStream(60)
        : await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: 60 },
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            preferCurrentTab: true,
          });
      if (scoped) s.addTrack(window.__sb.audio.stream.getAudioTracks()[0]);
      const m = new MediaRecorder(s, { mimeType: 'video/webm;codecs=h264,opus', videoBitsPerSecond: 16e6, audioBitsPerSecond: 192000 });
      // kept until the end: handing pieces over while the game runs would hitch it every second
      const parts = [];
      m.ondataavailable = (e) => parts.push(e.data);
      m.start(1000);
      window.__stop = async () => {
        await new Promise((r) => {
          m.onstop = r;
          m.stop();
        });
        for (const p of parts) {
          const a = new Uint8Array(await p.arrayBuffer());
          let z = '';
          for (let i = 0; i < a.length; i += 32768) z += String.fromCharCode(...a.subarray(i, i + 32768));
          await window.__chunk(btoa(z));
        }
      };
      return s.getAudioTracks().length;
    }, scoped);
    log('recording, audio tracks', started);
    if (!scoped) await page.waitForTimeout(3500);
  }

  const taken = new Set();
  const shot = async (n) => {
    if (mode !== 'shots' || taken.has(n)) return;
    taken.add(n);
    await page.screenshot({ path: `${screens}/${n}.png` });
    log('shot', n);
  };
  if (!extras) await shot('01-title');
  if (!scoped || mode !== 'video') await page.getByRole('button', { name: 'Start mission' }).click();
  t0 = Date.now();
  const bot = new Bot(page, W, H);
  let cracked = 0,
    deaths = 0,
    sweeps = 0,
    beam = 'idle',
    sharp = 1;
  /** First frame matching each scene, in mission order. */
  const want = (s) => {
    const p = s.phase,
      t = s.t,
      b = s.beam;
    if (p === 'drop')
      return t > 3.6 && t < 5
        ? '02-orbit'
        : t > 12 && t < 13
          ? '03-cabin'
          : t > 18.5 && t < 20
            ? '04-entry-plasma'
            : t > 36.9 && t < 38
              ? '05-descent-under-fire'
              : t > 43 && t < 44.4
                ? '06-ramp-opening'
                : null;
    if (p === 'advance')
      return t > 1.6 && t < 2.6
        ? '07-beach-landing'
        : b.state === 'sweep' && b.eta < 0.35
          ? [null, '08-cover-from-sweep', '10-second-sweep'][sweeps]
          : t > 9 && b.state === 'idle' && s.speed > 4
            ? '09-advance'
            : null;
    if (p === 'strike') {
      if (t > 4 && t < 6) return '11-trench';
      if (t > 9.08 && t < 9.4) return '12a-warhead';
      if (t > 9.7 && t < 9.92) return '12b-flash';
      if (t > 11.1 && t < 11.8) return '12c-orbital-strike';
      if (t > 14.2 && t < 15.4) return '13-shield-holds';
      if (t > 21 && t < 22.4) return '14-weapon-intact';
    }
    if (p === 'cannon') {
      if (s.cannon.wrecked) return '18-retaliation';
      if (b.lock) return '17-position-locked';
      if (s.stance === 'breaker') {
        if (s.cannon.recoil > 0.8) return '15d-recoil';
        if (s.cannon.charge > 0.81) return '15c-charge';
        if (s.cannon.charge > 0.15) return '15b-aim';
      } else if (!s.cannon.shots && Math.hypot(s.pos[0] - s.cannon.x, s.pos[2] - s.cannon.z) < 2.35) return '15a-pickup';
    }
    if (p === 'haul')
      return s.stance === 'haul' && s.speed > 1.2
        ? '19-hauling'
        : s.stance === 'free' && b.state === 'sweep' && s.crouched
          ? '20-haul-cover'
          : null;
    if (p === 'breach') return s.stance === 'haul' && s.pos[2] < s.shield - 3 ? '21-crossing-shield' : null;
    if (p === 'under')
      return s.stance === 'haul' && t > 3 && t < 4.2
        ? '22-beneath-weapon'
        : s.arcs.some((a) => a[2] > 1.6)
          ? '23-discharge'
          : s.stance === 'arm'
            ? '24-arming'
            : null;
    if (p === 'ending')
      return t > 2.4 && t < 3
        ? '25-detonation'
        : t > 7 && t < 8
          ? '26-blast-contained'
          : t > 11.7 && t < 12.4
            ? '27-shield-bursts'
            : t > 19 && t < 20
              ? '28-dawn'
              : null;
    return null;
  };
  while (!extras) {
    const s = await bot.run(
      (q) => q.state === 'dead' || q.phase === 'end',
      700,
      async (q) => {
        if (q.beam.state === 'sweep' && beam !== 'sweep') sweeps++;
        beam = q.beam.state;
        sharp = Math.min(sharp, q.scale);
        const n = want(q);
        if (n) await shot(n);
        if (mode === 'shots' && q.phase === 'cannon' && q.cannon.shots === 3 && !cracked) {
          cracked = 1;
          await page.waitForTimeout(330);
          await shot('16-shield-cracks');
        }
      },
    );
    if (s.state === 'dead') {
      deaths++;
      log('dead', s.phase, s.why, s.pos.map((v) => v.toFixed(1)).join(','));
      await page.waitForTimeout(3200);
      await shot('30-failed');
      await page.getByRole('button', { name: 'Retry from checkpoint' }).click();
      bot.reset();
      if (deaths > 8) break;
      continue;
    }
    log('phase', s.phase);
    break;
  }
  if (!extras) {
    await page.waitForTimeout(3500);
    await shot('29-mission-complete');
  }
  if (mode === 'shots') {
    // the two states a clean run never shows: paused, then caught in the open
    await page.evaluate(() => window.__sb.begin('advance'));
    await page.waitForTimeout(2200);
    if (await page.evaluate(() => !!document.pointerLockElement)) await page.evaluate(() => document.exitPointerLock());
    else await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Paused' }).waitFor();
    await page.waitForTimeout(300);
    await shot('31-paused');
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3500);
    await page.keyboard.up('KeyW');
    await page.getByRole('heading', { name: 'Killed in action' }).waitFor({ timeout: 90000 });
    await page.waitForTimeout(700);
    await shot('30-failed');
    // all six ports at once from the ridge, with the ones above the main gun hurried along, then the smoke they leave
    const play = (from) =>
      page.evaluate((from) => {
        const g = window.__sb;
        g.begin(from);
        g.player.invulnerable = true;
      }, from);
    await play('haul');
    await page.waitForTimeout(3500);
    await page.evaluate(() => {
      const g = window.__sb,
        d = g.director,
        at = g.world.weapon.eye;
      g.cam.yaw = Math.atan2(g.player.pos.x - at.x, g.player.pos.z - at.z);
      g.cam.pitch = 0.4;
      d.active = true;
      d.begin(new g.world.cam.position.constructor(g.player.pos.x + 9, 0, g.player.pos.z - 6));
      const run = Object.getPrototypeOf(d).update.bind(d);
      d.update = (dt, v) => {
        d.harass = window.__calm ? 0 : 9;
        if (window.__calm) d.cool = 99;
        run(dt, v);
      };
    });
    await page.waitForFunction(
      () => window.__sb.director.state === 'sweep' && window.__sb.world.weapon.ports.every((p) => p.heat > 0.6 && p.flash > 0.25),
      null,
      { timeout: 90000, polling: 'raf' },
    );
    await shot('32-okimora-six-ports');
    await page.evaluate(() => (window.__calm = true));
    await page.waitForFunction(() => window.__sb.world.weapon.ports.every((p) => p.ember < 0.05), null, { timeout: 60000, polling: 'raf' });
    await shot('34-smoke-after-firing');
    // a craft of the next wave, hit in the air in front of the player
    await play('advance');
    await page.evaluate(() => {
      const g = window.__sb,
        d = g.director,
        wreck = Object.getPrototypeOf(d).wreck.bind(d);
      delete d.update;
      d.wreck = (c) => {
        const v = c.p.clone().project(g.world.cam);
        window.__hit ||= c.p.y > 8 && v.z < 1 && Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.8;
        wreck(c);
      };
    });
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(5000);
    await page.keyboard.up('KeyW');
    await page.waitForFunction(() => window.__hit, null, { timeout: 90000, polling: 'raf' });
    await page.waitForTimeout(250);
    await shot('33-craft-shot-down');
  }
  if (mode === 'video') {
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__stop());
  }
  log(
    'done, lowest render scale',
    sharp.toFixed(2),
    'deaths',
    deaths,
    'retries',
    (await snap(page)).retries,
    'errors',
    issues.length,
    issues.slice(0, 3).join(' | '),
  );
}
if (mode === 'video') {
  const r = spawnSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-fflags',
    '+genpts',
    '-i',
    file,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '25',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '60',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    'outputs/full-mission.mp4',
  ]);
  if (r.status === 0) rmSync(file);
  log(r.status === 0 ? 'encoded outputs/full-mission.mp4' : `kept ${file}`);
}

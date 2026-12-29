import { loadAssets } from './render/assets';
import { Game } from './game/game';
import { Hud } from './game/hud';
import { t } from './game/i18n';

const canvas = document.getElementById('view') as HTMLCanvasElement;
canvas.tabIndex = -1;
const hud = new Hud(document.getElementById('ui')!);

async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) {
    hud.fatal(t('noGl'));
    return;
  }
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const assets = await loadAssets((f) => hud.progress(f * 0.9));
  await new Promise((r) => setTimeout(r));
  const game = new Game(canvas, assets, hud);
  hud.progress(1);
  const q = new URLSearchParams(location.search);
  if (q.has('telemetry') || import.meta.env.DEV) Object.assign(window, { __sb: game });
  // a 120 or 144 Hz screen draws every second refresh: an even pace looks steadier than one that wanders between the two rates
  const gap = q.has('uncapped') ? 0 : 10.5;
  let last = -gap;
  const loop = (t: number) => {
    if (t - last >= gap) {
      last = t;
      game.frame(t);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
boot().catch((e) => {
  console.error(e);
  hud.fatal(t('loadFail', { e: e instanceof Error ? e.message : String(e) }));
});

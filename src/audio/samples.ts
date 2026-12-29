export const footsteps = ['step0', 'step1', 'step2', 'step3'] as const;
export const beds = ['rain', 'wind', 'engine', 'weapon', 'shieldHum', 'drag', 'alarm'] as const;
const effects = [
  ...footsteps,
  ...beds,
  'gun', 'zap', 'sizzle', 'volley', 'riser', 'cannon', 'charge',
  'boom', 'boomFar', 'debris', 'nuke', 'thunder', 'shield',
  'thud', 'hurt', 'latch', 'clank', 'tickUp', 'squelch', 'radio', 'inhale', 'exhale', 'heartbeat',
] as const;

export type Effect = (typeof effects)[number];
export type Samples = Partial<Record<Effect, AudioBuffer>>;

/** Decode at the clips' native rate during loading. Only the Start gesture opens a live audio context. */
export async function loadSamples(base: string): Promise<Samples> {
  const decoder = new OfflineAudioContext(1, 1, 32000);
  const samples: Samples = {};
  await Promise.all(
    effects.map(async (name) => {
      const url = `${base}audio/${name}.flac`;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        samples[name] = await decoder.decodeAudioData(await res.arrayBuffer());
      } catch (e) {
        // A missing effect should not prevent the rest of the game from loading.
        console.warn(`Cannot load ${url}`, e);
      }
    }),
  );
  return samples;
}

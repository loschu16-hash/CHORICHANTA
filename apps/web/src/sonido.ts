/** Music and clicks (D-092): how loud the player wants each, and when they sound. */
import { grabar } from './musica';

export interface Volumenes { musica: number; efectos: number }
const CLAVE = 'chorichanta:sonido';
export const DE_FABRICA: Volumenes = { musica: 55, efectos: 60 };

/** From 0 to 100; anything odd in what was saved is ignored. */
export function leerVolumenes(texto: string | null): Volumenes {
  const limpio = (x: unknown, si: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(100, Math.max(0, Math.round(x))) : si);
  try {
    const v = JSON.parse(texto ?? '{}') as Partial<Volumenes> | null;
    return { musica: limpio(v?.musica, DE_FABRICA.musica), efectos: limpio(v?.efectos, DE_FABRICA.efectos) };
  } catch {
    return DE_FABRICA;
  }
}
const guardado = (): string | null => { try { return localStorage.getItem(CLAVE); } catch { return null; } };
/** Ears hear in proportion: halfway on the slider should sound half as loud. */
const ganancia = (x: number) => (x / 100) ** 2;

let volumenes = leerVolumenes(guardado());
let audio: { ctx: AudioContext; musica: GainNode; efectos: GainNode } | null = null;
let sonando = false;

export const verVolumenes = (): Volumenes => volumenes;
export function cambiarVolumenes(v: Partial<Volumenes>): void {
  volumenes = { ...volumenes, ...v };
  try { localStorage.setItem(CLAVE, JSON.stringify(volumenes)); } catch { /* only for this time */ }
  if (audio) for (const k of ['musica', 'efectos'] as const) audio[k].gain.setTargetAtTime(ganancia(volumenes[k]), audio.ctx.currentTime, 0.03);
  if (audio) void arrancarMusica();
}

function encender(): NonNullable<typeof audio> {
  if (audio) return audio;
  const ctx = new AudioContext();
  const [musica, efectos] = (['musica', 'efectos'] as const).map((k) => {
    const g = ctx.createGain();
    g.gain.value = ganancia(volumenes[k]);
    g.connect(ctx.destination);
    return g;
  }) as [GainNode, GainNode];
  audio = { ctx, musica, efectos };
  return audio;
}

/** The song is only recorded if somebody is going to hear it. */
async function arrancarMusica(): Promise<void> {
  if (sonando || volumenes.musica === 0 || !audio) return;
  sonando = true;
  try {
    const fuente = new AudioBufferSourceNode(audio.ctx, { buffer: await grabar(), loop: true });
    fuente.connect(audio.musica);
    fuente.start();
  } catch {
    sonando = false;
  }
}

/** A dry key for any button; a rubber stamp for what gets signed. */
function golpe(firma: boolean): void {
  if (volumenes.efectos === 0) return;
  const { ctx, efectos } = encender();
  const t = ctx.currentTime;
  const [de, a, dura, nivel] = firma ? [190, 55, 0.16, 0.9] : [1500, 700, 0.045, 0.35];
  const o = ctx.createOscillator();
  o.type = firma ? 'sine' : 'triangle';
  o.frequency.setValueAtTime(de, t);
  o.frequency.exponentialRampToValueAtTime(a, t + dura);
  const g = ctx.createGain();
  g.gain.setValueAtTime(nivel, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dura);
  o.connect(g).connect(efectos);
  o.start(t);
  o.stop(t + dura);
}

const TOCABLE = 'button, summary, a[href], select, label, input[type="radio"], input[type="checkbox"], [role="button"]';
/** What a click on something sounds like; null if it is not something to press. */
export function sonidoDe(e: { closest(s: string): unknown }): 'tecla' | 'sello' | null {
  if (!e.closest(TOCABLE)) return null;
  return e.closest('.expediente button, button.principal') ? 'sello' : 'tecla';
}

/** Browsers stay silent until the first touch, so everything starts there (the desktop version does not wait). */
export function ponerSonido(): void {
  let ultimo = -Infinity;
  const despertar = () => {
    const { ctx } = encender();
    if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
    void arrancarMusica();
  };
  document.addEventListener('click', (e) => {
    despertar();
    const que = e.target instanceof Element ? sonidoDe(e.target) : null;
    // Touching a label also clicks its box: it is one sound.
    if (!que || e.timeStamp - ultimo < 40) return;
    ultimo = e.timeStamp;
    golpe(que === 'sello');
  }, true);
  document.addEventListener('keydown', despertar, { once: true });
  // With the game out of sight, silence.
  document.addEventListener('visibilitychange', () => {
    if (audio) void (document.hidden ? audio.ctx.suspend() : audio.ctx.resume());
  });
  if (location.protocol === 'chorichanta:') despertar();
}

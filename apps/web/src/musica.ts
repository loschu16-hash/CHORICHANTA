/**
 * The background music: an original milonga, written here as notes and played by
 * the browser itself (D-092). No audio files, and nobody else's melody.
 *
 * Two beats a bar, eight sixteenths. A melody is notes one after the other,
 * `name.length`, with `-` for a rest; every bar adds up to eight.
 */
export type Voz = 'bandoneon' | 'guitarra' | 'bajo' | 'acorde';
export interface Nota { voz: Voz; /** In sixteenths from the start. */ en: number; dura: number; midi: number; fuerza: number }

const BPM = 96;
export const SEMICORCHEA = 60 / BPM / 4;
const COMPAS = 8;

const ACORDES: Record<string, { bajo: number; quinta: number; notas: number[] }> = {
  Am: { bajo: 45, quinta: 40, notas: [57, 60, 64] }, A7: { bajo: 45, quinta: 40, notas: [57, 61, 67] }, Dm: { bajo: 38, quinta: 45, notas: [57, 62, 65] },
  E7: { bajo: 40, quinta: 47, notas: [56, 62, 64] }, C: { bajo: 48, quinta: 43, notas: [55, 60, 64] }, G7: { bajo: 43, quinta: 38, notas: [55, 59, 65] },
};

interface Parte { acordes: string; melodia: string[] }
const TEMA: Parte = {
  acordes: 'Am Am E7 E7 E7 E7 Am Am',
  melodia: ['-.2 E5.1 A5.1 C6.2 B5.1 A5.1', 'E5.4 -.2 E5.1 F5.1', 'E5.2 D5.1 B4.1 D5.2 C5.1 B4.1', 'G#4.4 -.2 B4.1 C5.1', 'D5.2 F5.1 E5.1 D5.2 B4.2', 'G#4.1 B4.1 D5.1 F5.1 E5.2 D5.2', 'C5.3 B4.1 A4.2 C5.2', 'E5.6 -.2'],
};
const RESPUESTA: Parte = {
  acordes: 'Am A7 Dm Dm Am E7 Am Am',
  melodia: ['-.2 E5.1 A5.1 C6.2 B5.1 A5.1', 'G5.3 E5.1 C#5.2 E5.2', 'F5.4 -.1 D5.1 E5.1 F5.1', 'A5.3 G5.1 F5.2 D5.2', 'C5.2 E5.2 A5.3 G5.1', 'F5.1 E5.1 D5.1 B4.1 G#4.2 B4.2', 'A4.2 E4.1 A4.1 C5.2 B4.2', 'A4.6 -.2'],
};
const ALEGRE: Parte = {
  acordes: 'C C G7 G7 G7 G7 C E7',
  melodia: ['G5.3 E5.1 C5.2 E5.2', 'G5.2 A5.1 G5.1 E5.4', 'F5.3 D5.1 B4.2 D5.2', 'F5.2 G5.1 F5.1 D5.4', 'B4.1 D5.1 F5.1 A5.1 G5.2 F5.2', 'D5.2 B4.2 G4.2 B4.2', 'C5.3 E5.1 G5.4', 'G#5.2 F5.1 E5.1 D5.2 B4.2'],
};
const PUENTE: Parte = {
  acordes: 'Dm Am E7 Am Dm Am E7 E7',
  melodia: ['A5.6 F5.2', 'E5.6 C5.2', 'B4.2 D5.2 G#4.2 B4.2', 'C5.6 -.2', '-.2 D5.2 F5.2 A5.2', 'C6.3 B5.1 A5.4', 'G#5.2 B5.2 E5.2 D5.2', 'E5.6 -.2'],
};
/** The guitar takes the tune an octave lower now and then, and one round goes without it: it is heard for hours. */
const ORDEN: { parte: Parte; voz: Voz | null; sube?: number }[] = [
  { parte: TEMA, voz: 'bandoneon' }, { parte: RESPUESTA, voz: 'bandoneon' }, { parte: ALEGRE, voz: 'guitarra' }, { parte: TEMA, voz: 'guitarra', sube: -12 },
  { parte: PUENTE, voz: 'bandoneon' }, { parte: TEMA, voz: null }, { parte: RESPUESTA, voz: 'guitarra', sube: -12 }, { parte: ALEGRE, voz: 'bandoneon' },
];
/** Composiciones originales adicionales; ritmos y melodías propios. */
const PUERTO: Parte = {
  acordes:'Dm Dm Am Am C G7 Am E7',
  melodia:['D5.2 F5.2 A5.2 G5.2','F5.3 E5.1 D5.4','E5.2 C5.2 A4.2 C5.2','E5.4 A5.4','G5.2 E5.2 C5.2 E5.2','D5.2 B4.2 G4.2 B4.2','C5.1 E5.1 A5.2 E5.2 C5.2','B4.2 G#4.2 E4.4'],
};
const PLAZA: Parte = {
  acordes:'C G7 Am E7 Dm Am G7 C',
  melodia:['C5.2 E5.2 G5.2 E5.2','D5.2 B4.2 D5.4','A4.2 C5.2 E5.2 G5.2','E5.2 D5.2 B4.4','F5.2 A5.2 F5.2 D5.2','E5.3 C5.1 A4.4','B4.2 D5.2 F5.2 D5.2','C5.6 -.2'],
};
const NOCHE: Parte = {
  acordes:'Am Dm Am E7 Am C G7 Am',
  melodia:['A4.3 C5.1 E5.4','F5.2 D5.2 A4.4','C5.4 E5.4','G#4.2 B4.2 E5.4','A5.2 G5.2 E5.2 C5.2','E5.3 G5.1 C6.4','B5.2 G5.2 D5.4','A4.6 -.2'],
};
const RIO: Parte = {
  acordes:'C C Dm G7 Am E7 Am Am',
  melodia:['E5.4 G5.2 C6.2','G5.2 E5.2 C5.4','D5.3 F5.1 A5.4','B5.2 G5.2 F5.2 D5.2','C5.2 A4.2 E5.4','B4.4 G#4.2 B4.2','A4.2 C5.2 E5.4','A4.6 -.2'],
};
type Seccion = (typeof ORDEN)[number];
function arreglo(a:Parte,b:Parte):Seccion[] {return [
  {parte:a,voz:'guitarra'},{parte:b,voz:'bandoneon'},{parte:a,voz:'bandoneon'},{parte:b,voz:'guitarra',sube:-12},
  {parte:a,voz:null},{parte:b,voz:'bandoneon'},{parte:a,voz:'guitarra',sube:-12},{parte:b,voz:'guitarra'},
];}
export const PISTAS = [
  {id:'milonga',nombre:'Milonga del despacho',bpm:96,orden:ORDEN},
  {id:'puerto',nombre:'Tarde en el puerto',bpm:112,orden:arreglo(PUERTO,PLAZA)},
  {id:'noche',nombre:'Nocturno del Plata',bpm:76,orden:arreglo(NOCHE,RIO)},
  {id:'plaza',nombre:'Caminos de la plaza',bpm:104,orden:arreglo(PLAZA,RIO)},
] as const;
export type Pista = typeof PISTAS[number]['id'];
export const pistaDe=(id:Pista)=>PISTAS.find(p=>p.id===id)??PISTAS[0];
export const LARGO = ORDEN.length * 8 * COMPAS;
export const SEGUNDOS = LARGO * SEMICORCHEA;

const TONOS: Record<string, number> = { C: 0, 'C#': 1, D: 2, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, B: 11 };
const midi = (nombre: string): number => {
  const m = /^([A-G]#?)(\d)$/.exec(nombre);
  if (!m || TONOS[m[1]!] === undefined) throw new Error(`Nota desconocida: ${nombre}`);
  return 12 * (Number(m[2]) + 1) + TONOS[m[1]!]!;
};

export function cancion(id:Pista = 'milonga'): Nota[] {
  const notas: Nota[] = [];
  pistaDe(id).orden.forEach(({ parte, voz, sube = 0 }, i) => {
    parte.acordes.split(' ').forEach((nombre, c) => {
      const inicio = (i * 8 + c) * COMPAS;
      const a = ACORDES[nombre]!;
      // The milonga beat: 3 + 1 + 2 + 2.
      for (const [en, dura, m, fuerza] of [[0, 3, a.bajo, 1], [3, 1, a.quinta, 0.7], [4, 2, a.bajo + 12, 0.8], [6, 2, a.quinta, 0.8]] as const) notas.push({ voz: 'bajo', en: inicio + en, dura, midi: m, fuerza });
      for (const en of [2, 4, 7]) for (const m of a.notas) notas.push({ voz: 'acorde', en: inicio + en, dura: 1, midi: m, fuerza: en === 4 ? 1 : 0.7 });
      if (!voz) return;
      let en = inicio;
      for (const t of parte.melodia[c]!.split(' ')) {
        const [nota, largo] = t.split('.') as [string, string];
        const dura = Number(largo);
        if (nota !== '-') notas.push({ voz, en, dura, midi: midi(nota) + sube, fuerza: en === inicio ? 1 : 0.85 });
        en += dura;
      }
      if (en !== inicio + COMPAS) throw new Error(`El compás no suma ${COMPAS}: ${parte.melodia[c]}`);
    });
  });
  return notas;
}

const FRECUENCIA = (m: number) => 440 * 2 ** ((m - 69) / 12);
const COMO: Record<Voz, { ondas: [OscillatorType, number][]; filtro: number; nivel: number; ataque: number; /** Plucked: it dies away; held: it lasts as long as the note. */ pulsada: boolean }> = {
  bandoneon: { ondas: [['square', -5], ['sawtooth', 5]], filtro: 2100, nivel: 0.075, ataque: 0.03, pulsada: false },
  guitarra: { ondas: [['triangle', 0], ['square', 3]], filtro: 1900, nivel: 0.16, ataque: 0.004, pulsada: true },
  bajo: { ondas: [['triangle', 0]], filtro: 900, nivel: 0.3, ataque: 0.008, pulsada: true },
  acorde: { ondas: [['triangle', 0]], filtro: 1500, nivel: 0.055, ataque: 0.004, pulsada: true },
};
const COLA = 1.2;

function tocar(ctx: BaseAudioContext, salida: AudioNode, n: Nota, paso:number): void {
  const como = COMO[n.voz];
  const desde = n.en * paso;
  const hasta = desde + n.dura * paso * (como.pulsada ? 1 : 0.92);
  const fin = hasta + (como.pulsada ? 0.25 : 0.08);
  const volumen = ctx.createGain();
  const nivel = como.nivel * n.fuerza;
  volumen.gain.setValueAtTime(0, desde);
  volumen.gain.linearRampToValueAtTime(nivel, desde + como.ataque);
  if (!como.pulsada) volumen.gain.setValueAtTime(nivel * 0.85, hasta);
  volumen.gain.exponentialRampToValueAtTime(0.0001, fin);
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = como.filtro;
  filtro.connect(volumen).connect(salida);
  for (const [tipo, desafino] of como.ondas) {
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.value = FRECUENCIA(n.midi);
    o.detune.value = desafino;
    o.connect(filtro);
    o.start(desde);
    o.stop(fin);
  }
}

/** The whole song as sound, ready to repeat without a seam: what still rings at the end is laid over the beginning. */
export async function grabar(frecuencia = 32_000,id:Pista='milonga'): Promise<AudioBuffer> {
  const pista=pistaDe(id), paso=60/pista.bpm/4, largoPista=pista.orden.length*8*COMPAS;
  const largo = Math.round(largoPista * paso * frecuencia);
  const muestras = new Float32Array(largo);
  // Part by part: the browser computes every note of a recording at once, so a single long one takes far longer.
  const parte = 4 * COMPAS;
  const notas = cancion(id);
  for (let desde = 0; desde < largoPista; desde += parte) {
    const ctx = new OfflineAudioContext(1, Math.ceil((parte * paso + COLA) * frecuencia), frecuencia);
    for (const n of notas) if (n.en >= desde && n.en < desde + parte) tocar(ctx, ctx.destination, { ...n, en: n.en - desde },paso);
    const trozo = (await ctx.startRendering()).getChannelData(0);
    const lugar = Math.round(desde * paso * frecuencia);
    for (let i = 0; i < trozo.length; i++) muestras[(lugar + i) % largo]! += trozo[i]!;
  }
  const pico = muestras.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  for (let i = 0; i < largo; i++) muestras[i]! *= 0.9 / pico;
  const vuelta = new AudioBuffer({ length: largo, sampleRate: frecuencia });
  vuelta.copyToChannel(muestras, 0);
  return vuelta;
}

import { dictaduraVigente } from '../../core/regimen';
/**
 * Renewal of the chambers on 10 December (Etapa 5E; CN arts. 50 and 56): the
 * seats whose term ends go to those elected in October. A chamber without its
 * president chooses one.
 */
import { repartoDeFaccion } from './bloques';
import { condenadoFirme } from '../comun/condena';
import { z } from 'zod';
import { fromYMD, toYMD, type Day } from '../../core/calendar';
import type { Cause } from '../../core/cause';
import { applyEffects, EffectError, type Effect, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import type { GameState } from '../../core/state';
import type { ProcessDef } from '../../core/system';
import type { EstadoActores, Personaje } from '../actores/modelo';
import type { EstadoPartidos } from '../partidos';
import { elegir, presentes } from './asamblea';
import { calcularResumen, type Banca, type EstadoCongreso } from './index';
import type { CalibracionCongreso, Camara } from './legislativo';

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const reparto = z.record(z.string(), z.record(z.string(), z.number().int().min(0)));
const ANIOS = { diputados: 4, senado: 6 } as const;
const PREFIJO = { diputados: 'diputado', senado: 'senador' } as const;
const CARGO = /^(presidente|vicepresidente|jefe_gabinete|ministro:.+|gobernador:.+|interventor:.+|diputado:.+|senador:.+)$/;
export const AUTORIDAD: Record<Camara, string> = { diputados: 'presidente_diputados', senado: 'presidente_provisional_senado' };

const cong = (estado: GameState) => estado.congreso as EstadoCongreso;
const per = (estado: GameState) => (estado.actores as EstadoActores).personajes;

export const EFECTO_RENOVAR: TipoEfecto = {
  op: 'renovar_camaras',
  esquema: () => z.object({ op: z.literal('renovar_camaras'), anio: z.number().int(), diputados: reparto, senado: reparto }).strict(),
  verificar(e, rt) {
    for (const camara of ['diputados', 'senado'] as const) {
      const vencen = Object.values(cong(rt.state).bancas).filter((b) => b.camara === camara && b.fin <= rt.today).length;
      const nuevas = Object.values(e[camara] as Record<string, Record<string, number>>).flatMap((d) => Object.values(d)).reduce((s, n) => s + n, 0);
      if (vencen !== nuevas) throw new EffectError(`renovar_camaras: en ${camara} vencen ${vencen} bancas y se eligieron ${nuevas}`);
    }
  },
  aplicar(e, causa, rt) {
    const est = cong(rt.state);
    const anio = e.anio as number;
    const partidos = (rt.state.partidos as EstadoPartidos).partidos;
    const salientes: { p: Personaje; camara: Camara; distrito: string }[] = [];
    for (const b of Object.values(est.bancas)) {
      if (b.fin > rt.today) continue;
      if (b.titular && per(rt.state)[b.titular]) salientes.push({ p: per(rt.state)[b.titular]!, camara: b.camara, distrito: b.distrito });
      delete est.bancas[b.id];
    }
    const nuevas: Banca[] = [];
    for (const camara of ['diputados', 'senado'] as const) {
      for (const [distrito, r] of Object.entries(e[camara] as Record<string, Record<string, number>>).sort((a, b) => a[0].localeCompare(b[0]))) {
        let k = 0;
        for (const [partido, n] of Object.entries(r).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
          est.bloques[partido] ??= { id: partido, nombre: `Bloque ${partidos[partido]?.nombre ?? partido}`, partido, interbloque: null, faccion: null };
          for (let i = 0; i < n; i++) {
            const id = `${camara === 'diputados' ? 'dip' : 'sen'}-${distrito}-${anio}-${++k}`;
            est.bancas[id] = { id, camara, distrito, partido, bloque: partido, eleccion: anio, inicio: rt.today, fin: fromYMD(anio + ANIOS[camara], 12, 10), titular: null };
            nuevas.push(est.bancas[id]!);
          }
        }
      }
    }

    // Who sits in them: those whose term ended run again, and the party's figures of the district without an office follow. The best known head the list.
    const ocupar = (p: Personaje, distrito: string, camara: Camara | null): Camara | null => {
      const b = nuevas.find((x) => x.titular === null && x.distrito === distrito && x.partido === p.partido && (camara === null || x.camara === camara));
      if (!b) return null;
      b.titular = p.id;
      if (p.faccion && est.bloques[p.faccion]) b.bloque = p.faccion;
      return b.camara;
    };
    const efectos: Effect[] = [];
    const conocidos = (a: Personaje, b: Personaje) => b.notoriedad - a.notoriedad || a.id.localeCompare(b.id);
    const reelectos: string[] = [];
    for (const { p, camara, distrito } of salientes.sort((a, b) => conocidos(a.p, b.p))) {
      // A final sentence disqualifies them: they cannot run again, and lose the immunity with the seat.
      if (p.activo && !condenadoFirme(rt.state, p.id) && ocupar(p, distrito, camara)) {
        reelectos.push(p.id);
        continue;
      }
      const roles = rt.state.nucleo.actores[p.id]!.roles.filter((r) => r.startsWith(`${PREFIJO[camara]}:`) || r === AUTORIDAD[camara]);
      efectos.push({ op: 'roles', actor: p.id, quitar: roles }, { op: 'hecho', tipo: 'pierde_la_banca', etiquetas: [camara], actores: [p.id], importancia: 3 });
    }
    const sinCargo = Object.values(per(rt.state)).filter(
      (p) => p.activo && p.partido && anio - p.nacimiento >= 30 && !salientes.some((x) => x.p.id === p.id) && !(rt.state.nucleo.actores[p.id]?.roles ?? []).some((r) => CARGO.test(r)),
    );
    const ingresan: string[] = [];
    for (const p of sinCargo.sort(conocidos)) {
      const camara = ocupar(p, p.provincia, null);
      if (!camara) continue;
      ingresan.push(p.id);
      efectos.push({ op: 'roles', actor: p.id, agregar: [`${PREFIJO[camara]}:${p.provincia}`] });
    }
    // A bloc that split keeps its share of what its party wins: otherwise it would fade away at every election (D-093).
    for (const { id: faccion, partido } of Object.values(est.bloques).filter((b) => b.faccion !== null)) {
      const f = partidos[partido]?.facciones[faccion];
      const ganadas = nuevas.filter((b) => b.partido === partido).map((b) => ({ ...b, bloque: partido }));
      if (f) for (const id of repartoDeFaccion(ganadas, partido, f.peso, (p) => per(rt.state)[p]?.faccion === faccion)) est.bancas[id]!.bloque = faccion;
    }
    for (const b of Object.values(est.bloques)) if (!Object.values(est.bancas).some((x) => x.bloque === b.id)) delete est.bloques[b.id];
    est.resumen = calcularResumen(est);
    applyEffects(rt, efectos, causa, 'congreso');
    rt.history.add({
      id: rt.nextId('hecho'), dia: rt.today, tipo: 'recambio_legislativo', etiquetas: [String(anio)], actores: [...reelectos, ...ingresan], datos: { anio, bancas: nuevas.length }, importancia: 4, causa,
    });
  },
};

const CAUSA: Cause = { tipo: 'proceso', id: 'congreso.autoridades' };

/** CN art. 58 and ⚠ the chambers' rules: each chamber elects who presides it (the Senate, its provisional president) when nobody does. */
export const PROCESO_AUTORIDADES: ProcessDef<EstadoCongreso> = {
  id: 'congreso.autoridades',
  fase: 'instituciones',
  frecuencia: { tipo: 'diaria' },
  ejecutar(ctx) {
    if (dictaduraVigente(ctx.estado, ctx.hoy)) return;
    for (const camara of ['diputados', 'senado'] as const) {
      const rol = AUTORIDAD[camara];
      const actores = Object.values(ctx.estado.nucleo.actores);
      if (actores.some((a) => a.roles.includes(rol))) continue;
      const lista = Object.values(ctx.propio.bancas).filter((b) => b.camara === camara && b.titular).map((b) => b.titular!);
      const posibles = lista.filter((id) => !ctx.estado.nucleo.actores[id]?.roles.includes('presidente')).sort();
      if (posibles.length === 0) continue;
      const votantes = presentes(ctx, ctx.contenido<CalibracionCongreso>('congreso.calibracion'), {}).filter((v) => v.banca.camara === camara);
      const [elegido, votos] = [...elegir(ctx, votantes, posibles, {}).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]!;
      ctx.aplicar(
        [
          { op: 'roles', actor: elegido, agregar: [rol] },
          { op: 'hecho', tipo: 'autoridad_de_camara', etiquetas: [camara], actores: [elegido], datos: { votos }, importancia: 3 },
        ],
        CAUSA,
      );
      ctx.emitir('congreso.autoridad', { camara, personaje: elegido, votos }, CAUSA);
    }
  },
};

/** Whether some mandate has already expired (a game loaded from before the elections existed, or a fault): for tests and checks. */
export const bancasVencidas = (estado: EstadoCongreso, hoy: Day) => Object.values(estado.bancas).filter((b) => b.fin < hoy).length;

/**
 * A national territory becomes a province (D-112): it gets its seats at once, shared as its people vote today.
 * They last until the next renewal, so that its first election of legislators is the next one.
 */
export const EFECTO_PROVINCIA_NUEVA: TipoEfecto = {
  op: 'crear_bancas_de_provincia',
  esquema: () => z.object({ op: z.literal('crear_bancas_de_provincia'), distrito: z.string(), diputados: reparto.valueType, senado: reparto.valueType, hasta: z.number().int() }).strict(),
  verificar(e, rt) {
    if (Object.values(cong(rt.state).bancas).some((b) => b.distrito === e.distrito)) throw new EffectError(`crear_bancas_de_provincia: "${String(e.distrito)}" ya tiene bancas`);
  },
  aplicar(e, _causa, rt) {
    const est = cong(rt.state);
    const partidos = (rt.state.partidos as EstadoPartidos).partidos;
    const distrito = e.distrito as string;
    for (const camara of ['diputados', 'senado'] as const) {
      let k = 0;
      for (const [partido, n] of Object.entries(e[camara] as Record<string, number>).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
        est.bloques[partido] ??= { id: partido, nombre: `Bloque ${partidos[partido]?.nombre ?? partido}`, partido, interbloque: null, faccion: null };
        for (let i = 0; i < n; i++) {
          const id = `${camara === 'diputados' ? 'dip' : 'sen'}-${distrito}-nueva-${++k}`;
          est.bancas[id] = { id, camara, distrito, partido, bloque: partido, eleccion: toYMD(rt.today).y, inicio: rt.today, fin: e.hasta as number, titular: null };
        }
      }
    }
    est.resumen = calcularResumen(est);
  },
};

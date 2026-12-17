/** Money that moves outside the budget items: because of the Justice or behind its back (Etapa 6C, D-052 and D-053), and official advertising (7C). */
import { z } from 'zod';
import { toYMD } from '../../core/calendar';
import { EffectError, type EffectTypeDef } from '../../core/effects';
import type { SchemaHelpers } from '../../core/schemas';
import { financiarEnPesos } from './deuda';
import type { EstadoFiscal } from './modelo';

type TipoEfecto = Omit<EffectTypeDef, 'dueno'> & { esquema(h: SchemaHelpers): z.ZodType };
const fiscal = (estado: Record<string, unknown>) => estado.fiscal as EstadoFiscal;
const TRANSFERENCIAS = 'transferencias_corrientes';

/** An expense outside the budget items, financed with peso debt. */
function gastar(f: EstadoFiscal, monto: number): void {
  f.financiamiento.deudaPesos += monto;
  if (f.deuda) financiarEnPesos(f.deuda, monto);
}

export const TIPOS_EFECTO_JUDICIALES: TipoEfecto[] = [
  {
    /** The State pays a ruling or an agreement with dollar bonds (⚠ CN art. 17 asks for a prior compensation; ten years at 6 %). */
    op: 'emitir_bono_judicial',
    esquema: () => z.object({ op: z.literal('emitir_bono_judicial'), monto: z.number().positive() }).strict(),
    verificar(_e, rt) {
      if (!fiscal(rt.state).deuda) throw new EffectError('emitir_bono_judicial: todavía no hay deuda');
    },
    aplicar(e, _causa, rt) {
      const { y } = toYMD(rt.today);
      fiscal(rt.state).deuda!.instrumentos.push({
        id: rt.nextId('sentencia'), nombre: `Bonos por sentencias judiciales ${y}`, moneda: 'USD', acreedor: 'privados', capital: e.monto as number, tasa: 6, tasa_politica: false,
        pagos: { meses: [6, 12], dia: 15 }, vence: y + 10, financia_deficit: false, interesDevengado: 0, estado: 'normal', atrasos: 0,
      });
    },
  },
  {
    /** Transfers in arrears paid to the provinces by order of the Court. */
    op: 'pagar_transferencias',
    esquema: () => z.object({ op: z.literal('pagar_transferencias'), pagos: z.array(z.object({ provincia: z.string(), monto: z.number().min(0) }).strict()) }).strict(),
    verificar(e, rt) {
      for (const p of e.pagos as { provincia: string }[]) if (!fiscal(rt.state).provincias[p.provincia]) throw new EffectError(`pagar_transferencias: jurisdicción inexistente "${p.provincia}"`);
    },
    aplicar(e, _causa, rt) {
      const f = fiscal(rt.state);
      for (const p of e.pagos as { provincia: string; monto: number }[]) {
        const monto = Math.min(p.monto, f.ejecucion.impago[TRANSFERENCIAS] ?? 0);
        f.ejecucion.impago[TRANSFERENCIAS] = (f.ejecucion.impago[TRANSFERENCIAS] ?? 0) - monto;
        f.provincias[p.provincia]!.saldo += monto;
        gastar(f, monto);
      }
    },
  },
  {
    /** A small expense outside the items (or a saving, if negative): official advertising, 7C. */
    op: 'gasto_fuera_de_partida',
    esquema: () => z.object({ op: z.literal('gasto_fuera_de_partida'), monto: z.number() }).strict(),
    verificar() {},
    aplicar(e, _causa, rt) {
      gastar(fiscal(rt.state), e.monto as number);
    },
  },
  {
    /** A kickback: the Treasury (or the province) pays for something it does not get. */
    op: 'desviar_fondos',
    esquema: () => z.object({ op: z.literal('desviar_fondos'), monto: z.number().min(0), provincia: z.string().nullable() }).strict(),
    verificar(e, rt) {
      if (e.provincia !== null && !fiscal(rt.state).provincias[e.provincia as string]) throw new EffectError(`desviar_fondos: jurisdicción inexistente "${String(e.provincia)}"`);
    },
    aplicar(e, _causa, rt) {
      const f = fiscal(rt.state);
      if (e.provincia !== null) f.provincias[e.provincia as string]!.saldo -= e.monto as number;
      else gastar(f, e.monto as number);
    },
  },
];

/**
 * Registry of the variables each system exposes (see 02-ARQUITECTURA §2.4).
 * Effects and conditions may only touch registered paths; numeric values are
 * clamped to the declared range.
 */
import { matchesPattern, splitPath } from './paths';

/** `libre` accepts any scalar (used for content flags). */
export type VariableKind = 'numero' | 'booleano' | 'texto' | 'libre';

export interface VariableDef {
  /** Exact path or pattern with `*` segments (e.g. `provincias.*.alineamiento`). */
  ruta: string;
  tipo: VariableKind;
  /** System that owns the slice (and may write it from its processes). */
  dueno: string;
  /** Whether effects coming from outside the owner may write it. */
  escribible: boolean;
  min?: number;
  max?: number;
  unidad?: string;
  descripcion?: string;
}

export class VariableRegistry {
  private readonly exact = new Map<string, VariableDef>();
  private readonly patterns: VariableDef[] = [];

  register(def: VariableDef): void {
    splitPath(def.ruta);
    if (def.min !== undefined && def.max !== undefined && def.min > def.max) {
      throw new Error(`Variable ${def.ruta}: min > max`);
    }
    if (this.exact.has(def.ruta) || this.patterns.some((p) => p.ruta === def.ruta)) {
      throw new Error(`Variable registrada dos veces: ${def.ruta}`);
    }
    if (def.ruta.includes('*')) this.patterns.push(def);
    else this.exact.set(def.ruta, def);
  }

  /** Exact definitions win over patterns. */
  find(path: string): VariableDef | undefined {
    const exact = this.exact.get(path);
    if (exact) return exact;
    return this.patterns.find((p) => matchesPattern(p.ruta, path));
  }

  all(): VariableDef[] {
    return [...this.exact.values(), ...this.patterns];
  }

  /** Clamps a number to the variable's declared range. */
  clamp(def: VariableDef, value: number): number {
    let v = value;
    if (def.min !== undefined && v < def.min) v = def.min;
    if (def.max !== undefined && v > def.max) v = def.max;
    return v;
  }
}

/** Registry of modifier keys ("factores") that models read (§2.7). */
export interface FactorDef {
  clave: string;
  dueno: string;
  descripcion?: string;
  unidad?: string;
}

export class FactorRegistry {
  private readonly defs = new Map<string, FactorDef>();

  register(def: FactorDef): void {
    if (this.defs.has(def.clave)) throw new Error(`Factor registrado dos veces: ${def.clave}`);
    this.defs.set(def.clave, def);
  }

  has(clave: string): boolean {
    return this.defs.has(clave);
  }

  all(): FactorDef[] {
    return [...this.defs.values()];
  }
}

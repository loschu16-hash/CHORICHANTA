/** Etapa 10B: governing from the screen. The forms follow the engine's schemas, and the engine has the last word (D-076). */
import { beforeAll, describe, expect, it } from 'vitest';
import { serialize, Simulation, sistemasDelJuego, type ContentBundle, type EstadoEconomia, type EstadoEjecutivo } from '@chorichanta/motor';
import { cargarContenido } from '../../../tools/lib/cargar-contenido';
import { RAIZ_CONTENIDO } from '../../../tools/lib/rutas';
import { catalogo, esquemaDe, examinar, FICHAS, gabinete, paramsDelMotor, type Campo, type Params } from '../src';

const PRES = 'martin_echeverry';
let contenido: ContentBundle;
beforeAll(async () => {
  contenido = (await cargarContenido(RAIZ_CONTENIDO, sistemasDelJuego())).bundle;
});
const crear = (dias = 60) => {
  const sim = Simulation.create({ sistemas: sistemasDelJuego(), contenido }, { escenario: 'asuncion_2027', semilla: 'a1' });
  sim.advance(dias, { detenerEnDecision: false });
  return sim;
};
const campo = (campos: Campo[], id: string) => campos.find((c) => c.id === id)!;
const CODIGO = /undefined|NaN|\b[a-z]+\.[a-z]+_[a-z_]+\b|\bM(ARS|USD)\b/;

describe('fichas', () => {
  it('cada parámetro de cada acción tiene su ficha, y ninguna sobra', () => {
    const acciones = crear(1).listActions();
    const deMas = Object.keys(FICHAS).filter((id) => !acciones.some((a) => a.id === id));
    expect(deMas).toEqual([]);
    for (const a of acciones) expect({ [a.id]: Object.keys(FICHAS[a.id] ?? {}).sort() }).toEqual({ [a.id]: Object.keys(esquemaDe(a).campos).sort() });
  });
});

describe('catálogo', () => {
  it('ofrece lo que el cargo permite y explica lo que hoy no se puede', () => {
    const sim = crear();
    const todas = catalogo(sim).flatMap((a) => a.acciones);
    const ids = todas.map((a) => a.id);
    expect(ids).toContain('economia.cepo');
    expect(ids).not.toContain('congreso.votar'); // for legislators
    expect(new Set(ids).size).toBe(ids.length);
    expect(todas.find((a) => a.id === 'ejecutivo.levantar_estado_de_sitio')!.motivo).toMatch(/No hay estado de sitio/);
    expect(todas.find((a) => a.id === 'congreso.vetar')!.motivo).toMatch(/No hay leyes esperando tu firma/);
    expect(todas.find((a) => a.id === 'economia.devaluar')!.motivo).toBeNull();
    for (const a of todas) expect(`${a.nombre} ${a.descripcion} ${a.motivo}`).not.toMatch(CODIGO);
  });
  it('sin cargo, no ofrece actos de gobierno', () => {
    const sim = crear(5);
    sim.state.nucleo.actores[PRES]!.roles = [];
    // Running for President asks for no office (12C).
    expect(catalogo(sim).flatMap((a) => a.acciones.map((x) => x.id))).toEqual(['elecciones.postularse']);
  });
});

describe('formularios', () => {
  it('todos se abren en cualquier momento del mandato, se llenan y no dejan códigos a la vista', () => {
    for (const dias of [2, 200, 700]) {
      const sim = crear(dias);
      for (const { id } of catalogo(sim).flatMap((a) => a.acciones)) {
        let p: Params = {};
        // Fills in field by field, as the player would: the usual value, the first option that can be chosen or the minimum.
        for (let vuelta = 0; vuelta < 6; vuelta++) {
          const x = examinar(sim, id, p);
          const vacios = x.campos.filter((c) => p[c.id] === undefined && !c.opcional && c.tipo !== 'medidas');
          if (vacios.length === 0) break;
          for (const c of vacios) {
            const primera = (c.opciones?.find((o) => !o.motivo) ?? c.opciones?.[0])?.id;
            const fecha = new Date(((c.min ?? 0) + 1) * 86_400_000).toISOString().slice(0, 10);
            p = { ...p, [c.id]: c.defecto ?? { lista: primera, varios: primera && [primera], numero: (c.min ?? 0) + 1, fecha, fechas: [fecha], si_no: true, texto: 'Ministerio de Prueba', texto_largo: 'Fundamentación de prueba', medidas: undefined }[c.tipo] };
          }
        }
        const x = examinar(sim, id, p);
        for (const c of x.campos) for (const o of c.opciones ?? []) expect(`${id}: ${o.nombre} ${o.motivo ?? ''}`).not.toMatch(id === 'congreso.presentar_omnibus' ? /undefined/ : /: .*(undefined|NaN|\[object)/);
        expect(`${id}: ${x.motivos.join()}`).not.toMatch(/Invalid|expected|undefined/);
        if (x.estado === 'disponible') expect(sim.preview(PRES, id, paramsDelMotor(sim, id, p)).estado).toBe('disponible');
      }
    }
  });

  it('mirar un formulario no cambia la partida', () => {
    const sim = crear();
    const antes = serialize(sim);
    catalogo(sim);
    examinar(sim, 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:salud' });
    examinar(sim, 'ejecutivo.intervencion_federal', { provincia: 'formosa', causal: 'sedicion', interventor: 'ramiro_aguirre_lanus' });
    gabinete(sim);
    expect(serialize(sim)).toBe(antes);
  });

  it('pide lo que falta, marca lo que se pasa y recién entonces le pregunta al motor', () => {
    const sim = crear();
    expect(examinar(sim, 'economia.devaluar', {})).toMatchObject({ estado: 'incompleta', legalidad: null });
    expect(examinar(sim, 'economia.devaluar', { porcentaje: 500 }).motivos[0]).toMatch(/como máximo, 300/);
    expect(examinar(sim, 'economia.devaluar', { porcentaje: 20 }).estado).toBe('disponible');
    expect(examinar(sim, 'fiscal.reestructurar_deuda', { quita: 20 })).toMatchObject({ estado: 'no_disponible', motivos: ['No hay deuda en default'] });
  });

  it('la legalidad cambia con el instrumento, y cita la norma', () => {
    const sim = crear();
    const decreto = examinar(sim, 'fiscal.fijar_retenciones', { alicuota: 20, instrumento: 'decreto' });
    const ley = examinar(sim, 'fiscal.fijar_retenciones', { alicuota: 20, instrumento: 'ley' });
    expect(decreto.legalidad!.nivel).toBe('gris');
    expect(decreto.legalidad!.hallazgos[0]!.fuentes[0]!.articulos).toMatch(/^CN/);
    expect(ley.legalidad!.nivel).toBe('legal');
    // The chamber is only asked when there is a bill.
    expect(campo(decreto.campos, 'camara')).toBeUndefined();
    expect(campo(ley.campos, 'camara').opcional).toBe(true);
    expect(paramsDelMotor(sim, 'fiscal.fijar_retenciones', { alicuota: 20, instrumento: 'decreto', camara: 'senado' })).toEqual({ alicuota: 20, instrumento: 'decreto' });
  });

  it('en una lista se ve quién puede y por qué los demás no', () => {
    const { campos } = examinar(crear(), 'ejecutivo.ofrecer_cargo', { cargo: 'ministro:salud' });
    const personas = campo(campos, 'personaje').opciones!;
    expect(personas.find((o) => o.id === 'federico_zanotti')!.motivo).toBeUndefined();
    expect(personas.find((o) => o.id === 'tomas_garmendia')!.motivo).toMatch(/consentimiento de su Cámara/);
  });

  it('usa las unidades del formulario: 50 % es 0,5 para el motor', () => {
    const sim = crear();
    const c = campo(examinar(sim, 'fiscal.financiar_con_emision', {}).campos, 'fraccion');
    expect([c.min, c.max, c.unidad]).toEqual([0, 100, '%']);
    expect(paramsDelMotor(sim, 'fiscal.financiar_con_emision', { fraccion: 50 })).toEqual({ fraccion: 0.5 });
  });

  it('arma una ley ómnibus con medidas que van por ley', () => {
    const sim = crear();
    const una = [{ accion: 'fiscal.ley_tributaria', params: { tributo: 'iva', variacion: -5 } }];
    expect(examinar(sim, 'congreso.presentar_omnibus', { partes: [] }).motivos).not.toEqual([]);
    // One measure is a bill of its own since D-115.
    expect(examinar(sim, 'congreso.presentar_omnibus', { partes: una }).estado).toBe('disponible');
    const dos = { partes: [...una, { accion: 'fiscal.fijar_retenciones', params: { alicuota: 0 } }] };
    const x = examinar(sim, 'congreso.presentar_omnibus', dos);
    expect(x.estado).toBe('disponible');
    expect(x.campos.find(c => c.id === 'partes')!.medidas![1]!.campos.map((c) => c.id)).toEqual(['alicuota']);
    expect(sim.act(PRES, 'congreso.presentar_omnibus', paramsDelMotor(sim, 'congreso.presentar_omnibus', dos)).estado).toBe('ejecutada');
  });

  it('crea un ministerio con el nombre que se escribe', () => {
    const sim = crear();
    const p = { operacion: 'crear', nombre: 'Ministerio de la Pesca y el Río' };
    expect(paramsDelMotor(sim, 'ejecutivo.dnu_ley_de_ministerios', p).id).toBe('pesca_y_el_rio');
    sim.act(PRES, 'ejecutivo.dnu_ley_de_ministerios', paramsDelMotor(sim, 'ejecutivo.dnu_ley_de_ministerios', p), { aceptarRiesgo: true });
    expect((sim.state.ejecutivo as EstadoEjecutivo).ministerios['pesca_y_el_rio']?.nombre).toBe(p.nombre);
  });

  it('el cepo arranca con el cambio posible', () => {
    const sim = crear();
    const { cepo } = (sim.state.economia as EstadoEconomia).politica;
    expect(campo(examinar(sim, 'economia.cepo', {}).campos, 'activo').defecto).toBe(!cepo);
  });
});

describe('gabinete', () => {
  it('muestra quién es cada uno, sin números internos, y los cargos vacantes', () => {
    const sim = crear();
    sim.act(PRES, 'ejecutivo.remover_cargo', { cargo: 'ministro:salud' });
    const g = gabinete(sim);
    expect(g[0]).toMatchObject({ cargo: 'jefe_gabinete', persona: { nombre: 'Ignacio Barreiro', perfil: 'Operador político' } });
    expect(g.find((x) => x.cargo === 'ministro:salud')!.persona).toBeNull();
    expect(Object.keys(g[0]!.persona!).sort()).toEqual(['descripcion', 'edad', 'id', 'nombre', 'partido', 'perfil', 'trato']);
  });
});

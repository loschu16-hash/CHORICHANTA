import {beforeAll,describe,expect,it} from 'vitest';
import {crearPartida,deserialize,serialize,sistemasDelJuego,consejoDe,dictaduraVigente,type SimulationConfig,type EstadoFiscal,type EstadoCongreso,type EstadoPresupuesto} from '@chorichanta/motor';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
import {archivoPartida,catalogo,examinar,proyecto,resumir,presupuesto} from '../src';
let config:SimulationConfig;
beforeAll(async()=>{const c=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego());expect(c.problemas).toEqual([]);config={sistemas:sistemasDelJuego(),contenido:c.bundle};});
describe('ampliación local',()=>{
  it('consejo exclusivo, plazos, retorno adelantado y guardado persistente',()=>{
    let sim=crearPartida(config,{modo:'dictadura',semilla:'consejo-local'});
    sim.advance(1,{detenerEnDecision:false});
    const yo=sim.playerActors()[0]!.id;
    const p={motivo:'Restablecer garantías y proteger los servicios públicos'};
    const ids=catalogo(sim).flatMap(a=>a.acciones.map(x=>x.id));
    expect(ids).toContain('modos.observacion');
    expect(ids).not.toContain('congreso.vetar');
    expect(ids).not.toContain('elecciones.postularse');
    expect(sim.act(yo,'modos.dialogo',p).estado).toBe('no_disponible');
    expect(sim.act(yo,'modos.observacion',p).estado).toBe('ejecutada');
    expect(sim.act(yo,'modos.observacion',p).estado).toBe('no_disponible');
    sim=deserialize(serialize(sim),config).sim;
    for(const paso of ['dialogo','garantias','convocatoria']){
      expect(sim.preview(yo,'modos.'+paso,p).estado).toBe('no_disponible');
      sim.advance(7,{detenerEnDecision:false});
      expect(sim.act(yo,'modos.'+paso,p).estado).toBe('ejecutada');
    }
    const retorno=consejoDe(sim.state).retorno;
    expect(retorno-sim.today).toBe(30);
    expect(resumir(sim).consejo?.pasos.every(x=>x.dia)).toBe(true);
    expect(archivoPartida(sim,'Restablecer').total).toBeGreaterThanOrEqual(4);
    sim.advance(30,{detenerEnDecision:false});
    expect(dictaduraVigente(sim.state,sim.today)).toBe(false);
    expect(consejoDe(sim.state).completado).toBe(true);
    expect(catalogo(sim).flatMap(a=>a.acciones.map(x=>x.id))).toContain('congreso.vetar');
    expect(sim.act(yo,'modos.observacion',p).estado).toBe('no_disponible');
  });
  it('plan de facto entra en vigencia y no es ley ni está disponible en modo normal',()=>{
    const sim=crearPartida(config,{modo:'dictadura',semilla:'plan-local'});
    const normal=crearPartida(config,{semilla:'plan-local'});
    sim.advance(1,{detenerEnDecision:false});
    const p={inflacion_proyectada:60,crecimiento_gasto_real:3,motivo:'Continuidad de prestaciones'};
    const yo=sim.playerActors()[0]!.id;
    expect(sim.act(yo,'presupuesto.plan_de_facto',p).estado).toBe('ejecutada');
    expect((sim.state.presupuesto as EstadoPresupuesto).aprobado?.origen).toBe('de_facto');
    expect(sim.act(yo,'presupuesto.plan_de_facto',p).estado).toBe('no_disponible');
    expect(normal.preview(normal.playerActors()[0]!.id,'presupuesto.plan_de_facto',p).estado).toBe('no_disponible');
    sim.advance(23,{detenerEnDecision:false});
    expect((sim.state.presupuesto as EstadoPresupuesto).vigente.origen).toBe('de_facto');
    expect(presupuesto(sim).ley).toContain('sin aprobación legislativa');
  });
  it('recorte real y registro de la fundamentación',()=>{
    const sim=crearPartida(config,{semilla:'recorte-local'});
    sim.advance(1,{detenerEnDecision:false});
    const gasto=(sim.state.fiscal as EstadoFiscal).gasto.capital!;
    const p={partida:'capital',porcentaje:10,motivo:'Reprogramar una obra no prioritaria'};
    expect(examinar(sim,'fiscal.reducir_gasto_discrecional',p).estado).toBe('disponible');
    expect(sim.act(sim.playerActors()[0]!.id,'fiscal.reducir_gasto_discrecional',p).estado).toBe('ejecutada');
    expect((sim.state.fiscal as EstadoFiscal).gasto.capital).toBeCloseTo(gasto*.9,4);
    expect(archivoPartida(sim,'reprogramar').registros[0]?.detalle).toContain('Ahorro mensual estimado');
  });
  it('un proyecto con texto propio conserva las medidas reales y el procedimiento',()=>{
    const sim=crearPartida(config,{semilla:'ley-local'});
    sim.advance(84,{detenerEnDecision:false});
    const yo=sim.playerActors()[0]!.id;
    const p={titulo:'Plan de estabilización',fundamentacion:'Artículo 1. Objetivo fiscal y de deuda.',partes:[{accion:'fiscal.ley_tributaria',params:{tributo:'iva',variacion:-5}},{accion:'fiscal.acuerdo_fmi',params:{monto:10000,instrumento:'ley'}}]};
    expect(sim.act(yo,'congreso.presentar_omnibus',p,{aceptarRiesgo:true}).estado).toBe('ejecutada');
    const ley=Object.values((sim.state.congreso as EstadoCongreso).proyectos).find(x=>x.titulo===p.titulo)!;
    expect(ley.origen).toBe('diputados');
    expect(ley.partes.length).toBe(2);
    expect(proyecto(sim,ley.id)?.fundamentacion).toBe(p.fundamentacion);
  });
});

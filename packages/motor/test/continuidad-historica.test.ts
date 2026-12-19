import {beforeAll,describe,expect,it} from 'vitest';
import {crearPartida,serialize,deserialize,formatISO,diaHistorico,marcoActual,indicadoresHistoricos,dictaduraVigente,mandatosDe,consejoDe,sistemasDelJuego,type EstadoElecciones,type SimulationConfig} from '../src';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
let config:SimulationConfig;
beforeAll(async()=>{const c=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego());expect(c.problemas).toEqual([]);config={sistemas:sistemasDelJuego(),contenido:c.bundle};});
describe('continuidad histórica',()=>{
 it('mantiene datos oficiales separados de la calibración y no inventa años ausentes',()=>{
  expect(indicadoresHistoricos(config.contenido,2023).map(d=>d.valor)).toEqual([-1.6,211.4]);
  expect(indicadoresHistoricos(config.contenido,1835)).toEqual([]);
 });
 it('usa aniversarios históricos exactos, en vez de diciembre ficticio',()=>{
  for(const [id,fin] of [['urquiza_1854','1860-03-05'],['mitre_1862','1868-10-12'],['milei_2023','2027-12-10']] as const){
   const s=crearPartida(config,{historico:id,semilla:id});s.step();
   const e=s.state.elecciones as EstadoElecciones;
   expect(formatISO(diaHistorico(s.state,e.calendarioHistorico!.asuncion))).toBe(fin);
   expect(e.calendarioHistorico!.asuncion-e.calendarioHistorico!.eleccion).toBe(45);
   expect(marcoActual(s.state,s.today)).not.toBeNull();
  }
  const normal=crearPartida(config,{semilla:'normal'});expect((normal.state.elecciones as EstadoElecciones).calendarioHistorico).toBeUndefined();
 });
 it('puede celebrar una presidencial histórica en fecha independiente del calendario legislativo y transferir el poder',()=>{
  const s=crearPartida(config,{historico:'mitre_1862',semilla:'recambio'});s.step();
  const e=s.state.elecciones as EstadoElecciones;
  e.calendarioHistorico={inicio:s.today-100,eleccion:s.today+61,asuncion:s.today+106,transicion:false};
  const id=s.playerActors()[0]!.id;
  expect(s.preview(id,'elecciones.postularse',{}).estado).toBe('no_disponible'); // reelección inmediata no permitida
  const b=deserialize(serialize(s),config).sim;
  s.advance(107,{detenerEnDecision:false});b.advance(107,{detenerEnDecision:false});
  expect(e.historial.presidenciales.length).toBeGreaterThan(0);
  expect(e.historial.legislativas.length).toBe(0);
  expect(e.mandatos.length).toBe(2);
  expect(s.playerActors()[0]!.roles).not.toContain('presidente');
  expect(serialize(s)).toBe(serialize(b));
 },60000);
 it('reabre instituciones y fija elección civil sin borrar el origen de facto del mandato',()=>{
  const s=crearPartida(config,{historico:'videla_1976',semilla:'transicion'});s.step();
  expect(dictaduraVigente(s.state,s.today)).toBe(true);
  consejoDe(s.state).retorno=s.today+1;
  s.advance(3,{detenerEnDecision:false});
  expect(dictaduraVigente(s.state,s.today)).toBe(false);
  const e=s.state.elecciones as EstadoElecciones;
  expect(e.calendarioHistorico?.transicion).toBe(true);
  expect(e.calendarioHistorico!.eleccion).toBeGreaterThan(s.today+90);
  expect(mandatosDe(s.state).at(-1)?.defacto).toBe(true);
  expect(s.preview(s.playerActors()[0]!.id,'elecciones.postularse',{}).estado).toBe('no_disponible');
 },60000);
});

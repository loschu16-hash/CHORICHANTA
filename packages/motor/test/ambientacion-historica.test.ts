import {beforeAll,describe,expect,it} from 'vitest';
import {crearPartida,deserialize,serialize,formatISO,diaHistorico,monedaHistorica,formatoHistoricoDisponible,provinciaHistoricaDisponible,entidadHistoricaDisponible,historicoDe,motivoHistorico,sistemasDelJuego,type SimulationConfig,type EstadoEconomia,type EstadoFiscal,type EstadoPartidos} from '../src';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
let config:SimulationConfig;
beforeAll(async()=>{const r=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego());expect(r.problemas).toEqual([]);config={sistemas:sistemasDelJuego(),contenido:r.bundle};});
describe('ambientación por época',()=>{
 it('distingue estructuras, impuestos, deuda y moneda sin tocar las partidas comunes',()=>{
  const a=crearPartida(config,{historico:'rosas_1835',semilla:'epoca'}),b=crearPartida(config,{historico:'milei_2023',semilla:'epoca'}),normal=crearPartida(config,{semilla:'epoca'});
  expect((a.state.economia as EstadoEconomia).base.expectativa).not.toBe((b.state.economia as EstadoEconomia).base.expectativa);
  expect((a.state.fiscal as EstadoFiscal).deuda?.instrumentos.some(i=>i.acreedor==='fmi')).toBe(false);
  expect((b.state.fiscal as EstadoFiscal).deuda?.instrumentos.some(i=>i.acreedor==='fmi')).toBe(true);
  expect((a.state.partidos as EstadoPartidos).partidos.arc?.nombre).toContain('Federal');
  expect(historicoDe(normal.state)).toBeUndefined();
  expect(historicoDe(a.state)?.contexto?.moneda).toContain('provinciales');
  expect(monedaHistorica('1985-06-15')).toContain('Austral');
  expect(monedaHistorica('1992-01-01')).toContain('Peso argentino');
 });
 it('gates por fecha también impiden ejecutar medidas con dinero e instituciones inexistentes',()=>{
  const a=crearPartida(config,{historico:'rosas_1835',semilla:'restriccion'}),b=crearPartida(config,{historico:'milei_2023',semilla:'restriccion'});
  a.step();b.step();const id=a.playerActors()[0]!.id;
  expect(a.preview(id,'economia.fijar_tasa',{tasa:40}).estado).not.toBe('disponible');
  expect(motivoHistorico(a.state,a.today,'fiscal.acuerdo_fmi',{})).toContain('FMI');
  expect(motivoHistorico(b.state,b.today,'fiscal.acuerdo_fmi',{})).toBeNull();
  expect(formatoHistoricoDisponible(a.state,a.today,'television')).toBe(false);
  expect(formatoHistoricoDisponible(b.state,b.today,'television')).toBe(true);
  expect(provinciaHistoricaDisponible(a.state,a.today,'tierra_del_fuego')).toBe(false);
  expect(provinciaHistoricaDisponible(b.state,b.today,'tierra_del_fuego')).toBe(true);
  expect(entidadHistoricaDisponible(a.state,a.today,'union_europea')).toBe(false);
 });
 it('los expedientes tienen efectos fiscales y guardado determinista',()=>{
  const a=crearPartida(config,{historico:'rosas_1835',semilla:'episodio'});
  a.advance(4,{detenerEnDecision:false});const id=a.playerActors()[0]!.id;
  const d=a.decisions.forActor(id).find(d=>d.tipo==='historia:expediente');expect(d).toBeDefined();
  const b=deserialize(serialize(a),config).sim;
  const antes=(a.state.fiscal as EstadoFiscal).gasto.capital!;
  expect(a.decide(d!.id,'apoyo',id).ok).toBe(true);expect(b.decide(d!.id,'apoyo',id).ok).toBe(true);
  expect((a.state.fiscal as EstadoFiscal).gasto.capital).toBeCloseTo(antes*1.05,4);
  a.advance(30,{detenerEnDecision:false});b.advance(30,{detenerEnDecision:false});
  expect(serialize(a)).toBe(serialize(b));
  expect(formatISO(diaHistorico(a.state,a.today))).not.toContain('2027');
 },60000);
 it('avanza regímenes históricos de distintas épocas más allá de un mes',()=>{
  for(const id of ['urquiza_1854','yrigoyen_1916','peron_1946','videla_1976','alfonsin_1983','milei_2023']){
   const s=crearPartida(config,{historico:id,semilla:'mes-'+id});
   s.advance(65,{detenerEnDecision:false});
   expect(Number.isFinite((s.state.economia as EstadoEconomia).actividad.emae),id).toBe(true);
  }
 },90000);
});

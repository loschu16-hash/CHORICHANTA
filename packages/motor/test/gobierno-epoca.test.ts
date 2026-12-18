import {beforeAll,describe,it,expect} from 'vitest';
import {crearPartida,deserialize,serialize,sistemasDelJuego,historicoDe,perfilGobiernoHistorico,categoriaTerritorial,dictaduraVigente,eleccionesProvincialesHistoricasDisponibles,type EstadoFiscal,type SimulationConfig} from '../src';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
let config:SimulationConfig;
beforeAll(async()=>{const c=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego());expect(c.problemas).toEqual([]);config={sistemas:sistemasDelJuego(),contenido:c.bundle};});
describe('competencias de los gobiernos históricos',()=>{
 it('Rosas gobierna Buenos Aires y no ejerce competencias federales; la aduana sí afecta los flujos',()=>{
  const s=crearPartida(config,{historico:'rosas_1835',semilla:'aduana'}),id=s.playerActors()[0]!.id;
  expect(perfilGobiernoHistorico(historicoDe(s.state)!).titulo).toContain('Buenos Aires');
  expect(categoriaTerritorial(s.state,s.today,'buenos_aires')).toBe('jurisdiccion_propia');
  expect(categoriaTerritorial(s.state,s.today,'cordoba')).toBe('provincia_autonoma');
  expect(s.preview(id,'ejecutivo.intervencion_federal',{provincia:'cordoba',motivo:'Prueba histórica'}).estado).not.toBe('disponible');
  s.step();
  const params={importacion:40,exportacion:25,motivo:'Revisión de derechos aduaneros'};
  expect(s.preview(id,'fiscal.aduana_historica',params).estado).toBe('disponible');
  expect(s.act(id,'fiscal.aduana_historica',params,{aceptarRiesgo:true}).estado).toBe('ejecutada');
  const f=s.state.fiscal as EstadoFiscal;
  expect(f.politica.aranceles).toBe(40);expect(f.politica.retenciones).toBe(25);
  const r=deserialize(serialize(s),config).sim;s.step();r.step();
  expect(serialize(s)).toEqual(serialize(r));expect(f.hoy.transferenciasAutomaticas).toBe(0);expect(f.hoy.aportesAtn).toBe(0);
 });
 it('no ofrece la aduana porteña a un presidente nacional; habilita instituciones nacionales según régimen',()=>{
  const s=crearPartida(config,{historico:'milei_2023',semilla:'moderno'}),id=s.playerActors()[0]!.id;
  expect(s.preview(id,'fiscal.aduana_historica',{importacion:40,exportacion:25,motivo:'Prueba'}).estado).toBe('no_disponible');
  expect(eleccionesProvincialesHistoricasDisponibles(s.state,s.today)).toBe(true);
  const v=crearPartida(config,{historico:'videla_1976',semilla:'dictadura'});expect(dictaduraVigente(v.state,v.today)).toBe(true);expect(eleccionesProvincialesHistoricasDisponibles(v.state,v.today)).toBe(false);
 });
});

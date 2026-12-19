import {plazoVeto,efectoVigente} from '../src/core/constitucion-vigente';
import {beforeAll,describe,expect,it} from 'vitest';
import {crearPartida,serialize,deserialize,sistemasDelJuego,corteHistoricaDisponible,ministerioHistoricoDisponible,provinciaHistoricaDisponible, type SimulationConfig} from '../src';
import {declararReforma,PROCESO_REFORMA} from '../src/sistemas/congreso/reformas';
import type {EstadoCongreso} from '../src/sistemas/congreso';
import type {ProcessContext} from '../src/core/system';
import {resultado} from '../src/sistemas/congreso/legislativo';
import {creditoDisponible} from '../src/sistemas/presupuesto';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
let config:SimulationConfig;
beforeAll(async()=>{const c=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego());expect(c.problemas).toEqual([]);config={sistemas:sistemasDelJuego(),contenido:c.bundle};});
describe('ampliación presidencial',()=>{
 for(const id of ['martin_echeverry','mauro','harina','ale'])it('permite gobernar con '+id,()=>{
  const s=crearPartida(config,{modo:'presidente',personaje:id,semilla:id});
  expect(s.playerActors()[0]?.id).toBe(id);
  expect(s.playerActors()[0]?.roles).toContain('presidente');s.step();
 });
 it('la reforma exige dos tercios de todos los miembros y registra el texto',()=>{
  expect(resultado('dos_tercios_total',257,171,0,0,false).aprobado).toBe(false);
  expect(resultado('dos_tercios_total',257,172,0,0,false).aprobado).toBe(true);
  const s=crearPartida(config,{semilla:'reforma'});
  s.step();const id=s.playerActors()[0]!.id;
  const a=s.act(id,'congreso.proponer_reforma',{articulo:14,texto:'Toda persona tendrá derecho a expresar libremente sus ideas.',motivo:'Garantizar derechos'},{aceptarRiesgo:true});
  expect(a.estado).toBe('ejecutada');
 });
 it('convoca, elige y resuelve una Convención que cambia el plazo de veto',()=>{
  const s=crearPartida(config,{semilla:'convencion'});s.step();
  const id=s.playerActors()[0]!.id;
  expect(s.act(id,'congreso.proponer_reforma',{articulo:80,texto:'El Ejecutivo dispone de cinco días hábiles para el veto.',motivo:'Modificar plazo constitucional',efecto:'veto_cinco'},{aceptarRiesgo:true}).estado).toBe('ejecutada');
  const c=s.state.congreso as EstadoCongreso;
  const p=Object.values(c.proyectos).find(p=>p.accion==='congreso.proponer_reforma')!;
  // Fixture: both chambers have passed the declaration unanimously. The daily convention process is real.
  const porBloque=Object.fromEntries(Object.keys(c.bloques).map(id=>[id,[10,0,0,0] as [number,number,number,number]]));
  p.votaciones=['diputados','senado'].map(camara=>({dia:s.today,camara:camara as 'diputados'|'senado',instancia:'recinto',presentesQuorum:100,quorum:true,si:100,no:0,abstenciones:0,ausentes:0,requerido:67,aprobado:true,porBloque,nominales:{},desempate:null}));
  const ctx=(hoy:number)=>({estado:s.state,propio:c,hoy,aplicar:()=>{},contenido:(t:string)=>config.contenido[t]} as unknown as ProcessContext<EstadoCongreso>);
  declararReforma(ctx(s.today),p);
  expect(p.etapa).toBe('resuelto');
  const plazos=config.contenido['congreso.reformas'] as {dias_eleccion:number;dias_convencion:number};
  expect([c.reformas![0]!.eleccion-s.today,c.reformas![0]!.convencion-s.today]).toEqual([plazos.dias_eleccion,plazos.dias_convencion]);
  PROCESO_REFORMA.ejecutar(ctx(s.today+plazos.dias_eleccion-1));
  expect(c.reformas?.[0]?.estado).toBe('convocada');
  PROCESO_REFORMA.ejecutar(ctx(s.today+60));
  expect(c.reformas?.[0]?.estado).toBe('elegida');
  expect(plazoVeto(s.state)).toBe(10);
  expect(Object.values(c.reformas?.[0]?.delegados??{}).reduce((a,b)=>a+b,0)).toBe(100);
  PROCESO_REFORMA.ejecutar(ctx(s.today+90));
  expect(c.reformas?.[0]?.estado).toBe('aprobada');
  expect(c.reformas?.[0]?.texto).toContain('cinco días');
  expect(plazoVeto(s.state)).toBe(5);
  expect(efectoVigente(deserialize(serialize(s),config).sim.state,'plazo')).toBe('veto_cinco');
 });
 it('reduce crédito pendiente, persiste y no permite recortar más del límite',()=>{
  const s=crearPartida(config,{semilla:'tesoro'}),id=s.playerActors()[0]!.id;
   s.step();const antes=creditoDisponible(s.state,'subsidios');
  const params={partida:'subsidios',porcentaje:10,motivo:'Preservar recursos públicos'};
  const act=s.act(id,'presupuesto.desafectar',params,{aceptarRiesgo:true});expect(act.estado).toBe('ejecutada');
  expect(creditoDisponible(s.state,'subsidios')).toBeLessThan(antes);
  expect(s.preview(id,'presupuesto.desafectar',{...params,porcentaje:80}).estado).not.toBe('disponible');
  expect(serialize(deserialize(serialize(s),config).sim)).toEqual(serialize(s));
 });
 it('distingue la justicia y el territorio histórico',()=>{
  const s=crearPartida(config,{historico:'rosas_1835',semilla:'rosas'});
  expect(corteHistoricaDisponible(s.state,s.today)).toBe(false);
  expect(ministerioHistoricoDisponible(s.state,s.today,'jefe_gabinete')).toBe(false);
  const u=crearPartida(config,{historico:'urquiza_1854',semilla:'urquiza'});
  expect(provinciaHistoricaDisponible(u.state,u.today,'buenos_aires')).toBe(false);
  const e=u.state.ejecutivo as import('../src').EstadoEjecutivo;
  expect(e.jefatura.titular).toBeNull();
  expect(e.ministerios['economia']?.titular).toBe('hist_min_economia_urquiza_1854');
  expect((u.state.actores as import('../src').EstadoActores).personajes[e.ministerios['economia']!.titular!]?.nombre).toBe('Mariano Fragueiro');
 });
 it('no permite reforma constitucional cuando el Congreso está suspendido',()=>{
  const s=crearPartida(config,{modo:'dictadura',semilla:'dictadura'}),id=s.playerActors()[0]!.id;
  expect(s.preview(id,'congreso.proponer_reforma',{articulo:14,texto:'Toda persona tendrá derecho a expresar libremente sus ideas.',motivo:'Garantizar derechos'}).estado).toBe('no_disponible');
 });
});

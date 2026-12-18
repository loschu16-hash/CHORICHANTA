import {beforeAll, describe, expect, it} from 'vitest';
import {crearPartida, dictaduraVigente, consejoDisponible, diaHistorico, formatISO, gobernantesDe, historicoDe, serialize, deserialize, sistemasDelJuego, type SimulationConfig} from '../src';
import {cargarContenido} from '../../../tools/lib/cargar-contenido';
import {RAIZ_CONTENIDO} from '../../../tools/lib/rutas';
let config: SimulationConfig;
beforeAll(async()=>{ const c=await cargarContenido(RAIZ_CONTENIDO,sistemasDelJuego()); expect(c.problemas).toEqual([]); config={sistemas:sistemasDelJuego(),contenido:c.bundle}; });
describe('Gobernantes históricos jugables',()=>{
  it('cada mandato del archivo puede iniciarse y avanzar un día',()=>{
    const lista=gobernantesDe(config.contenido);
    expect(lista.length).toBeGreaterThanOrEqual(66);
    for(const g of lista){
      const s=crearPartida(config,{historico:g.id,semilla:'hist-'+g.id});
      s.step();
      expect(s.playerActors()[0]?.nombre,g.id).toBe(g.nombre);
      expect(formatISO(diaHistorico(s.state,s.today)),g.id).toBe(g.desde);
      expect(historicoDe(s.state)?.id).toBe(g.id);
      expect(s.playerActors()[0]?.roles).toContain('presidente');
    }
  },60000);
  it('distingue Rosas, Urquiza, Guido, Videla y Milei, sin Congreso activo cuando no corresponde',()=>{
    const lista=gobernantesDe(config.contenido);
    for(const [id,cerrado,consejo] of [['rosas_1835',true,false],['urquiza_1854',true,false],['guido_1962',true,true],['videla_1976',true,true],['milei_2023',false,false]] as const){
      const g=lista.find(x=>x.id===id); expect(g,id).toBeTruthy();
      const s=crearPartida(config,{historico:id,semilla:'hist-regimen'});s.step();
      expect(dictaduraVigente(s.state,s.today),id).toBe(cerrado);
      expect(consejoDisponible(s.state,s.today),id).toBe(consejo);
      if(cerrado) expect(s.preview(s.playerActors()[0]!.id,'congreso.presentar_omnibus',{}).estado).toBe('no_disponible');
      const recon=deserialize(serialize(s),config).sim;
      expect(historicoDe(recon.state)?.id).toBe(id);
      expect(dictaduraVigente(recon.state,recon.today)).toBe(cerrado);
    }
  });
});

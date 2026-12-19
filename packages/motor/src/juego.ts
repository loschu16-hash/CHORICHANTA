/**
 * Assembly of the game: the list of systems that make up CHORICHANTA.
 * Each stage adds its systems here (see 03-HOJA-DE-RUTA.md).
 */
import type { SystemDef } from './core/system';
import { sistemaActores } from './sistemas/actores';
import { sistemaArchivo } from './sistemas/archivo';
import { sistemaCalendario } from './sistemas/calendario';
import { sistemaCongreso } from './sistemas/congreso';
import { sistemaConstitucion } from './sistemas/constitucion';
import { sistemaEconomia } from './sistemas/economia';
import { sistemaEjecutivo } from './sistemas/ejecutivo';
import { sistemaElecciones } from './sistemas/elecciones';
import { sistemaProvinciales } from './sistemas/provinciales';
import { sistemaCampania } from './sistemas/campania';
import { sistemaCarrera } from './sistemas/carrera';
import { sistemaDoctrina } from './sistemas/doctrina';
import { sistemaDificultad } from './sistemas/dificultad';
import { sistemaCompromisos } from './sistemas/compromisos';
import { sistemaAudiencias } from './sistemas/audiencias';
import { sistemaGabinete } from './sistemas/gabinete';
import { sistemaCriticas } from './sistemas/criticas';
import { sistemaGestion } from './sistemas/gestion';
import { sistemaLegado } from './sistemas/legado';
import { sistemaHistoria } from './sistemas/historia';
import { sistemaModos } from './sistemas/modos';
import { sistemaMedios } from './sistemas/medios';
import { sistemaConflictos } from './sistemas/conflictos';
import { sistemaEncuestas } from './sistemas/encuestas';
import { sistemaSociedad } from './sistemas/sociedad';
import { sistemaJusticia } from './sistemas/justicia';
import { sistemaDiplomacia } from './sistemas/diplomacia';
import { sistemaEventos } from './sistemas/eventos';
import { sistemaPalabra } from './sistemas/palabra';
import { sistemaExterior } from './sistemas/exterior';
import { sistemaFiscal } from './sistemas/fiscal';
import { sistemaInformacion } from './sistemas/informacion';
import { sistemaPartidos } from './sistemas/partidos';
import { sistemaPoblacion } from './sistemas/poblacion';
import { sistemaControl } from './sistemas/control';
import { sistemaHitos } from './sistemas/hitos';
import { sistemaInteligencia } from './sistemas/inteligencia';
import { sistemaRegistro } from './sistemas/registro';
import { sistemaSalud } from './sistemas/salud';
import { sistemaPresupuesto } from './sistemas/presupuesto';
import { sistemaSectores } from './sistemas/sectores';
import { sistemaProvincias } from './sistemas/provincias';

export function sistemasDelJuego(): SystemDef<any>[] {
  return [
    sistemaCalendario,
    sistemaPartidos,
    sistemaActores,
    sistemaProvincias,
    sistemaCongreso,
    sistemaExterior,
    sistemaPoblacion,
    sistemaConstitucion,
    sistemaEjecutivo,
    sistemaEconomia,
    sistemaInformacion,
    sistemaFiscal,
    sistemaPresupuesto,
    sistemaSectores,
    sistemaElecciones,
    sistemaJusticia,
    sistemaSociedad,
    sistemaEncuestas,
    sistemaConflictos,
    sistemaMedios,
    sistemaProvinciales,
    sistemaDiplomacia,
    sistemaEventos,
    sistemaPalabra,
    sistemaCarrera,
    sistemaCampania,
    sistemaArchivo,
    sistemaModos,
    sistemaHistoria,
    sistemaDoctrina,
    sistemaDificultad,
    sistemaCompromisos,
    sistemaAudiencias,
    sistemaGabinete,
    sistemaControl,
    sistemaRegistro,
    sistemaHitos,
    sistemaInteligencia,
    sistemaSalud,
    sistemaCriticas,
    sistemaGestion,
    sistemaLegado,
  ];
}

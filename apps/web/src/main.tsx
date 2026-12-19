import '@fontsource-variable/archivo/wdth.css';
import './estilo.css';
import './marco.css';
import { createRoot } from 'react-dom/client';
import { useJuego } from './juego';
import { Despacho } from './pantallas/Despacho';
import { Inicio } from './pantallas/Inicio';
import { ponerSonido } from './sonido';

function App() {
  const { estado, pedir, cerrarExamen, cerrarMensaje, cerrarRecibo } = useJuego();
  return (
    <>
      {estado.resumen ? <Despacho estado={estado} resumen={estado.resumen} pedir={pedir} cerrarExamen={cerrarExamen} cerrarRecibo={cerrarRecibo} /> : <Inicio partidas={estado.partidas} modos={estado.modos} historia={estado.historia} fallo={!!estado.mensaje?.error} pedir={pedir} />}
      <div className="mensajes" role="status">
        {estado.mensaje && (
          <p className={estado.mensaje.error ? 'mensaje error' : 'mensaje'}>
            {estado.mensaje.texto}
            <button type="button" onClick={cerrarMensaje}>Cerrar</button>
          </p>
        )}
      </div>
    </>
  );
}

ponerSonido();
createRoot(document.getElementById('raiz')!).render(<App />);

import '@fontsource-variable/archivo/wdth.css';
import './estilo.css';
import { createRoot } from 'react-dom/client';
import { useJuego } from './juego';
import { Despacho } from './pantallas/Despacho';
import { Inicio } from './pantallas/Inicio';

function App() {
  const { estado, pedir, cerrarMensaje } = useJuego();
  return (
    <>
      {estado.resumen ? <Despacho estado={estado} resumen={estado.resumen} pedir={pedir} /> : <Inicio partidas={estado.partidas} fallo={!!estado.mensaje?.error} pedir={pedir} />}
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

createRoot(document.getElementById('raiz')!).render(<App />);

/**
 * The desktop version (Etapa 12E, D-091): a window with the same web game. Pages
 * and saved games are served at `chorichanta://juego`, a private address: no
 * port is opened and nothing goes out to the Internet.
 */
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, protocol, session } from 'electron';
import { atenderPartidas, Partidas } from './partidas.mjs';

const ORIGEN = 'chorichanta://juego';
const WEB = app.isPackaged ? join(app.getAppPath(), 'web') : fileURLToPath(new URL('../../web/build', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2',
};
const POLITICA = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

protocol.registerSchemesAsPrivileged([{ scheme: 'chorichanta', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

async function pagina(url) {
  const pedida = decodeURIComponent(new URL(url).pathname);
  const ruta = normalize(join(WEB, pedida === '/' ? 'index.html' : pedida));
  if (!ruta.startsWith(WEB + sep)) return new Response(null, { status: 403 });
  try {
    return new Response(await readFile(ruta), { headers: { 'content-type': TIPOS[extname(ruta)] ?? 'application/octet-stream', 'content-security-policy': POLITICA } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

let ventana = null;

function abrir() {
  ventana = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#d9939a', title: 'CHORICHANTA',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', devTools: !app.isPackaged },
  });
  const { webContents } = ventana;
  ventana.once('ready-to-show', () => { ventana.maximize(); ventana.show(); });
  // The game never leaves its page.
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e) => e.preventDefault());
  webContents.on('before-input-event', (e, tecla) => {
    if (tecla.type !== 'keyDown' || tecla.key !== 'F11') return;
    ventana.setFullScreen(!ventana.isFullScreen());
    e.preventDefault();
  });

  // Closing the window saves, like the «Salir» button. If the game does not answer, it closes anyway.
  let cerrando = false;
  ventana.on('close', (e) => {
    if (cerrando) return;
    e.preventDefault();
    cerrando = true;
    const tope = new Promise((ok) => setTimeout(() => ok(true), 8000));
    const guardar = webContents.executeJavaScript('window.chorichantaCerrar ? window.chorichantaCerrar() : true').catch(() => true);
    void Promise.race([guardar, tope]).then((listo) => {
      // It could not be saved and the player was told: the next attempt closes.
      if (listo === false) cerrando = false;
      else ventana.destroy();
    });
  });
  ventana.on('closed', () => { ventana = null; });
  webContents.on('render-process-gone', () => { cerrando = true; });
  void ventana.loadURL(`${ORIGEN}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (ventana?.isMinimized()) ventana.restore();
    ventana?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    const partidas = new Partidas(join(app.getPath('userData'), 'partidas'));
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_w, _p, responder) => responder(false));
    protocol.handle('chorichanta', async (pedido) => (await atenderPartidas(partidas, pedido)) ?? pagina(pedido.url));
    abrir();
  });
}

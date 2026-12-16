const { app, BrowserWindow, ipcMain, dialog, Menu, net, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------------------------------------------------------------- actualizaciones
// Las versiones nuevas se publican en el repo de GitHub: version.json dice cuál es
// la última y Vertimapa.html es el programa. Solo se descarga el HTML (unos MB);
// el .exe solo hay que cambiarlo si version.json pide una Electron más nueva.
const REPO = 'Cimentacion/vertimapa';
const RAW = process.env.VERTIMAPA_RAW || `https://raw.githubusercontent.com/${REPO}/main/`;
const PAGINA = `https://github.com/${REPO}`;
const CARPETA_ACT = () => path.join(app.getPath('userData'), 'actualizacion');
const VERSION_BASE = require('./package.json').version;

let win = null;

function comparar(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

// La versión que se va a abrir: la descargada si es más nueva que la que trae el .exe.
function versionActual() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(CARPETA_ACT(), 'version.json'), 'utf8'));
    if (comparar(info.version, VERSION_BASE) > 0 && fs.existsSync(path.join(CARPETA_ACT(), 'index.html')))
      return { version: info.version, archivo: path.join(CARPETA_ACT(), 'index.html') };
  } catch (e) {}
  return { version: VERSION_BASE, archivo: path.join(__dirname, 'index.html') };
}

async function bajar(url) {
  const r = await net.fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

let buscando = false;
// manual = true cuando lo pide el botón de Ajustes: entonces también avisa si no hay nada.
async function buscarActualizacion(manual) {
  if (buscando) return 'Ya estoy buscando…';
  buscando = true;
  try {
    const remoto = JSON.parse((await bajar(RAW + 'version.json')).toString('utf8'));
    const actual = versionActual();
    if (comparar(remoto.version, actual.version) <= 0) return manual ? `Tienes la última versión (${actual.version}).` : null;
    if (remoto.electron_min && comparar(remoto.electron_min, process.versions.electron) > 0) {
      const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Abrir la página de descarga', 'Más tarde'], defaultId: 0,
        title: 'Vertimapa', message: `Hay una versión nueva (${remoto.version}) que necesita el programa completo.`,
        detail: 'Esta vez no basta con la actualización automática: descarga el zip nuevo y sustituye la carpeta. Tus mapas guardados no se tocan.' });
      if (r.response === 0) shell.openExternal(PAGINA);
      return null;
    }
    const html = await bajar(RAW + (remoto.archivo || 'Vertimapa.html'));
    const hash = crypto.createHash('sha256').update(html).digest('hex');
    if (remoto.sha256 && hash !== remoto.sha256) throw new Error('el archivo descargado no coincide con su huella');
    if (!html.toString('utf8', 0, 200).toLowerCase().includes('<!doctype html')) throw new Error('el archivo descargado no es la página del programa');
    fs.mkdirSync(CARPETA_ACT(), { recursive: true });
    fs.writeFileSync(path.join(CARPETA_ACT(), 'index.html.tmp'), html);
    fs.renameSync(path.join(CARPETA_ACT(), 'index.html.tmp'), path.join(CARPETA_ACT(), 'index.html'));
    fs.writeFileSync(path.join(CARPETA_ACT(), 'version.json'), JSON.stringify({ version: remoto.version }));
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Reiniciar ahora', 'Al cerrar'], defaultId: 0,
      title: 'Vertimapa', message: `Vertimapa ${remoto.version} descargado.`,
      detail: (remoto.notas ? remoto.notas + '\n\n' : '') + 'Tu mapa está autoguardado, así que puedes reiniciar sin perder nada. Si eliges «Al cerrar», la versión nueva se abrirá la próxima vez.' });
    if (r.response === 0) win.loadFile(versionActual().archivo);
    return null;
  } catch (e) {
    return manual ? 'No se pudo comprobar: ' + e.message : null;
  } finally { buscando = false; }
}

// ---------------------------------------------------------------- ventana
function crear() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1500, height: 900, title: 'Vertimapa', backgroundColor: '#131517',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.maximize();
  win.loadFile(versionActual().archivo);
  // F12 abre las herramientas de desarrollo, por si algo falla.
  win.webContents.on('before-input-event', (e, input) => { if (input.key === 'F12' && input.type === 'keyDown') win.webContents.toggleDevTools(); });
  win.webContents.once('did-finish-load', () => setTimeout(() => buscarActualizacion(false), 3000));
}

ipcMain.handle('elegirGuardar', async (e, nombre, extensiones) => {
  const r = await dialog.showSaveDialog({ defaultPath: nombre, filters: [{ name: extensiones.join(', ').toUpperCase(), extensions: extensiones }] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('escribir', async (e, ruta, datos) => { await fs.promises.writeFile(ruta, Buffer.from(datos)); return true; });
ipcMain.handle('abrir', async (e, extensiones) => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: extensiones.join(', ').toUpperCase(), extensions: extensiones }] });
  if (r.canceled || !r.filePaths.length) return null;
  const ruta = r.filePaths[0];
  return { ruta, nombre: path.basename(ruta), texto: await fs.promises.readFile(ruta, 'utf8') };
});
ipcMain.handle('buscarActualizacion', () => buscarActualizacion(true));

// ---------------------------------------------------------------- biblioteca de texturas
// Las imágenes que haya en la carpeta "texturas" junto al .exe (con subcarpetas por categoría)
// salen en la pestaña Texturas del programa.
const CARPETA_TEX = () => path.join(app.isPackaged ? path.dirname(process.execPath) : __dirname, 'texturas');
ipcMain.handle('texturasLocales', async () => {
  const raiz = CARPETA_TEX(), out = [];
  const recorrer = (dir, rel) => {
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    ents.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    for (const e of ents) {
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(ruta, rel ? rel + ' / ' + e.name : e.name);
      else if (/\.(png|jpe?g|webp|bmp|gif)$/i.test(e.name)) out.push({ cat: rel || 'Sueltas', nombre: e.name.replace(/\.[^.]+$/, ''), ruta, url: require('url').pathToFileURL(ruta).href });
    }
  };
  recorrer(raiz, '');
  return { carpeta: raiz, texturas: out };
});
ipcMain.handle('leerTexturaLocal', async (e, ruta) => {
  if (!path.resolve(ruta).startsWith(path.resolve(CARPETA_TEX()))) return null;
  const ext = path.extname(ruta).slice(1).toLowerCase().replace('jpg', 'jpeg');
  return 'data:image/' + ext + ';base64,' + (await fs.promises.readFile(ruta)).toString('base64');
});
ipcMain.handle('abrirCarpetaTexturas', async () => { fs.mkdirSync(CARPETA_TEX(), { recursive: true }); return shell.openPath(CARPETA_TEX()); });

app.whenReady().then(crear);
app.on('window-all-closed', () => app.quit());

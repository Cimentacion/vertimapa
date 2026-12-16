const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('vmNativo', {
  elegirGuardar: (nombre, ext) => ipcRenderer.invoke('elegirGuardar', nombre, ext),
  escribir: (ruta, datos) => ipcRenderer.invoke('escribir', ruta, datos),
  abrir: (ext) => ipcRenderer.invoke('abrir', ext),
  buscarActualizacion: () => ipcRenderer.invoke('buscarActualizacion'),
  texturasLocales: () => ipcRenderer.invoke('texturasLocales'),
  leerTexturaLocal: (ruta) => ipcRenderer.invoke('leerTexturaLocal', ruta),
  abrirCarpetaTexturas: () => ipcRenderer.invoke('abrirCarpetaTexturas')
});

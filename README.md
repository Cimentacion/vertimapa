# Vertimapa

Editor de mapas por vértices estilo PS2 para Godot. Exporta `.glb` con texturas, vertex colors, luz horneada, colisiones y cámaras fijas.

- `Vertimapa.html`: el programa entero en un archivo. Se abre con cualquier navegador.
- `version.json`: la última versión. El programa de Windows lo consulta al abrirse y se descarga `Vertimapa.html` si hay una más nueva.
- `escritorio/`: el código de la versión de Windows (Electron 33).

## Publicar una versión nueva

1. Cambia `VERSION` dentro de `Vertimapa.html`.
2. En `version.json` pon la misma versión y la huella: `sha256sum Vertimapa.html`.
3. Si la versión necesita una Electron más nueva, sube `electron_min`: el programa pedirá descargar el zip completo en vez de actualizarse solo.

## Créditos

El personaje del botón Personaje es de Quaternius (CC0), el mismo que usa el survival horror.

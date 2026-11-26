# Experimento de Cournot

El ensayo de GitHub Pages reproduce los 30 periodos, los dos cuestionarios y los siete tratamientos del proyecto oTree. Una persona controla una empresa y un algoritmo ejecuta las otras once. El ensayo calcula importes referenciales. Guarda el progreso en la pestaña y exporta archivos CSV al finalizar.

## Ensayo web

Requiere Node.js 22 o posterior para la vista previa y las pruebas. Desde la raíz del repositorio:

```sh
node tests/serve.mjs
node --test tests/engine.test.mjs
```

La terminal imprime la dirección local. Para correr los siete recorridos en Chromium, instala Playwright en un entorno de desarrollo local:

```sh
npm install --no-save playwright@1.62.1
npx playwright install chromium
node --test tests/browser.test.mjs
```

Configura `COURNOT_URL` para probar una publicación con los mismos recorridos. La suite instala un reloj de prueba para comprobar el comportamiento al agotarse los plazos sin esperar cada cuenta regresiva.

## Sesiones con 12 participantes

El proyecto en `otree/` ejecuta las sesiones simultáneas, las pantallas de espera y las exportaciones de investigación. Consulta [las instrucciones de oTree](otree/README.md) para crear una sesión. GitHub Pages sirve el ensayo estático desde `docs/`. Las sesiones simultáneas requieren ejecutar el servidor oTree.

Para probar todos los tratamientos con los bots de oTree, instala `otree/requirements.txt` en un entorno virtual de Python 3.13 y ejecuta desde `otree/`:

```sh
otree test
```

## Publicación

En GitHub Pages, selecciona **Deploy from a branch**, la rama **main** y la carpeta **/docs**. El directorio contiene la página, su hoja de estilo y dos módulos JavaScript. Las pruebas y el código de oTree se mantienen en el repositorio fuera de la ruta publicada.

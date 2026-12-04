# Reels de KlimaFacturas («Klima Toon»)

Fábrica de Reels verticales (1080×1920, 30 fps) con personaje, voz, subtítulos palabra a palabra y comprobación automática
de la zona segura de Instagram, TikTok y YouTube Shorts. Todo sale de un guion JSON: **sin editor de vídeo**.

El estilo (rayos de sol, número gigante con contorno, caja de selección en la palabra clave, lluvia de billetes, personaje con
contorno de pegatina) sigue el de las cuentas de historias cortas de dinero y autónomos, con los colores y las tipografías
de KlimaFacturas. Está hecho con [HyperFrames](https://github.com/heygen-com/hyperframes) (HTML + GSAP, render determinista).

## Un reel, de principio a fin

```bash
cd videos/klima-reels
node motor/voz.mjs reels/03-igic-canarias.json                       # 1. voz (Piper) + segundo de cada palabra
node motor/build.mjs reels/03-igic-canarias.json --comprobar --fotos # 2. monta, comprueba (estricto) y fotografía
node motor/build.mjs reels/03-igic-canarias.json --render            # 3. MP4 en salida/
node motor/verificar.mjs 03-igic-canarias                            # 4. puerta de calidad (✓/✗/⚠)
```

Las fotos de `--fotos` quedan en `.build/<id>/fotos/` (con hojas de contactos): se miran antes de dar el visto bueno.

### El guion (`reels/NN-nombre.json`)

Cada escena lleva `habla`, que es a la vez lo que se dice y lo que se ve en los subtítulos:

| Marca | Significa |
|---|---|
| `¿*VeriFactu* otra vez?` | la palabra entre asteriscos recibe la caja de selección |
| `{2027\|dos mil veintisiete}` | el subtítulo pone «2027» y la voz dice las tres palabras |
| `*{50.000 €\|cincuenta mil euros}*` | las dos cosas a la vez |

Con la voz hecha, la **duración de cada escena sale de las palabras** (no se escribe a mano). El resto de campos de la escena
`toon`: `fondo` (`solrosa`/`solvino`), `titulo.lineas`, `numeros` (con `en` = palabra en que entra, `tachado`, `pre`, `post`),
`personaje.pose` y `personaje.cambios`, `placa`, `sello`, `iconos`, `dinero`. Mira `reels/03-igic-canarias.json`.

## Zona segura

Todo lo que se lee va dentro de **x 120–888 e y 288–1248** (por debajo de y = 840, hasta x = 780). Es la zona que
`hyperframes check` aplica a las tres plataformas a la vez y entra también en el recorte 4:5 del feed y en la rejilla 3:4 del
perfil. Arriba, abajo y a la derecha solo hay decoración (rayos, frente del mostrador, billetes). El motor **calcula las
alturas antes de dibujar** y falla si algo no cabe.

## Puerta de calidad

`node motor/verificar.mjs <id>` comprueba el formato del MP4, que `hyperframes check --strict` no dé ni un aviso, la
sonoridad (−14 LUFS, pico ≤ −1 dBFS), que fotogramas = duración × 30, el caption (≤ 2.200 caracteres, ≤ 30 etiquetas, crédito de
la música, etiqueta de contenido hecho con IA) y que cada dato legal esté verificado hace ≤ 3 días. Los avisos (⚠) obligan a
mirar el BOE el día de publicar.

## Personajes

`node motor/personaje.cjs <hoja.png> personajes/<nombre> hola,celebra,agobio,senala,piensa,sorpresa '#2b0d18' 14 'x,y;x,y'`
recorta cada pose de una hoja con fondo liso, quita el fondo, añade el contorno de pegatina y mide la cabeza (para que todas
las poses queden con la cabeza en el mismo sitio y del mismo tamaño). El último argumento son los huecos de fondo encerrados
(entre brazo y cara) que hay que borrar: `DEPURAR=1` lista los candidatos con sus coordenadas.

El personaje de los reels es el **avatar de Klima** (`personajes/avatar`), dibujado en vectores por `node motor/avatar.mjs`: obra propia, uso comercial sin restricciones. `motor/personaje.cjs` queda para recortar hojas de otros personajes con licencia comercial.

El sistema completo (las 11 fases y las 7 herramientas: Lemo-Opuscar, Manim, pixelfx, librosa, ShotCraft, Blender y Rapier) está en [`SISTEMA.md`](SISTEMA.md).

## Requisitos

Node 22, `ffmpeg`/`ffprobe`, Chromium de Playwright, y un entorno de Python con `piper-tts` y `faster-whisper`:
`python3 -m venv .venv-voz && .venv-voz/bin/pip install piper-tts faster-whisper`. El modelo de voz se descarga aparte
(`voces/LEEME.md`). La música y los efectos se buscan en `KLIMA_AUDIO` (carpetas `musica/` y `sfx/`).

## Créditos y licencias

| Pieza | Licencia | Qué hay que hacer |
|---|---|---|
| Música «Sneaky Snitch», Kevin MacLeod (incompetech.com) | CC BY 4.0 | citarla en el caption (el reel lo lleva) |
| Efectos de sonido (Kenney) | CC0 | nada |
| Voz Piper `es_MX-claude-high` | Apache-2.0 | nada; se publica con la etiqueta de contenido hecho con IA |
| Tipografías (Bricolage Grotesque, IBM Plex, Caveat, Lilita One) | SIL OFL | licencias en `fonts/` |
| GSAP (`vendor/gsap.min.js`) | licencia estándar gratuita de GSAP | — |
| Avatar de Klima (`personajes/avatar`) | obra propia | nada |
| Clips de Manim, pixelfx, Blender y Rapier | MIT / GPL de las herramientas; los clips son obra propia | nada |

No están en el repositorio: `.build/`, `salida/`, `.voz/`, `.venv-voz/` y los modelos de voz.

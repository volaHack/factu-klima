# Sistema de producción de Reels de KlimaFacturas

Un reel al día, a la **13:07 hora de Canarias**, en la cuenta klima.io. Los carruseles siguen a las 19:17.
Todo sale de un guion JSON (`reels/NN-*.json`) y pasa por la misma cadena; nada se publica si no supera la
puerta de calidad (`motor/verificar.mjs`).

## Las 7 herramientas y su función concreta

Comprobadas una a una en este contenedor el 4/12/2026. Ninguna está «de adorno»: cada una tiene un trabajo.

| Herramienta | Estado | Qué hace en el sistema | Fase | Qué se automatiza | Límites |
|---|---|---|---|---|---|
| **Lemo-Opuscar** (lemomo-ai/lemo-opuscar, 99 estilos) | Clonada en `/home/user/herramientas/lemo-opuscar`, núcleo instalado | **Dirección de arte.** Sus guías de estilo son las reglas del reel: el avatar sigue la gramática de personaje de *Rhythm Game Show* (colores planos, tinta gruesa, pegatina, golpes a tempo) y los ganchos la de *Caption News* (el número más grande en el primer segundo, una palabra clave resaltada, una idea por plano). Para series especiales se puede hacer una pieza entera en uno de sus estilos | 2 · 4 | Elegir estilo por serie; leer su `STYLE.md` antes de escribir | Hace películas completas con mucho gasto de tokens; los estilos marcados ✦ piden un generador de imágenes que no tenemos. La usamos como manual, no como fábrica |
| **Manim** 0.22 | `venv-media` (pip), con pango/cairo | **Gráficas y cuentas animadas**: barras que crecen contando, diferencias señaladas (IVA 21 % vs IGIC 7 % → +36,40 €). `motor/clips/barras.py` lee un JSON y saca un MP4 1080×1920 con las letras de la marca | 5 · 6 | Valores, etiquetas, colores, título, diferencia | Render de 20–40 s por clip; las letras se convierten de woff2 a TTF la primera vez |
| **pixelfx** (patch-gg, 244 efectos, MIT) | Clonado; solo Node | **Remates y transiciones en pixel art**: el sello «FACTURA OK», monedas, confeti. Se renderiza con texto propio (`--opts '{"text":"…"}'`) y se compone sobre el fondo vino | 6 | Efecto, texto, paleta, semilla, escala | Estética pixel: para momentos de juego (premio, nivel superado), no para todo |
| **librosa** 0.11 | `.venv-voz` y `venv-media` | **El oído del sistema**: en `motor/oir.py` mide silencios raros, saturación y a qué distancia de un golpe de la música cae cada cambio de escena (BPM de la pista) | 7 · 11 | Umbral de silencio, tolerancia de ritmo | No juzga si la voz «suena bien»: eso lo hace Whisper (abajo) |
| **Video ShotCraft** (Vincentwei1021, 124 recetas de plano) | Clonado | **Recetario de planos y sonido**: sus fichas de `references/shots` y `sound-design.md` guían los planos con pantallas reales de Klima (escena `captura`) y la elección de efectos de sonido; `sfx-source.py` busca efectos en Freesound y guarda la previsualización MP3 con su licencia y los créditos | 4 · 7 | Búsqueda de efectos por acción y duración | Su plantilla es Remotion (otro motor): usamos las recetas, no el proyecto. Los efectos CC BY obligan a citar al autor en el texto |
| **Blender** 4.2 (lo que maneja **Blender MCP**) | `venv-bpy` (módulo `bpy` de PyPI) | **Planos 3D**: monedas, facturas, objetos de marca. `motor/clips/render-facturas.py` dibuja con Workbench y contorno de tinta (casa con el estilo pegatina) | 5 · 6 | Escena, cámara, colores, fotogramas | Blender MCP necesita Blender abierto con su complemento: aquí, sin pantalla, usamos la misma API (`bpy`) directamente. En tu ordenador puedes usar el MCP tal cual |
| **React Three Rapier** (motor **Rapier**) | `@dimforge/rapier3d-compat` 0.14 + `@react-three/rapier` 1.5 | **Física real**: facturas que caen y se amontonan, monedas que llueven. `motor/clips/fisica-facturas.mjs` simula (con semilla, siempre igual) y pasa las posiciones a Blender | 6 | Número de objetos, altura, semilla, duración | La envoltura React necesita navegador con WebGL; para vídeo usamos el motor Rapier puro y dibujamos con Blender |

Además, el motor propio (`motor/`, HyperFrames + GSAP) monta todo, y **Whisper** (faster-whisper) transcribe
el MP4 final: si la voz dice «asterisco», se come palabras o se parece menos de un 85 % al guion, **no se publica**.

## Las 11 fases de cada reel

| # | Fase | Cómo se hace | Herramienta |
|---|---|---|---|
| 1 | Investigación | Cada lote empieza mirando los últimos reels de @autonomos.info (vidIQ): qué tema, qué gancho, cuántas reproducciones. Se anota lo que funciona y se busca la variante del lado de la **facturación**, con la norma exacta (BOE) | vidIQ, BOE |
| 2 | Idea | Una idea por reel, con dinero o riesgo concreto para el autónomo y una salida (qué hacer). Estilo según serie | Lemo-Opuscar |
| 3 | Guion con gancho | Pregunta en segunda persona en los 2 primeros segundos («¿Un cliente te debe una factura…?»), cifra real, cierre «Guárdalo y mándaselo a…». 30–45 s | — |
| 4 | Storyboard | Cada escena del JSON es un plano: `toon` (avatar), `factura`, `puntos`, `compara`, `fecha`, `cadena`, `captura`, `clip`, `cta` | ShotCraft (recetas) |
| 5 | Visuales | Avatar propio (`motor/avatar.mjs`), gráficas Manim, planos 3D Blender | Manim, Blender |
| 6 | Animación y efectos | GSAP en el motor; física Rapier; remates pixelfx | Rapier, pixelfx |
| 7 | Música y sonido | Voz Piper local, música CC BY, efectos en cada golpe; la mezcla sale a −14 LUFS | librosa, ShotCraft |
| 8 | Montaje | `node motor/build.mjs reels/X.json --render` | motor |
| 9 | Subtítulos y rótulos | Salen del mismo guion, palabra a palabra con los tiempos reales de la voz; la palabra clave lleva caja | motor |
| 10 | Exportación | MP4 1080×1920, H.264, 30 fps, AAC 48 kHz, ≤ 15 MB, zona segura de Reels/TikTok/Shorts | motor |
| 11 | Revisión | `node motor/verificar.mjs X`: formato, diseño (`hyperframes check --strict`), sonoridad, **oído (Whisper + librosa)**, caption, crédito de la música, etiqueta de IA y fuentes legales verificadas hace ≤ 3 días | todas |

## El ciclo semanal

1. **Lote de 7 reels**: investigación (fase 1) → guiones → render → puerta de calidad.
2. **Calendario**: artefacto «Calendario Reels KlimaFacturas» con cada vídeo, su día y su texto.
3. **Alojamiento**: los MP4 aprobados van a `public/social/reels/AAAA-MM-DD.mp4` de la web (PR), porque Instagram
   necesita una dirección pública.
4. **Publicación**: la tarea programada «Reels diarios KlimaFacturas» (13:07 Canarias) publica el del día con
   Windsor (`create_video_post`, con la etiqueta de IA), una sola vez, y comprueba antes que no esté ya publicado.
5. **Siguiente lote**: cuando queden 3 días o menos, la tarea prepara el siguiente con el mismo sistema y pide el visto bueno.

## Comandos

```sh
node motor/avatar.mjs                                   # avatar: 6 poses en personajes/avatar
node motor/voz.mjs reels/X.json                         # voz (Piper) + alineación (Whisper)
node motor/build.mjs reels/X.json --comprobar --fotos   # comprobación de diseño y fotogramas clave
node motor/build.mjs reels/X.json --render              # MP4 en salida/
node motor/verificar.mjs X                              # puerta de calidad (incluye el oído)
KLIMA_CLIP='{…}' manim -qh motor/clips/barras.py Barras # gráfica Manim
node motor/clips/fisica-facturas.mjs f.json && python motor/clips/render-facturas.py f.json clips/x.mp4   # Rapier + Blender
```

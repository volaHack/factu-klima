# Reels «documental animado» en vertical: método de KlimaFacturas

Segunda generación de reels. La primera (motor HyperFrames + avatar) tenía siempre el mismo aspecto de plantilla.
Esta sale del kit «Documental animado» (vídeo horizontal de YouTube animado por código) adaptado a 1080×1920, con la
paleta de Klima y, encima, las capas 3D y de efectos hechas con nuestras herramientas.

## Qué se toma del kit y qué no

| Del kit, sí | Del kit, no (y por qué) |
|---|---|
| Motor de lienzo con resortes, desenfoque de movimiento, odómetros, anillos, tarjetas de documento, listas que se trazan | El formato 1920×1080 y la franja baja de YouTube: en Reels manda el móvil |
| Tipografía cinética: palabra a palabra, contexto pequeño + UNA palabra clave grande (serif cursiva para la emoción) | La voz de ElevenLabs: usamos Voicebox (local, sin gasto) y el kit solo la alinea (`voz_propia.py`) |
| Superficies que se alternan (nunca dos iguales seguidas) y transiciones que rotan (whip, card, zoom, mask, swipe, cut) | Mapas y fechas históricas: nuestros temas son dinero y normas, no geografía |
| Una toma de voz corrida, sincronía palabra a palabra, máster −14 LUFS / −1 dBTP, QA automático y hoja de cuadros | Cierre sin llamada a la acción: en Reels el «Síguenos» corto sí funciona (VIRALIDAD.md) |
| Datos con fuente (URL del BOE) en `guion.json → fuentes` | Logos dibujados con código: nunca. El de Klima, solo el PNG oficial |
| Reglas que salen de correcciones (§ 7 de su SKILL.md) | — |

## Adaptación a vertical (`variante-reel.patch`)

Se aplica sobre `motor/variantes/documental` del kit, copiado como `motor/variantes/reel`:

- Lienzo 1080×1920. Los gráficos viven alrededor de **y = 760** (`GY`) y la tipografía cinética con la clave en **y = 1385** (`CAPY`):
  queda libre la franja de arriba (nombre de la cuenta) y la de abajo (texto del reel y botones de Instagram).
- Zona segura del QA: textos entre y = 250 y y = 1500, a ≥ 60 px de los lados.
- `compare` apilado (arriba / abajo), `doc` y `list` a todo el ancho, `stat` centrado, clave de subtítulo a 50 px de contexto.
- Cuatro superficies de marca: **kvino** (vino oscuro con rejilla: el problema), **krosa** (rosa intenso: la cifra),
  **kcrema** (blanco rosado: la explicación), **kamarillo** (amarillo: el premio). Tema `"klima"` en `guion.json`.

## Capas de efectos encima (las 7 herramientas, cada una con un trabajo)

El motor del kit dibuja la historia; encima se componen, con ffmpeg y vídeos con canal alfa, los golpes que hacen parar el dedo:

| Momento | Capa | Herramienta |
|---|---|---|
| Fotograma 0 (la cifra) | Lluvia de monedas 3D con física real | Rapier simula → Blender dibuja (`motor/clips/fisica-monedas.mjs`, `render-monedas.py`) |
| La cuenta (12 × 40) | Contador que sube | Manim (`motor/clips/contador.py`) cuando el odómetro del kit no basta |
| El final feliz | Confeti en pixel art | pixelfx (`motor/clips/pixelfx-alfa.mjs`) |
| Klima en una frase | Moneda K 3D girando | Blender (`motor/clips/render-moneda-klima.py`) |
| Cortes y golpes | Al golpe de la música | librosa (`motor/ritmo.py`) |
| Sonidos | Moneda, «ding», barrido | Recetas de sonido de Video ShotCraft |
| Dirección | Gancho de cifra, una idea por plano | Guías de Lemo-Opuscar («Caption News») |

## Avatar presentador y pegatinas (v2, tras la corrección del 4/12)

- **Avatar** (`motor/avatar.mjs` → `personajes/avatar/habla/`): el presentador sin nombre de Klima, abajo a la izquierda. Cada pose
  tiene tres bocas (cerrada, media, abierta) y parpadeo. `motor/clips/animar-capa.py` abre la boca según la energía de la voz real
  en cada fotograma, parpadea cada 3–4,5 s, respira, salta con los golpes de voz y hace «pop» al cambiar de pose
  (`guion.json → "avatar": {"x","y","escala","poses":[{"linea"|"palabra","pose"}]}`). La insignia de la sudadera es el icono oficial.
- **Pegatinas** (`motor/pegatinas.mjs` → `personajes/pegatinas/`): 18 iconos propios en el mismo estilo (factura, reloj, calendario,
  balanza, calculadora, sobre, campana, bolsa, moneda, alerta, check, interrogación, destello, flecha, corazón, porcentaje, móvil, billete).
  Entran con rebote en su palabra, flotan y salen al cambiar de escena (`"pegatinas": [{"img","palabra"|"linea"|"en","x","y","tam","giro","sonido","hasta"}]`).
  Una grande por escena abajo a la derecha (x 810, y 1480) + una pequeña de apoyo (x 975, y 1290) + destellos junto a las cifras.
- **Distribución con avatar** (`"layout": {"gy": 680, "capy": 1190}`): gráficos alrededor de y = 680, subtítulo en y ≈ 1040–1190,
  franja de abajo para el avatar y las pegatinas.
- **Voz de hombre**: perfil Voicebox «Narrador Klima H» (tono medio ≈ 100–125 Hz). El perfil viejo «Narrador Klima» sonaba a
  mujer (233 Hz). Antes de usar una voz, medir el tono: si pasa de 150 Hz no es voz de hombre.

## El encargo de cada reel (plantilla de prompt)

> Haz el reel «<tema>» para @klima.io con el método documental vertical.
> Protagonista con nombre y oficio, una cifra de dinero real en el fotograma 0, historia en 5 tiempos (problema → giro → 3 pasos →
> final feliz → Klima en una frase + «Síguenos»), 25–35 s. Cada dato con su norma y URL del BOE. Voz Voicebox «Narrador Klima» en una
> sola toma (perfil «Narrador Klima H», voz de hombre). Avatar presentador abajo a la izquierda que habla y gesticula, una pegatina
> por escena y destellos junto a las cifras. Superficies: problema en kvino, cifra en krosa, explicación en kcrema, premio en kamarillo; nunca dos iguales seguidas.
> Capas: monedas 3D en el gancho, confeti en el premio, moneda K al cerrar. Revisa cada prueba con tus ojos y no entregues sin la hoja completa.

## Flujo (un reel cada vez, de principio a fin)

```sh
K=~/.claude/skills/documental-animado; PY=~/.venvs/documental-animado/bin/python; M=$K/motor/variantes/reel/motor.py
mkdir -p videos/klima-documental/<tema> && cp <guion> videos/klima-documental/<tema>/guion.json
$PY $M <proyecto> escenas                      # escenas con su segundo
$PY $M <proyecto> prueba 0.5 2 4 6 9           # revision/prueba.jpg: mirarla ANTES de la voz
python videos/klima-reels/documental/voicebox.py <proyecto>/voz-texto.txt <proyecto>/audio/voicebox.wav   # toma corrida, voz de hombre, atempo 1.08
$PY $K/instalar/voz_propia.py <proyecto> <proyecto>/audio/voicebox.wav      # voz.wav + palabras.json + verificación literal
$PY $M <proyecto> secuencia <t> 12             # cada transición, 12 cuadros seguidos
$PY $M <proyecto> render --fps 30              # final/<proyecto>.mp4 + hoja + qa.json (ok: true)
~/herramientas/venv-media/bin/python motor/clips/animar-capa.py <proyecto>   # avatar que habla + pegatinas (capa con alfa)
node motor/clips/componer.mjs <proyecto>       # avatar, monedas 3D, confeti y moneda Klima encima → final/<proyecto>-reel.mp4
node motor/verificar.mjs --mp4 <final>         # puerta de calidad de siempre (Whisper, sonoridad, zona segura)
```

## Reglas (las de su § 7 que aplican + las nuestras)

1. El texto de las líneas es IDÉNTICO a lo que dice la voz y en el mismo orden; en `tts` las cifras van en palabras.
2. Un cambio cada ~1,5 s en los 5 primeros segundos; después cada 1,5–3 s. Nada quieto más de 3 s.
3. Una escena por concepto; lo que se ve es lo que se dice, al cuadro.
4. Nada encimado: la capa 3D nunca tapa la cifra ni la palabra clave (va detrás o a los lados, o cuando no hay texto).
5. Sin música alta ni efectos encima de palabras; los golpes, en los huecos.
6. Datos verificados con URL; si un dato no tiene fuente, fuera.
7. Logos nunca dibujados con código.
8. Ningún nombre de cliente real: los protagonistas son inventados y se dice en el texto que es un ejemplo.
9. Cuando el usuario corrige algo, se convierte en regla aquí.
10. (4/12) Voz SIEMPRE de hombre: medir el tono medio antes de usarla (< 150 Hz).
11. (4/12) Siempre hay avatar presentador que habla con la voz y cambia de gesto en cada escena.
12. (4/12) Muchos elementos: ninguna escena sin pegatina; la franja de abajo nunca queda vacía.
13. Las animaciones hechas del kit («motion») no sirven en vertical (salen cortadas y con iconos de YouTube): no usarlas.

## v3 · Motor de escenarios (desde el 4/12, tras el análisis de @autonomos.info)

Los reels de historia se hacen ahora con `motor/escenario.py` (no con el kit): escenarios ilustrados, reparto, objetos que
actúan, titular fijo arriba, placas con cifras, música que se aparta de la voz y un efecto en cada acción. Ver VIRALIDAD.md.

```sh
node motor/avatar.mjs && node motor/pegatinas.mjs && node motor/props.mjs && node motor/fondos.mjs   # dibujos (una vez)
VB_ESTILO="Habla con un tono seductor, cálido y cercano, con una sonrisa en la voz y mucha complicidad." \
  python documental/voicebox.py <proyecto>/voz-texto.txt <proyecto>/audio/voicebox.wav "Narrador Klima H"
ffmpeg -i <proyecto>/audio/voicebox.wav -af "rubberband=pitch=1.12:formant=preserved,aresample=48000" <proyecto>/audio/voz.wav
.venv-voz/bin/python motor/tono.py <proyecto>/audio/voz.wav            # 105–150 Hz o no sigue
~/.venvs/documental-animado/bin/python ~/.claude/skills/documental-animado/instalar/voz_propia.py <proyecto> <proyecto>/audio/voz.wav
~/herramientas/venv-media/bin/python motor/escenario.py <proyecto> --prueba 1,5,10,...   # mirar la hoja
~/herramientas/venv-media/bin/python motor/escenario.py <proyecto>                       # final/<proyecto>.mp4
```

Reglas nuevas (correcciones del 4/12):
14. Voz de hombre **seductora y no tan grave**: perfil «Narrador Klima H» + estilo seductor + tono subido ×1,12 (≈ 120 Hz).
    El perfil «Narrador Klima S» y las descripciones de «tenor» salen con voz de mujer en textos largos: no usarlos.
15. Temas con tensión: un villano con el que se identifica todo autónomo (moroso, Hacienda, el gestor que no avisa) y una
    salida que puede usar mañana. La política pura llega poco (7–17 mil frente a 1 millón de la historia del moroso).
16. Siempre una pregunta que divida («¿Te parece justo? Te leo en comentarios») y un cierre enseñando «Seguir» y «Enviar».
17. Nada de bajar la vida: escenarios, personajes que reaccionan y 2–3 estímulos por segundo.

# La IA del programa, con un modelo en tu propio ordenador

Un sitio del programa pide un modelo de lenguaje: **la ayuda con IA**, el
«¿cómo se hace?» del TPV y de cada pantalla.

Hubo un segundo, **«Identificar con IA»** en el editor de plantillas, que
adivinaba qué dato iba en cada recuadro de una factura de muestra. Se ha
quitado: en una plantilla un campo mal asignado imprime el NIF de un
cliente donde va el total, y eso no se arregla acertando la mayoría de
las veces. Las reglas de detección, que no adivinan, siguen ahí.

Antes llamaba a Gemini con la dirección y el modelo escritos a
fuego en el código. Ahora los dos pasan por `src/lib/ia/cliente.ts`, que
habla el dialecto de OpenAI (`/chat/completions`) — el que entienden
llama.cpp, LM Studio, vLLM, Ollama y casi cualquier servicio de pago.
Cambiar de modelo son dos variables de entorno.

## Lo que hay montado en esta máquina

| | |
|---|---|
| Modelo | Qwen 3 4B Instruct (2507), cuantizado Q4\_K\_M |
| Tamaño | 2,4 GB |
| Motor | `llama-server` de llama.cpp, compilación Vulkan (30 MB) |
| Dónde | `C:\Users\volit\ia-local\` |
| Dirección | `http://127.0.0.1:8080/v1` |

**Para arrancarlo:** doble clic en `C:\Users\volit\ia-local\arrancar.ps1`,
o desde una terminal:

```bash
powershell -ExecutionPolicy Bypass -File C:\Users\volit\ia-local\arrancar.ps1
```

Deja la ventana abierta. Mientras lo esté, la ayuda con IA funciona sin
pagar nada y sin que ninguna pregunta salga del ordenador. Al cerrarla, el
programa sigue funcionando igual: sólo la ayuda con IA deja de responder,
y lo dice.

No se ha puesto en el arranque de Windows a propósito: ocupa la gráfica y
unos 2,5 GB de memoria mientras corre, y eso es una decisión tuya, no mía.
Si lo quieres siempre disponible, un acceso directo al script en la
carpeta `shell:startup` basta.

### Por qué este modelo y no otro

Todo lo que se le pide son respuestas de tres frases y clasificaciones de
etiquetas. Para eso, un 4B actual va sobrado, cabe entero en los 4 GB de
la RTX 3050 y contesta en un par de segundos.

La variante **Instruct** importa. El Qwen 3 original razona en voz alta
antes de contestar, y aquí ese discurso interno sólo es latencia y
respuestas cortadas a media frase porque el cupo se gastó pensando. Aun
así, `limpiarRespuesta()` recorta los bloques `<think>` por si algún día
se cambia a un modelo que los emita.

## En esta máquina manda el modelo local

`.env.local` tiene puestas `IA_BASE_URL` e `IA_MODELO`, así que en
desarrollo contesta el Qwen de aquí y no Gemini. Arranca el servidor con
`arrancar.ps1` antes de usar la ayuda o la Asistencia IA; si no está en
pie, el programa dice que no ha podido contactar, no se cae.

**Ojo con el cupo de Gemini.** La clave que hay guardada es de capa
gratuita: 20 peticiones. Por eso en producción la ayuda con IA se agota
enseguida —y por eso los fallos que se veían eran 429 y tiempos
agotados, no averías—. Para que funcione de verdad para los clientes hay
que activar facturación en Google AI Studio o poner un Qwen alojado.

## En producción: Qwen 3.8 27B por OpenRouter

La web publicada no puede llegar al Qwen de esta máquina, así que en
producción contesta `qwen/qwen3.8-27b` a través de OpenRouter, que habla
el mismo dialecto que el cliente. No hay que tocar código: son tres
variables en Vercel → Settings → Environment Variables (entorno
**Production**):

```bash
IA_BASE_URL=https://openrouter.ai/api/v1
IA_MODELO=qwen/qwen3.8-27b
IA_API_KEY=sk-or-v1-...     # la clave de OpenRouter; NUNCA en el repositorio
```

Mandan sobre `GEMINI_API_KEY`, así que no hace falta quitarla.

**El razonamiento va apagado, y tiene que seguir así.** Medido con este
modelo y una pregunta de la Asistencia: con el razonamiento encendido
tardó 81 s, gastó los 2.000 tokens pensando y devolvió la respuesta
vacía. Apagado: 3,7 s, la respuesta buena y quince veces más barata. Lo
hace `cuerpoOpenAI` con `reasoning: { enabled: false }`, y hay un test
que falla si alguien lo quita.

**Coste.** Unos 0,0003 $ por pregunta. La clave lleva un tope de 5 $ a
la semana puesto en OpenRouter, que da para miles de preguntas y hace de
freno si algo se descontrola: al llegar al tope, la Asistencia dice que
se ha agotado el cupo en vez de seguir gastando.

## Las variables

```bash
IA_BASE_URL=http://127.0.0.1:8080/v1
IA_MODELO=qwen3-4b-instruct
IA_API_KEY=           # vacía: un servidor local no pide autenticación
```

El orden en que se decide:

1. Si hay `IA_BASE_URL` **o** `IA_MODELO`, se usa ese servidor.
2. Si no, y hay `GEMINI_API_KEY`, se usa Gemini como siempre.
3. Si no hay nada, la ayuda contesta que no está configurada — que es
   mejor que inventarse respuestas.

## Cuánto puede gastar cada usuario

La IA de pago la pagamos nosotros, por token, así que **todo lo que llama a
un modelo pasa por un presupuesto** (`src/lib/ia/presupuesto.ts`, migración
084). Es el mismo esquema que usan los servicios que revenden IA:

- **Un cupo por usuario, por día y por mes**, en *créditos* (tokens
  ponderados: uno de salida cuenta como cuatro de entrada). Los topes
  dependen del plan: TPV, Básico, Pro, Sin límite; sin suscripción activa,
  sólo un cupo de prueba.
- **Reservar antes, liquidar después.** Antes de llamar se reserva el peor
  caso (lo que entra más lo máximo que puede contestar); si no cabe, no se
  llama. Al volver se ajusta al consumo real que informa el proveedor. La
  comprobación y la reserva son una sola operación atómica en Postgres:
  treinta peticiones a la vez contra un tope de 100 aceptan exactamente 10.
- **Un tope por petición** (150.000 créditos) y **un tope diario por
  función** (12 reconocimientos de plantilla al día, por ejemplo): frena un
  bucle aunque sobren créditos.
- **Un cortafuegos global**: tope de gasto de TODOS los usuarios por día, y
  un interruptor que apaga la IA entera sin tocar código.
- **Falla cerrado.** Si no se puede comprobar el presupuesto (la base de
  datos no contesta), un modelo de pago NO se llama. Un modelo local, que no
  cuesta nada, sí sigue funcionando.
- **Nadie se lo salta.** Un test recorre el código y falla si algún fichero
  habla con un proveedor sin pasar por `reservarGasto`.

| Variable | Para qué |
|---|---|
| `IA_APAGADA=1` | Apaga la IA para todos al instante. |
| `IA_FACTOR_TOPES=0.5` | Multiplica todos los topes (0,5 = la mitad). |
| `IA_TOPE_GLOBAL_DIA=40000000` | Créditos por día entre todos los usuarios (por defecto, 40 millones). |
| `IA_PRESUPUESTO_DESACTIVADO=1` | **Sólo desarrollo**: trabajar con un modelo de pago sin la clave de servicio de Supabase. En producción se ignora. |

**Los números son un punto de partida.** Lo que cuesta de verdad un crédito
depende del modelo y del precio del proveedor, que cambian: contrástalos con
la factura real del primer mes y escala con `IA_FACTOR_TOPES`.

El usuario ve su consumo en `GET /api/ia/uso` (porcentajes y cuándo se
renueva, nunca euros).

## El aviso importante: esto NO arregla la web publicada

Un modelo local sirve a quien pueda abrir `127.0.0.1`. El servidor de
Vercel no puede llegar a un modelo que corre en una casa.

El mensaje **«La ayuda con IA no está configurada en este servidor»** que
se ve en `klimafacturas.com` viene de ahí: `.env.local`
tiene una clave de Gemini válida (comprobado), pero esa variable no está
puesta en Vercel. Para que la ayuda funcione también para los clientes hay
que hacer una de estas dos cosas:

- **Copiar `GEMINI_API_KEY` al panel de Vercel** (Settings → Environment
  Variables). Es lo inmediato y es lo decidido **de mientras**: cuesta lo
  que consuma y no hay nada que mantener.
- **Apuntar `IA_BASE_URL` a un Qwen accesible desde internet.** Es a
  donde se quiere llegar: un servicio con API compatible con OpenAI, o un
  `llama-server` propio en una máquina con GPU. Sale más barato con
  volumen, pero hay que mantenerlo y protegerlo con clave. Cuando lo
  haya, se ponen las tres variables en Vercel y Gemini deja de usarse
  solo, sin tocar código.

Lo que NO sirve es un túnel desde este portátil: la web se cae en cuanto
se apague el ordenador o cambie la red.

Mientras no se haga ninguna, en producción la ayuda con IA seguirá
diciendo que no está configurada — con razón.

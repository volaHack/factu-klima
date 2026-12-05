# Formato «Opus»: el reel de dibujos hecho en Blender que no parece Blender

El formato de referencia de los reels de KlimaFacturas desde el reel del IVA impagado (v5, diciembre de 2026). Todo es
3D de verdad, modelado en Blender (personajes articulados, decorados, objetos), pero con el acabado de ilustración
editorial «Memphis Diorama» de Lemo-Opuscar. Las piezas reutilizables están en `motor/blender/opus_lib.py`; el reel
de ejemplo es `../klima-documental/iva-impagado/estudio_opus.py`.

Este documento es la receta: cómo se ve, cómo se cuenta y cómo se comprueba. Sirve igual para un reel de facturas que
para uno que no tenga nada que ver con facturar: lo que engancha es la historia, no el tema.

---

## 1. Cómo se ve (lo que hace que no parezca Blender)

| Regla | Cómo se consigue en `opus_lib` |
|---|---|
| Color plano en **tres tonos** por objeto (luz, base, sombra), sin degradados | `_grupo_toon()`: N·L contra un sol fijo (`SOL_DIR`) con dos umbrales; nada de luces del motor |
| La sombra es **violeta**, nunca gris ni negra | sombra = base × (0,62 · 0,50 · 0,86) |
| **Semitono** (puntos de imprenta) sólo dentro de la sombra | puntos en coordenadas de ventana, densidad 104 |
| **Tinta** #25214A alrededor de los volúmenes (≈ 2 px a 720×1280) | casco invertido (`contorno`), nunca en planos ni partículas |
| **Patrones** del mundo en lo grande (lunares, rayas, cuadros) | `toon_patron` en paredes y suelos |
| Sombras de contacto como **manchas** duras, no sombras proyectadas | `sombra_suelo`; las sombras del sol están apagadas |
| Sin desenfoque, sin bloom, sin desenfoque de movimiento, sin reflejos | cámara sin DOF; materiales de emisión |
| El logotipo, **siempre el archivo oficial** (`public/icon-192.png`, `icon-512.png`) | nunca dibujado con código |

**Movimiento**: nada aparece de golpe. Todo crece con rebote (`crece`), da un aplastón al cambiar de estado
(`aplasta`), flota un poco (`flota`) o vuela en arco (`vuela`). Los personajes respiran, parpadean y mueven la cabeza
solos (`Muneco.idle`), y cambian de pose con anticipación y sobrepaso (`Muneco.pose`).

**Personajes**: muñecos de cabeza grande (reparto en `REPARTO`: protagonista con sudadera rosa y la K oficial, el
cliente moroso de traje y gafas de sol, Hacienda calvo con bigote, la asesora). Ocho poses con cara propia (`POSES`:
neutro, hola, agobio, sorpresa, piensa, señala, celebra, enfada).

**Decorados**: cinco sets completos (`set_oficina`, `set_hacienda`, `set_azotea` con tormenta, `set_rayos` para la
revelación, `set_salon` para el final feliz), separados 60 unidades para que ninguno se vea desde otro. Cada set se
viste distinto (color de pared, patrón, luz de la lámpara) aunque se repita.

**Modelos de Poly Haven** (CC0, polyhaven.com, desde el reel del efectivo): los objetos reales del decorado (tuberías,
herramientas, muebles, caja registradora, archivador, teléfono público…) salen del catálogo de Poly Haven y se pasan a
dibujo, para no modelar a mano lo que ya existe bien hecho:
1. `motor/blender/polyhaven.py <carpeta> id1 id2…` baja cada modelo en glTF a 1k con sus texturas (la API es
   `api.polyhaven.com`; las descargas, `dl.polyhaven.org`; las miniaturas, `cdn.polyhaven.com`: los tres en la red del
   entorno).
2. `motor/blender/toonificar.py <carpeta>` deja al lado de cada textura de color su versión `_toon.png`: mediana,
   más color y 12 colores → manchas planas, sin grano de foto.
3. En Blender, `opus_poly.modelo(id, loc, alto=…, giro=…, colores={…})` importa, lleva la base al suelo, escala, pinta con
   el grupo «toon» (tres tonos, sombra violeta con semitono) y pone la tinta. `colores` pinta piezas en un color plano de
   la paleta (p. ej. el sofá en verde agua).
4. Si el modelo trae texto en otro idioma, se reescribe sobre su `_toon.png` (el cartel «WET FLOOR» → «¡CUIDADO! SUELO
   MOJADO»; se guarda la original como `.en.png`).
5. Lo que Poly Haven no tiene (revisado el catálogo entero: 522 modelos, ni un móvil moderno ni billetes) se modela en
   `opus_piezas.py`: `movil_pro` (marco de metal, isla, botones, módulo de tres cámaras con flash, pantallas que
   cambian), `billete`/`abanico`/`fajo` (billetes de dibujo que NO imitan el diseño real del euro) y `en_la_mano` (pega
   un objeto a la mano del muñeco; se pega en un fotograma en el que el muñeco ya está entero).

**Transiciones**: un barrido de seis rayas inclinadas con tinta (rosa, amarillo, azul, tinta, menta, naranja) que entra
por la derecha, tapa el corte y sale por la izquierda (`post.py`, `cortes` del JSON). El titular se queda fijo encima.

---

## 2. Cómo se cuenta (lo que hace que se vea hasta el final)

Duración 35–40 s, 30 fps, 1080×1920. Una escena por frase de la voz, y cada escena con **un solo objeto que actúa**.

1. **Fotograma 0 = conflicto + cifra** (0–3 s). Algo le pasa al protagonista *ya*: el sello «IMPAGADA» golpea la
   factura, el dinero se va volando, la cifra en rojo. Nada de presentaciones.
2. **Quién y cuánto** (3–9 s). Nombre, oficio y la cifra exacta. El villano entra y sale (el cliente se va).
3. **La injusticia** (9–15 s). Aparece el poder (Hacienda) y se lleva algo concreto. Aviso 3D, temblor de cámara.
4. **La pregunta al público** (15–18 s). Set de tormenta, una palabra enorme («¿JUSTO?»), y «COMÉNTALO». Es donde se
   gana el comentario.
5. **El giro** (18–21 s). Fondo de rayos, la asesora trae la ley. El titular cambia de color (rojo → verde).
6. **Tres pasos numerados** (21–33 s). Un número 3D grande por paso, un objeto por paso (calendario, burofax que vuela,
   factura rectificativa que se va a Hacienda).
7. **Final feliz** (33–36 s). Salón cálido, lluvia de monedas con física, confeti, la cifra en verde.
8. **La marca en una frase + cierre** (36–40 s). La moneda con la K oficial gira; el móvil pide seguir y compartir con
   el dedo que pulsa.

**Ritmo**: un cambio visual cada 1,5–2,5 s (entrada, aplastón, vuelo, cambio de pose, cifra). Si en 2 s no pasa nada,
se pierde gente. Los sonidos (golpe, monedas, whoosh, pop, campana) caen en el fotograma exacto de la palabra
(`Reloj.f('palabra')` sobre `palabras.json`).

**Titular fijo arriba** (dos líneas, la segunda en color): es lo que se lee con el sonido apagado.

---

## 3. Cómo se comprueba (antes de dar nada por bueno)

1. **Pruebas sueltas** por escena: `estudio_opus.py -- --prueba 60,250,330,...`, una hoja con todas, y se mira cada
   una buscando: objetos que tapan caras, cifras cortadas por los bordes o por el titular, tinta rota, arcos o
   sombras raras, personajes que se atraviesan, textos ilegibles a tamaño de móvil.
2. **Zona segura**: nada importante en el 15 % de arriba (titular) ni en el 20 % de abajo (botones de Instagram).
3. **Barridos**: `post.py <proyecto> --json estudio-opus-post.json --prueba ...` alrededor de cada corte.
4. **Render final** en segundo plano (`--render`, se puede reanudar: deja marcadores y no repite fotogramas hechos;
   `--rehacer` para volver a pintar un tramo con `--desde/--hasta`).
5. **Revisión del vídeo terminado** fotograma a fotograma en los momentos clave (los de `sonidos` del JSON) y en los
   cortes; lo que falle se corrige y se vuelve a pintar sólo ese tramo.
6. **Nunca se publica** sin el visto bueno del dueño. Etiqueta de contenido hecho con IA siempre.

---

## 4. Banco de ideas que enganchan (a cualquiera, facture o no)

La fórmula es siempre la misma: **alguien normal + una cifra que duele + un poder que parece injusto + un giro que
casi nadie conoce + tres pasos + final feliz**. Antes de producir cualquiera, cada dato se comprueba en la fuente
oficial (BOE, AEAT, Seguridad Social, OCU) y se cita en el texto de la publicación.

**Dinero de todos los días**
- «Le cobraron 60 € por una multa que no era suya»: cómo recurrir una multa en 3 pasos.
- «Pagó 300 € de más en la luz durante un año»: la potencia contratada que nadie revisa.
- «El banco le cobró 35 € por un descubierto de 2 €»: comisiones que se pueden reclamar.
- «Devolvió un regalo y no le dieron el dinero»: lo que dice de verdad la ley de devoluciones.
- «Su vuelo llegó 4 horas tarde y no reclamó 400 €»: la compensación europea por retraso.

**Trabajo y nómina**
- «Le pagaron las vacaciones mal y nadie se dio cuenta».
- «Firmó el finiquito sin leerlo y perdió 1.200 €»: el «no conforme».
- «Trabajó horas extra un año entero gratis»: cómo se demuestran.

**Casa**
- «Le quedaron la fianza del piso entera»: los plazos de devolución.
- «La comunidad le cobró una derrama que no le tocaba».

**Autónomos y pequeños negocios** (el terreno de Klima)
- El IVA de una factura que no te pagan (reel del IVA).
- «Le pagó 1.500 € en billetes al fontanero y la multa puede caerles a los dos» (reel del efectivo, Ley 7/2012 art. 7:
  desde 1.000 €, 25 %, el primero que lo denuncia en tres meses se libra). La pregunta «¿Tú lo denunciarías?» es de las
  que más comentarios traen.
- «Pagó la cuota de autónomo de un mes que no trabajó».
- «Hacienda le multó por una factura mal hecha»: los datos obligatorios.
- «Perdió un cliente por mandar el presupuesto tarde»: presupuestos en 2 minutos.
- «Cobró en efectivo más de 1.000 € y le multaron»: el límite de pagos en efectivo.

**Formatos que se pueden alternar con la misma receta**
- *Antes / después*: la misma escena dos veces, la segunda bien hecha.
- *¿Tú qué harías?*: se para la historia en el conflicto y se pregunta en pantalla; la respuesta, en el siguiente reel.
- *El villano explica su truco*: el moroso o la comisión cuentan cómo te la cuelan, y la asesora lo desmonta.
- *Tres errores*: tres mini escenas de 6 s con su número 3D cada una.

# Por qué el primer reel no llegó a nadie, y las reglas para que los siguientes sí

## Los datos (4/12/2026)

| | Nuestro reel del IGIC | Reel de 1 M de @autonomos.info |
|---|---|---|
| Alcance | 94 cuentas | ~1.000.000 reproducciones |
| Saltos en los 3 primeros segundos | **70 %** | — (retiene hasta el final) |
| Tiempo medio visto | **5,7 s de 43 s** | — |
| Seguidores de la cuenta | 610 | 25.700 |
| Hora de publicación | **02:15** (de madrugada) | — |

Instagram enseña cada reel primero a un grupo pequeño y solo lo empuja si esa gente se queda a verlo. Con un 70 %
de saltos en los tres primeros segundos, el algoritmo lo cortó enseguida. El problema no fue el tema ni los dibujos (el
reel de 1 M también es animación 2D); fue el gancho y la voz.

## Lo que hizo el reel de 1 M y nosotros no (análisis segundo a segundo con vidIQ)

1. **Voz humana profesional.** La nuestra (Piper, es_MX) sonaba robótica y con acento mexicano: es lo primero que
   hace pasar de largo, y en temas de dinero quita credibilidad.
2. **Una cifra de dinero enorme en el primer fotograma** («+1.800 €»), no una pregunta.
3. **Protagonista con nombre y oficio** («Carlos, electricista autónomo»): la gente se reconoce.
4. **Tema de toda España.** El nuestro solo valía para Canarias (el IGIC): el público posible era diez veces menor.
5. **Estructura de historia**: problema → giro → 3 pasos → final feliz → llamada a seguir.
6. **Cierre corto** (2–3 s) con «Síguenos y mándaselo a…». El nuestro tenía 6 s de pantalla final quieta.
7. **Menos texto encima**: subtítulo palabra a palabra y una sola cifra grande, no dos capas de rótulos peleándose.
8. **Fondo oscuro de alto contraste** (en vez del rosa chillón de plantilla).
9. **Efectos de sonido en cada acción.**
10. **Pregunta en el texto** para provocar comentarios.

## Las reglas (las comprueba la puerta de calidad o el guion)

- **Voz**: siempre Voicebox (`node motor/voz.mjs reels/X.json --voicebox`). `verificar.mjs` **no deja publicar** con
  la voz de Piper.
- **Fotograma 0**: la cifra más grande del reel, en grande, con el protagonista reaccionando. Nada de preguntas sin cifra.
- **Primera frase ≤ 2 s** y con nombre + oficio: «Dani es fontanero. Este año ha perdido 480 €.»
- **Temas de toda España** (autónomos y pymes). Canarias, como mucho un reel de cada siete.
- **Historia en 5 tiempos**, 30–40 s: problema (0–6 s), giro (6–13 s), 3 pasos sincronizados con la voz, final feliz,
  Klima en una frase y cierre ≤ 3 s.
- **Fondos oscuros** (`solvino`, `vino`) para el problema; el rosa, solo para el final feliz.
- **Texto de la publicación**: primera línea = el gancho con la cifra; una pregunta para comentar; 3–5 etiquetas.
- **Hora**: 13:07 de Canarias (14:07 en la península), nunca de madrugada.
- **Medir**: 24 h después de cada reel, leer en Windsor `media_reel_skip_rate` y `media_reel_avg_watch_time`. Objetivo:
  saltos < 50 % y tiempo medio > 40 % de la duración. Lo que funcione se repite; lo que no, se cambia en el siguiente lote.

## Lo que no se puede arreglar con el vídeo

- **Tamaño de la cuenta**: 610 seguidores frente a 25.700. Para arrancar ayudan las colaboraciones (publicar con una
  gestoría o con un cliente como coautor, campo `collaborators`), compartir cada reel en historias y, si se quiere
  acelerar, una pequeña promoción de pago del reel que mejor retenga.
- **Reels de prueba (Trial Reels)**: Instagram los enseña solo a quien no te sigue. Sirven para probar dos ganchos del
  mismo vídeo sin gastar a los seguidores.

## Análisis fotograma a fotograma de @autonomos.info (4/12/2026, segunda ronda)

Cuatro reels vistos segundo a segundo con vidIQ: los tres que pasó el usuario y el de 1 millón.

| Reel | Reproducciones | Tema | Tipo de tensión |
|---|---|---|---|
| Monitorio (Carlos, electricista) | **1.000.000** | Un cliente no te paga y te deja en visto | Villano claro (el moroso) + solución que haces tú solo |
| Seguro médico desgrava | 247.000 | Dinero que te devuelven | «Tu gestor no te lo ha contado» |
| Administrativo FP (Rubén, reformas) | 16.500 | Contratar barato | Pierdes obras por no coger el teléfono |
| Franquicia del IVA (Sergio, fontanero) | 17.500 | Promesa del PP | «En Europa sí, en España no» + política |
| Cuota cero (Toni, pintor) | 7.100 | Vox vs. PP | Política pura |

**Conclusión clave: la polémica política NO es lo que más llega** (7–17 mil). Lo que explota es **un villano con el que
todo autónomo se identifica** (el cliente moroso, Hacienda, el gestor que no te avisa) y **una salida que puedes usar tú
mañana**. La pregunta que provoca comentarios sale de ahí («¿te parece justo?»), no de los partidos.

### Lo que da «vida» a sus vídeos (y ahora tiene el motor de escenarios)

1. **Escenarios ilustrados**, no fondos abstractos: azotea de noche con lluvia, oficina, juzgado, salón, edificio de Hacienda.
2. **Personaje con nombre y oficio que actúa** (tiembla, se agobia, celebra) y **otros personajes**: el moroso con gafas de sol,
   la asesora que trae la solución, el de Hacienda.
3. **Objetos que hacen cosas**: la factura recibe el sello IMPAGADA/COBRADA con golpe de cámara, el burofax vuela hasta el
   moroso, los billetes vuelan a Hacienda y vuelven.
4. **Titular fijo arriba** durante todo el vídeo (pregunta en blanco + promesa en color) y **placas con la cifra** que cuentan.
5. **2–3 estímulos por segundo**: cámara que se acerca, temblores en los golpes, lluvia, destellos, rayos que giran.
6. **Música alegre de fondo constante** (que baja cuando habla la voz) y **un efecto de sonido en cada acción**.
7. **Cierre enseñando el gesto**: un móvil con el perfil, el dedo pulsa «Seguir» y luego «Enviar» a amigos con oficio.
8. **Estructura**: problema con cifra (0–3 s) → agravio (el villano gana) → pregunta que divide → giro («lo que casi nadie te
   cuenta») → 3 pasos → final feliz con la cifra recuperada → Klima en una frase → «síguenos y mándaselo a…».

### Temas con tensión del lado de la facturación (verificar cada norma en el BOE antes de producir)

1. **Hacienda te cobra el IVA de facturas que no has cobrado** — y cómo recuperarlo (LIVA art. 80.Cuatro). ✔ verificado, en producción.
2. **50.000 € de multa por usar un programa de facturación que no cumple** (Ley 11/2021 antifraude; VeriFactu).
3. **«¿Me lo haces sin IVA?»**: qué te juegas tú cuando el cliente te lo pide.
4. **Las grandes empresas te pagan a 90 días aunque la ley dice 60** (Ley 3/2004) y qué puedes cobrarles.
5. **Cobrar más de 1.000 € en efectivo a una empresa te puede costar una multa** (Ley 11/2021).
6. **Facturar «sin ser autónomo» porque ganas poco**: el mito del salario mínimo.
7. **Bizum y Hacienda**: qué ve Hacienda de tus cobros por el móvil.
8. **Cuánto tiempo tienes que guardar las facturas** (4 años de Hacienda frente a 6 del Código de Comercio).

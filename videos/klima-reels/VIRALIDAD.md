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

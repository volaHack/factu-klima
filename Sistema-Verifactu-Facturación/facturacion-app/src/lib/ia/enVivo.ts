/**
 * LA RESPUESTA DE LA IA A MEDIDA QUE SE ESCRIBE
 *
 * Con la respuesta entera de golpe, quien pregunta mira un «pensando…»
 * los segundos que tarde el modelo en escribirla toda. Pidiéndola por
 * trozos (SSE, como la API de OpenAI) la primera palabra sale en cuanto
 * el modelo la escribe, y el resto va apareciendo.
 *
 * NUNCA PEOR QUE ANTES
 * Si la petición por trozos falla antes de que llegue nada (el servidor
 * no lo admite, está saturado, se corta), se hace la de siempre con
 * `generarTexto`, que ya sabe reintentar y pasar al modelo de reserva.
 * Gemini no habla SSE de OpenAI: va directamente por la de siempre y la
 * respuesta llega de una vez.
 */

import {
  configuracionIA, costeReservado, cuerpoOpenAI, esGratuita, FalloIA, generarTexto, limpiarRespuesta, type PeticionIA,
} from './cliente';
import {
  creditosDeUso, estimarEntrada, estimarSalida, liquidarGasto, reservarGasto, reservaDe, type UsoTokens,
} from './presupuesto';

/**
 * Los trozos de texto de un búfer SSE de OpenAI. Devuelve lo que queda a
 * medias para juntarlo con lo siguiente que llegue.
 */
export function trozosSSE(bufer: string): { trozos: string[]; resto: string; fin: boolean; uso?: UsoTokens } {
  const normal = bufer.replace(/\r\n/g, '\n');
  const eventos = normal.split('\n\n');
  const resto = eventos.pop() ?? '';
  const trozos: string[] = [];
  let fin = false;
  // El último trozo trae lo gastado, si el servidor lo da (ver `stream_options`).
  let uso: UsoTokens | undefined;
  for (const evento of eventos) {
    for (const linea of evento.split('\n')) {
      if (!linea.startsWith('data:')) continue;
      const datos = linea.slice(5).trim();
      if (datos === '[DONE]') { fin = true; continue; }
      try {
        const j = JSON.parse(datos) as {
          model?: unknown;
          choices?: { delta?: { content?: unknown } }[];
          usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown };
        };
        const t = j.choices?.[0]?.delta?.content;
        if (typeof t === 'string' && t) trozos.push(t);
        const e = j.usage?.prompt_tokens;
        const sa = j.usage?.completion_tokens;
        if (typeof e === 'number' && typeof sa === 'number' && e >= 0 && sa >= 0) {
          // OpenRouter manda en el último trozo lo que ha costado (dólares) y quién contestó.
          const coste = j.usage?.cost;
          uso = {
            entrada: e, salida: sa,
            ...(typeof coste === 'number' && Number.isFinite(coste) && coste >= 0 ? { coste } : {}),
            ...(typeof j.model === 'string' && j.model ? { modelo: j.model.slice(0, 120) } : {}),
          };
        }
      } catch { /* evento que no es JSON: se ignora */ }
    }
  }
  return { trozos, resto, fin, ...(uso ? { uso } : {}) };
}

/**
 * Pide la respuesta y va llamando a `alTrozo` con cada trozo de texto.
 * Devuelve el texto entero, limpio (sin <think>).
 */
export async function generarTextoEnVivo(p: PeticionIA, alTrozo: (trozo: string) => void): Promise<string> {
  const config = configuracionIA();
  if (!config) throw new FalloIA('sin-configurar');

  const deUnaVez = async () => {
    const texto = await generarTexto(p);
    alTrozo(texto);
    return texto;
  };
  if (config.proveedor === 'gemini' || p.imagenes?.length || p.json) return deUnaVez();

  // Por trozos se habla con el servidor directamente, así que el gasto se
  // controla AQUÍ (la de siempre, `generarTexto`, lo hace ella). Si se cae a
  // la de siempre, se devuelve primero lo reservado para no contarlo dos veces.
  const plan = await costeReservado(p, config);
  const reserva = await reservarGasto(p.control, plan.reserva, { gratuito: esGratuita(config) });
  const entrada = estimarEntrada({ instrucciones: p.instrucciones });
  const alternativa = async () => {
    await liquidarGasto(reserva, 0);
    return deUnaVez();
  };

  let respuesta: Response;
  try {
    respuesta = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(config.clave ? { Authorization: `Bearer ${config.clave}` } : {}),
      },
      body: JSON.stringify({ ...cuerpoOpenAI(config, p, plan.tope), stream: true, stream_options: { include_usage: true } }),
      signal: AbortSignal.timeout(Math.max(p.tiempoLimiteMs ?? 20_000, 60_000)),
    });
  } catch {
    return alternativa();
  }
  const tipo = respuesta.headers.get('content-type') ?? '';
  if (!respuesta.ok || !respuesta.body || !tipo.includes('event-stream')) {
    // El servidor no ha querido hablar por trozos: la de siempre.
    await respuesta.body?.cancel().catch(() => {});
    return alternativa();
  }

  const lector = respuesta.body.getReader();
  const decodificador = new TextDecoder();
  let bufer = '';
  let entero = '';
  let uso: UsoTokens | undefined;
  /** Lo gastado: lo que dice el servidor, o lo estimado por lo que ha entrado y salido. */
  const gastado = () => (uso ? creditosDeUso(uso, plan.tarifa) : reservaDe(entrada, estimarSalida(entero), plan.tarifa));
  const modelo = () => uso?.modelo ?? p.modelo ?? config.modelo;
  try {
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      bufer += decodificador.decode(value, { stream: true });
      const { trozos, resto, fin, uso: usoTrozo } = trozosSSE(bufer);
      bufer = resto;
      if (usoTrozo) uso = usoTrozo;
      for (const t of trozos) { entero += t; alTrozo(t); }
      if (fin) break;
    }
  } catch (err) {
    // Cortado a la mitad: si ya se ha enseñado algo, no se puede empezar
    // de nuevo sin repetirlo; se avisa del fallo con lo que haya, y lo que
    // se haya gastado se cobra.
    if (!entero) return alternativa();
    await liquidarGasto(reserva, gastado(), modelo());
    throw new FalloIA('sin-contacto', err instanceof Error ? err.message : String(err));
  } finally {
    lector.releaseLock();
  }
  if (!entero.trim()) return alternativa();
  await liquidarGasto(reserva, gastado(), modelo());
  return limpiarRespuesta(entero);
}

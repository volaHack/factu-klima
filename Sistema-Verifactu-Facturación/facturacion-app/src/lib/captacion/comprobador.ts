/**
 * «¿CUMPLE TU PROGRAMA CON VERI*FACTU?» — EL COMPROBADOR DE LA PORTADA
 *
 * Quien llega a la portada casi nunca viene buscando «un programa de
 * facturación»: viene con una duda («¿lo mío vale?»). Tres o cuatro
 * preguntas de un toque le dan una respuesta para su caso y, con ella, un
 * motivo concreto para dar el paso siguiente (crear la cuenta o pedir que
 * se lo expliquen por correo). Es lo que en marketing se llama un imán de
 * contactos, pero aquí sin trampa: la respuesta sale en pantalla, sin
 * pedir el correo antes.
 *
 * Todo lo que dice está sacado del BOE, y se cita:
 *
 *   · Ley 11/2021, que añadió el artículo 201 bis a la Ley General
 *     Tributaria: es infracción un programa que permita «alterar
 *     transacciones ya registradas» o no garantice la «inalterabilidad»
 *     de los registros; tener uno sin certificar (o alterado) se multa con
 *     50.000 € por cada ejercicio (apartado 4).
 *   · RD 1007/2023, artículo 13: el fabricante certifica el programa con
 *     una declaración responsable que «deberá constar por escrito y de
 *     modo visible en el propio sistema informático».
 *   · RDL 43/2026: la fecha, la misma para sociedades y autónomos
 *     (`FECHA_VERIFACTU_TEXTO`, la misma fuente que los correos de /info).
 *   · Facturar a mano no entra: la obligación es para los sistemas
 *     informáticos de facturación (lo mismo que dicen los correos).
 *
 * Es orientativo y lo dice en pantalla: no sustituye a la declaración
 * responsable del propio fabricante ni a un asesor.
 */

import { FECHA_VERIFACTU_TEXTO } from '../ventas/solicitudes';

export type ComoFactura = 'excel' | 'programa' | 'mano';
export type Respuesta = 'si' | 'no' | 'nose';

export interface Respuestas {
  como?: ComoFactura;
  /** ¿Deja cambiar o borrar una factura ya emitida sin que quede rastro? */
  borrar?: Respuesta;
  /** ¿Se ve en el programa su declaración responsable? */
  declaracion?: Respuesta;
  /** ¿Puede imprimir ya el código QR de la AEAT en la factura? */
  qr?: Respuesta;
}

export type IdPregunta = keyof Respuestas;

export interface Pregunta {
  id: IdPregunta;
  texto: string;
  /** Una línea para quien no sabe de qué le hablan. */
  ayuda: string;
  opciones: { valor: string; texto: string }[];
}

export type Nivel = 'no-cumple' | 'riesgo' | 'preguntar' | 'encaminado' | 'no-afecta';

export interface Veredicto {
  nivel: Nivel;
  titulo: string;
  texto: string;
  /** Lo que conviene hacer, en pasos cortos. */
  pasos: string[];
  /** Si aplica la multa del 201 bis (programa sin certificar o que deja alterar). */
  multa: boolean;
}

/** La multa del artículo 201 bis.4 LGT por tener un programa sin certificar o alterado. */
export const MULTA_TENENCIA = 50_000;

export const FUENTES_COMPROBADOR =
  'la Ley 11/2021 (art. 201 bis de la Ley General Tributaria), el RD 1007/2023 (art. 13) y el RDL 43/2026';

const SI_NO: Pregunta['opciones'] = [
  { valor: 'si', texto: 'Sí' },
  { valor: 'no', texto: 'No' },
  { valor: 'nose', texto: 'No lo sé' },
];

export const PREGUNTAS: Record<IdPregunta, Pregunta> = {
  como: {
    id: 'como',
    texto: '¿Con qué haces hoy tus facturas?',
    ayuda: 'Si usas varias cosas, elige con la que haces la mayoría.',
    opciones: [
      { valor: 'programa', texto: 'Con un programa o un TPV' },
      { valor: 'excel', texto: 'Con Excel o Word' },
      { valor: 'mano', texto: 'A mano, en talonario' },
    ],
  },
  borrar: {
    id: 'borrar',
    texto: '¿Puedes cambiar o borrar una factura ya emitida sin que quede rastro?',
    ayuda: 'Por ejemplo, corregir un importe o eliminarla y que no quede apuntado en ningún sitio.',
    opciones: SI_NO,
  },
  declaracion: {
    id: 'declaracion',
    texto: '¿Tu programa enseña su «declaración responsable» de Veri*Factu?',
    ayuda: 'Es el documento con el que el fabricante certifica que cumple. La ley obliga a que se vea en el propio programa.',
    opciones: SI_NO,
  },
  qr: {
    id: 'qr',
    texto: '¿Puede poner en la factura el código QR de la Agencia Tributaria?',
    ayuda: 'Un QR con el que cualquiera comprueba la factura en la sede de la AEAT.',
    opciones: SI_NO,
  },
};

/** Las preguntas que tocan con lo respondido hasta ahora, en orden. */
export function preguntasPara(r: Respuestas): IdPregunta[] {
  if (r.como !== 'programa') return ['como'];
  // Si deja alterar facturas no hace falta seguir: ya no cumple.
  if (r.borrar === 'si') return ['como', 'borrar'];
  return ['como', 'borrar', 'declaracion', 'qr'];
}

/** La siguiente pregunta sin responder, o `null` si ya hay veredicto. */
export function siguientePregunta(r: Respuestas): IdPregunta | null {
  return preguntasPara(r).find(id => r[id] === undefined) ?? null;
}

/** El veredicto, o `null` mientras falten respuestas. */
export function veredicto(r: Respuestas): Veredicto | null {
  if (siguientePregunta(r) !== null) return null;

  if (r.como === 'mano') {
    return {
      nivel: 'no-afecta',
      titulo: 'Hoy no te afecta',
      texto: 'Veri*Factu es para quien factura con ordenador. Si sigues con el talonario, no tienes que cambiar nada.',
      pasos: [
        'Si vas a pasarte al ordenador, hazlo ya con un programa adaptado: así no cambias dos veces.',
        `La fecha para todos, sociedades y autónomos: ${FECHA_VERIFACTU_TEXTO}.`,
      ],
      multa: false,
    };
  }

  if (r.como === 'excel') {
    return {
      nivel: 'no-cumple',
      titulo: 'Con Excel o Word no vas a cumplir',
      texto:
        'Una factura hecha en una hoja de cálculo no queda registrada con su huella ni lleva el código QR. ' +
        `A partir del ${FECHA_VERIFACTU_TEXTO}, cada factura hecha con ordenador tiene que salir de un programa que lo haga.`,
      pasos: [
        'Elige un programa adaptado antes de la fecha, no la última semana.',
        'Llévate tus clientes y productos: con un archivo de Excel basta.',
        'Haz las primeras facturas con calma y comprueba el QR.',
      ],
      multa: false,
    };
  }

  if (r.borrar === 'si') {
    return {
      nivel: 'no-cumple',
      titulo: 'Tu programa no cumple',
      texto:
        'Un programa que deja cambiar o borrar una factura ya emitida sin dejar rastro es justo lo que prohíbe la ' +
        'Ley Antifraude. Una factura emitida sólo se corrige con una rectificativa, y la original sigue ahí.',
      pasos: [
        'Pregunta a tu proveedor si tiene una versión adaptada y cuándo.',
        `Si no la tiene, cámbiate antes del ${FECHA_VERIFACTU_TEXTO}.`,
        'Guarda tus clientes y productos en Excel: es lo que te llevas al programa nuevo.',
      ],
      multa: true,
    };
  }

  if (r.declaracion === 'no') {
    return {
      nivel: 'riesgo',
      titulo: 'Tu programa no está certificado',
      texto:
        'La ley obliga al fabricante a certificar el programa con una declaración responsable que se vea en el ' +
        'propio programa. Si no la tiene, no te puede garantizar que cumple.',
      pasos: [
        'Pídesela a tu proveedor por escrito: tiene obligación de dártela.',
        'Si no te la da, o te da largas, busca un programa que la tenga publicada.',
        'Tener un programa sin certificar es la infracción, no sólo venderlo.',
      ],
      multa: true,
    };
  }

  const dudas = (['borrar', 'declaracion', 'qr'] as const).filter(id => r[id] === 'nose');
  if (dudas.length > 0) {
    return {
      nivel: 'preguntar',
      titulo: 'Pregúntaselo a tu proveedor',
      texto: 'No pasa nada por no saberlo: lo tiene que saber quien te vende el programa. Hazle estas preguntas por escrito.',
      pasos: [
        '¿Dónde está la declaración responsable de Veri*Factu de este programa?',
        '¿Las facturas emitidas se pueden modificar o borrar? (La respuesta buena es que no: se rectifican.)',
        '¿Desde qué versión sale el código QR de la Agencia Tributaria en la factura?',
      ],
      multa: false,
    };
  }

  return {
    nivel: 'encaminado',
    titulo: 'Vas bien encaminado',
    texto:
      r.qr === 'si'
        ? 'Tu programa no deja alterar facturas, enseña su declaración responsable y ya pone el QR. Es lo que pide la norma.'
        : 'Tu programa no deja alterar facturas y enseña su declaración responsable. Falta comprobar el QR: ' +
          'pregunta desde qué versión sale en la factura.',
    pasos: [
      'Guarda una copia de la declaración responsable de la versión que usas.',
      'Si cambias de versión, la declaración también cambia: cada versión lleva la suya.',
    ],
    multa: false,
  };
}

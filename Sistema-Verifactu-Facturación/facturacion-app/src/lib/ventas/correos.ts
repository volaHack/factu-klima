/**
 * LOS CORREOS DE LA SECUENCIA DE /info
 *
 * Tres como mucho, y cada uno con una sola cosa que hacer:
 *
 *   0 · al momento   La información que pidió, hecha para su caso: su
 *                    fecha de Veri*Factu según sea sociedad o autónomo,
 *                    qué cambia según cómo factura hoy, los planes y la
 *                    oferta. Botón: crear la cuenta (gratis, sin tarjeta).
 *   1 · a los 2 días Cómo se empieza, paso a paso. Los tres primeros pasos
 *                    no cuestan nada.
 *   2 · a los 6 días El último: la fecha que tiene encima y el aviso de
 *                    que no habrá más correos.
 *
 * Y uno para quien vende, con los datos de la solicitud y un botón para
 * escribirle.
 *
 * Nada de lo que se promete aquí es nuevo: sale de la página de precios
 * (`PLANS`, la misma fuente que las tarjetas de /precios) y del propio
 * producto. Si un precio cambia en `plans.ts`, cambia también aquí.
 */

import type { DatosCorreo } from '../correo/plantilla';
import { PLANS, PLAN_MOSTRADOR } from '../plans';
import { TITULAR } from '../legal/datos';
import {
  FACTURA_CON, FECHA_AUTONOMOS, FECHA_SOCIEDADES, TIPOS,
  diasHasta, fechaLarga, movilEspanol, type Solicitud,
} from './solicitudes';

export interface CorreoListo {
  asunto: string;
  datos: DatosCorreo;
}

export interface Contexto {
  sitio: string;
  bajaUrl: string;
  /** Cuándo pidió la información (para el pie: por qué le llega). */
  pedidoEn: Date;
  hoy: Date;
  /** El plan TPV sólo se ofrece si Stripe ya tiene sus precios. */
  tpvDisponible: boolean;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function enlaceAlta(sitio: string, paso: number): string {
  return `${sitio}/login?modo=registro&origen=correo-info-${paso}`;
}

function pie(c: Contexto): string {
  return `Te escribimos porque pediste información en klimafacturas.com/info el ${fechaLarga(c.pedidoEn)}. ` +
    `Responsable: ${TITULAR.titular} (NIF ${TITULAR.nif}).`;
}

/** «Como sociedad, tu fecha es el 1 de enero de 2027: quedan 31 días.» */
function frasePlazo(s: Solicitud, hoy: Date): string {
  const dS = diasHasta(FECHA_SOCIEDADES, hoy);
  const dA = diasHasta(FECHA_AUTONOMOS, hoy);
  const quedan = (d: number) => (d > 0 ? `: quedan **${plural(d, 'día', 'días')}**` : '');
  if (s.tipo === 'sociedad') {
    return dS > 0
      ? `Como sociedad, tu fecha es el **1 de enero de 2027**${quedan(dS)}.`
      : 'Como sociedad, desde el **1 de enero de 2027** ya tienes que facturar con un programa Veri*Factu.';
  }
  if (s.tipo === 'autonomo') {
    return dA > 0
      ? `Como autónomo, tu fecha es el **1 de julio de 2027**${quedan(dA)}.`
      : 'Como autónomo, desde el **1 de julio de 2027** ya tienes que facturar con un programa Veri*Factu.';
  }
  return 'Las sociedades, desde el **1 de enero de 2027**; los autónomos, desde el **1 de julio de 2027**. ' +
    'Tu gestoría te confirma cuál es la tuya.';
}

/** Lo que cambia para esta persona según cómo factura hoy. */
function fraseSegunComoFactura(s: Solicitud): string {
  switch (s.facturaCon) {
    case 'excel':
      return 'Ahora facturas con Excel o Word. Desde esa fecha no vale: cada factura tiene que salir de un ' +
        'programa que la registre con su huella y su código QR.';
    case 'programa':
      return 'Ya usas un programa: pregúntale a tu proveedor si está adaptado a Veri*Factu. ' +
        'Si no lo está, tendrás que cambiar antes de tu fecha.';
    case 'mano':
      return 'Facturas a mano. La obligación es para quien factura con ordenador, así que hoy no te afecta; ' +
        'si vas a pasarte al ordenador, hazlo ya con un programa adaptado.';
    default:
      return 'Desde esa fecha, cada factura hecha con ordenador tiene que salir de un programa que la ' +
        'registre con su huella y su código QR.';
  }
}

function filasDePlanes(tpvDisponible: boolean) {
  const limite = (n: number | null) => (n == null ? 'facturas ilimitadas' : `${n} facturas al mes`);
  const soporte: Record<string, string> = { basico: 'soporte por email', pro: 'soporte prioritario', sin_limite: 'soporte 24/7 por teléfono' };
  return [
    ...(tpvDisponible
      ? [{ texto: `**${PLAN_MOSTRADOR.name}** · tickets ilimitados y ${PLAN_MOSTRADOR.invoiceLimit} facturas al mes`, valor: `${PLAN_MOSTRADOR.priceMonthly} €` }]
      : []),
    ...PLANS.map(p => ({
      texto: `**${p.name}** · ${limite(p.invoiceLimit)}, ${soporte[p.id]}${p.featured ? ' (el recomendado)' : ''}`,
      valor: `${p.priceMonthly} €`,
    })),
  ];
}

// ---------------------------------------------------------------- paso 0

export function correoInformacion(s: Solicitud, c: Contexto): CorreoListo {
  const tpv = c.tpvDisponible ? '' : ' El TPV de mostrador va incluido en los tres.';
  return {
    asunto: `${s.nombre}, aquí tienes la información de KlimaFacturas`,
    datos: {
      titulo: 'Tu información de KlimaFacturas',
      preheader: 'Tu fecha de Veri*Factu, los precios y cómo empezar. Se lee en un minuto.',
      entradilla: frasePlazo(s, c.hoy),
      saludo: `Hola, ${s.nombre}:`,
      parrafos: [
        `Gracias por pedir información para **${s.negocio}**. Te lo resumo para que lo leas en un minuto.`,
        fraseSegunComoFactura(s),
        '**KlimaFacturas** junta facturas, cobros, TPV de mostrador y contabilidad en un solo programa. ' +
          'Funciona en el ordenador y en el móvil, también sin conexión, y cada factura sale con su registro ' +
          'Veri*Factu y su QR.',
        `Todos los planes llevan el programa completo: solo cambia cuántas facturas haces al mes y el soporte.${tpv}`,
      ],
      listas: [{ titulo: 'Planes al mes, sin impuestos', filas: filasDePlanes(c.tpvDisponible) }],
      recuadro: {
        titulo: 'Oferta de lanzamiento',
        texto: 'Con el código **Lanzamiento50**, el primer mes te cuesta la mitad. Sin permanencia: cancelas cuando quieras desde tus ajustes.',
      },
      boton: { texto: 'Crear mi cuenta gratis', url: enlaceAlta(c.sitio, 0) },
      nota: 'Crear la cuenta es gratis y no pide tarjeta: configuras tu empresa y preparas tus facturas. ' +
        'Pagas solo cuando activas un plan para emitirlas. ¿Dudas? Responde a este correo.',
      pie: pie(c),
      bajaUrl: c.bajaUrl,
    },
  };
}

// ---------------------------------------------------------------- paso 1

export function correoComoEmpezar(s: Solicitud, c: Contexto): CorreoListo {
  return {
    asunto: 'Cómo empezar con KlimaFacturas, paso a paso',
    datos: {
      titulo: 'Así se empieza con KlimaFacturas',
      preheader: 'Cuatro pasos. Los tres primeros no cuestan nada.',
      entradilla: 'Cuatro pasos. Los tres primeros no cuestan nada.',
      saludo: `Hola, ${s.nombre}:`,
      parrafos: [
        'Te escribo por si quieres dejarlo preparado con calma, antes de que llegue tu fecha.',
      ],
      listas: [{
        titulo: 'Paso a paso',
        filas: [
          { texto: '**1.** Crea la cuenta. Es gratis y no pide tarjeta.' },
          { texto: '**2.** Trae tus clientes y productos desde Excel o desde tu programa anterior.' },
          { texto: '**3.** Elige el diseño de tu factura y prepara tus primeros borradores.' },
          { texto: '**4.** Cuando quieras emitir, activa un plan con el código **Lanzamiento50**: el primer mes, a mitad de precio.' },
        ],
      }],
      boton: { texto: 'Crear mi cuenta gratis', url: enlaceAlta(c.sitio, 1) },
      nota: 'Si ya tienes certificado digital, puedes probar el envío a la AEAT en su entorno de pruebas, donde nada de lo que mandes cuenta.',
      recuadro: {
        titulo: '¿Te atascas en algo?',
        texto: 'Responde a este correo contándome qué necesitas y te ayudo por aquí, sin llamadas.',
      },
      pie: pie(c),
      bajaUrl: c.bajaUrl,
    },
  };
}

// ---------------------------------------------------------------- paso 2

export function correoUltimo(s: Solicitud, c: Contexto): CorreoListo {
  const esAutonomo = s.tipo === 'autonomo';
  const fecha = esAutonomo ? FECHA_AUTONOMOS : FECHA_SOCIEDADES;
  const dias = diasHasta(fecha, c.hoy);
  const fechaTexto = esAutonomo ? '1 de julio de 2027' : '1 de enero de 2027';

  const asunto = dias > 0
    ? (esAutonomo ? `Tu fecha de Veri*Factu es el ${fechaTexto}` : `Quedan ${plural(dias, 'día', 'días')} para el ${fechaTexto}`)
    : `Veri*Factu ya es obligatorio desde el ${fechaTexto}`;

  const contexto = esAutonomo
    ? `Para los autónomos la fecha es el **${fechaTexto}**. Hay tiempo, y por eso es buen momento: lo dejas listo sin prisas.`
    : dias > 0
      ? `Las sociedades tienen que facturar con un programa Veri*Factu desde el **${fechaTexto}**. ` +
        'Hacerlo la última semana sale peor: con prisas y sin tiempo para probar.'
      : `Desde el **${fechaTexto}** las sociedades ya tienen que facturar con un programa Veri*Factu.`;

  return {
    asunto,
    datos: {
      titulo: asunto,
      preheader: 'El último correo que te mando sobre esto.',
      saludo: `Hola, ${s.nombre}:`,
      parrafos: [
        'Es el último correo que te mando sobre esto: no quiero llenarte la bandeja.',
        contexto,
        'Si lo activas ahora, con el código **Lanzamiento50** el primer mes te cuesta la mitad, y sin permanencia.',
      ],
      boton: { texto: 'Crear mi cuenta gratis', url: enlaceAlta(c.sitio, 2) },
      nota: 'Si más adelante te interesa, responde a este correo y lo retomamos.',
      pie: pie(c),
      bajaUrl: c.bajaUrl,
    },
  };
}

export function correoDelPaso(paso: 1 | 2, s: Solicitud, c: Contexto): CorreoListo {
  return paso === 1 ? correoComoEmpezar(s, c) : correoUltimo(s, c);
}

// ---------------------------------------------------------------- para quien vende

export function correoAviso(s: Solicitud, c: { pedidoEn: Date }): CorreoListo {
  const movil = movilEspanol(s.telefono);
  const saludoWa = encodeURIComponent(`Hola, ${s.nombre}. Soy de KlimaFacturas: te escribo por la información que pediste para ${s.negocio}.`);
  return {
    asunto: `Nueva solicitud: ${s.negocio}`,
    datos: {
      titulo: 'Nueva solicitud de información',
      entradilla: `${s.negocio} · ${TIPOS[s.tipo]}`,
      parrafos: [
        'Ya le ha llegado el correo con la información. En 2 y en 6 días le llegarán los dos seguimientos, ' +
          'salvo que se dé de baja o cree la cuenta antes.',
      ],
      listas: [{
        titulo: 'Datos',
        filas: [
          { texto: 'Nombre', valor: s.nombre },
          { texto: 'Negocio', valor: s.negocio },
          { texto: 'Correo', valor: s.correo },
          { texto: 'Teléfono', valor: s.telefono ?? 'No lo ha dejado' },
          { texto: 'Tipo', valor: TIPOS[s.tipo] },
          { texto: 'Factura con', valor: FACTURA_CON[s.facturaCon] },
          { texto: 'Origen', valor: s.origen ?? 'Directo' },
          { texto: 'Pedido el', valor: fechaLarga(c.pedidoEn) },
        ],
      }],
      boton: movil
        ? { texto: 'Escribirle por WhatsApp', url: `https://wa.me/34${movil}?text=${saludoWa}` }
        : { texto: 'Responderle por correo', url: `mailto:${encodeURIComponent(s.correo)}` },
      nota: 'Ha pedido la información y aceptado recibirla. Si le escribes, cuanto antes mejor.',
    },
  };
}

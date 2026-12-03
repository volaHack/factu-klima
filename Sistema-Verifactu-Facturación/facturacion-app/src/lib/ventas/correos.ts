/**
 * LOS CORREOS DE LA SECUENCIA DE /info
 *
 * Tres como mucho, y cada uno con una sola cosa que hacer:
 *
 *   0 · al momento   La información que pidió, hecha para su caso: la
 *                    fecha de Veri*Factu (la misma para todos desde el
 *                    RDL 43/2026), qué cambia según cómo factura hoy, los
 *                    planes y la oferta. Botón: crear la cuenta (gratis,
 *                    sin tarjeta).
 *   1 · a los 2 días Cómo se empieza, paso a paso. Los tres primeros pasos
 *                    no cuestan nada.
 *   2 · a los 6 días El último: la fecha de Veri*Factu y el aviso de que
 *                    no habrá más correos.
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
  FACTURA_CON, FECHA_VERIFACTU, FECHA_VERIFACTU_TEXTO, TIPOS,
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

function enlaceAlta(sitio: string, paso: number): string {
  return `${sitio}/login?modo=registro&origen=correo-info-${paso}`;
}

function pie(c: Contexto): string {
  return `Te escribimos porque pediste información en klimafacturas.com/info el ${fechaLarga(c.pedidoEn)}. ` +
    `Responsable: ${TITULAR.titular} (NIF ${TITULAR.nif}).`;
}

/**
 * La fecha de Veri*Factu, igual para sociedades y autónomos. Sin cuenta
 * atrás: a casi dos años vista, «quedan 675 días» no ayuda a nadie.
 */
function frasePlazo(hoy: Date): string {
  return diasHasta(FECHA_VERIFACTU, hoy) > 0
    ? `Veri*Factu será obligatorio el **${FECHA_VERIFACTU_TEXTO}**, para sociedades y autónomos: el Real ` +
      'Decreto-ley 43/2026 lo aplazó para que coincida con la factura electrónica obligatoria entre empresas.'
    : `Desde el **${FECHA_VERIFACTU_TEXTO}** hay que facturar con un programa Veri*Factu, seas sociedad o autónomo.`;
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
  // Lo mismo que dice la página de Precios: sin teléfono ni horarios, que no están fijados.
  const soporte: Record<string, string> = { basico: 'soporte por email', pro: 'soporte prioritario por email', sin_limite: 'soporte prioritario por email' };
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
  // El plan TPV (si se puede contratar) NO lleva el programa entero: es solo el mostrador.
  // Hay que decirlo, o «todos los planes llevan el programa completo» sería falso.
  const llevan = c.tpvDisponible ? 'Básico, Pro y Sin límite llevan' : 'Todos los planes llevan';
  const tpv = c.tpvDisponible
    ? ' El TPV va incluido en esos tres, donde cada ticket cuenta como una factura de tu límite mensual; el plan TPV es solo el mostrador: tickets ilimitados, sin presupuestos, pedidos, albaranes, compras ni almacén.'
    : ' El TPV de mostrador va incluido en los tres; allí cada ticket cuenta como una factura de tu límite mensual.';
  return {
    asunto: `${s.nombre}, aquí tienes la información de KlimaFacturas`,
    datos: {
      titulo: 'Tu información de KlimaFacturas',
      preheader: 'La fecha de Veri*Factu, los precios y cómo empezar. Se lee en un minuto.',
      entradilla: frasePlazo(c.hoy),
      saludo: `Hola, ${s.nombre}:`,
      parrafos: [
        `Gracias por pedir información para **${s.negocio}**. Te lo resumo para que lo leas en un minuto.`,
        fraseSegunComoFactura(s),
        '**KlimaFacturas** junta facturas, cobros, TPV de mostrador y contabilidad en un solo programa. ' +
          'Funciona en el ordenador y en el móvil, se abre y se prepara también sin conexión, y cada factura sale ' +
          'con su registro Veri*Factu y su QR.',
        `${llevan} el programa completo: solo cambia cuántas facturas haces al mes y el soporte.${tpv}`,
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
  const antes = diasHasta(FECHA_VERIFACTU, c.hoy) > 0;

  const asunto = antes
    ? `Veri*Factu: tienes hasta el ${FECHA_VERIFACTU_TEXTO}`
    : `Veri*Factu ya es obligatorio desde el ${FECHA_VERIFACTU_TEXTO}`;

  const contexto = antes
    ? `Veri*Factu se aplazó al **${FECHA_VERIFACTU_TEXTO}**, para sociedades y autónomos. Hay tiempo, y por eso ` +
      'es buen momento: lo dejas listo sin prisas y, mientras, ya facturas, cobras y llevas el mostrador en un solo programa.'
    : `Desde el **${FECHA_VERIFACTU_TEXTO}** hay que facturar con un programa Veri*Factu, seas sociedad o autónomo.`;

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

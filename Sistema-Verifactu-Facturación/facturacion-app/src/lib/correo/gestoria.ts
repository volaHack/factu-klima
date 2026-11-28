/**
 * EL CORREO QUE AVISA A UNA GESTORÍA DE QUE LA HAN INVITADO
 *
 * Hasta ahora la invitación sólo se veía si la gestoría entraba por su
 * cuenta en KlimaFacturas con ese correo: nadie se lo decía. Lo manda
 * `/api/gestoria/avisar` cuando la empresa pulsa «Avisar por correo».
 *
 * El nombre de la empresa lo escribe ella en sus Ajustes: se recorta y se
 * le quitan los asteriscos (la plantilla los usa para la negrita); el
 * escapado de HTML ya lo hace `correoBase`.
 */

import { correoBase } from './plantilla';

export interface DatosInvitacionGestoria {
  /** El nombre de la empresa que invita. */
  empresa: string;
  nif?: string | null;
  /** El correo de la gestoría, al que se ha invitado. */
  correo: string;
  /** Adónde lleva el botón: entrar (o darse de alta) y acabar en el panel de la gestoría. */
  enlace: string;
}

const limpiar = (t: string, max: number) => t.replace(/\*/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export function correoInvitacionGestoria(d: DatosInvitacionGestoria): { asunto: string; html: string; texto: string } {
  const empresa = limpiar(d.empresa, 80) || 'Una empresa';
  const nif = d.nif ? limpiar(d.nif, 20) : '';
  const quien = nif ? `${empresa} (NIF ${nif})` : empresa;

  const { html, texto } = correoBase({
    ceja: 'Acceso de gestoría',
    titulo: `${empresa} te ha dado acceso a sus libros`,
    preheader: 'Facturas, gastos, cobros y el paquete de cada trimestre, en solo lectura.',
    entradilla: 'En solo lectura: consultas y descargas, sin pedir contraseñas ni ZIP a final de trimestre.',
    saludo: 'Hola,',
    parrafos: [
      `**${quien}** te ha invitado como su gestoría en KlimaFacturas con este correo, **${limpiar(d.correo, 120)}**.`,
      'Entra (o crea tu cuenta con este mismo correo) y acepta la invitación en el apartado **Gestoría**. Desde ese momento verás sus libros desde tu propia cuenta.',
    ],
    listas: [{
      titulo: 'Lo que verás',
      filas: [
        { texto: 'Facturas emitidas y recibidas, gastos y cobros, por ejercicio' },
        { texto: 'El resumen de cada trimestre con el impuesto repercutido, el deducible y el resultado' },
        { texto: 'El paquete del trimestre en CSV (se abre con Excel) y los libros del año' },
        { texto: 'La contabilidad: diario, mayor y balances' },
      ],
    }],
    boton: { texto: 'Ver la invitación', url: d.enlace },
    recuadro: {
      titulo: 'Solo lectura, de verdad',
      texto: 'No puedes emitir, modificar ni borrar nada en su nombre, y la empresa te retira el acceso cuando quiera. Cada uno entra con su propia cuenta.',
    },
    pie: `Te llega porque ${empresa} ha escrito este correo como el de su gestoría. Si no la llevas, no hagas nada: sin aceptar no ves nada ni se te da de alta en ningún sitio.`,
  });

  return { asunto: `${empresa} te ha invitado como su gestoría en KlimaFacturas`, html, texto };
}

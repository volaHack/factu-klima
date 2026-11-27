/**
 * La dirección a la que se manda a una gestoría invitada: entra (o se da de
 * alta) y acaba en su panel. Va suelta, sin nada más, porque la usan tanto
 * el servidor (el correo de aviso) como el navegador (el WhatsApp).
 */
export function enlaceDeGestoria(base: string): string {
  return `${base.replace(/\/+$/, '')}/login?next=%2Fgestoria`;
}

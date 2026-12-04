/**
 * EL ESQUEMA DE COLOR: CLARO, OSCURO O EL QUE DIGA EL SISTEMA
 *
 * Tres estados de verdad, no dos. «Automático» no es lo mismo que «claro»
 * aunque ahora mismo se vean igual: quien lo deja en automático quiere que
 * su portátil cambie solo al anochecer, y quien elige claro quiere claro
 * aunque su portátil se ponga oscuro.
 *
 * En el papel (el atributo `data-theme` del <html>) sólo se escribe el
 * valor YA RESUELTO —'dark' o 'light'—, nunca 'auto'. Así la hoja de
 * estilos define la paleta oscura UNA vez, en un solo selector, en vez de
 * repetirla en una consulta de medios y arriesgarse a que las dos copias
 * acaben diciendo cosas distintas.
 *
 * EL TEMA DE MARCA
 * Algunas cuentas tienen además un cuarto estado, 'marca': un esquema
 * intermedio entre el claro y el oscuro con el logotipo de la empresa de
 * fondo (ver `marca.ts` y `estilos/marca.css`). Es un oscuro suavizado, así
 * que en `data-theme` se escribe 'dark' —todo lo que ya sabe pintar el
 * oscuro sale bien— y se añade `data-marca` en el <html> para que la hoja
 * de estilos lo retoque. Sólo existe donde la cuenta lo tiene: en cualquier
 * otra, un 'marca' guardado en el navegador se ignora.
 */

export type Tema = 'claro' | 'oscuro' | 'auto' | 'marca';

export const CLAVE_TEMA = 'klima-tema';

/**
 * «Esta cuenta tiene tema de marca», recordado en el navegador.
 *
 * Los ajustes de la empresa llegan por red, después del primer pintado, y
 * el guion anti-fogonazo no puede esperarlos: se apoya en lo que se supo la
 * última vez. Cuando llegan los ajustes se confirma o se corrige (ver
 * `declararMarca` en `marca.ts`).
 */
export const CLAVE_MARCA = 'klima-marca';

/** ¿Tenía tema de marca la última cuenta que entró en este navegador? */
export function marcaRecordada(): boolean {
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(CLAVE_MARCA) === '1'; } catch { return false; }
}

/** Lo que el sistema operativo tiene puesto ahora mismo. */
export function temaDelSistema(): 'claro' | 'oscuro' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'claro';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}

/**
 * Lo que la persona eligió, o 'auto' si no ha elegido nada.
 *
 * Un 'marca' guardado sólo cuenta donde la cuenta tiene tema de marca: en
 * un navegador compartido, quien entra después con otra cuenta no hereda
 * el esquema de la anterior.
 */
export function temaGuardado(): Tema {
  if (typeof window === 'undefined') return 'auto';
  const guardado = window.localStorage.getItem(CLAVE_TEMA);
  if (guardado === 'marca') return marcaRecordada() ? 'marca' : 'auto';
  return guardado === 'claro' || guardado === 'oscuro' ? guardado : 'auto';
}

/** El que toca pintar: el elegido, o el del sistema si está en automático. */
export function temaEfectivo(tema: Tema = temaGuardado()): 'claro' | 'oscuro' {
  if (tema === 'marca') return 'oscuro';
  return tema === 'auto' ? temaDelSistema() : tema;
}

/**
 * Lo que se está viendo, con el tema de marca como uno más: lo que necesita
 * el selector de tres posiciones (claro · marca · oscuro).
 */
export function temaVisible(tema: Tema = temaGuardado()): 'claro' | 'marca' | 'oscuro' {
  return tema === 'marca' ? 'marca' : temaEfectivo(tema);
}

/** El color de la cabecera en el tema de marca (el de `--bg-header` en marca.css, sin transparencia). */
const COLOR_CABECERA_MARCA = '#302830';

/**
 * Estampa el esquema en el documento.
 *
 * También ajusta `theme-color`, que es el color con el que el móvil pinta
 * la barra del sistema: sin esto, en oscuro queda una franja rosa claro
 * encima de una aplicación negra.
 */
export function aplicarTema(tema: Tema): void {
  // El de marca sólo se pinta donde la cuenta lo tiene.
  const pedido: Tema = tema === 'marca' && !marcaRecordada() ? 'auto' : tema;
  const efectivo = temaEfectivo(pedido);
  const raiz = document.documentElement;
  raiz.dataset.theme = efectivo === 'oscuro' ? 'dark' : 'light';
  if (pedido === 'marca') raiz.dataset.marca = 'activa';
  else delete raiz.dataset.marca;

  const meta = document.querySelector('meta[name="theme-color"]');
  // El de la cabecera, para que la barra del sistema y la de la app se
  // lean como una sola franja.
  if (meta) {
    meta.setAttribute('content', pedido === 'marca' ? COLOR_CABECERA_MARCA : efectivo === 'oscuro' ? '#17181b' : '#ffffff');
  }
}

/** Guarda la elección y la aplica. */
export function guardarTema(tema: Tema): void {
  if (tema === 'auto') window.localStorage.removeItem(CLAVE_TEMA);
  else window.localStorage.setItem(CLAVE_TEMA, tema);
  aplicarTema(tema);
  for (const avisar of oyentes) avisar();
}

/**
 * El guion que corre ANTES de que se pinte nada.
 *
 * Sin esto la página nace clara y se pone oscura cuando React arranca: un
 * fogonazo blanco en toda la pantalla, que de noche es exactamente lo que
 * quien puso el modo oscuro quería evitar.
 *
 * Va como texto porque se inyecta en el <head> con dangerouslySetInnerHTML
 * y tiene que ejecutarse de forma síncrona, antes del primer pintado.
 *
 * En la home, /precios e /instalar marca además `data-estudio="on"`: la
 * CSS deja ya en su sitio
 * de salida lo que el movimiento va a hacer entrar (ver EstudioMotion),
 * así no se ve un titular entero que desaparece y vuelve a entrar. Si el
 * JavaScript no llega en cuatro segundos, la marca se apaga y la página
 * se queda quieta y entera.
 */
export const GUION_ANTI_FOGONAZO = `(function(){try{
var g=localStorage.getItem('${CLAVE_TEMA}');
var m=g==='marca'&&localStorage.getItem('${CLAVE_MARCA}')==='1';
if(g==='marca'&&!m)g=null;
var o=m||g==='oscuro'||(g!=='claro'&&matchMedia('(prefers-color-scheme: dark)').matches);
var r=document.documentElement;
r.dataset.theme=o?'dark':'light';
if(m)r.dataset.marca='activa';
}catch(e){document.documentElement.dataset.theme='light';}
try{var h=document.documentElement,p=location.pathname;
if(p.length>1&&p.charAt(p.length-1)==='/')p=p.slice(0,-1);
if((p==='/'||p==='/precios'||p==='/instalar')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){h.dataset.estudio='on';setTimeout(function(){if(h.dataset.estudio==='on')h.dataset.estudio='off';},4000);}
}catch(e){}})();`;

/**
 * Suscripción al tema para `useSyncExternalStore`.
 *
 * El tema vive fuera de React —en localStorage y en la preferencia del
 * sistema— y lo cambian tres cosas distintas: este botón, el mismo botón en
 * otra pestaña, y el propio sistema operativo al anochecer. Eso es
 * exactamente un almacén externo, y leerlo con un efecto que llama a
 * `setState` provoca un renderizado en cascada además de un parpadeo.
 */
const oyentes = new Set<() => void>();

export function suscribirseAlTema(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  const medio = window.matchMedia?.('(prefers-color-scheme: dark)');
  const alSistema = () => { if (temaGuardado() === 'auto') { aplicarTema('auto'); alCambiar(); } };
  const alOtraPestana = (e: StorageEvent) => { if (e.key === CLAVE_TEMA || e.key === CLAVE_MARCA) { aplicarTema(temaGuardado()); alCambiar(); } };
  medio?.addEventListener('change', alSistema);
  window.addEventListener('storage', alOtraPestana);
  return () => {
    oyentes.delete(alCambiar);
    medio?.removeEventListener('change', alSistema);
    window.removeEventListener('storage', alOtraPestana);
  };
}

/** El valor que lee `useSyncExternalStore` en el navegador. */
export function leerTemaEfectivo(): 'claro' | 'oscuro' {
  return temaEfectivo();
}

/** Lo mismo, pero con el tema de marca como uno más (para el selector de tres posiciones). */
export function leerTemaVisible(): 'claro' | 'marca' | 'oscuro' {
  return temaVisible();
}

/** Avisa a quien esté mirando el tema de que ha cambiado algo que no pasa por `guardarTema`. */
export function avisarCambioDeTema(): void {
  for (const avisar of oyentes) avisar();
}

/**
 * Y el que lee en el servidor, donde no hay ni localStorage ni sistema.
 *
 * Tiene que ser 'claro' fijo: si aquí se adivinara, el HTML del servidor
 * diría una cosa y el del navegador otra, y React se quejaría de que no
 * cuadran. El guion anti-fogonazo ya ha puesto el esquema de verdad en el
 * <html> antes de esto, así que lo único que se ve mal un instante es el
 * icono del botón, no la página.
 */
export function leerTemaEnServidor(): 'claro' | 'oscuro' {
  return 'claro';
}

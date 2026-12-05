import { describe, expect, it } from 'vitest';
import { conOrigen, esOrigenValido, origenDeBoton, origenDeVisita, slugOrigen } from './origen';

const SITIO = 'https://klimafacturas.com/';

describe('slugOrigen', () => {
  it('deja sólo [a-z0-9-], sin tildes ni guiones sobrantes', () => {
    expect(slugOrigen('  Reel IVA · Diciembre ')).toBe('reel-iva-diciembre');
    expect(slugOrigen('Campaña_Navidad--2026!!')).toBe('campana-navidad-2026');
    expect(slugOrigen('***')).toBe('');
  });

  it('corta sin dejar un guion colgando', () => {
    const s = slugOrigen('a'.repeat(10) + ' ' + 'b'.repeat(80));
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith('-')).toBe(false);
    expect(slugOrigen('abcde fghij', 6)).toBe('abcde');
  });
});

describe('origenDeVisita', () => {
  it('respeta el ?origen= que ya trae el enlace', () => {
    expect(origenDeVisita(`${SITIO}?origen=tarjeta`, 'https://www.google.com/')).toBe('tarjeta');
  });

  it('ignora un ?origen= con caracteres raros y sigue mirando', () => {
    expect(origenDeVisita(`${SITIO}?origen=<script>`, 'https://www.google.es/')).toBe('google');
  });

  it('arma la etiqueta con utm_source, utm_medium y utm_campaign', () => {
    expect(origenDeVisita(`${SITIO}?utm_source=Instagram&utm_medium=bio&utm_campaign=Reel IVA`, null))
      .toBe('instagram-bio-reel-iva');
    expect(origenDeVisita(`${SITIO}?utm_source=newsletter`, null)).toBe('newsletter');
  });

  it('nunca pasa de 60 aunque las utm sean larguísimas', () => {
    const o = origenDeVisita(`${SITIO}?utm_source=${'x'.repeat(90)}&utm_medium=${'y'.repeat(90)}&utm_campaign=${'z'.repeat(90)}`, null);
    expect(esOrigenValido(o)).toBe(true);
  });

  it('reconoce los clics de anuncios sin utm', () => {
    expect(origenDeVisita(`${SITIO}?gclid=abc`, null)).toBe('google-ads');
    expect(origenDeVisita(`${SITIO}?fbclid=abc`, null)).toBe('meta');
  });

  it('saca la fuente de la página de procedencia', () => {
    expect(origenDeVisita(SITIO, 'https://www.google.es/')).toBe('google');
    expect(origenDeVisita(SITIO, 'https://l.instagram.com/?u=x')).toBe('instagram');
    expect(origenDeVisita(SITIO, 'https://lm.facebook.com/')).toBe('facebook');
    expect(origenDeVisita(SITIO, 'https://t.co/abc')).toBe('x');
    expect(origenDeVisita(SITIO, 'https://chatgpt.com/')).toBe('chatgpt');
    expect(origenDeVisita(SITIO, 'https://gemini.google.com/app')).toBe('gemini');
    expect(origenDeVisita(SITIO, 'https://mail.google.com/mail/u/0/')).toBe('correo');
    expect(origenDeVisita(SITIO, 'https://www.foro-autonomos.es/hilo/1')).toBe('web-foro-autonomos-es');
  });

  it('no cuenta como procedencia el propio sitio, ni la entrada directa', () => {
    expect(origenDeVisita(SITIO, 'https://www.klimafacturas.com/precios')).toBeNull();
    expect(origenDeVisita(SITIO, '')).toBeNull();
    expect(origenDeVisita(SITIO, null)).toBeNull();
    expect(origenDeVisita(SITIO, 'android-app://com.google.android.gm/')).toBeNull();
  });

  it('no revienta con una dirección rota', () => {
    expect(origenDeVisita('no es una url', 'tampoco')).toBeNull();
  });
});

describe('origenDeBoton', () => {
  it('junta el sitio del botón y la fuente con dos guiones', () => {
    expect(origenDeBoton('heroe', 'instagram')).toBe('heroe--instagram');
    expect(origenDeBoton('heroe', null)).toBe('heroe');
  });

  it('siempre cabe en lo que acepta /info', () => {
    const o = origenDeBoton('comprobador-no-cumple', 'instagram-bio-' + 'campana'.repeat(10));
    expect(o.length).toBeLessThanOrEqual(60);
    expect(esOrigenValido(o)).toBe(true);
  });
});

describe('conOrigen', () => {
  it('añade el origen sin perder lo que ya llevaba el enlace', () => {
    expect(conOrigen('/login?modo=registro', 'heroe')).toBe('/login?modo=registro&origen=heroe');
    expect(conOrigen('/info', 'pie')).toBe('/info?origen=pie');
    expect(conOrigen('/precios#faq', 'x')).toBe('/precios?origen=x#faq');
  });

  it('no pisa un origen que ya está, ni pone uno inválido', () => {
    expect(conOrigen('/info?origen=tarjeta', 'heroe')).toBe('/info?origen=tarjeta');
    expect(conOrigen('/info', null)).toBe('/info');
    expect(conOrigen('/info', 'Con Espacios')).toBe('/info');
  });
});

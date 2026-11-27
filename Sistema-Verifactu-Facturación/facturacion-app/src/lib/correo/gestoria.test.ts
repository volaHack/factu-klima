import { describe, it, expect } from 'vitest';
import { correoInvitacionGestoria } from './gestoria';

describe('el correo que avisa a la gestoría', () => {
  const c = correoInvitacionGestoria({
    empresa: 'Rogar',
    nif: 'B12345678',
    correo: 'gestoria@ejemplo.es',
    enlace: 'https://klimafacturas.com/login?next=%2Fgestoria',
  });

  it('dice quién invita, con qué correo, y lleva al panel', () => {
    expect(c.asunto).toBe('Rogar te ha invitado como su gestoría en KlimaFacturas');
    expect(c.texto).toContain('Rogar (NIF B12345678)');
    expect(c.texto).toContain('gestoria@ejemplo.es');
    expect(c.html).toContain('https://klimafacturas.com/login?next=%2Fgestoria');
    expect(c.texto).toMatch(/solo lectura/i);
  });

  it('un nombre con HTML o asteriscos no se cuela en el correo', () => {
    const malo = correoInvitacionGestoria({ empresa: '<script>x</script> **gratis**', correo: 'a@b.es', enlace: 'https://klimafacturas.com/login' });
    expect(malo.html).not.toContain('<script>');
    expect(malo.html).toContain('&lt;script&gt;');
    expect(malo.html).not.toContain('<strong>gratis</strong>');
  });

  it('sin nombre, «Una empresa»', () => {
    expect(correoInvitacionGestoria({ empresa: '  ', correo: 'a@b.es', enlace: 'https://x.es' }).asunto)
      .toBe('Una empresa te ha invitado como su gestoría en KlimaFacturas');
  });
});

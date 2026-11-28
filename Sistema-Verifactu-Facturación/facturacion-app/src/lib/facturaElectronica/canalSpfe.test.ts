import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canalPara, canalSpfe, comunicadoSpfe, estadoTrasEnvio, validarEnAeat, type ContextoSpfe } from './canal';
import { generarUbl } from './ubl';
import { CASOS } from './casos.fixture';
import { partesMultipart } from './spfe';

const ejemplo = (f: string) => readFileSync(join(__dirname, '__fixtures__', 'spfe', f), 'utf8');
const huella = (t: string) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

/** Lo que contesta la AEAT a una remisión: el sobre y el DocumentStatus adjunto. */
const multipartRespuesta = (documentStatus: string) => ({
  estado: 200,
  tipo: 'multipart/related; type="application/soap+xml"; boundary=resp',
  cuerpo: '--resp\r\nContent-Type: application/soap+xml\r\n\r\n<soapenv:Envelope xmlns:soapenv="http://www.w3.org/2003/05/soap-envelope"><soapenv:Header/><soapenv:Body/></soapenv:Envelope>\r\n'
    + `--resp\r\nContent-Type: application/xml\r\nContent-ID: <RespuestaAltaFacturas.xml>\r\n\r\n${documentStatus}\r\n--resp--\r\n`,
});

function contexto(respuesta: { estado: number; cuerpo: string; tipo: string } | Error) {
  const llamadas: { url: string; contentType: string; cuerpo: string }[] = [];
  const ctx: ContextoSpfe = {
    entorno: 'pruebas', tipoCertificado: 'personal', remitente: 'B12345674',
    nuevoId: () => 'id-fijo', ahora: () => new Date('2026-11-27T10:00:00Z'),
    enviar: async (url, m) => {
      llamadas.push({ url, contentType: m.contentType, cuerpo: m.cuerpo });
      if (respuesta instanceof Error) throw respuesta;
      return respuesta;
    },
  };
  return { ctx, llamadas };
}

const d = { ...CASOS.sencilla, factura: { ...CASOS.sencilla.factura, number: 'CLASEA00000182', issueDate: '2026-11-20' } };
const xml = generarUbl(d);
const factura = { id: 'fe1', contenido: xml, huella: huella(xml), numero: 'CLASEA00000182', nifEmisor: 'B12345674', total: d.factura.total };

describe('el canal de la AEAT (SPFE)', () => {
  it('remite la factura al servicio de pruebas y guarda el localizador', async () => {
    const { ctx, llamadas } = contexto(multipartRespuesta(ejemplo('respuesta-alta.xml')));
    const r = await canalSpfe(ctx).enviarFactura(factura);
    expect(r.ok).toBe(true);
    expect(r.codigo).toMatch(/^LOCGENV1:O:/);
    expect(estadoTrasEnvio(r)).toBe('enviada');
    expect(llamadas[0].url).toBe('https://prewww1.aeat.es/wlpl/SPFE-FACT/ws/SendInvoiceSOAP');
    const partes = partesMultipart(llamadas[0].cuerpo, llamadas[0].contentType);
    expect(partes[0].contenido).toContain('<eb:Action>SUBMITINVOICE</eb:Action>');
    expect(partes[0].contenido).toContain('<eb:PartInfo href="cid:factura-CLASEA00000182.xml">');
    expect(partes[1].cabeceras['content-id']).toBe('<factura-CLASEA00000182.xml>');
    expect(partes[1].contenido).toBe(xml);
  });

  it('si la AEAT la rechaza, queda con error y la explicación de cada fallo', async () => {
    const { ctx } = contexto({ estado: 400, tipo: 'application/soap+xml', cuerpo: ejemplo('respuesta-validacion.xml') });
    const r = await canalSpfe(ctx).enviarFactura(factura);
    expect(r.ok).toBe(false);
    expect(r.pendiente).toBeFalsy();
    expect(r.mensaje).toMatch(/SPFE-CORE-18: .*IBAN válido/);
    expect(r.mensaje).toMatch(/SPFE-REPR-01/);
    expect(estadoTrasEnvio(r)).toBe('error');
  });

  it('un fallo del servidor o de la red se reintenta; uno del mensaje no', async () => {
    const servidor = '<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"><env:Body><env:Fault><env:Code><env:Value>env:Receiver</env:Value></env:Code><env:Reason><env:Text>Servicio no disponible</env:Text></env:Reason></env:Fault></env:Body></env:Envelope>';
    expect((await canalSpfe(contexto({ estado: 500, tipo: 'application/soap+xml', cuerpo: servidor }).ctx).enviarFactura(factura)).pendiente).toBe(true);
    expect((await canalSpfe(contexto(new Error('La AEAT ha cortado la conexión.')).ctx).enviarFactura(factura)).pendiente).toBe(true);
    const mensaje = servidor.replace('env:Receiver', 'env:Sender');
    const r = await canalSpfe(contexto({ estado: 400, tipo: 'application/soap+xml', cuerpo: mensaje }).ctx).enviarFactura(factura);
    expect(r).toMatchObject({ ok: false, pendiente: false });
  });

  it('no manda un fichero alterado ni uno con el formato anterior', async () => {
    const { ctx, llamadas } = contexto(multipartRespuesta(ejemplo('respuesta-alta.xml')));
    expect((await canalSpfe(ctx).enviarFactura({ ...factura, huella: 'x'.repeat(64) })).mensaje).toMatch(/huella/);
    const viejo = xml.replace(/<cbc:CustomizationID>[^<]*</, '<cbc:CustomizationID>urn:cen.eu:en16931:2017<');
    expect((await canalSpfe(ctx).enviarFactura({ ...factura, contenido: viejo, huella: huella(viejo) })).mensaje).toMatch(/formato anterior/);
    expect(llamadas).toHaveLength(0);
  });

  it('sin certificado o sin direcciones de producción, queda pendiente con el motivo', async () => {
    const sin = await canalPara('spfe', { motivo: 'No hay ningún certificado cargado.' }).enviarFactura(factura);
    expect(sin).toMatchObject({ ok: false, pendiente: true, mensaje: 'No hay ningún certificado cargado.' });
    const { ctx, llamadas } = contexto(multipartRespuesta(ejemplo('respuesta-alta.xml')));
    const prod = await canalSpfe({ ...ctx, entorno: 'produccion' }).enviarFactura(factura);
    expect(prod.pendiente).toBe(true);
    expect(prod.mensaje).toMatch(/producción/);
    expect(llamadas).toHaveLength(0);
  });

  it('comunica el pago al servicio del destinatario y el cobro al del emisor', async () => {
    const respuestaPago = ejemplo('respuesta-alta.xml').replace('Factura Ok', 'Factura PAYMENT Ok');
    const a = contexto(multipartRespuesta(respuestaPago));
    const pago = await canalSpfe(a.ctx).comunicar({
      id: 'c1', tipo: 'pago', fechaHecho: '2026-11-25',
      factura: { numero: 'CLASEA00000182', nifEmisor: 'B12345674', fecha: '2026-10-05', nombreEmisor: 'Ferretería Martín SL', vencimiento: '2026-12-04' },
    });
    expect(pago.ok).toBe(true);
    expect(a.llamadas[0].url).toBe('https://prewww1.aeat.es/wlpl/SPFE-FACT/ws/CustomerInvoiceEventsSOAP');
    const [sobre, ar] = partesMultipart(a.llamadas[0].cuerpo, a.llamadas[0].contentType);
    expect(sobre.contenido).toContain('<eb:Action>ACCOUNTINGCUSTOMERPARTYACTION</eb:Action>');
    expect(ar.contenido).toContain('<cbc:ResponseCode>PAYMENT</cbc:ResponseCode><cbc:EffectiveDate>2026-11-25</cbc:EffectiveDate>');
    expect(ar.contenido).toContain('<cbc:ReferenceDate>2026-12-04</cbc:ReferenceDate>');

    const b = contexto(multipartRespuesta(ejemplo('respuesta-alta.xml')));
    await canalSpfe(b.ctx).comunicar({ id: 'c2', tipo: 'cobro', fechaHecho: '2026-11-25', factura: { numero: 'CLASEA00000182', nifEmisor: 'B12345674', fecha: '2026-10-05' } });
    expect(b.llamadas[0].url).toMatch(/SupplierInvoiceEventsSOAP$/);
  });

  it('la aceptación y el pago parcial no se mandan: la SPFE no los recoge', async () => {
    const { ctx, llamadas } = contexto(multipartRespuesta(ejemplo('respuesta-alta.xml')));
    const ref = { numero: 'X', nifEmisor: 'B12345674', fecha: '2026-11-20' };
    expect((await canalSpfe(ctx).comunicar({ id: 'c3', tipo: 'aceptacion', fechaHecho: '2026-11-25', factura: ref })).ok).toBe(true);
    expect((await canalSpfe(ctx).comunicar({ id: 'c4', tipo: 'pago_parcial', fechaHecho: '2026-11-25', factura: ref })).ok).toBe(true);
    expect(llamadas).toHaveLength(0);
    expect(comunicadoSpfe({ id: 'c', tipo: 'impago', fechaHecho: '', factura: ref })).toEqual({ codigo: 'DEFAULT' });
    expect(comunicadoSpfe({ id: 'c', tipo: 'anulacion', fechaHecho: '', factura: ref })).toEqual({ codigo: 'CANCELINVOICE' });
  });

  it('la validación previa va al servicio de validación de pruebas, sin ebMS', async () => {
    const { ctx, llamadas } = contexto({ estado: 400, tipo: 'application/soap+xml', cuerpo: ejemplo('respuesta-validacion.xml') });
    const r = await validarEnAeat(ctx, xml);
    expect(llamadas[0].url).toBe('https://prewww1.aeat.es/wlpl/SPFE-FACT/ws/ValidationInvoiceSOAP');
    expect(llamadas[0].contentType).toMatch(/^application\/soap\+xml/);
    expect(r.ok).toBe(false);
    expect(r.mensaje).toMatch(/SPFE-IDEN-02/);
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import {
  NIF_AEAT, SERVICIOS, accionDeCodigo, filtrosRecibidas, leerDocumentStatus, leerRespuesta, mensajeMultipart,
  mensajeValidacion, partesMultipart, peticionDescargaPorLocalizador, respuestaDeAplicacion, sobreEbms, soapActionDe, urlServicio,
} from './spfe';

/** Los ejemplos oficiales de la AEAT (Portal de desarrolladores, SPFE). */
const ejemplo = (f: string) => readFileSync(join(__dirname, '__fixtures__', 'spfe', f), 'utf8');
const lector = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true, parseTagValue: false });

describe('el sobre ebMS', () => {
  const sobre = sobreEbms({
    accion: 'SUBMITINVOICE', remitente: 'B12345674', mensajeId: 'uuid-invoices-123', conversacionId: 'c73b7fdc',
    fecha: new Date('2026-11-27T10:00:00Z'), adjuntos: [{ cid: 'altaFacturas.xml' }],
  });

  it('tiene la misma cabecera que el ejemplo oficial de remisión', () => {
    const nuestro = lector.parse(sobre).Envelope.Header.Messaging.UserMessage;
    const oficial = lector.parse(ejemplo('peticion-alta.xml')).Envelope.Header.Messaging.UserMessage;
    expect(nuestro.CollaborationInfo.Service).toBe(oficial.CollaborationInfo.Service);
    expect(nuestro.CollaborationInfo.Action).toBe(oficial.CollaborationInfo.Action);
    expect(nuestro.PartyInfo.To.PartyId['#text']).toBe(NIF_AEAT);
    expect(nuestro.PartyInfo.To.PartyId['@type']).toBe(oficial.PartyInfo.To.PartyId['@type']);
    expect(nuestro.PartyInfo.From.PartyId['#text']).toBe('B12345674');
    expect(nuestro.PartyInfo.From.Role).toBe(oficial.PartyInfo.From.Role);
    expect(nuestro.PayloadInfo.PartInfo['@href']).toBe(oficial.PayloadInfo.PartInfo['@href']);
    expect(lector.parse(sobre).Envelope.Body).toBe('');
  });

  it('las consultas llevan sus filtros en MessageProperties', () => {
    const consulta = sobreEbms({
      accion: 'QUERYBYFILTER', remitente: 'B12345674', mensajeId: 'm', conversacionId: 'c', fecha: new Date('2026-11-27T10:00:00Z'), adjuntos: [],
      propiedades: filtrosRecibidas({ nif: 'B12345674', nombre: 'Ferretería Martín SL', desde: new Date('2026-11-26T10:00:00Z'), hasta: new Date('2026-11-27T10:00:00Z') }),
    });
    expect(consulta).toContain('<eb:Service>urn:cen.eu:en16931:queryinvoices</eb:Service>');
    expect(consulta).toContain('<eb:Property name="Role">AccountingCustomerParty</eb:Property>');
    expect(consulta).toContain('<eb:Property name="RegistrationStartDate">2026-11-26T10:00:00Z</eb:Property>');
    expect(consulta).not.toContain('PayloadInfo');
  });

  it('el multipart lleva el sobre primero y cada adjunto con su Content-ID', () => {
    const factura = ejemplo('factura-ejemplo-aeat.xml');
    const m = mensajeMultipart(sobre, [{ cid: 'altaFacturas.xml', contenido: factura }], soapActionDe(SERVICIOS.SUBMITINVOICE), 'frontera-1');
    expect(m.contentType).toContain('multipart/related; type="application/soap+xml"; boundary="frontera-1"');
    expect(m.contentType).toContain('action="https://www.agenciatributaria.gob.es/spfe/ns/services/SendInvoice/v1/SendInvoice"');
    const partes = partesMultipart(m.cuerpo, m.contentType);
    expect(partes).toHaveLength(2);
    expect(partes[0].cabeceras['content-type']).toMatch(/^application\/soap\+xml/);
    expect(partes[0].contenido).toBe(sobre);
    expect(partes[1].cabeceras['content-id']).toBe('<altaFacturas.xml>');
    expect(partes[1].contenido).toBe(factura);
  });

  it('la validación previa va sin ebMS: la factura en el body', () => {
    const m = mensajeValidacion(ejemplo('factura-ejemplo-aeat.xml'));
    expect(m.contentType).toBe('application/soap+xml; charset=UTF-8; action="https://www.agenciatributaria.gob.es/spfe/ns/services/ValidationInvoice/v1/ValidationInvoice"');
    const body = lector.parse(m.cuerpo).Envelope.Body;
    expect(body.Invoice.ID).toBe('CLASEA00000182');
    expect(m.cuerpo.match(/<\?xml/g)).toHaveLength(1);
  });

  it('las direcciones del WSDL de pruebas; las de producción aún no se conocen', () => {
    expect(urlServicio('pruebas', 'personal', SERVICIOS.SUBMITINVOICE)).toBe('https://prewww1.aeat.es/wlpl/SPFE-FACT/ws/SendInvoiceSOAP');
    expect(urlServicio('pruebas', 'sello', SERVICIOS.ACCOUNTINGCUSTOMERPARTYACTION)).toBe('https://prewww10.aeat.es/wlpl/SPFE-FACT/ws/CustomerInvoiceEventsSOAP');
    expect(urlServicio('produccion', 'personal', SERVICIOS.SUBMITINVOICE)).toBeNull();
  });
});

describe('las comunicaciones de estado', () => {
  const factura = { numero: 'A01', fecha: '2026-10-05', nifEmisor: 'B12345674', nombreEmisor: 'aaaa' };

  it('un pago dice lo mismo que el ejemplo oficial', () => {
    const nuestro = lector.parse(respuestaDeAplicacion('PAYMENTS-1', new Date('2026-10-16T00:00:00Z'), [
      { codigo: 'PAYMENT', factura, fechaEfecto: '2026-10-16', vencimiento: '2026-10-20' },
    ])).ApplicationResponse.DocumentResponse;
    const oficial = lector.parse(ejemplo('pagar.xml')).ApplicationResponse.DocumentResponse;
    expect(nuestro.Response.ResponseCode).toBe(oficial.Response.ResponseCode);
    expect(nuestro.Response.EffectiveDate).toBe(oficial.Response.EffectiveDate);
    expect(nuestro.Response.Status).toEqual(oficial.Response.Status);
    expect(nuestro.DocumentReference.ID).toBe(oficial.DocumentReference.ID);
    expect(nuestro.DocumentReference.IssueDate).toBe(oficial.DocumentReference.IssueDate);
    expect(nuestro.DocumentReference.DocumentType).toBe('Invoice');
    expect(nuestro.DocumentReference.IssuerParty.PartyTaxScheme.CompanyID).toBe('B12345674');
    expect(nuestro.DocumentReference.IssuerParty.PartyLegalEntity.RegistrationName).toBe('aaaa');
  });

  it('un rechazo lleva su motivo (lista L1) y un cobro su vencimiento', () => {
    const xml = respuestaDeAplicacion('R-1', new Date('2026-11-27T00:00:00Z'), [
      { codigo: 'REJECTION', factura, fechaEfecto: '2026-11-27', motivoRechazo: '02', descripcion: 'No es de la actividad' },
    ]);
    expect(xml).toContain('<cbc:ResponseCode>REJECTION</cbc:ResponseCode><cbc:Description>No es de la actividad</cbc:Description><cbc:EffectiveDate>2026-11-27</cbc:EffectiveDate><cac:Status><cbc:ConditionCode>02</cbc:ConditionCode></cac:Status>');
    const cobro = respuestaDeAplicacion('S-1', new Date('2026-11-27T00:00:00Z'), [{ codigo: 'SETTLEMENT', factura, fechaEfecto: '2026-11-20', vencimiento: '2026-12-05' }]);
    expect(cobro).toContain('<cbc:ReferenceDate>2026-12-05</cbc:ReferenceDate><cac:Condition><cbc:AttributeID>DueDate</cbc:AttributeID></cac:Condition>');
  });

  it('cada código va a su servicio: destinatario, emisor o anulación', () => {
    expect(accionDeCodigo('PAYMENT')).toBe('ACCOUNTINGCUSTOMERPARTYACTION');
    expect(accionDeCodigo('REJECTION')).toBe('ACCOUNTINGCUSTOMERPARTYACTION');
    expect(accionDeCodigo('SETTLEMENT')).toBe('ACCOUNTINGSUPPLIERPARTYACTION');
    expect(accionDeCodigo('DEFAULT')).toBe('ACCOUNTINGSUPPLIERPARTYACTION');
    expect(accionDeCodigo('CANCELINVOICE')).toBe('CANCELINVOICE');
  });

  it('la descarga por localizador', () => {
    const xml = peticionDescargaPorLocalizador('D-1', new Date('2026-11-27T00:00:00Z'), ['LOCGENV1:C:abc', 'LOCGENV1:C:def']);
    expect(xml).toContain('<cbc:ResponseCode>DOWNLOADBYLOC</cbc:ResponseCode>');
    expect(xml.match(/<cac:DocumentReference><cbc:ID>LOCGENV1:C:/g)).toHaveLength(2);
  });
});

describe('las respuestas de la AEAT', () => {
  it('alta correcta: el código y el localizador de cada factura', () => {
    const r = leerDocumentStatus(ejemplo('respuesta-alta.xml'));
    expect(r.codigo).toBe('200');
    expect(r.documentos).toHaveLength(1);
    expect(r.documentos[0]).toMatchObject({ numero: 'CLASEA00000182', fecha: '2026-10-05', codigo: '200', nifEmisor: 'xxxx' });
    expect(r.documentos[0].localizador).toMatch(/^LOCGENV1:O:/);
  });

  it('validación con errores: cada error con su código y su explicación', () => {
    const r = leerRespuesta(ejemplo('respuesta-validacion.xml'), 'application/soap+xml; charset=utf-8');
    expect(r.fallo).toBeUndefined();
    expect(r.estado?.codigo).toBe('400');
    expect(r.estado?.documentos.map(d => d.codigo)).toEqual(['SPFE-CORE-18', 'SPFE-IDEN-02', 'SPFE-IDEN-05', 'SPFE-REPR-01']);
    expect(r.estado?.documentos[0].descripcion).toMatch(/IBAN válido/);
  });

  it('consulta por filtro: las facturas con su estado, su localizador y la paginación', () => {
    const r = leerDocumentStatus(ejemplo('respuesta-consulta.xml'));
    expect(r.codigo).toBe('200');
    expect(r.secuencia).toBeTruthy();
    expect(r.documentos.length).toBeGreaterThan(1);
    expect(r.documentos.every(d => d.estado === 'ACCEPTED' && d.localizador.startsWith('LOCGENV1:'))).toBe(true);
  });

  it('un multipart de respuesta con el DocumentStatus adjunto', () => {
    const cuerpo = '--f\r\nContent-Type: application/soap+xml\r\n\r\n<soapenv:Envelope xmlns:soapenv="http://www.w3.org/2003/05/soap-envelope"><soapenv:Header/><soapenv:Body/></soapenv:Envelope>\r\n'
      + `--f\r\nContent-Type: application/xml\r\nContent-ID: <RespuestaAltaFacturas.xml>\r\n\r\n${ejemplo('respuesta-alta.xml')}\r\n--f--\r\n`;
    const r = leerRespuesta(cuerpo, 'multipart/related; type="application/soap+xml"; boundary=f');
    expect(r.estado?.codigo).toBe('200');
  });

  it('un Fault de SOAP 1.2', () => {
    const fault = '<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"><env:Body><env:Fault><env:Code><env:Value>env:Sender</env:Value></env:Code><env:Reason><env:Text xml:lang="es">Mensaje mal formado</env:Text></env:Reason></env:Fault></env:Body></env:Envelope>';
    expect(leerRespuesta(fault, 'application/soap+xml').fallo).toEqual({ codigo: 'env:Sender', texto: 'Mensaje mal formado' });
  });

  it('no procesa respuestas con DOCTYPE', () => {
    expect(() => leerDocumentStatus('<!DOCTYPE x [<!ENTITY a "b">]><DocumentStatus/>')).toThrow(/declaración de tipo/);
  });
});

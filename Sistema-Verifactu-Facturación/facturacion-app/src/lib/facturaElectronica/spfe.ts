/**
 * LOS MENSAJES DE LA SOLUCIÓN PÚBLICA DE FACTURACIÓN ELECTRÓNICA (SPFE)
 *
 * Cómo se habla con la AEAT, según su documentación técnica (Catálogo de
 * servicios v0.1.6, Formatos de entrada y salida v0.1.2, WSDL de PRE):
 *
 *   · SOAP 1.2 por HTTPS, autenticando con el certificado del obligado, de
 *     un apoderado o de un colaborador social (eso lo hace el canal, no esto).
 *   · Todos los servicios, salvo la validación, usan el mismo «sobre» ebMS 3.0
 *     (perfil AS4 mínimo, sin firma): la cabecera `eb:Messaging` en el header
 *     SOAP, el body vacío, y los documentos UBL como adjuntos MIME
 *     (multipart/related) referenciados con `cid:` desde `PayloadInfo`.
 *   · Se remiten facturas (`Invoice`); las anulaciones, los estados, las
 *     consultas y las descargas son un `ApplicationResponse`; la AEAT
 *     contesta con un `DocumentStatus` (y, al descargar, con las facturas).
 *   · La validación previa (sólo en PRE) es SOAP 1.2 plano: la factura va
 *     directamente en el body y vuelve un `DocumentStatus`.
 *
 * Aquí sólo se COMPONEN y se LEEN los mensajes. Es puro: no abre conexiones
 * ni toca certificados, así que se prueba con los ejemplos oficiales.
 */

import { XMLParser } from 'fast-xml-parser';

/** NIF de la AEAT, destinatario de todos los mensajes ebMS. */
export const NIF_AEAT = 'Q2826000H';
const TIPO_PARTY = 'urn:oasis:names:tc:ebcore:partyid-type:iso6523:9920';
const NS_SOAP12 = 'http://www.w3.org/2003/05/soap-envelope';
const NS_EBMS = 'http://docs.oasis-open.org/ebxml-msg/ebms/v3.0/ns/core/200704/';
const NS_AR = 'urn:oasis:names:specification:ubl:schema:xsd:ApplicationResponse-2';
const NS_CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';
const NS_CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2';
const ACCION_WSDL = 'https://www.agenciatributaria.gob.es/spfe/ns/services';

export type AccionSpfe =
  | 'SUBMITINVOICE' | 'CANCELINVOICE' | 'QUERYBYID' | 'QUERYBYFILTER'
  | 'DOWNLOADBYID' | 'DOWNLOADBYLOC' | 'ACCOUNTINGCUSTOMERPARTYACTION' | 'ACCOUNTINGSUPPLIERPARTYACTION';

interface Servicio { ruta: string; servicio: string; operacion: string }

/** Cada acción con su endpoint, su servicio ebMS y su operación del WSDL. */
export const SERVICIOS: Record<AccionSpfe, Servicio> = {
  SUBMITINVOICE: { ruta: 'SendInvoiceSOAP', servicio: 'urn:cen.eu:en16931:submitinvoice', operacion: 'SendInvoice' },
  CANCELINVOICE: { ruta: 'CancelInvoiceSOAP', servicio: 'urn:cen.eu:en16931:cancelinvoice', operacion: 'CancelInvoice' },
  QUERYBYID: { ruta: 'GetInvoicesSOAP', servicio: 'urn:cen.eu:en16931:queryinvoice', operacion: 'GetInvoices' },
  QUERYBYFILTER: { ruta: 'GetRegisteredInvoiceSOAP', servicio: 'urn:cen.eu:en16931:queryinvoices', operacion: 'GetRegisteredInvoice' },
  DOWNLOADBYID: { ruta: 'DownloadInvoicesByIDSOAP', servicio: 'urn:cen.eu:en16931:downloadinvoice', operacion: 'DownloadInvoicesByID' },
  DOWNLOADBYLOC: { ruta: 'DownloadInvoicesByLOCSOAP', servicio: 'urn:cen.eu:en16931:downloadinvoice', operacion: 'DownloadInvoicesByLOC' },
  ACCOUNTINGCUSTOMERPARTYACTION: { ruta: 'CustomerInvoiceEventsSOAP', servicio: 'urn:cen.eu:en16931:submitaction', operacion: 'CustomerInvoiceEvents' },
  ACCOUNTINGSUPPLIERPARTYACTION: { ruta: 'SupplierInvoiceEventsSOAP', servicio: 'urn:cen.eu:en16931:submitaction', operacion: 'SupplierInvoiceEvents' },
};

/** La validación previa, que no lleva ebMS (sólo en PRE). */
export const VALIDACION: Servicio = { ruta: 'ValidationInvoiceSOAP', servicio: '', operacion: 'ValidationInvoice' };

export const soapActionDe = (s: Servicio) => `${ACCION_WSDL}/${s.operacion}/v1/${s.operacion}`;

export type EntornoSpfe = 'pruebas' | 'produccion';
export type TipoCertificado = 'personal' | 'sello';

/**
 * Las direcciones, del WSDL oficial. Cada servicio tiene dos puertos
 * equivalentes: uno para certificados personales o de representante
 * (prewww1) y otro para certificados de sello (prewww10). Las de
 * producción todavía no están publicadas: mientras tanto, no se envía.
 */
const BASES: Record<EntornoSpfe, Record<TipoCertificado, string> | null> = {
  pruebas: { personal: 'https://prewww1.aeat.es/wlpl/SPFE-FACT/ws/', sello: 'https://prewww10.aeat.es/wlpl/SPFE-FACT/ws/' },
  produccion: null,
};

export function urlServicio(entorno: EntornoSpfe, certificado: TipoCertificado, s: Servicio): string | null {
  const base = BASES[entorno];
  return base ? `${base[certificado]}${s.ruta}` : null;
}

// ------------------------------------------------------------ utilidades

const esc = (t: unknown) => String(t ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const fechaIso = (d: Date) => d.toISOString().slice(0, 10);
/** Un XML sin su declaración, para meterlo dentro de otro. */
const sinDeclaracion = (xml: string) => xml.replace(/^﻿?\s*<\?xml[^>]*\?>\s*/, '');

// ------------------------------------------------------------ el sobre ebMS

export interface Adjunto {
  /** Lo que va en `cid:`; también es el Content-ID de la parte MIME. */
  cid: string;
  contenido: string;
}

export interface DatosSobre {
  accion: AccionSpfe;
  /** NIF del titular del certificado: el obligado o quien actúa en su nombre. */
  remitente: string;
  mensajeId: string;
  conversacionId: string;
  fecha: Date;
  adjuntos: { cid: string }[];
  /** Filtros de la consulta (QUERYBYFILTER) en `MessageProperties`. */
  propiedades?: [string, string][];
}

/** La cabecera ebMS 3.0, igual que en los ejemplos de la AEAT. */
export function sobreEbms(d: DatosSobre): string {
  const s = SERVICIOS[d.accion];
  return `<soap:Envelope xmlns:soap="${NS_SOAP12}" xmlns:eb="${NS_EBMS}">`
    + '<soap:Header><eb:Messaging><eb:UserMessage>'
    + '<eb:MessageInfo>'
    + `<eb:Timestamp>${d.fecha.toISOString()}</eb:Timestamp>`
    + `<eb:MessageId>${esc(d.mensajeId)}</eb:MessageId>`
    + '</eb:MessageInfo>'
    + '<eb:PartyInfo>'
    + `<eb:From><eb:PartyId type="${TIPO_PARTY}">${esc(d.remitente)}</eb:PartyId><eb:Role>ebms:initiator</eb:Role></eb:From>`
    + `<eb:To><eb:PartyId type="${TIPO_PARTY}">${NIF_AEAT}</eb:PartyId><eb:Role>ebms:responder</eb:Role></eb:To>`
    + '</eb:PartyInfo>'
    + '<eb:CollaborationInfo>'
    + `<eb:Service>${s.servicio}</eb:Service>`
    + `<eb:Action>${d.accion}</eb:Action>`
    + `<eb:ConversationId>${esc(d.conversacionId)}</eb:ConversationId>`
    + '</eb:CollaborationInfo>'
    + (d.propiedades?.length
      ? `<eb:MessageProperties>${d.propiedades.map(([n, v]) => `<eb:Property name="${esc(n)}">${esc(v)}</eb:Property>`).join('')}</eb:MessageProperties>`
      : '')
    + (d.adjuntos.length
      ? `<eb:PayloadInfo>${d.adjuntos.map(a => `<eb:PartInfo href="cid:${esc(a.cid)}"><eb:PartProperties><eb:Property name="MimeType">application/xml</eb:Property></eb:PartProperties></eb:PartInfo>`).join('')}</eb:PayloadInfo>`
      : '')
    + '</eb:UserMessage></eb:Messaging></soap:Header>'
    + '<soap:Body/>'
    + '</soap:Envelope>';
}

export interface MensajeHttp {
  cuerpo: string;
  contentType: string;
}

/**
 * El sobre y sus adjuntos en un multipart/related (SOAP con adjuntos). El
 * sobre es la primera parte (`start`); cada adjunto lleva como Content-ID
 * el mismo nombre que su `cid:`.
 */
export function mensajeMultipart(sobre: string, adjuntos: Adjunto[], soapAction: string, frontera: string): MensajeHttp {
  const raiz = 'soap-envelope@klimafacturas';
  const partes = [
    `--${frontera}\r\n`
    + `Content-Type: application/soap+xml; charset=UTF-8; action="${soapAction}"\r\n`
    + 'Content-Transfer-Encoding: 8bit\r\n'
    + `Content-ID: <${raiz}>\r\n\r\n`
    + sobre + '\r\n',
    ...adjuntos.map(a => `--${frontera}\r\n`
      + 'Content-Type: application/xml; charset=UTF-8\r\n'
      + 'Content-Transfer-Encoding: 8bit\r\n'
      + `Content-ID: <${a.cid}>\r\n\r\n`
      + a.contenido + '\r\n'),
  ];
  return {
    cuerpo: partes.join('') + `--${frontera}--\r\n`,
    contentType: `multipart/related; type="application/soap+xml"; boundary="${frontera}"; start="<${raiz}>"; start-info="application/soap+xml"; action="${soapAction}"`,
  };
}

/** La petición de validación previa (sólo PRE): la factura, tal cual, en el body. */
export function mensajeValidacion(facturaXml: string): MensajeHttp {
  const accion = soapActionDe(VALIDACION);
  return {
    cuerpo: `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="${NS_SOAP12}"><soap:Header/><soap:Body>${sinDeclaracion(facturaXml)}</soap:Body></soap:Envelope>`,
    contentType: `application/soap+xml; charset=UTF-8; action="${accion}"`,
  };
}

// ------------------------------------------------------------ ApplicationResponse

/** Una factura identificada como la identifica la SPFE: NIF del emisor + número + fecha. */
export interface FacturaReferida {
  numero: string;
  fecha: string;
  nifEmisor: string;
  nombreEmisor: string;
}

export type CodigoEstadoSpfe =
  | 'PAYMENT' | 'CANCELPAYMENT' | 'REJECTION' | 'CANCELREJECTION'
  | 'SETTLEMENT' | 'CANCELSETTLEMENT' | 'DEFAULT' | 'CANCELDEFAULT' | 'CANCELINVOICE';

/** Lista L1 del Anexo II: motivos de rechazo. */
export type MotivoRechazo = '01' | '02';

export interface Comunicado {
  codigo: CodigoEstadoSpfe;
  factura: FacturaReferida;
  /** Fecha del pago, del cobro, del rechazo, de la anulación, o el vencimiento en un impago. */
  fechaEfecto?: string;
  /** Vencimiento del plazo de pago (obligatorio en PAYMENT y SETTLEMENT). */
  vencimiento?: string;
  motivoRechazo?: MotivoRechazo;
  descripcion?: string;
}

/** Qué acción ebMS lleva cada código: los del destinatario y los del emisor no se mezclan. */
export function accionDeCodigo(c: CodigoEstadoSpfe): AccionSpfe {
  if (c === 'CANCELINVOICE') return 'CANCELINVOICE';
  return ['PAYMENT', 'CANCELPAYMENT', 'REJECTION', 'CANCELREJECTION'].includes(c)
    ? 'ACCOUNTINGCUSTOMERPARTYACTION'
    : 'ACCOUNTINGSUPPLIERPARTYACTION';
}

const referencia = (f: FacturaReferida) => '<cac:DocumentReference>'
  + `<cbc:ID>${esc(f.numero)}</cbc:ID>`
  + `<cbc:IssueDate>${esc(f.fecha.slice(0, 10))}</cbc:IssueDate>`
  + '<cbc:DocumentType>Invoice</cbc:DocumentType>'
  + '<cac:IssuerParty>'
  + `<cac:PartyTaxScheme><cbc:CompanyID>${esc(f.nifEmisor)}</cbc:CompanyID><cac:TaxScheme/></cac:PartyTaxScheme>`
  + `<cac:PartyLegalEntity><cbc:RegistrationName>${esc(f.nombreEmisor || '-')}</cbc:RegistrationName></cac:PartyLegalEntity>`
  + '</cac:IssuerParty>'
  + '</cac:DocumentReference>';

const estadoConFecha = (fecha: string, atributo: string) =>
  `<cac:Status><cbc:ReferenceDate>${esc(fecha.slice(0, 10))}</cbc:ReferenceDate><cac:Condition><cbc:AttributeID>${atributo}</cbc:AttributeID></cac:Condition></cac:Status>`;

/**
 * El ApplicationResponse de una o varias comunicaciones (hasta 100), con
 * los campos del Anexo II: pago y cobro llevan su fecha y el vencimiento;
 * el rechazo, su fecha y su motivo; el impago, la fecha de vencimiento.
 */
export function respuestaDeAplicacion(id: string, emitidaEl: Date, comunicados: Comunicado[]): string {
  const respuestas = comunicados.map(c => {
    const efecto = c.fechaEfecto ? `<cbc:EffectiveDate>${esc(c.fechaEfecto.slice(0, 10))}</cbc:EffectiveDate>` : '';
    const descripcion = c.descripcion ? `<cbc:Description>${esc(c.descripcion.slice(0, 500))}</cbc:Description>` : '';
    let estado = '';
    if ((c.codigo === 'PAYMENT' || c.codigo === 'SETTLEMENT') && c.vencimiento) estado = estadoConFecha(c.vencimiento, 'DueDate');
    if (c.codigo === 'REJECTION') estado = `<cac:Status><cbc:ConditionCode>${c.motivoRechazo ?? '01'}</cbc:ConditionCode></cac:Status>`;
    return '<cac:DocumentResponse>'
      + `<cac:Response><cbc:ResponseCode>${c.codigo}</cbc:ResponseCode>${descripcion}${efecto}${estado}</cac:Response>`
      + referencia(c.factura)
      + '</cac:DocumentResponse>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + `<ApplicationResponse xmlns="${NS_AR}" xmlns:cac="${NS_CAC}" xmlns:cbc="${NS_CBC}">`
    + `<cbc:ID>${esc(id)}</cbc:ID>`
    + `<cbc:IssueDate>${fechaIso(emitidaEl)}</cbc:IssueDate>`
    + '<cac:SenderParty/><cac:ReceiverParty/>'
    + respuestas
    + '</ApplicationResponse>';
}

/** La petición de descarga por localizador (hasta 100 facturas). */
export function peticionDescargaPorLocalizador(id: string, emitidaEl: Date, localizadores: string[]): string {
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + `<ApplicationResponse xmlns="${NS_AR}" xmlns:cac="${NS_CAC}" xmlns:cbc="${NS_CBC}">`
    + `<cbc:ID>${esc(id)}</cbc:ID>`
    + `<cbc:IssueDate>${fechaIso(emitidaEl)}</cbc:IssueDate>`
    + '<cac:SenderParty/><cac:ReceiverParty/>'
    + '<cac:DocumentResponse>'
    + '<cac:Response><cbc:ResponseCode>DOWNLOADBYLOC</cbc:ResponseCode><cbc:Description>Solicitud de descarga</cbc:Description></cac:Response>'
    + localizadores.map(l => `<cac:DocumentReference><cbc:ID>${esc(l)}</cbc:ID></cac:DocumentReference>`).join('')
    + '</cac:DocumentResponse>'
    + '</ApplicationResponse>';
}

/**
 * Los filtros de la consulta de facturas por fecha de presentación, como
 * destinatario: lo que han dejado en la SPFE para esta empresa. Máximo una
 * consulta por hora y empresa (Catálogo, 6.5.3).
 */
export function filtrosRecibidas(o: { nif: string; nombre: string; desde: Date; hasta: Date; secuencia?: string }): [string, string][] {
  const p: [string, string][] = [
    ['Role', 'AccountingCustomerParty'],
    ['InvoiceCompanyID', o.nif],
    ['InvoiceRegistrationName', o.nombre],
    ['DateFilter', 'RegistrationDate'],
    ['RegistrationStartDate', o.desde.toISOString().replace(/\.\d{3}Z$/, 'Z')],
    ['RegistrationEndDate', o.hasta.toISOString().replace(/\.\d{3}Z$/, 'Z')],
  ];
  if (o.secuencia) p.push(['SequenceID', o.secuencia]);
  return p;
}

// ------------------------------------------------------------ leer las respuestas

const lector = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false,
});

/* eslint-disable @typescript-eslint/no-explicit-any -- el XML leído no tiene tipos */
const lista = <T>(x: T | T[] | undefined): T[] => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const texto = (x: any): string => (x === undefined || x === null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x)).trim();

function analizar(xml: string): any {
  // Ninguna respuesta de la AEAT lleva DOCTYPE ni entidades propias: si
  // aparecen, no se procesan (son la puerta de la expansión de entidades).
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('La respuesta trae una declaración de tipo de documento y no se procesa.');
  return lector.parse(xml);
}

export interface ParteMime {
  cabeceras: Record<string, string>;
  contenido: string;
}

/** Las partes de un multipart/related. Sin frontera, todo el cuerpo es una sola parte. */
export function partesMultipart(cuerpo: string, contentType: string): ParteMime[] {
  const frontera = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (!frontera) return [{ cabeceras: { 'content-type': contentType }, contenido: cuerpo }];
  const trozos = cuerpo.split(`--${frontera}`);
  const partes: ParteMime[] = [];
  for (const t of trozos.slice(1)) {
    if (t.startsWith('--')) break;
    const sinInicio = t.replace(/^\r?\n/, '');
    const corte = /\r?\n\r?\n/.exec(sinInicio);
    if (!corte) continue;
    const cabeceras: Record<string, string> = {};
    for (const linea of sinInicio.slice(0, corte.index).split(/\r?\n/)) {
      const i = linea.indexOf(':');
      if (i > 0) cabeceras[linea.slice(0, i).trim().toLowerCase()] = linea.slice(i + 1).trim();
    }
    partes.push({ cabeceras, contenido: sinInicio.slice(corte.index + corte[0].length).replace(/\r?\n$/, '') });
  }
  return partes;
}

export interface DocumentoRespondido {
  numero: string;
  fecha: string;
  nifEmisor: string;
  /** El localizador de la SPFE («LOCGENV1:…»), con el que se descarga. */
  localizador: string;
  /** «200» si está bien; si no, el código de error de la AEAT (p. ej. «SPFE-IDEN-02»). */
  codigo: string;
  descripcion: string;
  /** En las consultas: el estado de la factura (p. ej. «ACCEPTED»). */
  estado?: string;
}

export interface EstadoDocumentos {
  id: string;
  /** 200 todo bien, 406 en parte, 400 todo mal (o el StatusReasonCode de una consulta). */
  codigo: string;
  descripcion: string;
  /** Paginación de la consulta por filtro. */
  secuencia?: string;
  documentos: DocumentoRespondido[];
}

/** El DocumentStatus de la AEAT: el resultado general y el de cada factura. */
export function leerDocumentStatus(xml: string): EstadoDocumentos {
  const raiz = analizar(xml);
  const ds = raiz.DocumentStatus ?? raiz.Envelope?.Body?.DocumentStatus;
  if (!ds) throw new Error('La respuesta no trae un DocumentStatus.');
  const dr = lista(ds.DocumentResponse)[0] ?? {};
  const resp = dr.Response ?? {};
  const st = lista(resp.Status)[0] ?? {};
  const doc = (r: any, estado?: string): DocumentoRespondido => ({
    numero: texto(r?.ID),
    fecha: texto(r?.IssueDate),
    nifEmisor: texto(lista(r?.IssuerParty?.PartyTaxScheme)[0]?.CompanyID),
    localizador: texto(r?.ReferencedDocumentInternalAddress),
    codigo: texto(r?.DocumentStatusCode),
    descripcion: texto(r?.DocumentDescription),
    ...(estado ? { estado } : {}),
  });
  const documentos = lista(dr.DocumentReference).map(r => doc(r)).filter(d => d.numero);
  for (const a of lista(ds.AdditionalDocumentResponse)) {
    for (const r of lista((a as any).DocumentReference)) documentos.push(doc(r, texto((a as any).Response?.ResponseCode)));
  }
  return {
    id: texto(ds.ID),
    codigo: texto(resp.ResponseCode) || texto(st.StatusReasonCode),
    descripcion: texto(resp.Description) || texto(st.StatusReason),
    secuencia: texto(st.SequenceID) || undefined,
    documentos,
  };
}

export interface FalloSoap {
  /** «Sender»/«Client»: el mensaje está mal; «Receiver»/«Server»: reintentar. */
  codigo: string;
  texto: string;
}

export interface RespuestaSpfe {
  fallo?: FalloSoap;
  estado?: EstadoDocumentos;
  /** Las facturas que trae una descarga, en XML. */
  facturas: string[];
}

/** Lee lo que contesta la AEAT, sea un multipart con adjuntos, un SOAP plano o un Fault. */
export function leerRespuesta(cuerpo: string, contentType: string): RespuestaSpfe {
  const partes = partesMultipart(cuerpo, contentType);
  const r: RespuestaSpfe = { facturas: [] };
  for (const p of partes) {
    const c = p.contenido.trim();
    if (!c.startsWith('<')) continue;
    if (/<([\w-]+:)?Fault[\s>]/.test(c)) {
      const env = analizar(c);
      const f = env.Envelope?.Body?.Fault ?? {};
      r.fallo = {
        codigo: texto(f.Code?.Value) || texto(f.faultcode),
        texto: texto(lista(f.Reason?.Text)[0]) || texto(f.faultstring) || 'La AEAT ha devuelto un error sin explicación.',
      };
      continue;
    }
    if (/<([\w-]+:)?DocumentStatus[\s>]/.test(c)) r.estado = leerDocumentStatus(c);
    else if (/<([\w-]+:)?Invoice[\s>]/.test(c) && !/<([\w-]+:)?Envelope[\s>]/.test(c)) r.facturas.push(c);
  }
  return r;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

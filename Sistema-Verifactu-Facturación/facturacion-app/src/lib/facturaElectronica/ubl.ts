/**
 * FACTURA ELECTRÓNICA ENTRE EMPRESAS — PERFIL DE LA SOLUCIÓN PÚBLICA (SPFE)
 *
 * La factura electrónica obligatoria entre empresarios (Ley 18/2022 «Crea y
 * Crece», RD 238/2026) se intercambia por la solución pública de la AEAT o
 * por plataformas privadas, y en los dos casos la AEAT recibe la factura (o
 * su copia fiel) en UBL. La Orden HAC/1028/2026 y su Anexo I fijan cómo:
 *
 *   · EN 16931:2026 sobre UBL 2.5, sólo `Invoice` (nunca CreditNote), con
 *     CustomizationID `urn:cen.eu:en16931:2026#conformant#urn:aeat.es:spfe:1.0.0:extended`
 *     y ProfileID `urn:aeat:names:specification:schema:profile:B2B`;
 *   · el NIF español como identificador fiscal nacional (BT-32): esquema
 *     «LOC», `schemeID="FC"`, y el mismo NIF en BT-30 (BR-ES-CO-10);
 *   · en cada línea, la clave de régimen y el impuesto (IVA, IGIC o IPSI)
 *     en una propiedad `urn:aeat:names:specification:schema:lin:REGI`;
 *   · el IGIC es la categoría «L» (con tipo) o «Z» (al 0 %), siempre bajo el
 *     esquema «VAT»;
 *   · las notas en `cac:Annotation`, el QR de Veri*Factu y el tipo y la
 *     modalidad de la rectificativa en `cac:AdditionalDocumentReference`;
 *   · la retención de IRPF en `cac:CollectionInvoiceLine` («RETE») y en
 *     `cac:WithholdingTaxTotal` (esquema «WTH», concepto de la lista L5).
 *
 * Aquí sólo se COMPONE el XML. Las reglas de negocio de EN 16931 (las
 * BR-xx del CEN) se cumplen por construcción:
 *  - todo se calcula en céntimos enteros, para que las sumas cuadren
 *    exactamente (BR-CO-10, 13, 14, 15 y 16 no admiten ni un céntimo);
 *  - las bases y cuotas por tipo son las de la factura emitida (las mismas
 *    que van a Veri*Factu). El descuento al pie se reparte por tipo como
 *    un descuento de documento con su categoría;
 *  - si el total de la factura difiere en un céntimo de base + cuota por
 *    cómo se redondeó al emitir, la diferencia va como redondeo (BT-114) y
 *    el importe a pagar es exactamente el total de la factura.
 *
 * Lo que la SPFE exige además (direcciones completas, tipos admitidos,
 * fecha) se comprueba en `problemasSpfe`: el fichero se puede generar y
 * descargar igual, pero no se manda a la AEAT si no lo cumple.
 *
 * Los ficheros generados se validan en desarrollo con el esquema UBL 2.5 de
 * OASIS, que es la primera validación que hace la AEAT.
 */

import type { Client, CompanySettings, Invoice, InvoiceLineItem, TaxBreakdown } from '@/lib/types';
import { calculateInvoiceTotals, calculateLineSubtotal } from '@/lib/utils';
import { importeRetencion } from '@/lib/retenciones';

export const NS_INVOICE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
export const NS_CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';
export const NS_CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2';
/** BT-24: EN 16931 de 2026 con la extensión de la SPFE (Anexo I). */
export const PERSONALIZACION_SPFE = 'urn:cen.eu:en16931:2026#conformant#urn:aeat.es:spfe:1.0.0:extended';
/** BT-23: el proceso de negocio, entre empresas. */
export const PERFIL_SPFE = 'urn:aeat:names:specification:schema:profile:B2B';
/** Prefijo de los códigos propios de la AEAT (listas L7, L8 y L10). */
const URN_AEAT = 'urn:aeat:names:specification:schema:';
/** Desde esta fecha (entrada en vigor de la Orden HAC/1028/2026) se pueden remitir facturas (BR-ES-CO-1). */
export const SPFE_DESDE = '2026-10-06';
/** Tipos admitidos por la AEAT en cada categoría (BR-ES-S-1, BR-ES-L-1). */
export const TIPOS_IVA_SPFE = [4, 10, 21];
export const TIPOS_IGIC_SPFE = [1, 3, 5, 7, 15, 20];

export interface DatosUbl {
  factura: Invoice;
  empresa: Pick<CompanySettings, 'businessName' | 'nif' | 'address' | 'city' | 'postalCode' | 'province' | 'iban' | 'igicEnabled'>
    & Partial<Pick<CompanySettings, 'tradeName' | 'email' | 'phone'>>;
  cliente?: Pick<Client, 'businessName' | 'nif' | 'address' | 'city' | 'postalCode' | 'province' | 'country'>
    & Partial<Pick<Client, 'vatNumber' | 'email'>>;
  /** Fecha de la factura rectificada, si se conoce (BT-26). */
  fechaRectificada?: string;
}

// ------------------------------------------------------------ utilidades

const esc = (t: unknown) => String(t ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Caracteres de control: XML 1.0 no los admite y un validador rechaza el fichero entero.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const cent = (n: number) => Math.round((Number(n) || 0) * 100);
const imp = (c: number) => {
  const s = c < 0 ? '-' : '';
  const a = Math.abs(c);
  return `${s}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
};
/** Un número sin ceros de sobra: 21 → «21», 10.5 → «10.5», 2.125 → «2.125». */
const num = (n: number, decimales = 6) => {
  const s = (Number(n) || 0).toFixed(decimales).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};
const fecha = (f?: string) => (f ?? '').slice(0, 10);
const texto = (t: string | undefined, max: number) => esc(String(t ?? '').trim().slice(0, max));

export const limpiarNif = (nif?: string) => (nif ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const PAISES: Record<string, string> = {
  'españa': 'ES', espana: 'ES', spain: 'ES', esp: 'ES', portugal: 'PT', francia: 'FR', france: 'FR', alemania: 'DE', germany: 'DE',
  italia: 'IT', italy: 'IT', 'reino unido': 'GB', 'united kingdom': 'GB', irlanda: 'IE', 'países bajos': 'NL', 'paises bajos': 'NL',
  holanda: 'NL', 'bélgica': 'BE', belgica: 'BE', andorra: 'AD', marruecos: 'MA', 'méxico': 'MX', mexico: 'MX', 'estados unidos': 'US',
  austria: 'AT', suiza: 'CH', polonia: 'PL', suecia: 'SE', dinamarca: 'DK', grecia: 'GR', luxemburgo: 'LU', 'rumanía': 'RO', rumania: 'RO',
};

/** Código ISO 3166-1 alfa-2 a partir de lo que haya escrito en la ficha. Vacío = España. */
export function paisIso2(pais?: string): string {
  const p = (pais ?? '').trim();
  if (!p) return 'ES';
  if (/^[A-Za-z]{2}$/.test(p)) return p.toUpperCase();
  return PAISES[p.toLowerCase()] ?? 'ES';
}

const NIF_ESPANOL = /^([0-9]{8}[A-Z]|[KLMXYZ][0-9]{7}[A-Z]|[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J])$/;

/** El NIF-IVA: con el prefijo del país (BR-CO-09). «B12345678» → «ESB12345678». */
export function nifIva(nif: string | undefined, pais = 'ES'): string {
  const n = limpiarNif(nif);
  if (!n) return '';
  if (n.startsWith('ES') && NIF_ESPANOL.test(n.slice(2))) return n;
  if (NIF_ESPANOL.test(n)) return `ES${n}`;
  if (/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(n) && n.slice(0, 2) === pais) return n;
  return `${pais}${n}`;
}

/** El NIF sin el prefijo del país, que es como va en el registro mercantil y en Veri*Factu. */
const nifNacional = (nif?: string) => {
  const n = limpiarNif(nif);
  return n.startsWith('ES') && NIF_ESPANOL.test(n.slice(2)) ? n.slice(2) : n;
};

// ------------------------------------------------------------ categorías de impuesto

/** Lista L4 del Anexo I (UNCL5305 con las propias de España). «K» sólo para fuera de la SPFE. */
export type CategoriaIva = 'S' | 'Z' | 'E' | 'AE' | 'K' | 'G' | 'L';

export interface Categoria {
  id: CategoriaIva;
  /** Lista CEF-VATEX (VATEX-EU o VATEX-ES). */
  codigoExencion?: string;
  motivoExencion?: string;
  /** Clave de régimen de la línea (listas L3A/L3B): «01» general, «02» exportación. */
  regimen: string;
  /** Impuesto nacional de la línea (BT-ES-24). */
  impuesto: 'IVA' | 'IGIC';
}

/**
 * La categoría de impuesto (lista L4) y la clave de régimen de una línea.
 *  - IGIC: «L» con tipo y «Z» al 0 % (tipo cero), siempre en régimen general.
 *  - IVA con tipo: «S».
 *  - IVA al 0 %: intracomunitaria «K» (no va a la SPFE: el cliente no está
 *    en España), exportación «G» (régimen 02), inversión del sujeto pasivo
 *    «AE» o exenta «E». El programa no guarda el artículo de la exención,
 *    así que va con el código genérico VATEX-ES-OTROS.
 */
export function categoriaDe(f: Pick<Invoice, 'esIntracomunitaria' | 'claveRegimenIva'>, igic: boolean, tipo: number): Categoria {
  if (igic) return tipo === 0 ? { id: 'Z', regimen: '01', impuesto: 'IGIC' } : { id: 'L', regimen: '01', impuesto: 'IGIC' };
  if (tipo === 0) {
    if (f.esIntracomunitaria || f.claveRegimenIva === '11') {
      return { id: 'K', regimen: '01', impuesto: 'IVA', codigoExencion: 'VATEX-EU-IC', motivoExencion: 'Entrega intracomunitaria exenta (art. 25 LIVA)' };
    }
    if (f.claveRegimenIva === '02') {
      return { id: 'G', regimen: '02', impuesto: 'IVA', codigoExencion: 'VATEX-EU-G', motivoExencion: 'Exportación exenta (art. 21 LIVA)' };
    }
    if (f.claveRegimenIva === '12') {
      return { id: 'AE', regimen: '01', impuesto: 'IVA', codigoExencion: 'VATEX-EU-AE', motivoExencion: 'Inversión del sujeto pasivo (art. 84.Uno.2.º LIVA)' };
    }
    return { id: 'E', regimen: '01', impuesto: 'IVA', codigoExencion: 'VATEX-ES-OTROS', motivoExencion: 'Operación exenta de IVA' };
  }
  return { id: 'S', regimen: '01', impuesto: 'IVA' };
}

const UNIDADES: Record<string, string> = {
  ud: 'C62', kg: 'KGM', litro: 'LTR', caja: 'XBX', palet: 'XPX', docena: 'DZN', pack: 'XPK',
};

/** Medios de pago UNCL4461. Transferencia sin IBAN no se puede decir como 58 (BR-61). */
function medioDePago(metodo: string | undefined, iban: string): string {
  switch (metodo) {
    case 'transferencia': return iban ? '58' : '1';
    case 'domiciliacion': return '49';
    case 'efectivo': return '10';
    case 'tarjeta': return '48';
    case 'bizum': return '68';
    case 'pagare': return '60';
    default: return iban ? '58' : '1';
  }
}

// ------------------------------------------------------------ el modelo con los importes ya cuadrados

interface Linea {
  id: number;
  nombre: string;
  referencia?: string;
  cantidad: number;
  unidad: string;
  precio: number;
  /** Céntimos: neto de la línea, bruto (cantidad × precio) y ajuste (descuento > 0, cargo < 0). */
  neto: number;
  bruto: number;
  ajuste: number;
  categoria: Categoria;
  tipo: number;
}

interface Grupo { clave: string; categoria: Categoria; tipo: number; base: number; cuota: number; sumaLineas: number }

export interface ModeloUbl {
  lineas: Linea[];
  grupos: Grupo[];
  /** Céntimos, con su signo: una rectificativa en negativo lleva importes negativos (la SPFE no admite CreditNote). */
  sumaLineas: number;
  descuentos: number;
  cargos: number;
  baseTotal: number;
  cuotaTotal: number;
  totalConImpuestos: number;
  redondeo: number;
  aPagar: number;
  retenido: number;
}

const claveGrupo = (c: Categoria, tipo: number) => `${c.id}|${c.regimen}|${tipo}`;

/** El desglose por tipo de la factura; si no lo trae (facturas muy antiguas), se recalcula igual que al emitir. */
function desgloseDe(f: Invoice): TaxBreakdown[] {
  if (f.taxBreakdown?.length) return f.taxBreakdown;
  return calculateInvoiceTotals(f.lineItems, [f.globalDiscountPercent1 ?? 0, f.globalDiscountPercent2 ?? 0, f.globalDiscountPercent3 ?? 0]).taxBreakdown;
}

const netoDeLinea = (l: InvoiceLineItem) => cent(
  Number.isFinite(Number(l.subtotal))
    ? Number(l.subtotal)
    : calculateLineSubtotal(l.quantity, l.unitPrice, l.discountPercent, l.discountPercent2, l.discountPercent3),
);

export function modeloUbl(d: DatosUbl): ModeloUbl {
  const f = d.factura;
  const igic = !!d.empresa.igicEnabled;

  const lineas: Linea[] = f.lineItems.map((l, i) => {
    let cantidad = Number(l.quantity) || 0;
    let precio = Number(l.unitPrice) || 0;
    // EN 16931 no admite precios negativos (BR-27): una línea de «descuento»
    // con precio negativo se dice con cantidad negativa y precio positivo.
    if (precio < 0) { precio = -precio; cantidad = -cantidad; }
    const neto = netoDeLinea(l);
    const bruto = cent(cantidad * precio);
    const tipo = Number(l.taxRate) || 0;
    return {
      id: i + 1, nombre: l.productName || 'Concepto', referencia: l.productRef || undefined,
      cantidad, unidad: UNIDADES[String(l.unit)] ?? 'C62', precio, neto, bruto, ajuste: bruto - neto,
      categoria: categoriaDe(f, igic, tipo), tipo,
    };
  });

  const grupos = new Map<string, Grupo>();
  for (const l of lineas) {
    const k = claveGrupo(l.categoria, l.tipo);
    const g = grupos.get(k) ?? { clave: k, categoria: l.categoria, tipo: l.tipo, base: 0, cuota: 0, sumaLineas: 0 };
    g.sumaLineas += l.neto;
    grupos.set(k, g);
  }
  for (const t of desgloseDe(f)) {
    const tipo = Number(t.rate) || 0;
    const k = claveGrupo(categoriaDe(f, igic, tipo), tipo);
    const g = grupos.get(k);
    if (!g) continue;
    g.base += cent(t.base);
    g.cuota += cent(t.amount);
  }

  const lista = [...grupos.values()];
  let descuentos = 0;
  let cargos = 0;
  for (const g of lista) {
    const dif = g.sumaLineas - g.base;
    if (dif > 0) descuentos += dif; else cargos += -dif;
  }
  const sumaLineas = lineas.reduce((s, l) => s + l.neto, 0);
  const baseTotal = sumaLineas - descuentos + cargos;
  const cuotaTotal = lista.reduce((s, g) => s + g.cuota, 0);
  const totalConImpuestos = baseTotal + cuotaTotal;
  const totalFactura = cent(f.total);
  const redondeo = totalFactura - totalConImpuestos;
  const retenido = cent(importeRetencion(Math.abs(Number(f.subtotal) || 0), f.retencionPct));

  return {
    lineas, grupos: lista, sumaLineas, descuentos, cargos, baseTotal, cuotaTotal,
    totalConImpuestos, redondeo, aPagar: totalConImpuestos + redondeo, retenido,
  };
}

// ------------------------------------------------------------ comprobaciones previas

/** Lo que impide generar la factura electrónica tal como está. Vacío = lista. */
export function problemasUbl(d: DatosUbl): string[] {
  const p: string[] = [];
  const f = d.factura;
  if (!['factura', 'rectificativa', undefined].includes(f.tipo)) p.push('Sólo las facturas y las rectificativas llevan factura electrónica.');
  if (f.sentido === 'compra') p.push('Es un documento de compra: la factura electrónica la emite tu proveedor.');
  if (f.status === 'borrador') p.push('La factura tiene que estar emitida.');
  if (f.status === 'anulada') p.push('La factura está anulada.');
  if (f.tipoFacturaFiscal === 'F2') p.push('Es un ticket (factura simplificada): no lleva factura electrónica entre empresas.');
  if (!limpiarNif(d.empresa.nif)) p.push('Falta el NIF de tu empresa.');
  if (!d.empresa.businessName?.trim()) p.push('Falta la razón social de tu empresa.');
  const nifCliente = f.clientNif || d.cliente?.nif || d.cliente?.vatNumber;
  if (!limpiarNif(nifCliente)) p.push('Falta el NIF del cliente: la factura electrónica va siempre a un destinatario identificado.');
  if (!(f.clientName || d.cliente?.businessName)?.trim()) p.push('Falta el nombre del cliente.');
  if (!f.lineItems?.length) p.push('La factura no tiene líneas.');
  if (f.tipo === 'rectificativa' && !f.documentoOrigenNumber) p.push('Una rectificativa tiene que decir qué factura rectifica.');
  if (p.length) return p;

  const m = modeloUbl(d);
  if (Math.abs(m.redondeo) > 2) {
    p.push(`Los importes de la factura no cuadran con sus líneas (diferencia de ${imp(Math.abs(m.redondeo))} €).`);
  }
  const k = m.grupos.find(g => g.categoria.id === 'K');
  if (k && !limpiarNif(d.cliente?.vatNumber || f.clientVatNumber)) {
    p.push('Una entrega intracomunitaria necesita el NIF-IVA europeo del cliente.');
  }
  return p;
}

const falta = (t?: string) => !t || !t.trim();

/**
 * Lo que además exige la solución pública de la AEAT para admitir la factura
 * (reglas de negocio del Anexo I). Si algo falla, la factura electrónica se
 * puede bajar igual, pero no se remite: la AEAT la rechazaría.
 */
export function problemasSpfe(d: DatosUbl): string[] {
  const p = problemasUbl(d);
  if (p.length) return p;
  const f = d.factura;
  const m = modeloUbl(d);

  if (fecha(f.issueDate) < SPFE_DESDE) {
    p.push('La AEAT sólo admite facturas expedidas desde el 6 de octubre de 2026 (entrada en vigor de la Orden HAC/1028/2026).');
  }
  if (paisIso2(d.cliente?.country) !== 'ES' || m.grupos.some(g => g.categoria.id === 'K')) {
    // Lo demás (NIF, dirección) no hace al caso: a este cliente no se le remite.
    return [...p, 'El cliente no está en España: la factura electrónica obligatoria no se le aplica.'];
  }
  if (!NIF_ESPANOL.test(nifNacional(d.empresa.nif))) p.push('El NIF de tu empresa no tiene un formato válido.');
  const nifCliente = nifNacional(f.clientNif || d.cliente?.nif);
  if (nifCliente && !NIF_ESPANOL.test(nifCliente)) p.push('El NIF del cliente no tiene un formato válido.');

  // BR-ES-8 a BR-ES-11: en España, dirección, municipio, código postal y provincia.
  const e = d.empresa;
  if (falta(e.address) || falta(e.city) || falta(e.postalCode) || falta(e.province)) {
    p.push('Completa la dirección de tu empresa en Ajustes (calle, municipio, código postal y provincia).');
  }
  const c = d.cliente;
  if (!c || falta(c.address) || falta(c.city) || falta(c.postalCode) || falta(c.province)) {
    p.push('Completa la dirección del cliente en su ficha (calle, municipio, código postal y provincia).');
  }

  // BR-ES-S-1 y BR-ES-L-1: los tipos que admite la AEAT.
  for (const g of m.grupos) {
    if (g.categoria.id === 'S' && !TIPOS_IVA_SPFE.includes(g.tipo)) {
      p.push(`La AEAT no admite el ${num(g.tipo, 2)} % de IVA (admite ${TIPOS_IVA_SPFE.join(', ')} %).`);
    }
    if (g.categoria.id === 'L' && !TIPOS_IGIC_SPFE.includes(g.tipo)) {
      p.push(`La AEAT no admite el ${num(g.tipo, 2)} % de IGIC en la factura electrónica (admite ${TIPOS_IGIC_SPFE.join(', ')} %).`);
    }
  }

  if (f.tipo === 'rectificativa') {
    // BR-ES-7: la referencia a la factura rectificada lleva su fecha.
    if (!d.fechaRectificada) p.push('Falta la fecha de la factura que se rectifica.');
    if (!['R1', 'R2', 'R3', 'R4', undefined].includes(f.tipoFacturaFiscal)) {
      p.push('Ese tipo de rectificativa no va en la factura electrónica entre empresas.');
    }
  }
  return p;
}

// ------------------------------------------------------------ el XML

const cat = (c: Categoria, tipo: number, conMotivo: boolean, etiqueta = 'TaxCategory') =>
  `<cac:${etiqueta}><cbc:ID>${c.id}</cbc:ID><cbc:Percent>${num(tipo, 2)}</cbc:Percent>`
  + (conMotivo && c.codigoExencion ? `<cbc:TaxExemptionReasonCode>${c.codigoExencion}</cbc:TaxExemptionReasonCode>` : '')
  + (conMotivo && c.motivoExencion ? `<cbc:TaxExemptionReason>${esc(c.motivoExencion)}</cbc:TaxExemptionReason>` : '')
  + `<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:${etiqueta}>`;

function direccion(dir: { address?: string; city?: string; postalCode?: string; province?: string }, pais: string): string {
  return '<cac:PostalAddress>'
    + (dir.address?.trim() ? `<cbc:StreetName>${texto(dir.address, 200)}</cbc:StreetName>` : '')
    + (dir.city?.trim() ? `<cbc:CityName>${texto(dir.city, 100)}</cbc:CityName>` : '')
    + (dir.postalCode?.trim() ? `<cbc:PostalZone>${texto(dir.postalCode, 20)}</cbc:PostalZone>` : '')
    + (dir.province?.trim() ? `<cbc:CountrySubentity>${texto(dir.province, 100)}</cbc:CountrySubentity>` : '')
    + `<cac:Country><cbc:IdentificationCode>${pais}</cbc:IdentificationCode></cac:Country>`
    + '</cac:PostalAddress>';
}

function parte(o: {
  nombre: string; comercial?: string; nif: string; iva: string; pais: string; email?: string; telefono?: string;
  dir: { address?: string; city?: string; postalCode?: string; province?: string };
}): string {
  // En España, el NIF va como identificador fiscal nacional (BT-32/BT-48:
  // esquema LOC, schemeID FC) y el mismo NIF como identificador legal
  // (BR-ES-CO-10). Fuera de España, el NIF-IVA con su prefijo (esquema VAT).
  const espanol = o.pais === 'ES' && NIF_ESPANOL.test(o.nif);
  const fiscal = espanol
    ? `<cac:PartyTaxScheme><cbc:CompanyID schemeID="FC">${esc(o.nif)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>LOC</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`
    : (o.iva ? `<cac:PartyTaxScheme><cbc:CompanyID>${esc(o.iva)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : '');
  const contacto = o.email || o.telefono
    ? '<cac:Contact>'
      + (o.telefono ? `<cbc:Telephone>${texto(o.telefono, 40)}</cbc:Telephone>` : '')
      + (o.email ? `<cbc:ElectronicMail>${texto(o.email, 120)}</cbc:ElectronicMail>` : '')
      + '</cac:Contact>'
    : '';
  return '<cac:Party>'
    + (o.comercial && o.comercial.trim() && o.comercial.trim() !== o.nombre.trim() ? `<cac:PartyName><cbc:Name>${texto(o.comercial, 200)}</cbc:Name></cac:PartyName>` : '')
    + direccion(o.dir, o.pais)
    + fiscal
    + `<cac:PartyLegalEntity><cbc:RegistrationName>${texto(o.nombre || '-', 200)}</cbc:RegistrationName>`
    + (o.nif ? `<cbc:CompanyID>${esc(o.nif)}</cbc:CompanyID>` : '')
    + '</cac:PartyLegalEntity>'
    + contacto
    + '</cac:Party>';
}

const ajusteXml = (cargo: boolean, motivo: string, importe: number, base?: number, categoria?: string) =>
  '<cac:AllowanceCharge>'
  + `<cbc:ChargeIndicator>${cargo}</cbc:ChargeIndicator>`
  + `<cbc:AllowanceChargeReason>${esc(motivo)}</cbc:AllowanceChargeReason>`
  + `<cbc:Amount currencyID="EUR">${imp(importe)}</cbc:Amount>`
  + (base !== undefined && base > 0 ? `<cbc:BaseAmount currencyID="EUR">${imp(base)}</cbc:BaseAmount>` : '')
  + (categoria ?? '')
  + '</cac:AllowanceCharge>';

/** Un documento justificativo con código de la AEAT (lista L10). */
const documentoAeat = (id: string, o: { uuid?: string; tipo?: string; descripcion?: string }) =>
  '<cac:AdditionalDocumentReference>'
  + `<cbc:ID>${URN_AEAT}${id}</cbc:ID>`
  + (o.uuid ? `<cbc:UUID>${esc(o.uuid)}</cbc:UUID>` : '')
  + (o.tipo ? `<cbc:DocumentTypeCode>${esc(o.tipo)}</cbc:DocumentTypeCode>` : '')
  + (o.descripcion ? `<cbc:DocumentDescription>${texto(o.descripcion, 200)}</cbc:DocumentDescription>` : '')
  + '</cac:AdditionalDocumentReference>';

const DESCRIPCION_RECTIFICATIVA: Record<string, string> = {
  R1: 'Error fundado en derecho y art. 80 Uno, Dos y Seis LIVA',
  R2: 'Art. 80.3 LIVA',
  R3: 'Art. 80.4 LIVA',
  R4: 'Resto de causas',
};

/** La factura en UBL 2.5 con el perfil de la SPFE (siempre Invoice). */
export function generarUbl(d: DatosUbl): string {
  const f = d.factura;
  const m = modeloUbl(d);
  const iban = (d.empresa.iban ?? '').replace(/\s/g, '').toUpperCase();
  const paisCliente = paisIso2(d.cliente?.country);
  const nifCliente = f.clientNif || d.cliente?.nif || '';
  const ivaCliente = f.clientVatNumber || d.cliente?.vatNumber
    ? nifIva(f.clientVatNumber || d.cliente?.vatNumber, paisCliente)
    : nifIva(nifCliente, paisCliente);
  const rectificativa = f.tipo === 'rectificativa';
  const tipoDoc = rectificativa ? '384' : '380';
  const vencimiento = fecha(f.dueDate || f.issueDate);

  const notas: string[] = [];
  if (f.notes?.trim()) notas.push(f.notes.trim());
  if (m.retenido > 0 && f.retencionPct) {
    notas.push(`Retención de IRPF del ${num(f.retencionPct, 2)} %: ${imp(m.retenido).replace('.', ',')} €. `
      + `Importe a cobrar: ${imp(m.aPagar - m.retenido).replace('.', ',')} €.`);
  }

  // Documentos justificativos: el QR de Veri*Factu y, en una rectificativa,
  // su tipo (L2.A) y su modalidad. El programa rectifica siempre por
  // diferencias (I), como en Veri*Factu, así que no van importes rectificados.
  const qr = f.verifactu?.qrCodeUrl?.trim();
  const documentos = (qr ? documentoAeat('QR', { uuid: qr, descripcion: 'VERIFACTU' }) : '')
    + (rectificativa
      ? documentoAeat('RECT:TIPO', { tipo: f.tipoFacturaFiscal && DESCRIPCION_RECTIFICATIVA[f.tipoFacturaFiscal] ? f.tipoFacturaFiscal : 'R4', descripcion: DESCRIPCION_RECTIFICATIVA[f.tipoFacturaFiscal ?? 'R4'] ?? DESCRIPCION_RECTIFICATIVA.R4 })
        + documentoAeat('RECT:MODALIDAD', { tipo: 'I', descripcion: 'Rectificativa por diferencias' })
      : '');

  const lineas = m.lineas.map(l => {
    const ajuste = l.ajuste === 0 ? ''
      : l.ajuste > 0 ? ajusteXml(false, 'Descuento', l.ajuste, l.bruto)
        : ajusteXml(true, 'Ajuste de redondeo', -l.ajuste);
    return '<cac:InvoiceLine>'
      + `<cbc:ID>${l.id}</cbc:ID>`
      + `<cbc:InvoicedQuantity unitCode="${l.unidad}">${num(l.cantidad, 6)}</cbc:InvoicedQuantity>`
      + `<cbc:LineExtensionAmount currencyID="EUR">${imp(l.neto)}</cbc:LineExtensionAmount>`
      + ajuste
      + '<cac:Item>'
      + `<cbc:Name>${texto(l.nombre, 500)}</cbc:Name>`
      + (l.referencia ? `<cac:SellersItemIdentification><cbc:ID>${texto(l.referencia, 60)}</cbc:ID></cac:SellersItemIdentification>` : '')
      + cat(l.categoria, l.tipo, false, 'ClassifiedTaxCategory')
      // Clave de régimen e impuesto de la línea (BT-160, BT-161, BT-ES-24).
      + `<cac:AdditionalItemProperty><cbc:Name>${URN_AEAT}lin:REGI</cbc:Name><cbc:Value>${l.categoria.regimen}</cbc:Value><cbc:ValueQualifier>${l.categoria.impuesto}</cbc:ValueQualifier></cac:AdditionalItemProperty>`
      + '</cac:Item>'
      + `<cac:Price><cbc:PriceAmount currencyID="EUR">${num(l.precio, 6)}</cbc:PriceAmount></cac:Price>`
      + '</cac:InvoiceLine>';
  }).join('');

  // Descuento al pie: uno por cada tipo, para que cada base cuadre con sus líneas (BR-S-08).
  const ajustesDocumento = m.grupos.map(g => {
    const dif = g.sumaLineas - g.base;
    if (dif === 0) return '';
    return dif > 0
      ? ajusteXml(false, 'Descuento al pie', dif, undefined, cat(g.categoria, g.tipo, false))
      : ajusteXml(true, 'Ajuste de redondeo', -dif, undefined, cat(g.categoria, g.tipo, false));
  }).join('');

  // El desglose por categoría y tipo (BG-23); la clave de régimen no lo parte.
  const porTipo = new Map<string, { categoria: Categoria; tipo: number; base: number; cuota: number }>();
  for (const g of m.grupos) {
    const k = `${g.categoria.id}|${g.tipo}`;
    const t = porTipo.get(k) ?? { categoria: g.categoria, tipo: g.tipo, base: 0, cuota: 0 };
    t.base += g.base;
    t.cuota += g.cuota;
    porTipo.set(k, t);
  }
  const desglose = [...porTipo.values()].map(g => '<cac:TaxSubtotal>'
    + `<cbc:TaxableAmount currencyID="EUR">${imp(g.base)}</cbc:TaxableAmount>`
    + `<cbc:TaxAmount currencyID="EUR">${imp(g.cuota)}</cbc:TaxAmount>`
    + cat(g.categoria, g.tipo, true)
    + '</cac:TaxSubtotal>').join('');

  const intracomunitaria = m.grupos.some(g => g.categoria.id === 'K');
  const entrega = intracomunitaria
    ? `<cac:Delivery><cbc:ActualDeliveryDate>${fecha(f.issueDate)}</cbc:ActualDeliveryDate>`
      + `<cac:DeliveryLocation><cac:Address><cac:Country><cbc:IdentificationCode>${paisCliente}</cbc:IdentificationCode></cac:Country></cac:Address></cac:DeliveryLocation></cac:Delivery>`
    : '';

  const medio = medioDePago(String(f.paymentMethod ?? ''), iban);
  const pago = '<cac:PaymentMeans>'
    + `<cbc:PaymentMeansCode>${medio}</cbc:PaymentMeansCode>`
    + `<cbc:PaymentID>${texto(f.number, 140)}</cbc:PaymentID>`
    + (iban && medio === '58' ? `<cac:PayeeFinancialAccount><cbc:ID schemeID="IBAN">${esc(iban)}</cbc:ID></cac:PayeeFinancialAccount>` : '')
    + '</cac:PaymentMeans>';

  // La retención de IRPF (BG-34 y BG-ES-4): no cambia el total de la
  // factura, se resta de lo que se cobra. Concepto «01» de la lista L5:
  // rendimientos de actividades profesionales, el caso de quien la aplica.
  const baseRetencion = cent(Math.abs(Number(f.subtotal) || 0));
  const retencion = m.retenido > 0 && f.retencionPct
    ? {
      linea: '<cac:CollectionInvoiceLine>'
        + `<cbc:ID>RETE</cbc:ID>`
        + `<cbc:TaxInclusiveLineExtensionAmount currencyID="EUR">${imp(m.retenido)}</cbc:TaxInclusiveLineExtensionAmount>`
        + `<cac:Item><cbc:Description>Retención de IRPF del ${num(f.retencionPct, 2)} %</cbc:Description></cac:Item>`
        + '</cac:CollectionInvoiceLine>',
      total: '<cac:WithholdingTaxTotal>'
        + `<cbc:TaxAmount currencyID="EUR">${imp(m.retenido)}</cbc:TaxAmount>`
        + '<cac:TaxSubtotal>'
        + `<cbc:TaxableAmount currencyID="EUR">${imp(baseRetencion)}</cbc:TaxableAmount>`
        + `<cbc:TaxAmount currencyID="EUR">${imp(m.retenido)}</cbc:TaxAmount>`
        + `<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${num(f.retencionPct, 2)}</cbc:Percent><cac:TaxScheme><cbc:ID>WTH</cbc:ID><cbc:TaxTypeCode>01</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>`
        + '</cac:TaxSubtotal></cac:WithholdingTaxTotal>',
    }
    : null;

  return '<?xml version="1.0" encoding="UTF-8"?>'
    + `<Invoice xmlns="${NS_INVOICE}" xmlns:cac="${NS_CAC}" xmlns:cbc="${NS_CBC}">`
    + `<cbc:CustomizationID>${PERSONALIZACION_SPFE}</cbc:CustomizationID>`
    + `<cbc:ProfileID>${PERFIL_SPFE}</cbc:ProfileID>`
    + `<cbc:ID>${texto(f.number, 120)}</cbc:ID>`
    + '<cbc:CopyIndicator>false</cbc:CopyIndicator>'
    + `<cbc:IssueDate>${fecha(f.issueDate)}</cbc:IssueDate>`
    + `<cbc:DueDate>${vencimiento}</cbc:DueDate>`
    + `<cbc:InvoiceTypeCode>${tipoDoc}</cbc:InvoiceTypeCode>`
    + '<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>'
    + (rectificativa && f.documentoOrigenNumber
      ? '<cac:BillingReference><cac:InvoiceDocumentReference>'
        + `<cbc:ID>${texto(f.documentoOrigenNumber, 120)}</cbc:ID>`
        + (d.fechaRectificada ? `<cbc:IssueDate>${fecha(d.fechaRectificada)}</cbc:IssueDate>` : '')
        + '</cac:InvoiceDocumentReference></cac:BillingReference>'
      : '')
    + documentos
    + notas.map(n => `<cac:Annotation><cbc:AnnotationContent>${texto(n, 1000)}</cbc:AnnotationContent></cac:Annotation>`).join('')
    + '<cac:AccountingSupplierParty>'
    + parte({
      nombre: d.empresa.businessName, comercial: d.empresa.tradeName, nif: nifNacional(d.empresa.nif), iva: nifIva(d.empresa.nif, 'ES'),
      pais: 'ES', email: d.empresa.email, telefono: d.empresa.phone, dir: d.empresa,
    })
    + '</cac:AccountingSupplierParty>'
    + '<cac:AccountingCustomerParty>'
    + parte({
      nombre: d.cliente?.businessName || f.clientName, nif: paisCliente === 'ES' ? nifNacional(nifCliente) : limpiarNif(nifCliente),
      iva: ivaCliente, pais: paisCliente, email: d.cliente?.email,
      dir: d.cliente ?? { address: f.clientAddress },
    })
    + '</cac:AccountingCustomerParty>'
    + entrega
    + pago
    + ajustesDocumento
    + `<cac:TaxTotal><cbc:TaxAmount currencyID="EUR">${imp(m.cuotaTotal)}</cbc:TaxAmount>${desglose}</cac:TaxTotal>`
    + (retencion?.total ?? '')
    + '<cac:LegalMonetaryTotal>'
    + `<cbc:LineExtensionAmount currencyID="EUR">${imp(m.sumaLineas)}</cbc:LineExtensionAmount>`
    + `<cbc:TaxExclusiveAmount currencyID="EUR">${imp(m.baseTotal)}</cbc:TaxExclusiveAmount>`
    + `<cbc:TaxInclusiveAmount currencyID="EUR">${imp(m.totalConImpuestos)}</cbc:TaxInclusiveAmount>`
    + (m.descuentos ? `<cbc:AllowanceTotalAmount currencyID="EUR">${imp(m.descuentos)}</cbc:AllowanceTotalAmount>` : '')
    + (m.cargos ? `<cbc:ChargeTotalAmount currencyID="EUR">${imp(m.cargos)}</cbc:ChargeTotalAmount>` : '')
    + (m.redondeo ? `<cbc:PayableRoundingAmount currencyID="EUR">${imp(m.redondeo)}</cbc:PayableRoundingAmount>` : '')
    + `<cbc:PayableAmount currencyID="EUR">${imp(m.aPagar)}</cbc:PayableAmount>`
    + '</cac:LegalMonetaryTotal>'
    + (retencion?.linea ?? '')
    + lineas
    + '</Invoice>';
}

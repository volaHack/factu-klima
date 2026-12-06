import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Download, Eye, Lock, Minus, PencilOff, ShieldCheck, Trash2, X } from 'lucide-react';

import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import EstudioMotion from '@/components/public/estudio/EstudioMotion';
import Partido from '@/components/public/estudio/Partido';
import { PLANS } from '@/lib/plans';
import { TITULAR } from '@/lib/legal/datos';
import s from './para-gestorias.module.css';

/**
 * /para-gestorias — LA PÁGINA PARA GESTORÍAS Y ASESORÍAS
 *
 * A donde lleva el QR de la hoja que se deja en las gestorías, y la que
 * debe salir en Google a quien busque un programa VeriFactu para llevar a
 * sus clientes.
 *
 * Con el lenguaje de la portada (EstudioMotion: titulares que suben, la
 * frase que se entinta, el libro diario que se asienta y cuadra, lo viejo
 * que se tacha) y enseñando el producto en vez de describirlo: arriba, el
 * panel de la gestoría con su cartera; en medio, el diario como lo recibe
 * su programa de contabilidad.
 *
 * Todo lo que dice es lo que la gestoría tiene de verdad (lib/gestoria,
 * lib/gestoriaLibros y lib/paqueteGestoria): solo lectura, el resumen del
 * 420/303 por trimestre, emitidas, recibidas y gastos, la contabilidad de
 * la empresa y el paquete del trimestre en CSV. Las empresas del panel de
 * ejemplo son inventadas y así se dice.
 *
 * Es estática: no lee la sesión ni la base de datos. El botón lleva al
 * alta con `next=/gestoria`, así que quien se registra desde aquí cae en
 * su panel y no en el alta de una empresa que no va a facturar.
 */
export const metadata: Metadata = {
  title: 'Programa VeriFactu para gestorías y asesorías',
  description:
    'Tus clientes facturan con VeriFactu e IGIC en KlimaFacturas y tú ves sus libros en solo lectura: emitidas, ' +
    'recibidas, gastos, cobros, el 420 o el 303 del trimestre y el diario para A3, Sage o ContaSol.',
  alternates: { canonical: '/para-gestorias' },
  openGraph: {
    title: 'Para gestorías · KlimaFacturas',
    description: 'Tus clientes facturan con VeriFactu y tú ves sus libros sin pedírselos.',
    url: '/para-gestorias',
    type: 'website',
  },
};

const ALTA = '/login?modo=registro&next=/gestoria';
const DESDE = Math.min(...PLANS.map(p => p.priceMonthly));

/** El panel de ejemplo del héroe: empresas inventadas, estados reales del producto. */
const CARTERA = [
  { nombre: 'Panadería La Espiga', nif: 'B·····418', impuesto: 'IVA', estado: '303 del trimestre, calculado', nuevo: '12 facturas nuevas', tono: 'listo' },
  { nombre: 'Talleres Rivero', nif: 'B·····906', impuesto: 'IGIC', estado: '420 del trimestre, calculado', nuevo: '3 gastos nuevos', tono: 'listo' },
  { nombre: 'Frutería del Puerto', nif: '4·····27K', impuesto: 'IGIC', estado: 'Al día', nuevo: 'Cobros conciliados', tono: 'dia' },
  { nombre: 'Estudio Nómada', nif: 'B·····551', impuesto: 'IVA', estado: 'Te ha invitado hoy', nuevo: 'Pendiente de aceptar', tono: 'nuevo' },
] as const;

const ANTES = [
  'Pedir las facturas por correo y esperar a que lleguen',
  'Teclear cada factura en tu programa de contabilidad',
  'Cuadrar el IVA con los PDFs y los tickets delante',
  'Perseguir lo que falta la última semana del plazo',
  'Un Excel distinto en cada cliente',
];
const AHORA = [
  'Las ves en tu panel, al día, sin pedirlas',
  'El diario llega asentado: lo importas en A3, Sage o ContaSol',
  'El 303 o el 420 del trimestre, ya calculado con sus libros',
  'Lo que entra en el trimestre lo ves en cuanto entra',
  'El mismo formato en todos tus clientes',
];

const VES = [
  { titulo: 'Emitidas, recibidas y gastos', texto: 'Los libros del ejercicio de cada empresa, con los mismos criterios que los registros: ni borradores ni albaranes, y las recibidas por su fecha de registro.' },
  { titulo: 'El trimestre, ya calculado', texto: 'Lo repercutido, lo deducible y el resultado de cada trimestre: el 420 con IGIC en Canarias, el 303 con IVA en la península. Las mismas cifras que ve tu cliente.' },
  { titulo: 'Su contabilidad, entera', texto: 'Libro diario, mayor, sumas y saldos, pérdidas y ganancias y balance, generados con sus datos según el Plan General Contable de PYMES.' },
  { titulo: 'El paquete del trimestre', texto: 'Emitidas, recibidas, gastos, el resumen del impuesto y lo cobrado, en CSV que se abren con Excel y con nombres que se entienden solos.' },
  { titulo: 'El diario para tu programa', texto: 'Asientos con subcuentas de 8 cifras, una por cliente y proveedor, listos para importar en A3, Sage o ContaSol sin teclear nada.' },
  { titulo: 'Facturas que no se tocan', texto: 'Cada factura sale sellada con su huella y encadenada a la anterior, con su QR. Lo que revisas es lo que se registró, sin versiones paralelas.' },
];

/** Ejemplo del diario: una venta y una compra, ya asentadas (importes que cuadran). */
const ASIENTOS = [
  {
    n: 31, fecha: '03/02', concepto: 'Factura F-2026-0031 · Hostal Mirador',
    lineas: [
      { cuenta: '43000012', nombre: 'Hostal Mirador', debe: '1.210,00', haber: '' },
      { cuenta: '70000000', nombre: 'Ventas de mercaderías', debe: '', haber: '1.000,00' },
      { cuenta: '47700021', nombre: 'H.P. IVA repercutido 21 %', debe: '', haber: '210,00' },
    ],
  },
  {
    n: 32, fecha: '05/02', concepto: 'Recibida 2026/118 · Harinas del Sur',
    lineas: [
      { cuenta: '60000000', nombre: 'Compras de mercaderías', debe: '150,00', haber: '' },
      { cuenta: '47200010', nombre: 'H.P. IVA soportado 10 %', debe: '15,00', haber: '' },
      { cuenta: '40000005', nombre: 'Harinas del Sur', debe: '', haber: '165,00' },
    ],
  },
];
const importe = (texto: string) => (texto ? Number(texto.replace(/\./g, '').replace(',', '.')) : undefined);

const PASOS = [
  { titulo: 'Creas tu cuenta de gestoría', texto: 'Con el correo con el que trabajas. Dos minutos, sin instalar nada.' },
  { titulo: 'Tu cliente te invita', texto: 'Desde Ajustes → Tu gestoría, con tu correo. Desde tu panel le mandas el mensaje para pedírselo, también por WhatsApp.' },
  { titulo: 'Abres sus libros', texto: 'Aceptas la invitación y la empresa aparece en tu cartera, con su nombre, su NIF y su trimestre.' },
];

const PERMISOS = [
  { icono: Eye, texto: 'Ver sus libros y su contabilidad', si: true },
  { icono: Download, texto: 'Descargar el trimestre y el diario', si: true },
  { icono: PencilOff, texto: 'Emitir o cambiar facturas', si: false },
  { icono: Trash2, texto: 'Borrar nada', si: false },
];

const SIN_RIESGO = [
  'Tu cliente te da el acceso con tu correo y te lo retira cuando quiera.',
  'Sin contraseñas compartidas: entras con tu cuenta, no con la suya.',
  'Cada empresa solo alcanza sus propios datos: lo impone la base de datos, no una pantalla.',
  'Sus datos son suyos: descarga una copia completa cuando quiera.',
];

const PREGUNTAS = [
  {
    p: '¿Cuánto le cuesta a la gestoría?',
    r: 'Durante el lanzamiento, nada. Después, 15 € al mes por cada empresa que lleves, desde 3 empresas, y 12 € a partir de la décima. Te avisaremos antes de empezar a cobrar.',
  },
  {
    p: '¿Puedo emitir facturas en nombre de mi cliente?',
    r: 'No. El acceso de gestoría es de solo lectura: ves y descargas, pero las facturas las emite tu cliente. Así cada registro VeriFactu sale de quien factura y tú no asumes nada que no es tuyo.',
  },
  {
    p: '¿Sustituye a A3, Sage o ContaSol?',
    r: 'No. KlimaFacturas es el programa con el que factura tu cliente. Tú sigues con el tuyo: te llevas el diario en CSV, preparado para importarlo.',
  },
  {
    p: '¿Sirve para clientes de la península?',
    r: 'Sí. Para una empresa de Canarias verás el resumen del 420 con IGIC; para una de la península, el del 303 con IVA. Lo decide la configuración de cada empresa.',
  },
  {
    p: '¿Cuándo tienen que pasar mis clientes a VeriFactu?',
    r: 'El 6 de octubre de 2028, sociedades y autónomos por igual: el Real Decreto-ley 43/2026 lo aplazó para que coincida con la factura electrónica obligatoria entre empresas. Quien facture más de 8 millones al año tendrá la factura electrónica un año antes, el 6 de octubre de 2027.',
  },
];

export default function ParaGestorias() {
  return (
    // `home`: la barra de arriba va transparente sobre el héroe en vino y pasa
    // a papel al salir de él, como en la portada (SiteNav, [data-nav-oscura]).
    <div className={`site-page home ${s.page}`}>
      <EstudioMotion />
      <SiteNav />

      {/* ───────────────────────── Héroe ─────────────────────────
          En vino, como la cadena de la portada: la barra de arriba pasa a
          letra clara (`data-nav-oscura`). A la derecha, el panel de la
          gestoría: lo que se va a encontrar, no una promesa. */}
      <header className={s.heroe} data-nav-oscura>
        <div className={s.heroeInner}>
          <div className={s.heroeCopia}>
            <p className={s.antetitulo} data-llega style={{ '--llega': '0ms' } as React.CSSProperties}>Para gestorías y asesorías</p>
            <Partido as="h1" entrada="carga" className={s.titulo} texto={'Tus clientes facturan.\nTú tienes sus libros\n*sin pedirlos*.'} />
            <p className={s.lead} data-llega style={{ '--llega': '260ms' } as React.CSSProperties}>
              Antes de octubre de 2028 tus clientes tendrán que facturar con VeriFactu y te preguntarán qué programa
              usar. Con KlimaFacturas cada uno te invita con tu correo y tú consultas sus libros, su trimestre y su
              contabilidad desde tu panel. Desde hoy.
            </p>
            <div className={s.acciones} data-llega style={{ '--llega': '380ms' } as React.CSSProperties}>
              <Link className="btn-primary btn-lg" href={ALTA} data-iman>
                Crear mi cuenta de gestoría <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a className="btn-ghost-light btn-lg" href="#libro" data-iman>Ver el diario</a>
            </div>
            <p className={s.meta} data-llega style={{ '--llega': '480ms' } as React.CSSProperties}>
              Sin coste para la gestoría durante el lanzamiento · Solo lectura · Sin instalar nada
            </p>
          </div>

          <figure className={s.panel} aria-label="Ejemplo del panel de la gestoría, con empresas inventadas" data-llega style={{ '--llega': '320ms' } as React.CSSProperties}>
            <div className={s.panelBarra}>
              <span className={s.panelPuntos} aria-hidden="true"><i /><i /><i /></span>
              <span className={s.panelRuta}>klimafacturas.com/gestoria</span>
            </div>
            <div className={s.panelCab}>
              <div>
                <strong>Tu cartera</strong>
                <span>{CARTERA.length} empresas · 1T 2026</span>
              </div>
              <span className={s.panelSolo}><Lock size={12} aria-hidden="true" /> Solo lectura</span>
            </div>
            <ul className={s.panelLista}>
              {CARTERA.map(e => (
                <li key={e.nombre} className={s.panelFila}>
                  <span className={s.panelInicial} aria-hidden="true">{e.nombre.slice(0, 1)}</span>
                  <span className={s.panelEmpresa}>
                    <b>{e.nombre}</b>
                    <small>{e.nif} · {e.impuesto}</small>
                  </span>
                  <span className={s.panelEstado}>
                    <em className={s[`tono_${e.tono}`]}>{e.estado}</em>
                    <small>{e.nuevo}</small>
                  </span>
                </li>
              ))}
            </ul>
            <div className={s.panelPie}>
              <span><Download size={13} aria-hidden="true" /> Diario CSV · A3 · Sage · ContaSol</span>
            </div>
            <figcaption className={s.panelNota}>Ejemplo con empresas inventadas</figcaption>
          </figure>
        </div>

        {/* Real Decreto-ley 43/2026: VeriFactu pasa a la fecha de la factura
            electrónica obligatoria entre empresas (RD 238/2026), que llega un
            año antes a quien factura más de 8 millones. */}
        <dl className={s.fechas}>
          <div>
            <dt data-descifra>6 OCT 2027</dt>
            <dd>Factura electrónica para quien factura más de 8 M€</dd>
          </div>
          <div>
            <dt data-descifra>6 OCT 2028</dt>
            <dd>VeriFactu y factura electrónica, para todos</dd>
          </div>
        </dl>
      </header>

      {/* ────────────────────── La frase ────────────────────── */}
      <section className="home-manifiesto">
        <Partido
          as="p"
          entrada="tinta"
          className="home-manifiesto-texto"
          texto="Cada trimestre, la misma escena: fotos de tickets por correo, un Excel a medias y facturas que alguien vuelve a teclear. Con tus clientes en KlimaFacturas, esa escena *se acaba*."
        />
      </section>

      {/* ────────────────── Antes y ahora ──────────────────
          Al bajar, cada costumbre del trimestre se tacha y se enciende la
          que la sustituye, fila a fila (EstudioMotion, [data-tacha]). */}
      <section className={s.bloque}>
        <Partido className={`home-h2 ${s.h2}`} texto="El trimestre, *antes y ahora*" />
        <div className={s.antes} data-tacha="" data-sube="">
          <div className={s.antesCol}>
            <h3>Como se hace hoy</h3>
            <ul data-tacha-de="">
              {ANTES.map(t => (
                <li key={t} className={s.antesNo}><Minus size={16} aria-hidden="true" /><span><span className={s.tachable}>{t}</span></span></li>
              ))}
            </ul>
          </div>
          <div className={s.antesCol}>
            <h3>Con tus clientes en KlimaFacturas</h3>
            <ul data-tacha-a="">
              {AHORA.map(t => (
                <li key={t} className={s.antesSi}><Check size={16} aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ─────────────── Lo que ves de cada cliente ─────────────── */}
      <section className={s.bloque}>
        <Partido className={`home-h2 ${s.h2}`} texto="Lo que ves de *cada cliente*" />
        <p className={`home-lead ${s.leadSeccion}`} data-sube>
          Lo mismo que ve tu cliente en su programa, sacado de los mismos cálculos: si los dos miráis el mismo
          trimestre, veis las mismas cifras.
        </p>
        <ol className={s.ficha} data-reglas="">
          {VES.map((v, i) => (
            <li key={v.titulo} className={s.fichaItem}>
              <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
              <h3>{v.titulo}</h3>
              <p>{v.texto}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ──────────────────── El libro diario ────────────────────
          El mismo gesto que la portada ([data-libro]): las filas se
          asientan, las cifras corren y el sello «cuadrado» cae al final. */}
      <section className={`home-conta ${s.conta}`} id="libro">
        <div className="home-conta-copy">
          <Partido className="home-h2" texto="El diario llega *asentado*" />
          <p className="home-lead" data-sube>
            Cada factura, compra, gasto y cobro de tu cliente genera su asiento en el momento en que ocurre. Tú no
            tecleas: descargas el diario y lo importas en tu programa de contabilidad.
          </p>
          <dl className="home-conta-lista" data-sube="hijos">
            <div><dt>Subcuentas de 8 cifras</dt><dd>Una por cliente y una por proveedor, con su nombre: el mayor de cada uno sale solo.</dd></div>
            <div><dt>Para A3, Sage o ContaSol</dt><dd>En CSV preparado para importar, sin reordenar columnas ni retocar importes.</dd></div>
            <div><dt>Cuadra, y lo comprueba</dt><dd>El programa revisa que diario y balance cuadren y que el impuesto coincida con el del trimestre.</dd></div>
          </dl>
        </div>

        <figure className="home-conta-libro" aria-label="Ejemplo del libro diario: una venta y una compra" data-libro>
          <figcaption>Libro diario · Panadería La Espiga · ejemplo</figcaption>
          {ASIENTOS.map(a => (
            <div key={a.n} className="home-conta-asiento">
              <p className="home-conta-asiento-cab"><span>Nº {a.n}</span><span>{a.fecha}</span><span>{a.concepto}</span></p>
              <table>
                <tbody>
                  {a.lineas.map(l => (
                    <tr key={l.cuenta + l.debe + l.haber}>
                      <td className="home-conta-cuenta">{l.cuenta}</td>
                      <td>{l.nombre}</td>
                      <td className="home-conta-num" data-cifra={importe(l.debe)}>{l.debe}</td>
                      <td className="home-conta-num" data-cifra={importe(l.haber)}>{l.haber}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="home-conta-cuadra">Debe = Haber · cuadrado</p>
        </figure>
      </section>

      {/* ──────────────────── Cómo funciona ──────────────────── */}
      <section className={s.bloque}>
        <Partido className={`home-h2 ${s.h2}`} texto="En marcha en *tres pasos*" />
        <ol className={s.pasos} data-reglas="">
          {PASOS.map((p, i) => (
            <li key={p.titulo} className={s.paso}>
              <span className={s.pasoNum}>{i + 1}</span>
              <h3>{p.titulo}</h3>
              <p>{p.texto}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ─────────────────── Sin riesgo (en vino) ─────────────────── */}
      <section className={s.riesgo} data-nav-oscura>
        <div className={s.riesgoInner}>
          <div className={s.riesgoCopia}>
            <Partido className="home-h2 home-h2--light" texto={'Ves todo.\nNo puedes *tocar nada*.'} />
            <p data-sube>
              El acceso de gestoría es de solo lectura por diseño: cada registro VeriFactu sale de quien factura, y tú
              no asumes nada que no es tuyo.
            </p>
            <ul className={s.riesgoLista} data-sube="hijos">
              {SIN_RIESGO.map(t => (
                <li key={t}><ShieldCheck size={17} aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </div>
          <div className={s.permisos} data-sube data-foco="luz">
            <p className={s.permisosTitulo}>Lo que puede tu cuenta de gestoría</p>
            <ul>
              {PERMISOS.map(({ icono: Icono, texto, si }) => (
                <li key={texto} className={si ? s.permisoSi : s.permisoNo}>
                  <Icono size={17} aria-hidden="true" />
                  <span>{texto}</span>
                  <b aria-label={si ? 'Sí' : 'No'}>{si ? <Check size={16} /> : <X size={16} />}</b>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ──────────────────── Lo que ofrecemos ──────────────────── */}
      <section className={s.bloque}>
        <Partido className={`home-h2 ${s.h2}`} texto="Lo que te *ofrecemos*" />
        <div className={s.oferta} data-sube="hijos">
          <article className={`${s.ofertaTarjeta} ${s.ofertaPrincipal}`} data-foco="luz">
            <p className={s.ofertaEtiqueta}>Para tu gestoría</p>
            <p className={s.ofertaPrecio}><strong>0 €</strong> durante el lanzamiento</p>
            <p className={s.ofertaDespues}>Después, 15 € al mes por empresa desde 3, y 12 € desde la décima. Te avisamos antes de empezar a cobrar.</p>
            <Link className="btn-primary btn-lg" href={ALTA} data-iman>
              Crear mi cuenta de gestoría <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </article>
          <article className={s.ofertaTarjeta} data-foco="luz">
            <p className={s.ofertaEtiqueta}>Para tus clientes</p>
            <ul className={s.ofertaLista}>
              <li><Check size={16} aria-hidden="true" /><span><b>Les dejamos la cuenta montada</b> a los que nos mandes: sus datos, sus clientes y su primera factura.</span></li>
              <li><Check size={16} aria-hidden="true" /><span>Planes desde <b>{DESDE} € al mes</b>, sin permanencia y con el programa completo en todos.</span></li>
              <li><Check size={16} aria-hidden="true" /><span><b>Trato directo:</b> nos escribes y te responde una persona.</span></li>
            </ul>
            <Link className={s.enlace} href="/precios">Ver los precios <ArrowRight size={15} aria-hidden="true" /></Link>
          </article>
        </div>
      </section>

      {/* ──────────────────── Preguntas ──────────────────── */}
      <section className={s.bloque}>
        <Partido className={`home-h2 ${s.h2}`} texto="Preguntas de *gestorías*" />
        <div className={s.preguntas} data-sube="hijos">
          {PREGUNTAS.map(q => (
            <details key={q.p} className={s.pregunta}>
              <summary>{q.p}<span className={s.preguntaMas} aria-hidden="true" /></summary>
              <p>{q.r}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ──────────────────── Cierre ──────────────────── */}
      <section className={`home-cierre ${s.cierre}`}>
        <div className="home-cierre-inner" data-acerca>
          <Partido texto={'Deja de pedir archivos\n*cada trimestre*.'} />
          <p data-sube>Tu cuenta de gestoría, sin coste durante el lanzamiento. Solo lectura y sin instalar nada.</p>
          <div className="home-cierre-actions">
            <Link href={ALTA} className="btn-primary btn-lg" data-iman>
              Crear mi cuenta de gestoría
            </Link>
            <a href={`mailto:${TITULAR.email}?subject=${encodeURIComponent('Soy una gestoría')}`} className="btn-ghost-light btn-lg" data-iman>
              Escríbenos
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

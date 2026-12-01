import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import { PLANS } from '@/lib/plans';
import { TITULAR } from '@/lib/legal/datos';
import s from './para-gestorias.module.css';

/**
 * /para-gestorias — LA PÁGINA PARA GESTORÍAS Y ASESORÍAS
 *
 * A donde lleva el QR de la hoja que se deja en las gestorías, y la que
 * debe salir en Google a quien busque un programa VeriFactu para llevar
 * a sus clientes. Cuenta lo que la gestoría ve de verdad (lib/gestoria y
 * lib/gestoriaLibros: solo lectura, el resumen del 420/303, los libros en
 * CSV y el diario para A3, Sage o ContaSol) y lo que cuesta, con las
 * mismas cifras que la tarjeta «Gestoría» de /precios.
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

const VES = [
  {
    titulo: 'Sus libros al día, sin pedírselos',
    texto: 'Facturas emitidas y recibidas, gastos y cobros de cada empresa, siempre actualizados. Sin esperar al correo de final de trimestre.',
  },
  {
    titulo: 'El trimestre, ya calculado',
    texto: 'Lo que lleva el modelo 420 (IGIC) o el 303 (IVA), trimestre a trimestre, y los libros del año en CSV que se abren con Excel.',
  },
  {
    titulo: 'El diario, listo para tu programa',
    texto: 'Asientos con subcuentas de 8 cifras, una por cliente y proveedor, que importan A3, Sage o ContaSol sin teclear nada.',
  },
];

const PASOS = [
  { titulo: 'Creas tu cuenta de gestoría', texto: 'Con el correo con el que trabajas. Son dos minutos.' },
  { titulo: 'Tu cliente te invita', texto: 'Desde Ajustes → Tu gestoría, escribiendo tu correo. Desde tu panel le mandas el mensaje para pedírselo.' },
  { titulo: 'Abres sus libros', texto: 'Aceptas la invitación y cada empresa aparece en tu panel, con su nombre y su NIF.' },
];

const SIN_RIESGO = [
  'Solo lectura: nunca emites, cambias ni borras nada en nombre de tu cliente.',
  'Tu cliente te da el acceso con tu correo y te lo retira cuando quiera.',
  'Sin contraseñas compartidas y sin programas que instalar.',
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
    <div className={`site-page ${s.page}`}>
      <SiteNav />

      <main className={s.main}>
        <section className={s.hero} aria-labelledby="gestorias-titulo">
          <p className={s.antetitulo}>Para gestorías y asesorías</p>
          <h1 id="gestorias-titulo" className={s.titulo}>
            Tus clientes facturan. Tú ves sus libros <em className="accent-serif">sin pedírselos.</em>
          </h1>
          <p className={s.lead}>
            Antes de octubre de 2028 tus clientes tendrán que facturar con VeriFactu y te preguntarán qué programa
            usar. Con KlimaFacturas, cada uno te invita con tu correo y tú consultas sus libros desde tu panel, desde hoy.
          </p>
          <div className={s.acciones}>
            <Link className={s.botonPri} href={ALTA}>
              Crear mi cuenta de gestoría <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a className={s.botonSec} href={`mailto:${TITULAR.email}?subject=${encodeURIComponent('Soy una gestoría')}`}>
              Escríbenos
            </a>
          </div>
          <p className={s.notaHero}>Sin coste para la gestoría durante el lanzamiento.</p>

          {/* Real Decreto-ley 43/2026: VeriFactu pasa a la fecha de la factura
              electrónica obligatoria entre empresas (RD 238/2026), que
              llega un año antes a quien factura más de 8 millones. */}
          <dl className={s.fechas}>
            <div>
              <dt>6 oct 2028</dt>
              <dd>VeriFactu y factura electrónica</dd>
            </div>
            <div>
              <dt>6 oct 2027</dt>
              <dd>Factura electrónica, más de 8 M€</dd>
            </div>
          </dl>
        </section>

        <section className={s.bloque} aria-labelledby="ves-titulo">
          <h2 id="ves-titulo" className={s.h2}>Lo que ves de cada cliente</h2>
          <ol className={s.tres}>
            {VES.map((v, i) => (
              <li key={v.titulo} className={s.punto}>
                <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                <h3 className={s.h3}>{v.titulo}</h3>
                <p>{v.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={s.bloque} aria-labelledby="pasos-titulo">
          <h2 id="pasos-titulo" className={s.h2}>Cómo funciona</h2>
          <ol className={s.pasos}>
            {PASOS.map((p, i) => (
              <li key={p.titulo} className={s.paso}>
                <span className={s.pasoNum}>Paso {i + 1}</span>
                <h3 className={s.h3}>{p.titulo}</h3>
                <p>{p.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={`${s.bloque} ${s.dos}`}>
          <div>
            <h2 className={s.h2}>Sin riesgo para ti</h2>
            <ul className={s.lista}>
              {SIN_RIESGO.map(t => (
                <li key={t}><Check size={16} aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </div>
          <div className={s.oferta}>
            <h2 className={s.h2}>Lo que te ofrecemos</h2>
            <ul className={s.ofertaLista}>
              <li><b>Tu cuenta de gestoría, sin coste</b> durante el lanzamiento.</li>
              <li><b>A los clientes que nos mandes, les dejamos la cuenta montada:</b> sus datos, sus clientes y su primera factura.</li>
              <li><b>Trato directo:</b> nos escribes y te responde una persona.</li>
            </ul>
            <p className={s.ofertaNota}>
              Para tus clientes, planes desde {DESDE} € al mes, sin permanencia y con el programa completo en todos.{' '}
              <Link href="/precios">Ver los precios</Link>
            </p>
          </div>
        </section>

        <section className={s.bloque} aria-labelledby="preguntas-titulo">
          <h2 id="preguntas-titulo" className={s.h2}>Preguntas de gestorías</h2>
          <div className={s.preguntas}>
            {PREGUNTAS.map(q => (
              <details key={q.p} className={s.pregunta}>
                <summary>{q.p}</summary>
                <p>{q.r}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={s.cierre}>
          <h2 className={s.cierreTitulo}>Deja de pedir archivos cada trimestre.</h2>
          <div className={s.acciones}>
            <Link className={s.botonPri} href={ALTA}>
              Crear mi cuenta de gestoría <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link className={s.botonSec} href="/precios">Ver los precios</Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

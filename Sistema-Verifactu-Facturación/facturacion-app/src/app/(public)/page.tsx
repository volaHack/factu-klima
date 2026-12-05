'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';

import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import ChainDemo from '@/components/public/ChainDemo';
import Cinta from '@/components/public/Cinta';
import EstudioMotion from '@/components/public/estudio/EstudioMotion';
import Partido from '@/components/public/estudio/Partido';
import Tiras from '@/components/public/estudio/Tiras';
import Comprobador from '@/components/public/Comprobador';
import BarraCta from '@/components/public/BarraCta';
import { useOrigenDeVisita } from '@/components/public/useOrigenDeVisita';
import { conOrigen, origenDeBoton } from '@/lib/captacion/origen';
import { MULTA_TENENCIA } from '@/lib/captacion/comprobador';
import { ANNUAL_MONTHS_FREE, PLAN_MOSTRADOR, PLANS } from '@/lib/plans';
import { FECHA_VERIFACTU_TEXTO } from '@/lib/ventas/solicitudes';

/* ------------------------------------------------------------------ *
 * Home.
 *
 * La versión anterior era la landing modal de SaaS: héroe centrado,
 * barra de cuatro cifras, tres tarjetas iguales, rejilla de seis iconos
 * redondeados, tres testimonios y FAQ. Además arrastraba la paleta del
 * diseño viejo en estilos en línea — esmeralda #10b981, morado #a855f7,
 * rosa #ec4899, ámbar, y una sombra negra al 50 % — sobre el sistema
 * blush/vino actual, y las rejillas iban fijas a `repeat(3, 1fr)`, así
 * que por debajo de 700px la página se salía de la pantalla.
 *
 * Esta parte del objeto físico de la marca, que es el que ya había
 * encontrado /instalar: el papel. El mostrador, el rollo de tickets, la
 * factura sellada. Una sola familia de color (blush · vino · rosa), una
 * fotografía que manda en el héroe y, en el centro de la página, la
 * cadena de huellas funcionando de verdad en vez de contada.
 *
 * El héroe va clavado (`.hero-scene` alta, `.home-hero` en `sticky`)
 * mientras el rollo se paga hacia abajo y va imprimiendo registros. El
 * gesto lo hace entero la CSS con `animation-timeline`; ver `Cinta`.
 *
 * Del héroe para abajo el movimiento es de estudio, y lo lleva entero
 * `EstudioMotion` (Lenis + GSAP) leyendo los `data-*` de este marcado:
 * titulares que suben palabra a palabra, una frase que se entinta al
 * leerla, la cámara que recorre el mostrador en «Tres oficios», el libro
 * diario que se asienta y cuadra, las capacidades en un riel horizontal
 * y la foto del mercado que se abre a sangre. Sin JavaScript, o con
 * `prefers-reduced-motion`, todo eso es una página quieta y completa.
 * ------------------------------------------------------------------ */

const PRECIO_ENTRADA = Math.min(...PLANS.map((p) => p.priceMonthly));
/** «dos», como en la página de Precios. */
const MESES_GRATIS = ['cero', 'un', 'dos', 'tres', 'cuatro'][ANNUAL_MONTHS_FREE] ?? String(ANNUAL_MONTHS_FREE);

const NORMAS = [
  {
    ref: 'Ley 11/2021',
    titulo: 'Se acabó el software de doble uso',
    texto: 'Un programa de facturación ya no puede permitir llevar dos cuentas ni borrar una venta sin dejar rastro. Ni el que lo vende ni el que lo usa.',
  },
  {
    ref: 'RD 1007/2023',
    titulo: 'Cada registro, íntegro y trazable',
    texto: 'Fija los requisitos que debe cumplir el sistema: integridad, conservación, accesibilidad, legibilidad, trazabilidad e inalterabilidad de cada registro de facturación.',
  },
  {
    ref: 'Orden HAC/1177/2024',
    titulo: 'Huella, encadenamiento y QR',
    texto: 'Concreta el formato técnico: cómo se calcula la huella de cada registro, cómo se encadena con el anterior y qué lleva el código QR impreso en la factura.',
  },
];

const OFICIOS = [
  {
    n: '01',
    // Dónde mira la cámara en la foto del mostrador (fracciones del
    // ancho y del alto) y cuánto se acerca. Ver EstudioMotion.
    camara: { x: 0.305, y: 0.655, s: 1.75, objeto: 'Rollo de tickets' },
    titulo: 'El mostrador',
    texto: 'Cobras en caja con el lector de códigos y los atajos F1–F5, entregas el ticket simplificado y cierras el arqueo al bajar la persiana. Si escaneas un código que no existe, das de alta el producto ahí mismo.',
  },
  {
    n: '02',
    camara: { x: 0.71, y: 0.61, s: 1.85, objeto: 'Facturas y albaranes' },
    titulo: 'La factura',
    texto: 'Emites, envías el PDF y ves de un vistazo quién te debe qué y desde cuándo. Cada emisión entra en la cadena en el mismo momento en que se guarda.',
  },
  {
    n: '03',
    camara: { x: 0.512, y: 0.645, s: 2.3, objeto: 'Datáfono' },
    titulo: 'El cobro',
    texto: 'La factura sale con su enlace de pago. El cliente revisa los conceptos, aprueba y paga con tarjeta o Bizum, y la factura se marca como pagada sin que tengas que tocarla.',
  },
];

const CAPACIDADES = [
  ['Informes fiscales', 'IVA e IRPF por trimestre, cuadrados al céntimo y exportables a Excel, CSV o PDF.'],
  ['Registro de eventos', 'Un histórico que no se puede editar, con informe de integridad descargable para el gestor.'],
  ['Certificado FNMT', 'Se guarda cifrado en tu propia cuenta; ni se comparte ni viaja en claro.'],
  ['Aislamiento por usuario', 'Row Level Security en la base de datos: cada cuenta sólo alcanza sus propias filas.'],
  ['Clientes y productos', 'Ficha con historial de facturas, estado de pago y alta rápida al escanear un código nuevo.'],
  ['Portal de aprobación', 'Un enlace público por pedido para que el cliente revise y confirme antes de que emitas.'],
];

/** El ejemplo de la sección de contabilidad: una factura y su cobro, ya asentados.
 *  Los importes van como texto (así se imprimen) y `importe()` los lee para
 *  que el libro pueda «correr» las cifras al asentarse. */
const ASIENTOS_EJEMPLO = [
  {
    n: 14, fecha: '14/01', concepto: 'Factura FAC-2026-0014 · Frutería Pepe',
    lineas: [
      { cuenta: '43000008', nombre: 'Frutería Pepe', debe: '991,27', haber: '' },
      { cuenta: '70000000', nombre: 'Ventas de mercaderías', debe: '', haber: '819,23' },
      { cuenta: '47700021', nombre: 'H.P. IVA repercutido 21 %', debe: '', haber: '172,04' },
    ],
  },
  {
    n: 15, fecha: '21/01', concepto: 'Cobro COB-2026-0003 · Frutería Pepe',
    lineas: [
      { cuenta: '57200000', nombre: 'Bancos c/c', debe: '991,27', haber: '' },
      { cuenta: '43000008', nombre: 'Frutería Pepe', debe: '', haber: '991,27' },
    ],
  },
];

const CONTABILIDAD = [
  ['Los libros de verdad', 'Libro diario, mayor, sumas y saldos, pérdidas y ganancias y balance de situación, con la estructura del Plan General Contable de PYMES.'],
  ['Cuadra sola, y lo comprueba', 'Cada vez que la abres revisa que el diario y el balance cuadren, que lo que te deben los clientes sea lo de las facturas pendientes y que el IVA coincida con el del 303.'],
  ['Tu gestoría la recibe en un clic', 'El diario sale en CSV con subcuentas de 8 cifras, una por cliente y proveedor: lo importan A3, Sage o ContaSol sin teclear nada.'],
];

const FAQS = [
  {
    // La misma fecha y la misma explicación que /info, /para-gestorias y
    // los correos (FECHA_VERIFACTU_TEXTO, RDL 43/2026). Es la pregunta que
    // más se busca, así que va la primera y abierta.
    q: '¿Cuándo es obligatorio Veri*Factu?',
    a: `El ${FECHA_VERIFACTU_TEXTO}, para sociedades y autónomos por igual: el Real Decreto-ley 43/2026 lo aplazó para que coincida con la factura electrónica obligatoria entre empresas. Mientras tanto ya puedes facturar así, y empezar antes te deja hacer el cambio con calma, sin las prisas de la última semana.`,
  },
  {
    // Ley 11/2021, que añadió el art. 201 bis a la LGT: 150.000 € por
    // ejercicio a quien fabrica o vende un programa que permite alterar
    // registros; 50.000 € por ejercicio a quien tiene uno sin certificar
    // o alterado (apartado 4). La certificación es la declaración
    // responsable del art. 13 del RD 1007/2023.
    q: '¿Qué pasa si mi programa no cumple?',
    a: `Tener un programa de facturación sin certificar, o uno alterado, se multa con ${MULTA_TENENCIA.toLocaleString('es-ES')} € por cada ejercicio (artículo 201 bis de la Ley General Tributaria). A quien fabrica o vende un programa que deja llevar dos cuentas o borrar ventas sin rastro, 150.000 €. Un programa adaptado se certifica con una declaración responsable que tiene que verse en el propio programa; la de KlimaFacturas está enlazada al pie de esta página.`,
  },
  {
    q: '¿Qué es la huella SHA-256 y por qué la exige la ley?',
    a: 'SHA-256 convierte el contenido de una factura en 64 caracteres. Cambia un céntimo y salen 64 caracteres completamente distintos. KlimaFacturas calcula la huella de cada factura incluyendo dentro la huella de la anterior, así que los registros quedan encadenados: alterar uno obliga a recalcular todos los que vinieron después, y eso es justo lo que una comprobación detecta.',
  },
  {
    // El envío no depende del plan: ni el código ni la base de datos lo
    // limitan a ninguno. Lo único que hace falta es el certificado digital.
    q: '¿KlimaFacturas envía mis facturas a la AEAT?',
    a: 'Sí, en todos los planes. Cada factura y cada ticket se sellan con su huella, se encadenan a la anterior y llevan su QR desde la primera. El envío de los registros a la AEAT (altas y anulaciones) se hace con tu certificado digital cargado en la cuenta: sin certificado, el sellado y el QR funcionan igual y lo único que queda pendiente es el envío.',
  },
  {
    q: '¿El TPV sirve para una tienda o un supermercado?',
    a: `Está pensado para venta en mostrador con pantalla táctil: lector de código de barras, atajos de teclado F1–F5, venta libre para lo que no está en catálogo, ticket simplificado y apertura y cierre de caja con su informe de arqueo. Va incluido en Básico, Pro y Sin límite, donde cada ticket cuenta como una factura de tu límite mensual. Si vendes sobre todo en mostrador, existe además el plan ${PLAN_MOSTRADOR.name} (${PLAN_MOSTRADOR.priceMonthly} €/mes): tickets ilimitados, pero solo el mostrador, sin el resto del programa. Los detalles están en Precios.`,
  },
  {
    // Lo que dice el código (storage.ts, «sin conexión no se emite», fijado
    // por storage.emisionSegura.test.ts): sin red se prepara y se aparca,
    // pero emitir y cobrar un ticket necesita al servidor.
    q: '¿Y si me quedo sin conexión?',
    a: 'La app se abre sin internet y puedes seguir preparando el trabajo, pero emitir necesita conexión. KlimaFacturas es una PWA con base de datos en el propio dispositivo: sin línea consultas tus clientes, artículos y facturas, preparas facturas (como borrador), presupuestos, pedidos y albaranes y, en el TPV, montas el ticket y aparcas la venta. Todo eso se guarda en el dispositivo y sube solo, en orden y sin duplicar, cuando vuelve la conexión. Lo que no se puede sin conexión es emitir una factura ni cobrar un ticket: la huella y el registro Veri*Factu los genera el servidor en el momento de emitir, así que la factura espera como borrador y la venta, aparcada, hasta que hay red.',
  },
  {
    q: '¿Lleva también la contabilidad?',
    a: 'Sí, y sin trabajo extra. Cada factura, compra, gasto, cobro y venta del TPV genera su asiento en el Plan General Contable en el momento en que ocurre. Tienes libro diario, mayor, sumas y saldos, pérdidas y ganancias y balance, y el diario se exporta para tu gestoría. Las nóminas con su Seguridad Social, las amortizaciones y los préstamos se dan de alta una vez y se apuntan solos cada mes.',
  },
  {
    // Igual que en Precios: lo que se devuelve al cancelar un plan anual
    // depende de la configuración de Stripe y no se puede comprobar desde
    // el código, así que no se promete.
    q: '¿Hay permanencia?',
    a: `No. Pagas mes a mes, o el año entero con ${MESES_GRATIS} meses gratis, y cancelas cuando quieras desde el portal de pagos.`,
  },
  {
    // Lo que admite Importar (src/app/(app)/importar): .xlsx, .xls, .csv y
    // .txt, leídos en el navegador; la lista de programas es la suya.
    q: '¿Puedo traerme mis clientes y productos del programa que uso ahora?',
    a: 'Sí. Exportas un Excel o un CSV desde Holded, Contasimple, Factusol, ISECAN, Quipu, Sage, Anfix, Billin o tu propia hoja de cálculo y, en Importar, ves fila a fila qué entra, qué ya tenías y qué tiene un problema antes de crear nada. El archivo se lee en tu navegador: no se sube a ningún servidor.',
  },
  {
    q: '¿Tengo que instalar algo?',
    a: 'No hace falta pasar por Google Play ni por la App Store: se instala desde el navegador en Android, iPhone y Windows, y para Windows además hay instalador .exe. En /instalar tienes el código QR y los pasos de tu dispositivo.',
  },
];

/** «991,27» → 991.27; vacío → nada (la celda del haber en una línea del debe). */
const importe = (texto: string) => (texto ? Number(texto.replace(/\./g, '').replace(',', '.')) : undefined);

/** Las preguntas, también para Google (FAQPage). `<` escapado: nunca cierra el <script>. */
const FAQ_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
}).replace(/</g, '\\u003c');

export default function HomePage() {
  const [abierta, setAbierta] = useState<number | null>(0);
  // De dónde viene la visita (Instagram, Google, un anuncio…), para que cada
  // botón lo lleve a /info y al alta. Ver lib/captacion/origen.ts: no se
  // guarda nada en el navegador.
  const fuente = useOrigenDeVisita();
  const registro = (lugar: string) => conOrigen('/login?modo=registro', origenDeBoton(lugar, fuente));
  const info = (lugar: string) => conOrigen('/info', origenDeBoton(lugar, fuente));

  return (
    <div className="site-page home">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_LD }} />
      <EstudioMotion />
      <SiteNav />

      {/* ───────────────────────── Héroe ─────────────────────────
          `.hero-scene` sólo existe para dar recorrido: es el alto que
          consume el héroe clavado mientras se imprime la cinta. Sin
          soporte de scroll-driven animations la CSS la deja en `auto` y
          esto vuelve a ser un héroe normal de una pantalla. */}
      <div className="hero-scene" data-nav-oscura>
        <header className="home-hero">
          <div className="home-hero-foto">
            <picture>
              <source
                media="(max-width: 640px)"
                srcSet="/img/mostrador-760.webp 760w, /img/mostrador-1200.webp 1200w"
                sizes="100vw"
              />
              <img
                className="home-hero-img"
                src="/img/mostrador-1920.webp"
                srcSet="/img/mostrador-1200.webp 1200w, /img/mostrador-1920.webp 1920w"
                sizes="100vw"
                alt="Un rollo de tickets recién impreso cae por el borde de un mostrador de madera mientras unas manos lo separan, en la luz de media tarde de una tienda de barrio."
                width={1920}
                height={1080}
                fetchPriority="high"
                decoding="async"
              />
            </picture>
            <div className="home-hero-scrim" />
          </div>

          <div className="home-hero-inner">
            <div className="home-hero-copy">
              <Partido as="h1" entrada="carga" className="home-hero-title" texto={'Una factura que ya no\nse puede *tocar*.'} />
              <p className="home-hero-lead">
                Cada factura sale sellada con su huella SHA-256 y encadenada a la
                anterior. Si alguien toca un importe, la rotura queda a la vista.
              </p>
              {/* «Crear cuenta» llevaba a /login, que se abre en «Iniciar
                  sesión»: quien venía a registrarse se encontraba el formulario
                  de entrar. Ahora abre ya en el alta (?modo=registro).
                  El segundo botón es para quien aún no está decidido: en vez
                  de una demostración técnica, la duda que trae («¿lo mío
                  vale?»), resuelta en treinta segundos más abajo. */}
              <div className="home-hero-actions">
                <Link href={registro('heroe')} className="btn-primary btn-lg" data-iman>
                  Crear cuenta gratis
                </Link>
                <a href="#comprobador" className="btn-ghost-light btn-lg" data-iman>
                  ¿Tu programa cumple?
                </a>
              </div>
              <p className="home-hero-meta">
                Crear la cuenta es gratis y no pide tarjeta. Planes desde {PRECIO_ENTRADA} € al mes, sin permanencia.
                Listo para Veri*Factu.
              </p>
            </div>

            <Cinta />
            <p className="oculto-visualmente">
              Al lado del texto se imprime un rollo con cinco registros de ejemplo. Cada
              uno lleva la huella SHA-256 del anterior, y la cadena entera se puede
              comprobar más abajo, en «Rompe la cadena».
            </p>
          </div>
        </header>
      </div>

      {/* El rollo del héroe sigue corriendo al salir de él. */}
      <Tiras />

      {/* ─────────────────── Lo que pide la norma ─────────────────── */}
      <section className="home-norma">
        <Partido className="home-h2 home-norma-title" texto="Lo que pide la *norma*, en tres líneas" />
        <ul className="home-norma-list">
          {NORMAS.map((n) => (
            <li key={n.ref}>
              <span className="home-norma-ref">{n.ref}</span>
              <h3>{n.titulo}</h3>
              <p>{n.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ─────────────────── ¿Tu programa cumple? ───────────────────
          Justo después de la norma: quien acaba de leer lo que pide la ley
          se pregunta si lo suyo vale. Tres o cuatro toques y lo sabe, sin
          dejar el correo (ver lib/captacion/comprobador.ts). */}
      <section id="comprobador" className="home-comprobador">
        <div className="home-comprobador-copy">
          <p className="home-comprobador-eyebrow">Comprobador · 30 segundos</p>
          <Partido className="home-h2" texto={'¿Lo que usas hoy\npara facturar *cumple*?'} />
          <p className="home-lead" data-sube>
            Unas preguntas de un toque y te decimos si tu forma de facturar vale para Veri*Factu y qué hacer si no.
            Sin dejar el correo.
          </p>
        </div>
        <Comprobador fuente={fuente} />
        {/* Después del comprobador en el HTML: en el móvil, las preguntas
            van antes que las cifras (en escritorio la rejilla las sube a la
            columna de la izquierda). */}
        <dl className="home-comprobador-datos" data-sube="hijos">
          <div>
            <dt>{FECHA_VERIFACTU_TEXTO}</dt>
            <dd>Veri*Factu, obligatorio para sociedades y autónomos.</dd>
          </div>
          <div>
            <dt>{MULTA_TENENCIA.toLocaleString('es-ES')} € al año</dt>
            <dd>La multa por tener un programa sin certificar o alterado, por cada ejercicio.</dd>
          </div>
        </dl>
      </section>

      {/* ────────────────────── La cadena ────────────────────── */}
      <section id="cadena" className="home-cadena">
        <div className="home-cadena-head">
          <Partido
            className="home-h2 home-h2--light"
            texto={'Rompe la cadena y verás lo mismo\nque ve una *inspección*'}
          />
          <p data-sube>
            Abajo hay cinco facturas del libro de un mayorista, encadenadas entre sí.
            Baja el importe de una que ya estaba registrada —el clásico «me quito un cero»—
            y mira qué pasa con las que vinieron después.
          </p>
        </div>
        <div data-sube>
          <ChainDemo />
        </div>
      </section>

      {/* ────────────────────── La frase ──────────────────────
          Se entinta palabra a palabra según se lee. Es el planteamiento
          de la sección siguiente, dicho en grande. */}
      <section className="home-manifiesto">
        <Partido
          as="p"
          entrada="tinta"
          className="home-manifiesto-texto"
          texto="El cobro en caja, el albarán del almacén y el cliente que paga tarde no son tres programas distintos. Son tres momentos del *mismo día*."
        />
      </section>

      {/* ────────────────────── Tres oficios ──────────────────────
          Una sola foto del mostrador. En escritorio se queda clavada y la
          cámara va al objeto de cada paso según se leen (ver
          `camara` en OFICIOS); en móvil es una foto y una lista. */}
      <section className="home-oficios">
        <Partido className="home-h2 home-oficios-title" texto="Tres oficios en el mismo mostrador" />
        <div className="home-oficios-escena">
          <div className="home-oficios-escenario">
            <div className="home-oficios-marco" data-camara>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/img/bodegon-1200.webp"
                srcSet="/img/bodegon-720.webp 720w, /img/bodegon-1200.webp 1200w"
                sizes="(max-width: 900px) 100vw, 46vw"
                alt="Sobre un mostrador de madera clara: un rollo de papel térmico, un datáfono inalámbrico moderno y un taco de albaranes sujeto con una pinza."
                width={1200}
                height={900}
                loading="lazy"
                decoding="async"
              />
              <span className="home-oficios-mira" aria-hidden="true">
                {OFICIOS.map((o) => (
                  <span key={o.n} className="home-oficios-objeto">{o.camara.objeto}</span>
                ))}
              </span>
              <span className="home-oficios-contador" aria-hidden="true">
                <span className="home-oficios-rueda">
                  {OFICIOS.map((o) => <span key={o.n}>{o.n}</span>)}
                </span>
                <span>/ {String(OFICIOS.length).padStart(2, '0')}</span>
              </span>
            </div>
          </div>
          <ol className="home-oficios-list" data-camara-pasos>
            {OFICIOS.map((o) => (
              <li key={o.n} data-plano data-x={o.camara.x} data-y={o.camara.y} data-s={o.camara.s}>
                <span className="home-oficios-n">{o.n}</span>
                <div>
                  <h3>{o.titulo}</h3>
                  <p>{o.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ────────────────────── Contabilidad ──────────────────────
          Lo que más cambia respecto a un programa de facturación normal:
          allí la contabilidad la hace otra persona después, tecleando las
          facturas. Aquí se enseña un asiento real, no una promesa. */}
      <section className="home-conta" id="contabilidad">
        <div className="home-conta-copy">
          <Partido className="home-h2" texto="La contabilidad se hace *sola*" />
          <p className="home-lead" data-sube>
            En la mayoría de programas de facturación la contabilidad empieza cuando acaba el trimestre: alguien
            recoge las facturas y las vuelve a teclear. Aquí cada factura, compra, gasto y cobro genera su asiento en
            el momento en que ocurre.
          </p>
          <dl className="home-conta-lista" data-sube="hijos">
            {CONTABILIDAD.map(([titulo, texto]) => (
              <div key={titulo}>
                <dt>{titulo}</dt>
                <dd>{texto}</dd>
              </div>
            ))}
          </dl>
        </div>

        <figure className="home-conta-libro" aria-label="Ejemplo del libro diario: una factura y su cobro" data-libro>
          <figcaption>Libro diario · generado, no tecleado</figcaption>
          {ASIENTOS_EJEMPLO.map(a => (
            <div key={a.n} className="home-conta-asiento">
              <p className="home-conta-asiento-cab"><span>Nº {a.n}</span><span>{a.fecha}</span><span>{a.concepto}</span></p>
              <table>
                <tbody>
                  {a.lineas.map(l => (
                    <tr key={l.cuenta + l.debe}>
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

      {/* ────────────────────── Capacidades ──────────────────────
          En escritorio ancho, un riel horizontal que se recorre bajando
          (la sección se clava mientras tanto); en el resto, una lista. */}
      <section className="home-capacidades" data-pista>
        <div className="home-capacidades-cab">
          <Partido className="home-h2" texto="Y lo que no se ve desde fuera" />
          <Link href="/precios" className="home-inline-link">
            Ver los planes
          </Link>
        </div>
        <div className="home-capacidades-ventana" data-pista-ventana>
          <ol className="home-capacidades-list" data-pista-riel>
            {CAPACIDADES.map(([titulo, texto], i) => (
              <li key={titulo} className="home-capacidades-item">
                <span className="home-capacidades-n" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="home-capacidades-regla" aria-hidden="true" />
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="home-capacidades-progreso" aria-hidden="true">
          <span data-pista-barra />
        </div>
      </section>

      {/* ────────────────────── Sin cobertura ──────────────────────
          La foto del mercado se abre de un recorte redondeado a todo el
          ancho según se baja: la línea se cae, el puesto sigue abierto. */}
      <section className="home-offline">
        <div className="home-offline-cab">
          <Partido
            className="home-h2 home-h2--light"
            texto={'Si se cae la línea,\ntu trabajo *no se pierde*'}
          />
        </div>
        <div className="home-offline-cortina" data-cortina>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/mercado-1200.webp"
            srcSet="/img/mercado-720.webp 720w, /img/mercado-1200.webp 1200w"
            sizes="100vw"
            alt="Un puesto de mercado moderno bajo un toldo rosa: cajas de madera clara con tomates y cebollas, y una tablet con el TPV encendida junto a ellas."
            width={1200}
            height={800}
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="home-offline-copy" data-sube>
          <p>
            KlimaFacturas guarda lo que haces en el propio dispositivo. En un puesto de mercado,
            en una furgoneta de reparto o en un sótano sin cobertura, la app sigue abriendo:
            consultas tus datos, preparas facturas, albaranes y presupuestos y aparcas ventas en
            el TPV. Cuando vuelve la línea, todo sube solo y en orden. Emitir una factura o cobrar
            un ticket sí necesita conexión: el sellado lo genera el servidor en ese momento, y así
            cada factura entra en la cadena con su número y su huella correctos.
          </p>
          <ul className="home-offline-chips">
            <li>Base de datos local</li>
            <li>Cola de sincronización</li>
            <li>Sin duplicados al reconectar</li>
            <li>Emitir y cobrar, con conexión</li>
          </ul>
        </div>
      </section>

      {/* ────────────────────── Preguntas ────────────────────── */}
      <section className="home-faq">
        <Partido className="home-h2" texto="Preguntas que nos hacen" />
        <ul className="home-faq-list" data-sube="hijos">
          {FAQS.map((faq, i) => {
            const open = abierta === i;
            return (
              <li key={faq.q} className={`home-faq-item ${open ? 'is-open' : ''}`}>
                <button
                  type="button"
                  className="home-faq-q"
                  aria-expanded={open}
                  aria-controls={`faq-panel-${i}`}
                  onClick={() => setAbierta(open ? null : i)}
                >
                  <span>{faq.q}</span>
                  <Plus size={17} className="home-faq-icon" />
                </button>
                <div id={`faq-panel-${i}`} className="home-faq-a" role="region" aria-hidden={!open}>
                  <div>
                    <p>{faq.a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ────────────────────── Cierre ────────────────────── */}
      {/* `data-fin-barra`: al llegar aquí se esconde la barra del móvil
          (BarraCta); este bloque ya lleva sus botones. */}
      <section className="home-cierre" data-fin-barra>
        <div className="home-cierre-inner" data-acerca>
          <Partido texto={'La primera factura sellada\nte lleva *dos minutos*'} />
          <p data-sube>Crear la cuenta es gratis y no pide tarjeta. Sin permanencia. Sin pasar por ninguna tienda de aplicaciones.</p>
          <div className="home-cierre-actions">
            <Link href={registro('cierre')} className="btn-primary btn-lg" data-iman>
              Crear cuenta gratis
            </Link>
            <Link href="/precios" className="btn-ghost-light btn-lg" data-iman>Ver los planes</Link>
          </div>
          {/* Para quien aún no se decide: que se lo expliquen por correo,
              sin llamadas (/info, con su secuencia de tres correos). */}
          <p className="home-cierre-info">
            ¿Prefieres leerlo con calma? <Link href={info('cierre')}>Te lo mandamos por correo</Link>, sin llamadas.
          </p>
        </div>
      </section>

      <BarraCta fuente={fuente} />

      <SiteFooter />
    </div>
  );
}

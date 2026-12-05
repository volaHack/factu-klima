'use client';

/**
 * PRECIOS
 *
 * La página tiene que contestar en diez segundos qué se compra, cuánto
 * cuesta, qué plan es el de cada uno y por qué esto y no el programa de
 * siempre. Por eso el orden: titular que dice qué es, precios en la
 * primera pantalla, y debajo lo que ayuda a decidir (para quién es cada
 * plan, qué se gana, qué incluye, la comparativa y las dudas de antes de
 * pagar).
 *
 * Reglas que no se tocan:
 *  - Precio, nombre y límite salen SIEMPRE de `lib/plans.ts`, la misma
 *    fuente que el checkout y el trigger de la base de datos.
 *  - Nada que el programa no haga. Todos los planes llevan el programa
 *    entero: lo único que cambia es el volumen (lo aplica la base de
 *    datos) y el soporte. Si algún día una función pasa a ser de pago,
 *    primero se limita en el código y después se cambia esta página.
 *  - En Básico, Pro y Sin límite cada ticket del TPV cuenta como una
 *    factura del cupo (fn_monthly_invoice_count cuenta todo lo sellado);
 *    solo el plan TPV deja los tickets fuera. Se dice en la página: un bar
 *    que se lleva el Básico pensando lo contrario se queda sin cupo el
 *    día 3.
 *  - Ninguna promesa de cumplimiento legal absoluto ni urgencias
 *    inventadas: lo que hay es lo que hace el programa y el calendario
 *    oficial, que lo marca Hacienda.
 *  - Soporte: el producto no tiene teléfono ni horarios de atención
 *    fijados, así que no se prometen (nada de «24/7» ni «a cualquier
 *    hora»). Lo que hay es el correo, el asistente y el mensaje a soporte
 *    desde dentro del programa.
 *  - Sin conexión el programa se abre, se consulta y se prepara; lo que
 *    NO se puede es emitir una factura ni cobrar un ticket del TPV, porque
 *    la huella y el registro los genera el servidor al emitir (storage.ts,
 *    «sin conexión no se emite», fijado por storage.emisionSegura.test.ts).
 *    Esta página no puede decir más que eso.
 *
 * El `export const dynamic` vive en page.tsx (aquí no lo leería Next).
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, Copy, Loader2, Minus, Plus } from 'lucide-react';
import { ANNUAL_MONTHS_FREE, PLANS, PLAN_MOSTRADOR, getPlan, type PlanFacturacionId, type PlanId } from '@/lib/plans';
import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import EstudioMotion from '@/components/public/estudio/EstudioMotion';
import Partido from '@/components/public/estudio/Partido';
import TipModal from '@/components/ui/TipModal';
import s from './precios.module.css';

type Ciclo = 'monthly' | 'annual';

/** Lo de cada plan que no es precio ni límite (eso viene de `plans.ts`). */
const INFO: Record<PlanFacturacionId, {
  para: string;
  ideal: [string, string];
  soporte: string;
  soporteCorto: string;
  cta: string;
}> = {
  basico: {
    para: 'Para autónomos y negocios pequeños que facturan cada semana.',
    ideal: ['Unas pocas facturas a la semana', 'Quieres dejar la hoja de cálculo o el programa de siempre'],
    soporte: 'Soporte por email',
    soporteCorto: 'Email',
    cta: 'Empezar con Básico',
  },
  pro: {
    para: 'Para negocios en crecimiento que facturan casi a diario.',
    ideal: ['Facturas a diario o tienes equipo', 'Quieres respuesta rápida cuando algo te frena'],
    soporte: 'Soporte prioritario por email',
    soporteCorto: 'Email prioritario',
    cta: 'Empezar con Pro',
  },
  sin_limite: {
    para: 'Para empresas con mucho volumen que no quieren contar facturas.',
    ideal: ['Volumen alto o picos de temporada', 'No quieres mirar el contador de facturas'],
    soporte: 'Soporte prioritario por email',
    soporteCorto: 'Email prioritario',
    cta: 'Facturar sin límite',
  },
};

const RECOMENDADO: PlanFacturacionId = 'pro';
const recomendado = PLANS.find(p => p.id === RECOMENDADO)!;


/** 49 → «49»; 40,833… → «40,83». */
const cifra = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));

const CUPON = 'Lanzamiento50';
const MESES_GRATIS = ['cero', 'un', 'dos', 'tres', 'cuatro'][ANNUAL_MONTHS_FREE] ?? String(ANNUAL_MONTHS_FREE);

const INCLUIDO: { titulo: string; texto: string }[] = [
  { titulo: 'Sellado Veri*Factu', texto: 'Huella SHA-256 encadenada en cada factura y cada ticket.' },
  { titulo: 'QR de cotejo', texto: 'Impreso en la factura para que tu cliente la compruebe en la AEAT.' },
  { titulo: 'Envío a la AEAT', texto: 'Altas y anulaciones, con tu certificado digital.' },
  { titulo: 'Consulta y borradores sin conexión', texto: 'Se instala como app; lo que preparas sin red sube solo al volver. Emitir y cobrar tickets, con conexión.' },
  { titulo: 'Cobro online', texto: 'Enlace de pago con tarjeta en la propia factura.' },
  { titulo: 'TPV de mostrador', texto: 'Tickets, caja, mesas, comandas y devoluciones.' },
  { titulo: 'Del presupuesto a la factura', texto: 'Presupuestos, pedidos y albaranes que pasan a factura.' },
  { titulo: 'Recordatorios de cobro', texto: 'Quién te debe, desde cuándo y cómo reclamarlo.' },
  { titulo: 'Contabilidad e impuestos', texto: 'Asientos automáticos e informes para tus modelos.' },
  { titulo: 'Importación', texto: 'Clientes y productos desde tu programa anterior.' },
  { titulo: 'Acceso para tu gestoría', texto: 'Ve tus libros en solo lectura, con tu permiso.' },
  { titulo: 'Tus datos, protegidos', texto: 'Aislados por empresa y descargables cuando quieras.' },
];

const GARANTIAS = [
  'El programa completo en todos los planes',
  'Sin permanencia',
  'Se abre y se prepara también sin conexión',
  'Registro Veri*Factu y envío a la AEAT',
];

/** Retraso de la llegada al cargar ([data-llega], estudio.css). */
const llega = (ms: number) => ({ '--llega': `${ms}ms` }) as React.CSSProperties;

/** Las filas de la comparativa que valen lo mismo en los tres planes. */
const IGUAL_EN_LOS_TRES = [
  'Sellado Veri*Factu y QR de cotejo',
  'Envío a la AEAT con tu certificado',
  'TPV de mostrador',
  'Cobro online con tarjeta',
  'Consulta y borradores sin conexión',
  'Presupuestos, pedidos y albaranes',
  'Contabilidad e informes fiscales',
  'Clientes y productos sin límite',
  'Acceso para tu gestoría',
  'Copia completa de tus datos',
];

/** El tope mensual de un plan, de la misma fuente que el checkout y la base de datos. */
const limiteDe = (id: PlanFacturacionId) => PLANS.find(p => p.id === id)?.invoiceLimit ?? null;

/**
 * Preguntas de antes de pagar. Cada respuesta está comprobada contra el
 * programa; lo que depende de una decisión de negocio que el código no
 * dice va marcado con COMPLETAR y no se publica hasta tenerlo.
 */
const FAQ: { q: string; a: string }[] = [
  {
    q: '¿Puedo probar KlimaFacturas antes de pagar?',
    a: 'Sí. Crear la cuenta es gratis y no pide tarjeta: configuras tu empresa, importas tus clientes y productos, eliges el diseño de tu factura y preparas borradores. Para emitir facturas selladas hay que activar un plan; con el código Lanzamiento50 el primer mes cuesta la mitad y no hay permanencia. Si ya tienes certificado digital, puedes probar el envío en el entorno de pruebas de la AEAT, donde nada de lo que mandes cuenta.',
  },
  {
    // Lo que se compra con cada modalidad, dicho de una vez. Los números
    // salen de plans.ts; el reparto (qué cuenta y qué no) lo aplica la base
    // de datos (migración 043) y el recorte de módulos, storage.ts.
    q: '¿El TPV va incluido o es un plan aparte?',
    a: `Las dos cosas, según cómo trabajes. En Básico, Pro y Sin límite el TPV va incluido sin pagar nada más, junto con todo el programa; lo único a tener en cuenta es que cada ticket cuenta como una factura de tu límite mensual (${limiteDe('basico')} en Básico, ${limiteDe('pro')} en Pro, sin tope en Sin límite). El plan TPV, de ${PLAN_MOSTRADOR.priceMonthly} €/mes, es para quien solo necesita la caja: los tickets son ilimitados y no cuentan, pero solo incluye el mostrador, con hasta ${PLAN_MOSTRADOR.invoiceLimit} facturas completas al mes y sin presupuestos, pedidos, albaranes, compras ni almacén. Si vendes sobre todo en mostrador, te basta el plan TPV; si además llevas facturas, presupuestos o almacén, elige uno de los tres.`,
  },
  {
    q: '¿Puedo traer mis datos de otro programa?',
    a: 'Tus clientes y tus productos, sí. Se importan desde un CSV o un Excel exportado de Holded, Contasimple, Factusol, ISECAN, Quipu, Sage, Anfix, Billin o tu propia hoja de cálculo: KlimaFacturas propone qué columna es cada dato y te enseña fila a fila qué entra antes de crear nada. El archivo se lee en tu navegador, no se sube a ningún servidor. Las facturas que ya emitiste en otro programa no se importan: siguen siendo el registro de ese programa.',
  },
  {
    q: '¿Funciona sin conexión?',
    a: 'Se abre sin internet y puedes seguir preparando el trabajo, pero emitir necesita conexión. KlimaFacturas se instala como una app en el ordenador, la tablet o el móvil. Sin conexión puedes consultar tus datos, preparar facturas (como borrador), presupuestos, pedidos y albaranes y, en el TPV, montar el ticket y aparcar la venta. Todo se guarda en ese equipo y sube solo, en orden y sin duplicar, cuando vuelve la conexión; hasta entonces solo está en él. Lo que no se puede es emitir una factura ni cobrar un ticket: la huella y el registro Veri*Factu los genera el servidor en el momento de emitir, así que la factura espera como borrador y la venta, aparcada, hasta que hay red.',
  },
  {
    q: '¿Qué pasa con mis facturas si dejo de pagar?',
    a: 'Siguen siendo tuyas. Una factura emitida no se borra ni se modifica nunca. Sin un plan activo no puedes emitir facturas nuevas, pero lo que ya tienes sigue a tu alcance, y en Ajustes puedes descargar cuando quieras una copia completa —con los registros Veri*Factu y sus huellas— y los libros en CSV para tu gestoría. La normativa te obliga a conservar tus facturas durante años: esa copia te permite hacerlo sin depender de nosotros.',
  },
  {
    q: '¿Qué pasa si llego al límite de mi plan?',
    a: 'El panel te avisa a partir del 80 % del cupo. Si llegas al límite, la siguiente factura no se emite hasta que subes de plan, que se hace en un momento; nada de lo ya emitido se bloquea ni se pierde. Cuenta todo lo que se emite en el mes, tickets del TPV incluidos. En el plan TPV, en cambio, los tickets no cuentan.',
  },
  {
    q: '¿Puedo cambiar de plan?',
    a: 'Sí, cuando quieras. Desde Ajustes abres el portal de pagos y cambias de plan o de tarjeta tú mismo, sin escribir a nadie.',
  },
  {
    q: '¿Hay permanencia?',
    // COMPLETAR: qué se devuelve si se cancela un plan anual (la página
    // anterior decía «la parte no usada, prorrateada por meses completos»,
    // pero eso depende de la configuración de Stripe y no se puede
    // comprobar desde el código). Añadirlo aquí cuando esté confirmado.
    a: 'No. Pagas mes a mes, o el año entero con dos meses gratis, y cancelas desde el mismo portal de pagos cuando quieras.',
  },
  {
    q: '¿Qué incluye el soporte?',
    // COMPLETAR: horarios, tiempos de respuesta de cada plan y, si algún
    // día lo hay, un teléfono de soporte. Hoy no están fijados y por eso no
    // se prometen: ni teléfono, ni «24/7», ni plazos.
    a: 'Depende del plan: en Básico, soporte por email; en Pro y en Sin límite, soporte prioritario por email. En todos los planes cada pantalla del programa tiene su ayuda, hay un asistente al que puedes preguntar cómo hacer algo y puedes escribir a soporte desde dentro del programa.',
  },
  {
    q: '¿Está preparado para los cambios fiscales?',
    a: 'Para Veri*Factu, sí y desde hoy: cada factura y cada ticket se sellan con la huella SHA-256 encadenada a la anterior, llevan el QR de cotejo de la AEAT y se pueden enviar a Hacienda con tu certificado digital, anulaciones incluidas. Para la factura electrónica entre empresas, KlimaFacturas ya genera el formato oficial publicado por la AEAT; el envío se activará cuando abra su servicio definitivo. Si la normativa cambia algún detalle, adaptamos el programa y la actualización va incluida en tu plan.',
  },
  {
    q: '¿Puedo usarlo para varias empresas?',
    a: 'Cada cuenta es una empresa, con su NIF, sus series y su certificado; si tienes varias, abre una cuenta para cada una. Dentro de la misma empresa puedes dar un perfil a cada persona del equipo, por ejemplo a cada cajero del TPV. Y si eres gestoría, tus clientes ya pueden invitarte para que veas sus libros desde tu cuenta, en solo lectura.',
  },
  {
    q: '¿Mis datos están seguros?',
    a: 'Cada empresa solo puede ver sus propios datos, y eso lo controla la base de datos, no la pantalla. La conexión va cifrada, tu certificado digital se guarda cifrado y solo se descifra en el servidor para firmar un envío, y cada factura queda encadenada a la anterior: cualquier alteración se detecta.',
  },
];

/**
 * `tpvDisponible` lo calcula page.tsx mirando si existen los precios de
 * Stripe del plan TPV. Sin ellos el checkout fallaría: antes que enseñar un
 * botón que revienta, se enseña el plan sin botón.
 */
const NBSP = '\u00a0';
const DIGITOS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Cuántos dígitos enteros puede llegar a tener el precio de un plan (mensual o anual). */
const enterosDe = (p: { priceMonthly: number; priceAnnual: number }) =>
  Math.max(String(Math.floor(p.priceMonthly)).length, String(Math.floor(p.priceAnnual / 12)).length);

function Rodillo({ digito, orden }: { digito: number | null; orden: number }) {
  return (
    <span
      className={`${s.rodillo} ${digito === null ? s.rodilloVacio : ''}`}
      style={{ '--d': digito ?? 0, '--i': orden } as React.CSSProperties}
    >
      <span className={s.tira}>{DIGITOS.map(d => <span key={d}>{d}</span>)}</span>
    </span>
  );
}

/**
 * EL PRECIO QUE RUEDA
 *
 * Al pasar de mensual a anual el precio no se sustituye: cada dígito gira
 * hasta el nuevo, empezando por la derecha, como en el visor de una caja.
 * Es el único momento de la página con movimiento propio, y tiene sentido:
 * es donde se decide cuánto se paga. Las columnas son siempre las mismas
 * (las que necesita el precio más largo del plan); la que sobra se pliega.
 * El lector de pantalla oye el precio entero, no los rodillos.
 */
function Cifra({ valor, enteros }: { valor: number; enteros: number }) {
  const entero = Math.floor(valor + 1e-9);
  const conDecimales = Math.abs(valor - Math.round(valor)) > 0.004;
  const decimales = String(Math.round((valor - entero) * 100)).padStart(2, '0');
  const texto = String(entero).padStart(enteros, ' ');
  return (
    <span className={s.cifra} aria-hidden="true">
      {[...texto].map((c, k) => (
        <Rodillo key={`e${k}`} digito={c === ' ' ? null : Number(c)} orden={texto.length - 1 - k} />
      ))}
      <span className={`${s.coma} ${conDecimales ? '' : s.comaOculta}`}>,</span>
      {[...decimales].map((c, k) => (
        <Rodillo key={`d${k}`} digito={conDecimales ? Number(c) : null} orden={k} />
      ))}
    </span>
  );
}

export default function PricingContent({ tpvDisponible = false }: { tpvDisponible?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();

  // Quien elige un plan sin cuenta va a registrarse y vuelve aquí con el
  // plan y el ciclo en la dirección: se le recuerda lo que eligió para que
  // no tenga que volver a buscarlo.
  const pedido = getPlan(params.get('plan') ?? '')?.id ?? null;
  const planDeLaUrl = pedido === 'tpv' && !tpvDisponible ? null : pedido;
  const [ciclo, setCiclo] = useState<Ciclo>(params.get('ciclo') === 'anual' ? 'annual' : 'monthly');
  const [cargando, setCargando] = useState<PlanId | null>(null);
  const [error, setError] = useState('');
  const [faqAbierta, setFaqAbierta] = useState<number | null>(0);
  const [cupon, setCupon] = useState<'idle' | 'ok' | 'fallo'>('idle');
  const [propina, setPropina] = useState(false);
  const [barra, setBarra] = useState(false);
  const cancelado = params.get('cancelled') === 'true';

  const avisoCupon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (avisoCupon.current) clearTimeout(avisoCupon.current); }, []);

  // La barra del móvil aparece cuando las tarjetas ya han quedado arriba y
  // se va al llegar al cierre, que ya tiene sus propios botones.
  const planesRef = useRef<HTMLDivElement>(null);
  const cierreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const planes = planesRef.current;
    const cierre = cierreRef.current;
    if (!planes || !cierre || typeof IntersectionObserver === 'undefined') return;
    let pasado = false;
    let alFinal = false;
    const io1 = new IntersectionObserver(([e]) => {
      pasado = !e.isIntersecting && e.boundingClientRect.top < 0;
      setBarra(pasado && !alFinal);
    });
    const io2 = new IntersectionObserver(([e]) => {
      alFinal = e.isIntersecting;
      setBarra(pasado && !alFinal);
    });
    io1.observe(planes);
    io2.observe(cierre);
    return () => { io1.disconnect(); io2.disconnect(); };
  }, []);

  // `writeText` falla en http, en privado o sin permiso: el botón dice la
  // verdad en los dos casos.
  const copiarCupon = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(CUPON); ok = true; } catch { ok = false; }
    setCupon(ok ? 'ok' : 'fallo');
    if (avisoCupon.current) clearTimeout(avisoCupon.current);
    avisoCupon.current = setTimeout(() => setCupon('idle'), 2500);
  };

  const elegir = async (planId: PlanId) => {
    setError('');
    setCargando(planId);
    try {
      const res = await fetch('/api/stripe/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, interval: ciclo === 'monthly' ? 'month' : 'year' }),
      });
      const data = await res.json();
      if (res.status === 401 && data.requiresLogin) {
        // A crear la cuenta (no a «Entrar»: quien llega desde precios casi
        // nunca la tiene), y de vuelta aquí con su elección.
        const vuelta = `/precios?plan=${planId}&ciclo=${ciclo === 'annual' ? 'anual' : 'mensual'}`;
        router.push(`/login?modo=registro&next=${encodeURIComponent(vuelta)}`);
        return;
      }
      if (res.status === 400 && data.requiresSettings) {
        router.push('/ajustes');
        return;
      }
      if (!res.ok || !data.url) {
        setError(data.error || 'No se pudo iniciar el pago. Inténtalo de nuevo.');
        setCargando(null);
        return;
      }
      window.location.assign(data.url);
    } catch {
      setError('No se pudo conectar con la pasarela de pago. Inténtalo de nuevo.');
      setCargando(null);
    }
  };

  const precioMes = (p: { priceMonthly: number; priceAnnual: number }) =>
    ciclo === 'monthly' ? p.priceMonthly : p.priceAnnual / 12;
  const ahorroAnual = (p: { priceMonthly: number; priceAnnual: number }) => p.priceMonthly * 12 - p.priceAnnual;

  const botonPlan = (planId: PlanId, texto: string, principal = false, iman = false) => (
    <button
      type="button"
      className={`${s.cta} ${principal ? s.ctaPrincipal : ''}`}
      data-iman={iman ? '' : undefined}
      onClick={() => void elegir(planId)}
      disabled={cargando !== null}
      aria-busy={cargando === planId}
    >
      {cargando === planId ? <Loader2 size={17} className="spin" /> : <>{texto} <ArrowRight size={16} aria-hidden="true" /></>}
    </button>
  );

  return (
    <div className={`site-page ${s.page}`}>
      <SiteNav />
      <EstudioMotion />

      {/* ─── Lo que se compra y cuánto cuesta, juntos ─── */}
      <header className={`${s.wrap} ${s.hero}`}>
        <Partido as="h1" entrada="carga" className={s.heroTitle} texto="Factura, cobra y vende desde un *solo* programa" />
        <p className={s.heroSub} data-llega="" style={llega(420)}>
          KlimaFacturas junta lo que hoy tienes repartido entre el programa de facturas, la hoja de cobros
          y la caja del mostrador. Todos los planes llevan el programa entero: solo eliges cuánto
          facturas al mes y qué soporte quieres.
        </p>
        <ul className={s.garantias}>
          {GARANTIAS.map((g, i) => (
            <li key={g} data-llega="" style={llega(560 + i * 70)}>
              <Check size={15} strokeWidth={2.25} aria-hidden="true" /> {g}
            </li>
          ))}
        </ul>

        <div className={s.controles} data-llega="" style={llega(760)}>
          <div className={s.toggle} data-ciclo={ciclo} role="group" aria-label="Forma de pago">
            <span className={s.toggleFondo} aria-hidden="true" />
            <button type="button" className={s.toggleBtn} aria-pressed={ciclo === 'monthly'} onClick={() => setCiclo('monthly')}>
              Mensual
            </button>
            <button type="button" className={s.toggleBtn} aria-pressed={ciclo === 'annual'} onClick={() => setCiclo('annual')}>
              Anual<span className={s.ahorro}>{ANNUAL_MONTHS_FREE} meses gratis</span>
            </button>
          </div>
          <p className={s.promo}>
            <span>Oferta de lanzamiento: <strong>−50{NBSP}% el primer mes</strong> con el código</span>
            <button type="button" className={s.cupon} data-estado={cupon} onClick={() => void copiarCupon()} title="Copiar el código para pegarlo al pagar">
              <code data-descifra="">{CUPON}</code>
              <span className={s.cuponEstado}>
                {cupon === 'ok' ? <><Check size={13} aria-hidden="true" /> Copiado</> : cupon === 'fallo' ? 'Cópialo a mano' : <><Copy size={13} aria-hidden="true" /> Copiar</>}
              </span>
            </button>
            <span className="sr-only" role="status">
              {cupon === 'ok' ? `Código ${CUPON} copiado.` : cupon === 'fallo' ? `No se pudo copiar. El código es ${CUPON}.` : ''}
            </span>
          </p>
          {cancelado && <p className={`${s.alerta} ${s.alertaInfo}`} role="status">Pago cancelado. Puedes retomarlo cuando quieras: no se te ha cobrado nada.</p>}
          {error && <p className={`${s.alerta} ${s.alertaError}`} role="alert">{error}</p>}
          {planDeLaUrl && !cancelado && (
            <div className={`${s.alerta} ${s.alertaPlan}`} role="status">
              <span>Has elegido <strong>{getPlan(planDeLaUrl)?.name}</strong> ({ciclo === 'annual' ? 'pago anual' : 'pago mensual'}). Cuando quieras, continúa al pago.</span>
              <button type="button" className={`${s.cta} ${s.ctaPrincipal}`} onClick={() => void elegir(planDeLaUrl)} disabled={cargando !== null}>
                {cargando === planDeLaUrl ? <Loader2 size={16} className="spin" /> : <>Continuar al pago <ArrowRight size={15} aria-hidden="true" /></>}
              </button>
            </div>
          )}
        </div>

        <div className={s.planes} id="planes" ref={planesRef}>
          {PLANS.map((plan, n) => {
            const info = INFO[plan.id];
            const destacado = plan.id === RECOMENDADO;
            const mes = precioMes(plan);
            return (
              <article
                key={plan.id}
                className={`${s.plan} ${destacado ? s.planDestacado : ''} ${planDeLaUrl === plan.id ? s.planElegido : ''}`}
                style={{ '--n': n } as React.CSSProperties}
                aria-label={`Plan ${plan.name}`}
                data-foco="luz"
              >
                <div className={s.planCabeza}>
                  <h2 className={s.planNombre}>{plan.name}</h2>
                  {destacado && <span className={s.etiqueta}>Recomendado</span>}
                </div>
                <p className={s.planPara}>{info.para}</p>

                <div className={s.precio}>
                  <span className={s.precioCifra}><Cifra valor={mes} enteros={enterosDe(plan)} /></span>
                  <span className={s.precioMoneda} aria-hidden="true">€</span>
                  <span className={s.precioUnidad} aria-hidden="true">/mes</span>
                  <span className="sr-only">{cifra(mes)}{NBSP}€ al mes</span>
                </div>
                <p className={s.precioNota}>
                  {ciclo === 'annual'
                    ? <>{plan.priceAnnual}{NBSP}€ al año, sin impuestos · <b>ahorras {ahorroAnual(plan)}{NBSP}€</b></>
                    : <>Sin impuestos · o {cifra(plan.priceAnnual / 12)}{NBSP}€/mes pagando el año</>}
                </p>

                {botonPlan(plan.id, info.cta, destacado)}
                <p className={s.ctaNota}>Sin permanencia · cancelas desde tus ajustes</p>

                <dl className={s.lineas}>
                  <div className={s.linea}>
                    <dt>Facturas y tickets</dt><span className={s.guia} aria-hidden="true" />
                    <dd>{plan.invoiceLimit === null ? 'Ilimitados' : `${plan.invoiceLimit} al mes`}</dd>
                  </div>
                  <div className={s.linea}>
                    <dt>Soporte</dt><span className={s.guia} aria-hidden="true" /><dd>{info.soporteCorto}</dd>
                  </div>
                  <div className={s.linea}>
                    <dt>Programa</dt><span className={s.guia} aria-hidden="true" /><dd>Completo</dd>
                  </div>
                </dl>
                <ul className={s.encaja} aria-label="Encaja si">
                  {info.ideal.map(t => <li key={t}>{t}</li>)}
                </ul>
                <a href="#incluido" className={`${s.link} ${s.planTodo}`}>Ver todo lo incluido</a>
              </article>
            );
          })}
        </div>

        <p className={s.incluyeLinea} data-sube="">
          Los tres planes incluyen sellado Veri*Factu con QR, envío a la AEAT, TPV, cobro online, contabilidad e
          informes fiscales. En el TPV, cada ticket cuenta como una factura de tu límite mensual; si solo vendes en
          mostrador, mira el <a href="#otros-planes" className={s.link}>plan TPV</a>. Precios sin impuestos.{' '}
          <a href="#comparativa" className={s.link}>Comparar planes</a>
        </p>
      </header>

      {/* ─── Los dos casos que no se miden en facturas al mes ─── */}
      <section className={`${s.wrap} ${s.section}`} id="otros-planes">
        <Partido className={s.h2} texto="Dos planes para dos formas de *trabajar*" />
        <p className={s.lead} data-sube="">¿Vendes en mostrador o llevas las cuentas de otros?</p>
        <div className={s.otros} data-sube="hijos">
          <article className={s.otro} data-foco="luz">
            <div className={s.otroCabeza}>
              <h3 className={s.otroNombre}>{PLAN_MOSTRADOR.name}</h3>
              <span className={s.otroPrecio}>
                <span className={s.precioCifra}><Cifra valor={precioMes(PLAN_MOSTRADOR)} enteros={enterosDe(PLAN_MOSTRADOR)} /></span>
                <span className={s.precioMoneda} aria-hidden="true">€</span>
                <span className={s.precioUnidad} aria-hidden="true">/mes</span>
                <span className="sr-only">{cifra(precioMes(PLAN_MOSTRADOR))}{NBSP}€ al mes</span>
              </span>
            </div>
            <p className={s.otroTexto}>
              Para el bar, la tienda o la peluquería que solo necesita la caja: cobras, sale el ticket y la caja
              cuadra sola. El TPV también va incluido en Básico, Pro y Sin límite, pero allí cada ticket cuenta como
              una factura de tu límite mensual; aquí los tickets no cuentan, y a cambio tienes solo el mostrador,
              no el resto del programa.
            </p>
            <ul className={s.incluye}>
              <li><Check size={16} aria-hidden="true" /><span><b>Tickets ilimitados</b>, con su huella y su QR</span></li>
              <li><Check size={16} aria-hidden="true" /><span>{PLAN_MOSTRADOR.invoiceLimit} facturas completas al mes para quien te la pida</span></li>
              <li><Check size={16} aria-hidden="true" /><span>Pago mixto o entre varios, cuentas por mesa, comandas y devoluciones</span></li>
              <li><Check size={16} aria-hidden="true" /><span>Cierre de caja que cuenta solo el efectivo real</span></li>
              <li className={s.incluyeNo}><Minus size={16} aria-hidden="true" /><span>Sin presupuestos, pedidos, albaranes, compras ni almacén: para eso, Básico, Pro o Sin límite</span></li>
            </ul>
            <div className={s.otroPie}>
              {tpvDisponible
                ? botonPlan(PLAN_MOSTRADOR.id, 'Empezar con el TPV')
                : <p className={s.nota}>Disponible en cuanto terminemos de configurar su cobro. Mientras, el TPV va incluido en cualquiera de los tres planes.</p>}
            </div>
          </article>

          <article className={s.otro} data-foco="luz">
            <div className={s.otroCabeza}>
              <h3 className={s.otroNombre}>Gestoría</h3>
              <span className={s.pronto}>Próximamente</span>
            </div>
            <p className={s.otroTexto}>
              Tus clientes te invitan y ves sus libros desde tu cuenta, sin pedirles contraseñas ni
              esperar a que te manden los archivos a final de trimestre.
            </p>
            <ul className={s.incluye}>
              <li><Check size={16} aria-hidden="true" /><span><b>15{NBSP}€ por empresa al mes</b>, desde 3 empresas; 12{NBSP}€ a partir de la décima</span></li>
              <li><Check size={16} aria-hidden="true" /><span>Cada empresa te invita por correo y te retira el acceso cuando quiera</span></li>
              <li><Check size={16} aria-hidden="true" /><span>Sus libros en solo lectura: nunca emites ni cambias nada en su nombre</span></li>
            </ul>
            <div className={s.otroPie}>
              <p className={s.nota}>
                El acceso ya funciona: tus clientes pueden invitarte hoy desde sus Ajustes. La contratación
                se abre en cuanto terminemos de configurar el cobro por empresa.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* ─── ¿Qué plan necesito? ─── */}
      <section className={`${s.wrap} ${s.section}`} id="que-plan">
        <Partido className={s.h2} texto="¿Qué plan *necesito*?" />
        <p className={s.lead} data-sube="">
          Elige según cómo es tu negocio. Todos llevan lo mismo: lo que cambia es cuánto facturas y qué
          soporte quieres tener al lado.
        </p>
        <div className={s.perfiles} data-sube="hijos">
          {([
            { quien: 'Autónomo o pequeño negocio', plan: 'basico', texto: 'Facturas a tus clientes cada semana y quieres dejar el Excel o el programa de siempre. Con 25 al mes tienes para algo más de una factura por día laborable.' },
            { quien: 'Negocio en crecimiento', plan: 'pro', texto: 'Facturas casi a diario, tienes a alguien más en el equipo o empiezas a cobrar online. Con 100 al mes y soporte prioritario, es el que mejor encaja en la mayoría de negocios.' },
            { quien: 'Empresa con mucho volumen', plan: 'sin_limite', texto: 'Emites muchas facturas o tienes temporadas fuertes y no quieres mirar el contador. Y si algo se tuerce, tienes soporte prioritario por email.' },
          ] as { quien: string; plan: PlanFacturacionId; texto: string }[]).map(p => {
            const plan = PLANS.find(x => x.id === p.plan)!;
            return (
              <article key={p.plan} className={`${s.perfil} ${p.plan === RECOMENDADO ? s.perfilRecomendado : ''}`} data-foco="luz">
                <p className={s.perfilQuien}>{p.quien}</p>
                <p className={s.perfilPlan}>
                  {plan.name}
                  {p.plan === RECOMENDADO && <span className={s.etiqueta}>Recomendado</span>}
                </p>
                <p className={s.perfilTexto}>{p.texto}</p>
                <button type="button" className={`${s.link} ${s.perfilAccion}`} onClick={() => void elegir(p.plan)} disabled={cargando !== null}>
                  {INFO[p.plan].cta} <ArrowRight size={15} aria-hidden="true" />
                </button>
              </article>
            );
          })}
        </div>
        <p className={s.perfilesPie} data-sube="">
          ¿Tienes un bar, una tienda o una peluquería y vendes sobre todo en mostrador? Mira el{' '}
          <a href="#otros-planes" className={s.link}>plan TPV</a>: los tickets no cuentan.
        </p>
      </section>

      {/* ─── El valor ─── */}
      <section className={`${s.wrap} ${s.section}`}>
        <Partido className={s.h2} texto="No pagas por facturas. Pagas por *tiempo*." />
        <p className={s.lead} data-sube="">
          Un programa de facturas solo hace facturas. KlimaFacturas junta en un sitio todo lo que pasa entre que vendes
          y cobras: lo apuntas una vez y no vuelves a copiarlo en otro lado.
        </p>
        <div className={s.valor} data-reglas="">
          <div className={s.valorItem}>
            <h3>Menos horas de papeleo</h3>
            <p>Facturas en segundos desde el ordenador o el móvil, con tus clientes y artículos traídos de tu programa anterior y una factura con el diseño de tu oficio.</p>
          </div>
          <div className={s.valorItem}>
            <h3>Todo en el mismo sitio</h3>
            <p>Presupuestos, pedidos, albaranes, facturas, cobros, gastos, TPV y contabilidad comparten los mismos datos. Lo que vendes en el mostrador llega solo a tus libros.</p>
          </div>
          <div className={s.valorItem}>
            <h3>Cobras antes</h3>
            <p>Cada factura puede llevar un enlace para pagar con tarjeta, y el panel te dice a quién reclamar, desde cuándo y con qué mensaje.</p>
          </div>
        </div>

        {/* Al bajar, cada pega del programa de siempre se tacha y se
            enciende la que la sustituye, fila a fila (EstudioMotion). */}
        <div className={s.antes} data-tacha="" data-sube="">
          <div className={s.antesCol}>
            <h3>Con un programa de los de siempre</h3>
            <ul data-tacha-de="">
              {['Instalado en el ordenador de la oficina', 'Las copias de seguridad, cosa tuya', 'Los cobros, en una hoja aparte', 'El mostrador, con otra caja y otro programa', 'A tu gestoría, archivos por correo cada trimestre'].map(t => (
                <li key={t} className={s.antesNo}><Minus size={16} aria-hidden="true" /><span><span className={s.tachable}>{t}</span></span></li>
              ))}
            </ul>
          </div>
          <div className={s.antesCol}>
            <h3>Con KlimaFacturas</h3>
            <ul data-tacha-a="">
              {['En el navegador, el móvil y el ordenador; sin conexión se abre y se prepara', 'Copia completa de tus datos en un clic, cuando quieras', 'Cobro con tarjeta desde la factura y avisos de lo vencido', 'TPV incluido, con tickets sellados y su QR', 'Tu gestoría entra a ver tus libros con tu permiso'].map(t => (
                <li key={t} className={s.antesSi}><Check size={16} aria-hidden="true" /><span>{t}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ─── Incluido en todos ─── */}
      <section className={`${s.wrap} ${s.section}`} id="incluido">
        <Partido className={s.h2} texto="Incluido en *todos* los planes" />
        <p className={s.lead} data-sube="">El programa entero, en los tres: nada de funciones reservadas al plan caro. Pagas por volumen y por soporte; el resto va siempre.</p>
        <dl className={s.ficha} data-reglas="">
          {INCLUIDO.map(f => (
            <div key={f.titulo} className={s.fichaItem}>
              <dt>{f.titulo}</dt>
              <dd>{f.texto}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ─── Comparativa ─── */}
      <section className={`${s.wrap} ${s.section}`} id="comparativa">
        <Partido className={s.h2} texto="Lo que cambia y lo que *no*" />
        <div className={s.tablaCaja} data-sube="" data-dibuja="0.028">
          <table className={s.tabla}>
            <caption className="sr-only">Comparativa de los planes Básico, Pro y Sin límite</caption>
            <colgroup><col /><col /><col /><col /></colgroup>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Característica</span></th>
                {PLANS.map(p => (
                  <th key={p.id} scope="col" className={p.id === RECOMENDADO ? s.colPro : undefined}>
                    {p.name}<small>{cifra(precioMes(p))}{NBSP}€/mes</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className={s.tablaGrupo}><th scope="rowgroup" colSpan={4}>Lo que cambia</th></tr>
              <tr>
                <th scope="row">Facturas y tickets al mes</th>
                {PLANS.map(p => (
                  <td key={p.id} className={`${s.diferencia} ${p.id === RECOMENDADO ? s.colPro : ''}`}>
                    {p.invoiceLimit === null ? 'Ilimitados' : p.invoiceLimit}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">Soporte</th>
                {PLANS.map(p => (
                  <td key={p.id} className={`${s.diferencia} ${p.id === RECOMENDADO ? s.colPro : ''}`}>{INFO[p.id].soporteCorto}</td>
                ))}
              </tr>
              <tr className={s.tablaGrupo}><th scope="rowgroup" colSpan={4}>Igual en los tres</th></tr>
              {IGUAL_EN_LOS_TRES.map(fila => (
                <tr key={fila}>
                  <th scope="row">{fila}</th>
                  {PLANS.map(p => (
                    <td key={p.id} className={p.id === RECOMENDADO ? s.colPro : undefined}>
                      <span className={s.si}><Check size={17} strokeWidth={2.25} aria-hidden="true" /><span className="sr-only">Incluido</span></span>
                    </td>
                  ))}
                </tr>
              ))}
              <tr className={s.tablaCtas}>
                <td />
                {PLANS.map(p => (
                  <td key={p.id} className={p.id === RECOMENDADO ? s.colPro : undefined}>
                    {botonPlan(p.id, p.id === RECOMENDADO ? 'Empezar' : 'Elegir', p.id === RECOMENDADO)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* ─── Por qué empezar ahora, sin inventar plazos ─── */}
      <section className={`${s.wrap} ${s.section}`}>
        <div className={s.ahora}>
          {/* El vino empieza como tarjeta y se abre hasta los bordes de la
              pantalla al bajar (--abre, EstudioMotion). Sin movimiento se
              queda como tarjeta. */}
          <span className={s.ahoraFondo} data-expande="" aria-hidden="true" />
          <div>
            <Partido className={s.h2} texto="Adaptarse con calma sale mejor que hacerlo con *prisa*" />
            <p className={s.lead} data-sube="">
              Veri*Factu (RD 1007/2023) y la factura electrónica entre empresas (Ley 18/2022, «Crea y Crece») ya son ley.
              Cuándo te obligan lo marca el calendario oficial, que ya se ha movido más de una vez: tu asesor te dirá qué fecha te corresponde.
            </p>
          </div>
          <ul className={s.ahoraLista} data-sube="hijos">
            <li><Check size={18} aria-hidden="true" /><span>Lo que lleva tiempo no es el programa: es pasar tus clientes, revisar tus series, cargar el certificado y que todo el equipo sepa hacerlo.</span></li>
            <li><Check size={18} aria-hidden="true" /><span>Hecho ahora, lo haces a tu ritmo. Hecho la última semana, se hace con prisas.</span></li>
            <li><Check size={18} aria-hidden="true" /><span>Y mientras tanto ya ganas lo que ahorras: menos horas de papeleo y cobros con enlace de pago.</span></li>
          </ul>
        </div>
      </section>

      {/* ─── Preguntas ─── */}
      <section className={`${s.wrap} ${s.section}`} id="preguntas">
        <div className={s.faqRejilla}>
          <div className={s.faqCabeza}>
            <Partido className={s.h2} texto="Preguntas *frecuentes*" />
            <p className={s.lead} data-sube="">Lo que más nos preguntan antes de pagar.</p>
          </div>
          <div className={s.faq} data-sube="hijos">
            {FAQ.map((f, i) => {
              const abierta = faqAbierta === i;
              return (
                <div key={f.q} className={`${s.faqItem} ${abierta ? s.faqAbierta : ''}`}>
                  <h3 className={s.faqPregunta}>
                    <button
                      type="button"
                      className={s.faqBoton}
                      aria-expanded={abierta}
                      aria-controls={`faq-${i}`}
                      id={`faq-boton-${i}`}
                      onClick={() => setFaqAbierta(abierta ? null : i)}
                    >
                      <span>{f.q}</span>
                      <Plus size={18} className={s.faqIcono} aria-hidden="true" />
                    </button>
                  </h3>
                  <div className={s.faqPanel} id={`faq-${i}`} role="region" aria-labelledby={`faq-boton-${i}`}>
                    <div><p className={s.faqRespuesta}>{f.a}</p></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ─── Cierre ─── */}
      <div className={`${s.wrap} ${s.cierre}`} ref={cierreRef} data-acerca="">
        <Partido className={s.h2} texto="Deja tu facturación lista esta *semana*" />
        <p className={s.lead}>
          Crea tu cuenta gratis, trae tus clientes y prepara tu primera factura. Pagas solo cuando activas un plan,
          y cancelas cuando quieras.
        </p>
        <div className={s.cierreBotones}>
          {botonPlan(recomendado.id, `Empezar con ${recomendado.name}`, true, true)}
          <Link href="/login?modo=registro&origen=precios" className={s.cta} data-iman="">Crear mi cuenta gratis</Link>
        </div>
      </div>

      <p className={s.letraPequena}>
        Precios sin impuestos. A empresas y autónomos de Canarias se les añade el IGIC; a los del resto de España la factura va
        sin IGIC ni IVA, por inversión del sujeto pasivo. El código {CUPON} descuenta el 50{NBSP}% del primer mes; el plan anual
        incluye {MESES_GRATIS} meses gratis. ·{' '}
        <button type="button" className={s.propina} onClick={() => setPropina(true)}>Dejar una propina</button>
      </p>

      {/* Barra del móvil: el plan recomendado, siempre a un toque. */}
      <div className={`${s.barra} ${barra ? s.barraVisible : ''}`} aria-hidden={!barra}>
        <div>
          <strong>{recomendado.name} · {cifra(precioMes(recomendado))}{NBSP}€/mes</strong>
          <span>Sin permanencia</span>
        </div>
        <button
          type="button"
          className={`${s.cta} ${s.ctaPrincipal}`}
          onClick={() => void elegir(recomendado.id)}
          disabled={cargando !== null}
          tabIndex={barra ? 0 : -1}
        >
          {cargando === recomendado.id ? <Loader2 size={16} className="spin" /> : 'Empezar'}
        </button>
      </div>

      <TipModal isOpen={propina} onClose={() => setPropina(false)} />
      <SiteFooter />
    </div>
  );
}

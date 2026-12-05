import type { Metadata } from 'next';

import PaginaLegal from '@/components/public/PaginaLegal';
import { ENCARGADOS, dato } from '@/lib/legal/datos';
import { titularActual } from '@/lib/legal/titular';

export const metadata: Metadata = {
  title: 'Política de privacidad',
  description:
    'Qué datos trata KlimaFacturas, para qué, durante cuánto tiempo y cómo ejercer tus derechos.',
  alternates: { canonical: '/legal/privacidad' },
};

// Los datos del titular se editan en Administración: se leen en cada visita.
export const dynamic = 'force-dynamic';

export default async function Privacidad() {
  const t = await titularActual();
  return (
    <PaginaLegal
      completo={t.completo}
      titulo="Política de privacidad"
      entradilla="Qué datos tratamos, para qué, quién los toca y qué puedes exigirnos."
    >
      <section className="legal-seccion">
        <h2>Quién es el responsable</h2>
        <p>
          {dato(t.titular, 'nombre o razón social')}, con NIF{' '}
          {dato(t.nif, 'NIF')} y domicilio en{' '}
          {dato(t.domicilio, 'domicilio fiscal')}. Para cualquier cosa
          relacionada con tus datos: {dato(t.email, 'email de contacto')}.
        </p>
      </section>

      <section className="legal-seccion">
        <h2>Dos papeles distintos, y conviene no mezclarlos</h2>
        <p>
          Somos <strong>responsables</strong> de los datos de tu cuenta: tu
          correo, tu nombre, tus datos fiscales y lo que haga falta para
          cobrarte la suscripción.
        </p>
        <p>
          De los datos que tú metes en el programa —tus clientes, sus NIF, sus
          facturas— eres <strong>tú</strong> el responsable. Nosotros sólo los
          guardamos y los procesamos por tu cuenta, siguiendo tus
          instrucciones, como <strong>encargados del tratamiento</strong>. No
          los usamos para nada más: ni los vendemos, ni los cedemos, ni
          entrenamos nada con ellos.
        </p>
      </section>

      <section className="legal-seccion">
        <h2>Qué datos y con qué base legal</h2>
        <ul className="legal-lista">
          <li>
            <strong>Cuenta y acceso</strong> (correo, contraseña cifrada,
            nombre): para poder darte el servicio. Base: la ejecución del
            contrato.
          </li>
          <li>
            <strong>Datos fiscales</strong> (nombre o razón social, NIF,
            domicilio): para emitir tu factura de suscripción. Base: obligación
            legal.
          </li>
          <li>
            <strong>Datos de pago</strong>: los trata Stripe. Nosotros no
            vemos ni guardamos el número de tu tarjeta. Base: ejecución del
            contrato.
          </li>
          <li>
            <strong>Contenido de tu cuenta</strong> (clientes, productos,
            facturas, documentos): lo tratamos por tu cuenta, como encargados.
          </li>
          <li>
            <strong>Registros técnicos</strong> (direcciones IP y errores del
            servidor): para que el servicio funcione y sea seguro. Base:
            interés legítimo.
          </li>
          <li>
            <strong>Solicitudes de información</strong> (nombre, negocio,
            correo, teléfono si lo das y cómo facturas): para mandarte la
            información que pides en klimafacturas.com/info y, como mucho, dos
            correos más para ayudarte a empezar. Base: tu consentimiento, que
            retiras con el enlace «Dejar de recibir estos correos» de
            cualquiera de ellos. De tu conexión sólo guardamos una huella
            cifrada, para frenar abusos. Se borran a los doce meses, o antes
            si lo pides.
          </li>
          <li>
            <strong>De dónde llegaste</strong> (por ejemplo, «Instagram»,
            «Google» o el botón que pulsaste): una etiqueta corta que se guarda
            con tu solicitud de información o con tu cuenta al crearla, para
            saber qué canales nos funcionan. Sale del enlace y de la página de
            la que vienes en ese momento; no se guarda nada en tu navegador
            para sacarla. Base: interés legítimo.
          </li>
          <li>
            <strong>Si nos escribes por WhatsApp</strong>: tu número y lo que nos
            cuentes, para responderte. La conversación pasa por WhatsApp (Meta),
            con sus propias condiciones. Base: tu solicitud.
          </li>
        </ul>
      </section>

      <section className="legal-seccion">
        <h2>Quién más toca los datos</h2>
        <p>
          Sólo estos proveedores, y cada uno para lo suyo:
        </p>
        <ul className="legal-lista">
          {ENCARGADOS.map(e => (
            <li key={e.nombre}>
              <strong>{e.nombre}</strong> — {e.papel}. {e.ubicacion}.
            </li>
          ))}
        </ul>
      </section>

      <section className="legal-seccion">
        <h2>Cuánto tiempo se conservan</h2>
        <p>
          Mientras tengas la cuenta abierta. Cuando la cierres, borramos lo que
          podemos borrar. Lo que no podemos es lo que la ley nos obliga a
          conservar: las facturas y sus registros de facturación se guardan{' '}
          <strong>cuatro años</strong> por la normativa tributaria, y los
          registros Veri*Factu ya enviados a la Agencia Tributaria no se pueden
          retirar de allí.
        </p>
      </section>

      <section className="legal-seccion">
        <h2>Tus derechos</h2>
        <p>
          Puedes pedirnos acceso a tus datos, que los corrijamos, que los
          borremos, que limitemos su uso, oponerte a un tratamiento y pedir que
          te los entreguemos en un formato que puedas llevarte (el programa
          tiene su propia exportación en Ajustes, que puedes usar cuando
          quieras, sin pedir permiso).
        </p>
        <p>
          Escribe a {dato(t.email, 'email de contacto')} y te
          contestamos. Si crees que no lo hacemos bien, puedes reclamar ante la
          Agencia Española de Protección de Datos (aepd.es).
        </p>
      </section>

      <section className="legal-seccion">
        <h2>Seguridad</h2>
        <p>
          Los datos viajan cifrados y cada cuenta está aislada de las demás por
          reglas de acceso en la propia base de datos, no sólo en la
          aplicación. Los certificados digitales que subes para Veri*Factu se
          guardan cifrados y su contraseña no baja nunca al navegador.
        </p>
      </section>
    </PaginaLegal>
  );
}

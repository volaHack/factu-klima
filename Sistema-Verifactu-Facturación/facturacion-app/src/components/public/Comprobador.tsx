'use client';

/**
 * EL COMPROBADOR DE LA PORTADA: «¿TU PROGRAMA CUMPLE?»
 *
 * La lógica (qué se pregunta, en qué orden y qué se responde) está en
 * `lib/captacion/comprobador.ts`, con sus pruebas; aquí sólo se enseña.
 *
 * Una pregunta cada vez, con botones grandes de un toque (en el móvil no
 * hay que escribir nada). El veredicto sale en pantalla sin pedir el
 * correo: el correo se ofrece después, como «mándamelo», no como peaje.
 * Cada botón del veredicto lleva su `origen` (`comprobador-no-cumple`,
 * más de dónde vino la visita) para saber luego qué respuesta convierte.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import {
  FUENTES_COMPROBADOR, MULTA_TENENCIA, PREGUNTAS, preguntasPara, siguientePregunta, veredicto,
  type IdPregunta, type Nivel, type Respuestas,
} from '@/lib/captacion/comprobador';
import { conOrigen, origenDeBoton } from '@/lib/captacion/origen';

const ETIQUETA: Record<Nivel, string> = {
  'no-cumple': 'No cumple',
  riesgo: 'En riesgo',
  preguntar: 'Por confirmar',
  encaminado: 'Bien encaminado',
  'no-afecta': 'No te afecta',
};

/** Los dos botones del veredicto: el principal y el «sin compromiso». */
function acciones(nivel: Nivel, fuente: string | null) {
  const o = origenDeBoton(`comprobador-${nivel}`, fuente);
  const registro = conOrigen('/login?modo=registro', o);
  const info = conOrigen('/info', o);
  switch (nivel) {
    case 'no-cumple':
    case 'riesgo':
      return [
        { href: registro, texto: 'Crear cuenta gratis y cambiarme' },
        { href: info, texto: 'Mándame cómo hacerlo por correo' },
      ];
    case 'preguntar':
      return [
        { href: registro, texto: 'Crear cuenta gratis y comparar' },
        { href: info, texto: 'Mándame la información por correo' },
      ];
    case 'encaminado':
      return [
        { href: conOrigen('/precios', o), texto: 'Comparar con KlimaFacturas' },
        { href: info, texto: 'Mándame la información por correo' },
      ];
    case 'no-afecta':
      return [
        { href: info, texto: 'Mándame la información por correo' },
        { href: registro, texto: 'Crear cuenta gratis' },
      ];
  }
}

const euros = (n: number) => `${n.toLocaleString('es-ES')} €`;

export default function Comprobador({ fuente }: { fuente: string | null }) {
  const [r, setR] = useState<Respuestas>({});
  const titulo = useRef<HTMLHeadingElement>(null);
  // Sólo se mueve el foco después de que la persona conteste, nunca al cargar
  // la página (si no, el lector de pantalla saltaría aquí solo).
  const contestado = useRef(false);

  const actual = siguientePregunta(r);
  const v = veredicto(r);
  const orden = preguntasPara(r);
  const paso = actual ? orden.indexOf(actual) + 1 : orden.length;

  useEffect(() => {
    if (contestado.current) titulo.current?.focus({ preventScroll: true });
  }, [actual, v?.nivel]);

  const responder = (id: IdPregunta, valor: string) => {
    contestado.current = true;
    setR(prev => {
      const sig: Respuestas = { ...prev, [id]: valor };
      // Cambiar «cómo facturas» invalida lo que se contestó después.
      if (id === 'como') return { como: sig.como };
      return sig;
    });
  };

  const atras = () => {
    contestado.current = true;
    const hechas = orden.filter(id => r[id] !== undefined);
    const ultima = hechas[hechas.length - 1];
    if (!ultima) return;
    setR(prev => {
      const sig = { ...prev };
      delete sig[ultima];
      return sig;
    });
  };

  const empezar = () => {
    contestado.current = true;
    setR({});
  };

  return (
    <div className="comprobador-tarjeta" data-sube>
      <div className="comprobador-barra" aria-hidden="true">
        <span style={{ transform: `scaleX(${v ? 1 : (paso - 1) / Math.max(orden.length, 2)})` }} />
      </div>

      <div aria-live="polite">
        {actual && (
          <div key={actual} className="comprobador-paso">
            <p className="comprobador-contador">
              Pregunta {paso}{orden.length > 1 ? ` de ${orden.length}` : ''}
            </p>
            <h3 ref={titulo} tabIndex={-1} className="comprobador-pregunta">{PREGUNTAS[actual].texto}</h3>
            <p className="comprobador-ayuda">{PREGUNTAS[actual].ayuda}</p>
            <div className="comprobador-opciones" role="group" aria-label={PREGUNTAS[actual].texto}>
              {PREGUNTAS[actual].opciones.map(o => (
                <button key={o.valor} type="button" className="comprobador-opcion" onClick={() => responder(actual, o.valor)}>
                  {o.texto}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
            {paso > 1 && (
              <button type="button" className="comprobador-atras" onClick={atras}>
                <ArrowLeft size={14} aria-hidden="true" /> Atrás
              </button>
            )}
          </div>
        )}

        {v && (
          <div key={v.nivel} className="comprobador-veredicto" data-nivel={v.nivel}>
            <span className="comprobador-sello">{ETIQUETA[v.nivel]}</span>
            <h3 ref={titulo} tabIndex={-1} className="comprobador-pregunta">{v.titulo}</h3>
            <p className="comprobador-texto">{v.texto}</p>
            <ol className="comprobador-pasos">
              {v.pasos.map(p => <li key={p}>{p}</li>)}
            </ol>
            {v.multa && (
              <p className="comprobador-multa">
                <strong>{euros(MULTA_TENENCIA)} por cada ejercicio</strong> es la multa por tener un programa de
                facturación sin certificar o alterado (art. 201 bis de la Ley General Tributaria).
              </p>
            )}
            <div className="comprobador-acciones">
              {acciones(v.nivel, fuente).map((a, i) => (
                <Link key={a.href} href={a.href} className={i === 0 ? 'btn-primary btn-lg' : 'comprobador-secundario'}>
                  {a.texto}
                  {i === 0 && <ArrowRight size={16} aria-hidden="true" />}
                </Link>
              ))}
            </div>
            <button type="button" className="comprobador-atras" onClick={empezar}>
              <RotateCcw size={14} aria-hidden="true" /> Volver a empezar
            </button>
          </div>
        )}
      </div>

      <p className="comprobador-nota">
        Orientativo: no sustituye a la declaración responsable de tu proveedor ni a tu asesor. Basado en{' '}
        {FUENTES_COMPROBADOR}.
      </p>
    </div>
  );
}

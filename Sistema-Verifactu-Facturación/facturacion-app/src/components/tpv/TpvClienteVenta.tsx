'use client';

/**
 * LOS DATOS DEL CLIENTE, SIN SALIR DEL COBRO
 *
 * «¿Me la puede hacer a nombre de la empresa?» es una pregunta de todos los
 * días en un mostrador. Con esto el ticket sale como factura completa (F1)
 * con el NIF y el domicilio del cliente, que es lo que necesita para
 * deducírsela. Se busca en los clientes que ya hay o se da de alta aquí
 * mismo, con el NIF comprobado al teclearlo: una factura sellada con el NIF
 * mal ya no se arregla, se rectifica.
 *
 * Si el cliente elegido no tiene el NIF o el domicilio, se abre su ficha
 * para completarla antes de usarlo.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, Loader2, Search, UserPlus } from 'lucide-react';
import { getClients, saveClient } from '@/lib/storage';
import { Client, PaymentMethod } from '@/lib/types';
import { comprobarNifYNombre, normalizarNif } from '@/lib/validation/identidad';

interface Props {
  onElegir: (cliente: Client) => void;
  onVolver: () => void;
}

/** Lo que una factura completa necesita del cliente. */
export function faltaParaFactura(c: Pick<Client, 'nif' | 'businessName' | 'address'>): string | null {
  const error = comprobarNifYNombre(c.nif, c.businessName).find(p => p.gravedad === 'error');
  if (error) return error.mensaje;
  if (!c.address?.trim()) return 'Falta el domicilio del cliente: en una factura completa es obligatorio.';
  return null;
}

export const direccionDeCliente = (c: Pick<Client, 'address' | 'postalCode' | 'city'>) =>
  [c.address?.trim(), [c.postalCode?.trim(), c.city?.trim()].filter(Boolean).join(' ')].filter(Boolean).join(', ');

const VACIO = { nif: '', businessName: '', address: '', postalCode: '', city: '', email: '' };

export default function TpvClienteVenta({ onElegir, onVolver }: Props) {
  const [clientes, setClientes] = useState<Client[] | null>(null);
  const [busca, setBusca] = useState('');
  const [ficha, setFicha] = useState<(typeof VACIO & { id?: string; original?: Client }) | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState('');
  const buscador = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vivo = true;
    getClients()
      .then(cs => { if (vivo) setClientes(cs.filter(c => c.active !== false && !c.isWalkIn && !c.esProveedor)); })
      .catch(() => { if (vivo) setClientes([]); });
    buscador.current?.focus();
    return () => { vivo = false; };
  }, []);

  const encontrados = useMemo(() => {
    if (!clientes) return [];
    const q = busca.trim().toLowerCase();
    const nifQ = normalizarNif(busca);
    const lista = q
      ? clientes.filter(c => c.businessName.toLowerCase().includes(q)
        || (c.tradeName ?? '').toLowerCase().includes(q)
        || (nifQ && normalizarNif(c.nif).includes(nifQ)))
      : clientes;
    return lista.slice(0, 6);
  }, [clientes, busca]);

  const elegir = (c: Client) => {
    if (faltaParaFactura(c)) {
      setFallo('');
      setFicha({
        id: c.id, original: c, nif: c.nif, businessName: c.businessName,
        address: c.address, postalCode: c.postalCode, city: c.city, email: c.email,
      });
      return;
    }
    onElegir(c);
  };

  const nuevo = () => {
    // Si lo buscado parece un NIF, se aprovecha.
    const nif = normalizarNif(busca);
    const pareceNif = /^[0-9XYZA-W]\d{6,7}[0-9A-Z]$/.test(nif);
    setFallo('');
    setFicha({ ...VACIO, nif: pareceNif ? nif : '', businessName: pareceNif ? '' : busca.trim() });
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ficha) return;
    const datos = { ...ficha, nif: normalizarNif(ficha.nif), businessName: ficha.businessName.trim() };
    const problema = faltaParaFactura(datos);
    if (problema) { setFallo(problema); return; }
    const repetido = clientes?.find(c => c.id !== ficha.id && normalizarNif(c.nif) === datos.nif);
    if (repetido) { setFallo(`Ya tienes a ${repetido.businessName} con ese NIF: búscalo arriba.`); return; }
    setGuardando(true);
    setFallo('');
    const ahora = new Date().toISOString();
    const cliente: Client = {
      ...(ficha.original ?? {
        id: crypto.randomUUID(), tradeName: '', phone: '', contactPerson: '', province: '', country: 'España',
        paymentDays: 0, defaultPaymentMethod: PaymentMethod.EFECTIVO, notes: 'Alta desde el TPV', active: true, createdAt: ahora,
      }),
      nif: datos.nif,
      businessName: datos.businessName,
      address: datos.address.trim(),
      postalCode: datos.postalCode.trim(),
      city: datos.city.trim(),
      email: datos.email.trim(),
      updatedAt: ahora,
    } as Client;
    try {
      await saveClient(cliente);
      onElegir(cliente);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se ha podido guardar el cliente.');
      setGuardando(false);
    }
  };

  const campo = (k: keyof typeof VACIO, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={`tpvcl-campo tpvcl-campo--${k}`}>
      <span>{etiqueta}</span>
      <input
        value={ficha?.[k] ?? ''}
        onChange={e => setFicha(f => (f ? { ...f, [k]: e.target.value } : f))}
        {...extra}
      />
    </label>
  );

  return (
    <div className="tpvcl">
      <div className="tpvcl-cabecera">
        <button type="button" className="tpvcl-volver" onClick={ficha ? () => setFicha(null) : onVolver} aria-label="Volver">
          <ArrowLeft size={16} />
        </button>
        <div>
          <strong>{ficha ? (ficha.original ? 'Completa la ficha' : 'Cliente nuevo') : 'Factura con datos del cliente'}</strong>
          <span>Sale como factura completa con su NIF, en vez de ticket</span>
        </div>
      </div>

      {ficha ? (
        <form className="tpvcl-ficha" onSubmit={guardar}>
          {campo('nif', 'NIF / CIF', { autoFocus: !ficha.nif, autoCapitalize: 'characters', placeholder: 'B12345674' })}
          {campo('businessName', 'Nombre o razón social', { autoFocus: Boolean(ficha.nif) && !ficha.businessName })}
          {campo('address', 'Domicilio', { placeholder: 'Calle, número, piso' })}
          <div className="tpvcl-fila">
            {campo('postalCode', 'C.P.', { inputMode: 'numeric', maxLength: 5 })}
            {campo('city', 'Población')}
          </div>
          {campo('email', 'Correo (opcional)', { type: 'email', placeholder: 'para mandarle la factura' })}
          {fallo && <p className="tpvc-error" role="alert">{fallo}</p>}
          <button type="submit" className="tpvd-boton tpvd-boton--principal" disabled={guardando}>
            {guardando ? <Loader2 size={16} className="spin" /> : <Building2 size={16} />}
            {ficha.original ? 'Guardar y usar' : 'Dar de alta y usar'}
          </button>
        </form>
      ) : (
        <>
          <label className="tpvcl-buscar">
            <Search size={16} />
            <input
              ref={buscador}
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Nombre o NIF del cliente"
              aria-label="Buscar cliente"
              onKeyDown={e => { if (e.key === 'Enter' && encontrados[0]) { e.preventDefault(); elegir(encontrados[0]); } }}
            />
          </label>
          <ul className="tpvcl-lista">
            {clientes === null && <li className="tpvcl-nota"><Loader2 size={14} className="spin" /> Cargando clientes…</li>}
            {clientes !== null && encontrados.length === 0 && (
              <li className="tpvcl-nota">{busca ? 'Ningún cliente coincide.' : 'Todavía no hay clientes guardados.'}</li>
            )}
            {encontrados.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => elegir(c)}>
                  <strong>{c.businessName}</strong>
                  <span>{c.nif || 'Sin NIF'}{c.city ? ` · ${c.city}` : ''}</span>
                  {faltaParaFactura(c) && <em>Completar ficha</em>}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="tpvd-boton tpvcl-nuevo" onClick={nuevo}>
            <UserPlus size={16} /> Cliente nuevo{busca.trim() ? ` «${busca.trim()}»` : ''}
          </button>
        </>
      )}
    </div>
  );
}

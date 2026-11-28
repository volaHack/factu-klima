import 'server-only';

/**
 * EL CERTIFICADO DE LA EMPRESA, LISTO PARA HABLAR CON LA AEAT — SOLO SERVIDOR
 *
 * El mismo que se sube en la pantalla de Veri*Factu sirve para la factura
 * electrónica (la SPFE también autentica con certificado). Se descifra en
 * memoria, se usa y se va: no se guarda, no se registra, no se devuelve.
 *
 * Las comprobaciones son las del envío de Veri*Factu: que haya uno válido,
 * que sea del NIF de la empresa (con otro NIF la AEAT rechaza el envío
 * entero) y que lleve la contraseña cifrada.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptCertificateBlob } from './certificateEncryption';
import { avisoNifDistinto, certificadoValeParaNif, nifsEnTexto } from './titular';
import type { CredencialCertificado } from './clienteAeat';

export type CargaCredencial =
  | { ok: true; credencial: CredencialCertificado; nifTitular: string }
  | { ok: false; error: string };

function titularDe(subject: string | null | undefined, nifEmpresa: string): string {
  const nif = nifEmpresa.replace(/[\s-]/g, '').toUpperCase();
  const nifs = nifsEnTexto(subject);
  return nifs.includes(nif) ? nif : nifs[0] ?? nif;
}

export async function cargarCredencial(db: SupabaseClient, userId: string, nifEmpresa: string): Promise<CargaCredencial> {
  const { data: cert } = await db
    .from('verifactu_certificates')
    .select('id, certificate_data, certificate_password_encrypted, subject_name')
    .eq('user_id', userId)
    .eq('is_valid', true)
    .eq('is_revoked', false)
    .order('uploaded_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!cert) return { ok: false, error: 'No hay ningún certificado cargado. Súbelo en la pantalla de Veri*Factu: es el mismo que pide la AEAT para la factura electrónica.' };
  if (certificadoValeParaNif(cert.subject_name, nifEmpresa) === false) return { ok: false, error: avisoNifDistinto(cert.subject_name, nifEmpresa) };
  if (!cert.certificate_password_encrypted) {
    return { ok: false, error: 'El certificado guardado no lleva la contraseña cifrada. Vuelve a subirlo para poder enviar.' };
  }
  try {
    return {
      ok: true,
      credencial: {
        pfx: decryptCertificateBlob(cert.certificate_data as string),
        passphrase: decryptCertificateBlob(cert.certificate_password_encrypted as string).toString('utf8'),
      },
      // El remitente del mensaje es el titular del certificado. Un
      // certificado de representante trae dos NIF (la empresa y la
      // persona): manda el de la empresa. Si no se lee ninguno, el suyo.
      nifTitular: titularDe(cert.subject_name, nifEmpresa),
    };
  } catch {
    return { ok: false, error: 'No se ha podido descifrar el certificado en el servidor. Vuelve a subirlo.' };
  }
}

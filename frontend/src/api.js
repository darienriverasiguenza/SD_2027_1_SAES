// Cliente de la API del SAES: agrega el Access Token de Cognito (como pide GC-1) y
// convierte los errores del contrato {codigo, mensaje, campos} en ErrorApi.
import { fetchAuthSession } from 'aws-amplify/auth';
import { lineasDeError } from './logica.js';

const BASE = `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api/v1`;

export class ErrorApi extends Error {
  constructor(status, cuerpo) {
    const lineas = lineasDeError(cuerpo, status);
    super(lineas[0]);
    this.status = status;
    this.codigo = cuerpo?.codigo;
    this.lineas = lineas;
  }
}

// Boleta (username) y roles (cognito:groups) del usuario que inició sesión.
export async function sesion() {
  const { tokens } = await fetchAuthSession();
  const datos = tokens?.accessToken?.payload ?? {};
  return { boleta: datos.username, roles: datos['cognito:groups'] ?? [] };
}

// binario: true -> devuelve un Blob (p. ej. el comprobante PDF de GC-5).
export async function api(metodo, ruta, { query, cuerpo, binario } = {}) {
  const { tokens } = await fetchAuthSession();
  const url = new URL(BASE + ruta);
  for (const [k, v] of Object.entries(query ?? {})) if (v != null && v !== '') url.searchParams.set(k, v);
  const r = await fetch(url, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${tokens?.accessToken?.toString() ?? ''}`,
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (binario && r.ok) return r.blob();
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorApi(r.status, datos);
  return datos;
}

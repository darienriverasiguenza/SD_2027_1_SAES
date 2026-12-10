// Utilidades compartidas por todas las rutas de GC-1.

// Roles del SAES = grupos del User Pool (ver infrastructure/template.yaml).
export const ROLES = ['Alumno', 'Docente', 'Administrador'];

// Si alguien estuviera en varios grupos, gana el de mayor privilegio.
const PRIORIDAD = ['Administrador', 'Docente', 'Alumno'];

/**
 * Claims del Access Token. API Gateway (HTTP API, payload 2.0) ya valido
 * firma, vigencia, emisor y client_id antes de llamar a la Lambda.
 */
export function claimsDe(event) {
  return event?.requestContext?.authorizer?.jwt?.claims ?? {};
}

/**
 * Grupos de Cognito del usuario. El authorizer JWT los entrega como texto,
 * por ejemplo "[Administrador]" o "[Alumno Docente]"; en pruebas pueden ser arreglo.
 */
export function gruposDe(event) {
  return normalizarGrupos(claimsDe(event)['cognito:groups']);
}

export function normalizarGrupos(g) {
  if (!g) return [];
  if (Array.isArray(g)) return g;
  return String(g).replace(/[[\]]/g, '').split(/[,\s]+/).filter(Boolean);
}

/** Rol principal segun una lista de grupos, o null si no hay ningun grupo del SAES. */
export function rolDeGrupos(grupos) {
  return PRIORIDAD.find((r) => grupos.includes(r)) ?? null;
}

/** Rol principal del usuario o null si no pertenece a ningun grupo del SAES. */
export function rolDe(event) {
  return rolDeGrupos(gruposDe(event));
}

/** true si alguno de los grupos del usuario esta en x-roles de la operacion. */
export function tieneRol(event, permitidos) {
  return gruposDe(event).some((g) => permitidos.includes(g));
}

export function respuesta(statusCode, cuerpo) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  };
}

/** Respuesta de error con el esquema Error del contrato: { codigo, mensaje, campos }. */
export function error(statusCode, codigo, mensaje, campos = []) {
  return respuesta(statusCode, { codigo, mensaje, campos });
}

export const sinPermiso = () =>
  error(403, 'SIN_PERMISO', 'Tu rol no tiene permiso para esta operación.');

/** Lee el cuerpo JSON de la peticion (HTTP API puede mandarlo en base64). */
export function leerCuerpo(event) {
  if (!event?.body) return {};
  const texto = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  const cuerpo = JSON.parse(texto); // SyntaxError -> 400 en el handler
  if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    throw new SyntaxError('El cuerpo debe ser un objeto JSON.');
  }
  return cuerpo;
}

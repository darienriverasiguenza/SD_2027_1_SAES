// Identidad del que llama, a partir de los claims que deja el autorizador JWT de API Gateway.
//
// - Usuarios: cognito:groups = Alumno | Docente | Administrador; username = boleta o número de empleado.
// - Servicios (token M2M, client credentials): sin grupos; el scope "saes-api/servicio.gcN"
//   se traduce al rol "Servicio GC-N", que es como lo nombra x-roles en el contrato.

const lista = (valor) => {
  if (!valor) return [];
  if (Array.isArray(valor)) return valor;
  // API Gateway HTTP entrega los arreglos como texto: "[Docente Administrador]"
  return String(valor).replace(/^\[|\]$/g, '').split(/[\s,]+/).filter(Boolean);
};

export function identidad(evento) {
  const claims = evento?.requestContext?.authorizer?.jwt?.claims;
  if (!claims) return null;
  const roles = lista(claims['cognito:groups']);
  for (const m of String(claims.scope || '').matchAll(/servicio\.gc(\d+)/gi)) roles.push(`Servicio GC-${m[1]}`);
  const usuario = claims.username || claims['cognito:username'] || claims.client_id || claims.sub;
  return { usuario, roles };
}

export const tieneRol = (id, rol) => id.roles.includes(rol);

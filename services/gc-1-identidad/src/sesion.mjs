// GET /api/v1/auth/me  (x-roles: Alumno, Docente, Administrador)
// El portal lo llama justo despues de signIn() para saber a que pantalla ir.

import { claimsDe, error, respuesta, rolDe } from './comun.mjs';
import { ROLES_PERMISOS } from './permisos.mjs';

export function obtenerSesion(event) {
  const rol = rolDe(event);
  if (!rol) {
    return error(403, 'SIN_PERMISO', 'Tu cuenta no tiene un rol asignado. Acude a gestión escolar.');
  }
  const { rutaInicio, permisos } = ROLES_PERMISOS[rol];
  const claims = claimsDe(event);
  return respuesta(200, {
    rol,
    rutaInicio,
    permisos,
    // En el Access Token el nombre de usuario viene en "username" (= numero de cuenta).
    numeroCuenta: claims.username ?? claims['cognito:username'] ?? null,
  });
}

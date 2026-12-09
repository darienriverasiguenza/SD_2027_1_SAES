// GET /api/v1/roles  (x-roles: Administrador)

import { respuesta, ROLES, sinPermiso, tieneRol } from './comun.mjs';
import { ROLES_PERMISOS } from './permisos.mjs';

export function consultarRoles(event) {
  if (!tieneRol(event, ['Administrador'])) return sinPermiso();
  return respuesta(
    200,
    ROLES.map((id) => ({
      id,
      descripcion: ROLES_PERMISOS[id].descripcion,
      permisos: ROLES_PERMISOS[id].permisos,
    })),
  );
}

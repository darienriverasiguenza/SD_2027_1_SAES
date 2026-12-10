// Regla de GC-6: un Docente (sin rol Administrador) solo trabaja con los grupos que GC-3 le asignó.
// El filtro de la UI no basta: la API debe negarlo también.
import { ErrorApi } from './errores.js';
import { tieneRol } from './auth.js';

export async function exigirGrupoDelDocente(gc3, quien, idGrupo, llamada) {
  if (!tieneRol(quien, 'Docente') || tieneRol(quien, 'Administrador')) return;
  const grupos = await gc3.gruposDelDocente(quien.usuario, llamada);
  if (!grupos.has(Number(idGrupo))) {
    throw new ErrorApi(403, 'SIN_PERMISO', 'Ese grupo no está asignado a tu carga académica.');
  }
}

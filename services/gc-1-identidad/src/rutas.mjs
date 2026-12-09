// Enrutador de GC-1: una sola Lambda atiende todas las rutas del contrato.
// No importa el SDK de AWS, para que las pruebas corran sin instalar nada.

import { error, leerCuerpo } from './comun.mjs';
import { obtenerSesion } from './sesion.mjs';
import { consultarRoles } from './roles.mjs';
import { crearUsuario, listarUsuarios } from './usuarios.mjs';

export async function atender(event, servicios) {
  try {
    switch (event.routeKey) {
      case 'GET /api/v1/auth/me':
        return obtenerSesion(event);
      case 'GET /api/v1/roles':
        return consultarRoles(event);
      case 'POST /api/v1/usuarios':
        return await crearUsuario(event, leerCuerpo(event), servicios);
      case 'GET /api/v1/usuarios':
        return await listarUsuarios(event, servicios);
      default:
        return error(404, 'RUTA_NO_ENCONTRADA', `Ruta no atendida por GC-1: ${event.routeKey}`);
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      return error(400, 'DATOS_INVALIDOS', 'El cuerpo no es un JSON válido.');
    }
    console.error(err);
    return error(500, 'ERROR_INTERNO', 'Error interno. Revisa los logs en CloudWatch.');
  }
}

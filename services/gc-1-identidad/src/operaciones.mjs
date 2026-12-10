// Operaciones de GC-1. Cada una tiene su propia Lambda (ver src/handlers/ y la seccion GC-1
// de infrastructure/template.yaml); todas comparten este codigo.
// No importa el SDK de AWS, para que las pruebas corran sin instalar nada.

import { error, leerCuerpo } from './comun.mjs';
import { obtenerSesion } from './sesion.mjs';
import { consultarRoles } from './roles.mjs';
import {
  confirmarRecuperacion,
  establecerNuevaContrasena,
  iniciarSesion,
  solicitarRecuperacion,
} from './autenticacion.mjs';

// operacion -> ruta del contrato y funcion que la atiende
export const OPERACIONES = {
  // Publicas (Auth: NONE en el template)
  iniciarSesion: {
    ruta: 'POST /api/v1/auth/login',
    atender: (event, servicios) => iniciarSesion(leerCuerpo(event), servicios),
  },
  establecerNuevaContrasena: {
    ruta: 'POST /api/v1/auth/nueva-contrasena',
    atender: (event, servicios) => establecerNuevaContrasena(leerCuerpo(event), servicios),
  },
  solicitarRecuperacion: {
    ruta: 'POST /api/v1/auth/recuperacion',
    atender: (event, servicios) => solicitarRecuperacion(leerCuerpo(event), servicios),
  },
  confirmarRecuperacion: {
    ruta: 'POST /api/v1/auth/recuperacion/confirmar',
    atender: (event, servicios) => confirmarRecuperacion(leerCuerpo(event), servicios),
  },
  // Con token de Cognito
  obtenerSesion: { ruta: 'GET /api/v1/auth/me', atender: (event) => obtenerSesion(event) },
  consultarRoles: { ruta: 'GET /api/v1/roles', atender: (event) => consultarRoles(event) },
};

/** Ejecuta UNA operacion (lo que hace cada Lambda), con el manejo de errores comun. */
export async function ejecutar(operacion, event, servicios) {
  try {
    return await OPERACIONES[operacion].atender(event, servicios);
  } catch (err) {
    if (err instanceof SyntaxError) {
      return error(400, 'DATOS_INVALIDOS', 'El cuerpo no es un JSON válido.');
    }
    console.error(err);
    return error(500, 'ERROR_INTERNO', 'Error interno. Revisa los logs en CloudWatch.');
  }
}

/** Elige la operacion por routeKey. Solo para pruebas y ejecucion local. */
export function atender(event, servicios) {
  const operacion = Object.keys(OPERACIONES).find((op) => OPERACIONES[op].ruta === event.routeKey);
  if (!operacion) {
    return Promise.resolve(error(404, 'RUTA_NO_ENCONTRADA', `Ruta no atendida por GC-1: ${event.routeKey}`));
  }
  return ejecutar(operacion, event, servicios);
}

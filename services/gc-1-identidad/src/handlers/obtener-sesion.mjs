// Lambda Gc1ObtenerSesionFunction · GET /api/v1/auth/me
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('obtenerSesion', event);

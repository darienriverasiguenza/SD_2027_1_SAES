// Lambda Gc1NuevaContrasenaFunction · POST /api/v1/auth/nueva-contrasena
import { servicios } from '../cognito.mjs';
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('establecerNuevaContrasena', event, servicios);

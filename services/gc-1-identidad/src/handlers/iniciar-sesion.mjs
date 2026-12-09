// Lambda Gc1IniciarSesionFunction · POST /api/v1/auth/login
import { servicios } from '../cognito.mjs';
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('iniciarSesion', event, servicios);

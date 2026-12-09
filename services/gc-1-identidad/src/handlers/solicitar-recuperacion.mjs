// Lambda Gc1SolicitarRecuperacionFunction · POST /api/v1/auth/recuperacion
import { servicios } from '../cognito.mjs';
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('solicitarRecuperacion', event, servicios);

// Lambda Gc1ConfirmarRecuperacionFunction · POST /api/v1/auth/recuperacion/confirmar
import { servicios } from '../cognito.mjs';
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('confirmarRecuperacion', event, servicios);

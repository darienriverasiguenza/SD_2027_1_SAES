// Lambda Gc1ConsultarRolesFunction · GET /api/v1/roles
import { ejecutar } from '../operaciones.mjs';

export const handler = (event) => ejecutar('consultarRoles', event);

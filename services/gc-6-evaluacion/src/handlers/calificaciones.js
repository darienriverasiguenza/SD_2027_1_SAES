// Lambda Gc6CalificacionesFunction → CalificacionesService
// Rutas con tag "Calificaciones" del contrato: lista de captura, asignar calificación y
// solicitudes de corrección (solicitar, consultar y resolver).
import { crearHandler } from '../lib/http.js';
import { obtenerDependencias } from '../lib/dependencias.js';
import { crearCalificacionesService } from '../servicios/calificaciones.js';

let servicio;
export const handler = crearHandler(async () => {
  if (!servicio) servicio = crearCalificacionesService(await obtenerDependencias());
  return servicio;
}, { tag: 'Calificaciones' });

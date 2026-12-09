// Lambda Gc6EvaluacionesFunction → EvaluacionesService
// Rutas con tag "Evaluaciones" del contrato: registrar y consultar evaluaciones, cerrar acta.
import { crearHandler } from '../lib/http.js';
import { obtenerDependencias } from '../lib/dependencias.js';
import { crearEvaluacionesService } from '../servicios/evaluaciones.js';

let servicio;
export const handler = crearHandler(async () => {
  if (!servicio) servicio = crearEvaluacionesService(await obtenerDependencias());
  return servicio;
}, { tag: 'Evaluaciones' });

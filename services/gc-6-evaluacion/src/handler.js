// Lambda Gc6EvaluacionFunction (una por GC, ver README principal).
// Atiende las 11 rutas del contrato de GC-6; cada operación la resuelve su clase de servicio
// del diagrama de clases: EvaluacionesService, CalificacionesService o ResultadosService.
import { crearHandler } from './lib/http.js';
import { obtenerDependencias } from './lib/dependencias.js';
import { crearEvaluacionesService } from './servicios/evaluaciones.js';
import { crearCalificacionesService } from './servicios/calificaciones.js';
import { crearResultadosService } from './servicios/resultados.js';

export function crearServicioGc6(deps) {
  return {
    ...crearEvaluacionesService(deps),
    ...crearCalificacionesService(deps),
    ...crearResultadosService(deps),
  };
}

let servicio;
export const handler = crearHandler(async () => {
  if (!servicio) servicio = crearServicioGc6(await obtenerDependencias());
  return servicio;
});

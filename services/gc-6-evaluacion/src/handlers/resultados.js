// Lambda Gc6ResultadosFunction → ResultadosService
// Rutas con tag "Resultados" del contrato: consolidar, publicar resultados y consultar
// las calificaciones de un alumno.
import { crearHandler } from '../lib/http.js';
import { obtenerDependencias } from '../lib/dependencias.js';
import { crearResultadosService } from '../servicios/resultados.js';

let servicio;
export const handler = crearHandler(async () => {
  if (!servicio) servicio = crearResultadosService(await obtenerDependencias());
  return servicio;
}, { tag: 'Resultados' });

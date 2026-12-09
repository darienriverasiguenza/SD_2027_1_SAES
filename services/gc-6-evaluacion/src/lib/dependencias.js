// Dependencias reales de los servicios (una vez por contenedor de Lambda).
import { obtenerPool } from './db.js';
import { crearRepositorio } from '../repositorio/mariadb.js';
import { crearClienteGC5 } from '../clientes/gc5.js';

let dependencias;

export async function obtenerDependencias() {
  if (!dependencias) dependencias = { repo: crearRepositorio(await obtenerPool()), gc5: crearClienteGC5() };
  return dependencias;
}

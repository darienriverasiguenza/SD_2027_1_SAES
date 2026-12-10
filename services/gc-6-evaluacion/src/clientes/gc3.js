// Cliente de GC-3 Docentes: GET /api/v1/docentes/yo/carga-academica (con el token del docente).
// GC-6 lo usa para que un docente solo trabaje con los grupos que GC-3 le tiene asignados.
//
// Igual que el cliente de GC-5: se reenvía el token del usuario y la URL base es la de la API
// por la que llegó la petición. Opcional, para pruebas (variables de entorno):
//   GC3_API_URL               fuerza otra URL base
//   GC3_ASIGNACIONES_JSON     solo en local: archivo JSON {"<numero de empleado>": [idGrupo, ...]}

import { readFileSync } from 'node:fs';
import { dependenciaNoDisponible } from '../lib/errores.js';

export function crearClienteGC3() {
  const e = process.env;
  return {
    // Set con los ids de grupo del docente que hizo la petición (vacío si no está ligado a un docente).
    async gruposDelDocente(usuario, { urlApi, token } = {}) {
      if (e.GC3_ASIGNACIONES_JSON) {
        const todos = JSON.parse(readFileSync(e.GC3_ASIGNACIONES_JSON, 'utf8'));
        return new Set(todos[usuario] ?? []);
      }
      const base = e.GC3_API_URL || urlApi;
      if (!base) throw dependenciaNoDisponible('No se conoce la URL de la API para consultar a GC-3.');
      let r;
      try {
        r = await fetch(`${base.replace(/\/$/, '')}/docentes/yo/carga-academica`, {
          headers: token ? { authorization: token } : {},
          signal: AbortSignal.timeout(5000),
        });
      } catch (err) {
        throw dependenciaNoDisponible(`GC-3 no respondió: ${err.message}`);
      }
      if (r.status === 404) return new Set(); // DOCENTE_NO_VINCULADO o DOCENTE_NO_ENCONTRADO
      if (!r.ok) throw dependenciaNoDisponible(`GC-3 respondió ${r.status} al consultar la carga académica.`);
      const carga = await r.json();
      return new Set((carga.materias ?? []).flatMap((m) => (m.grupos ?? []).map((g) => Number(g.idGrupo))));
    },
  };
}

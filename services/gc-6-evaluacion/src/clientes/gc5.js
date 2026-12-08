// Cliente de GC-5 Inscripciones: GET /api/v1/inscripciones?idGrupo&periodo (contrato de GC-5).
// GC-6 lo usa para saber qué alumnos están inscritos en un grupo.
//
// Se reenvía el token del usuario que llamó a GC-6 (Docente o Administrador, roles que el
// contrato de GC-5 permite en esa operación). Así no hace falta un App Client M2M de Cognito,
// que el template compartido aún no tiene porque cobra fuera del Free plan.
//
// Configuración (variables de entorno):
//   GC5_API_URL          URL base, p. ej. https://<id>.execute-api.us-east-2.amazonaws.com/api/v1
//                        (en AWS la pone el template a partir de SaesApi)
//   GC5_INSCRITOS_JSON   solo en local: archivo JSON con [{idGrupo, periodo, boleta, nombreAlumno}]

import { readFileSync } from 'node:fs';
import { dependenciaNoDisponible } from '../lib/errores.js';

export function crearClienteGC5() {
  const e = process.env;
  return {
    async inscritosDelGrupo(idGrupo, periodo, token) {
      if (e.GC5_INSCRITOS_JSON) {
        const todos = JSON.parse(readFileSync(e.GC5_INSCRITOS_JSON, 'utf8'));
        return todos.filter((i) => i.idGrupo === Number(idGrupo) && i.periodo === periodo);
      }
      if (!e.GC5_API_URL) throw dependenciaNoDisponible('GC-5 Inscripciones no está configurado (GC5_API_URL).');
      const url = new URL(`${e.GC5_API_URL.replace(/\/$/, '')}/inscripciones`);
      url.searchParams.set('idGrupo', idGrupo);
      url.searchParams.set('periodo', periodo);
      let r;
      try {
        r = await fetch(url, { headers: token ? { authorization: token } : {}, signal: AbortSignal.timeout(5000) });
      } catch (err) {
        throw dependenciaNoDisponible(`GC-5 no respondió: ${err.message}`);
      }
      if (!r.ok) throw dependenciaNoDisponible(`GC-5 respondió ${r.status} al consultar inscritos.`);
      return (await r.json()).filter((i) => (i.estado ?? 'ACTIVA') === 'ACTIVA');
    },
  };
}

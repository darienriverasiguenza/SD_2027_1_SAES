// EvaluacionesService (GC-6): registrarEvaluacion, consultarEvaluaciones, cerrarActa.
// Reglas tomadas del diagrama de secuencia de GC-6, secciones 1, 2 y 5.

import { conflicto, datosInvalidos, noEncontrado } from '../lib/errores.js';
import { exigirGrupoDelDocente } from '../lib/docentes.js';

export function crearEvaluacionesService({ repo, gc5, gc3 }) {
  return {
    // POST /evaluaciones → 201 Evaluacion
    async registrarEvaluacion({ cuerpo, llamada }, quien) {
      await exigirGrupoDelDocente(gc3, quien, cuerpo.idGrupo, llamada);
      const suma = await repo.sumaPonderacion(cuerpo);
      if (suma + cuerpo.ponderacion > 100) {
        throw datosInvalidos(
          'La suma de ponderaciones del grupo pasaría de 100.',
          [{ campo: 'ponderacion', mensaje: `Disponible: ${100 - suma}` }],
          'PONDERACION_EXCEDIDA',
        );
      }
      const evaluacion = await repo.crearEvaluacion({ ...cuerpo, creadaPor: quien.usuario });
      return { status: 201, cuerpo: evaluacion };
    },

    // GET /evaluaciones?idGrupo&periodo → 200 List<Evaluacion>
    async consultarEvaluaciones({ query, llamada }, quien) {
      await exigirGrupoDelDocente(gc3, quien, query.idGrupo, llamada);
      return { status: 200, cuerpo: await repo.listarEvaluaciones(query) };
    },

    // PATCH /evaluaciones/{idEvaluacion}/acta {estado: CERRADA} → 200 Evaluacion
    async cerrarActa({ ruta, llamada }, quien) {
      const evaluacion = await repo.obtenerEvaluacion(ruta.idEvaluacion);
      if (!evaluacion) throw noEncontrado('EVALUACION_NO_ENCONTRADA', 'La evaluación no existe.');
      await exigirGrupoDelDocente(gc3, quien, evaluacion.idGrupo, llamada);
      if (evaluacion.estadoActa === 'CERRADA') throw conflicto('ACTA_CERRADA', 'El acta ya está cerrada.');

      const inscritos = await gc5.inscritosDelGrupo(evaluacion.idGrupo, evaluacion.periodo, llamada);
      const calificados = new Set((await repo.calificacionesDeEvaluacion(evaluacion.idEvaluacion)).map((c) => c.boleta));
      const pendientes = inscritos.filter((i) => !calificados.has(i.boleta));
      if (pendientes.length) {
        throw conflicto(
          'CALIFICACIONES_PENDIENTES',
          'Hay alumnos inscritos sin calificación.',
          pendientes.map((i) => ({ campo: i.boleta, mensaje: `Sin calificación: ${i.nombreAlumno ?? ''}`.trim() })),
        );
      }
      return { status: 200, cuerpo: await repo.cerrarActa(evaluacion.idEvaluacion) };
    },
  };
}

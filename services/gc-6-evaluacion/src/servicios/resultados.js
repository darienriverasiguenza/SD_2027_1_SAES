// ResultadosService (GC-6): consolidar, publicarResultados, consultarCalificaciones.
// Reglas tomadas del diagrama de secuencia de GC-6, secciones 7, 8 y 9.

import { tieneRol } from '../lib/auth.js';
import { conflicto, datosInvalidos, noEncontrado } from '../lib/errores.js';
import { publicarEvento } from '../lib/eventos.js';

export const CALIFICACION_APROBATORIA = 6;
const redondear = (n) => Math.round(n * 100) / 100;

// Promedio ponderado por alumno y materia: Σ(calificación · ponderación) / Σ(ponderaciones del grupo)
export function calcularResultados(evaluaciones, calificaciones) {
  const evalPorId = new Map(evaluaciones.map((e) => [e.idEvaluacion, e]));
  const pesoGrupo = new Map(); // "materia|grupo" → Σ ponderaciones
  for (const e of evaluaciones) {
    const k = `${e.claveMateria}|${e.idGrupo}`;
    pesoGrupo.set(k, (pesoGrupo.get(k) || 0) + e.ponderacion);
  }
  const acumulado = new Map(); // "boleta|materia|grupo" → Σ c·p
  for (const c of calificaciones) {
    const e = evalPorId.get(c.idEvaluacion);
    const k = `${c.boleta}|${e.claveMateria}|${e.idGrupo}`;
    acumulado.set(k, (acumulado.get(k) || 0) + c.calificacion * e.ponderacion);
  }
  return [...acumulado].map(([k, suma]) => {
    const [boleta, claveMateria, idGrupo] = k.split('|');
    const promedio = redondear(suma / pesoGrupo.get(`${claveMateria}|${idGrupo}`));
    return {
      boleta,
      claveMateria,
      idGrupo: Number(idGrupo),
      promedio,
      resultado: promedio >= CALIFICACION_APROBATORIA ? 'APROBADA' : 'REPROBADA',
    };
  });
}

export function crearResultadosService({ repo, publicar = publicarEvento }) {
  return {
    // POST /consolidaciones {periodo, claveMateria?} → 201 Consolidacion
    async consolidar({ cuerpo }) {
      const evaluaciones = await repo.evaluacionesDelAlcance(cuerpo);
      if (!evaluaciones.length) {
        throw datosInvalidos('No hay evaluaciones para ese periodo o materia.', [{ campo: 'periodo', mensaje: 'Sin evaluaciones' }]);
      }
      const abiertas = evaluaciones.filter((e) => e.estadoActa === 'ABIERTA');
      if (abiertas.length) {
        throw conflicto(
          'ACTAS_ABIERTAS',
          'Hay actas abiertas en el alcance.',
          abiertas.map((e) => ({ campo: `evaluacion ${e.idEvaluacion}`, mensaje: `${e.claveMateria} · grupo ${e.idGrupo} · ${e.nombre}` })),
        );
      }
      const calificaciones = await repo.calificacionesDeEvaluaciones(evaluaciones.map((e) => e.idEvaluacion));
      const resultados = calcularResultados(evaluaciones, calificaciones);
      const totalAlumnos = new Set(resultados.map((r) => r.boleta)).size;
      const consolidacion = await repo.transaccion((tx) =>
        tx.crearConsolidacion({ periodo: cuerpo.periodo, claveMateria: cuerpo.claveMateria, totalAlumnos }, resultados),
      );
      return { status: 201, cuerpo: consolidacion };
    },

    // PATCH /consolidaciones/{id}/publicacion → 200 Consolidacion (PUBLICADA)
    async publicarResultados({ ruta }) {
      const consolidacion = await repo.obtenerConsolidacion(ruta.id);
      if (!consolidacion) throw noEncontrado('CONSOLIDACION_NO_ENCONTRADA', 'La consolidación no existe.');
      if (consolidacion.estado === 'PUBLICADA') throw conflicto('YA_PUBLICADA', 'Los resultados ya están publicados.');
      const publicada = await repo.publicarConsolidacion(consolidacion.id);
      // Aviso a los alumnos (GC-2 lo recibe por su cola SQS).
      await publicar('RESULTADOS_PUBLICADOS', {
        idConsolidacion: publicada.id, periodo: publicada.periodo, claveMateria: publicada.claveMateria,
        boletas: await repo.boletasDeConsolidacion(publicada.id),
      });
      return { status: 200, cuerpo: publicada };
    },

    // GET /alumnos/{boleta}/calificaciones?periodo → 200 List<CalificacionMateria>
    async consultarCalificaciones({ ruta, query }, quien) {
      const soloAlumno = tieneRol(quien, 'Alumno') && !quien.roles.some((r) => r !== 'Alumno');
      if (soloAlumno && quien.usuario !== ruta.boleta) {
        throw noEncontrado('ALUMNO_NO_ENCONTRADO', 'Alumno no encontrado.'); // no revela boletas ajenas
      }
      const publicados = await repo.resultadosPublicados({ boleta: ruta.boleta, periodo: query.periodo });
      const lista = await Promise.all(
        publicados.map(async (r) => ({
          claveMateria: r.claveMateria,
          periodo: r.periodo,
          evaluaciones: await repo.detalleAlumno({ boleta: ruta.boleta, ...r }),
          promedio: r.promedio,
          resultado: r.resultado,
        })),
      );
      return { status: 200, cuerpo: lista };
    },
  };
}

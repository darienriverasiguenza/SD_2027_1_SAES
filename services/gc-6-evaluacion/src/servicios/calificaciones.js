// CalificacionesService (GC-6): consultarListaCaptura, asignarCalificacion,
// solicitarCorreccion, consultarSolicitudesCorreccion, resolverCorreccion.
// Reglas tomadas del diagrama de secuencia de GC-6, secciones 3, 4 y 6.

import { tieneRol } from '../lib/auth.js';
import { conflicto, datosInvalidos, noEncontrado } from '../lib/errores.js';
import { exigirGrupoDelDocente } from '../lib/docentes.js';

const evaluacionNoEncontrada = () => noEncontrado('EVALUACION_NO_ENCONTRADA', 'La evaluación no existe.');

const aCalificacionAlumno = (c, nombreCompleto) => ({
  idEvaluacion: c.idEvaluacion,
  boleta: c.boleta,
  ...(nombreCompleto ? { nombreCompleto } : {}),
  calificacion: c.calificacion,
  fechaRegistro: c.fechaRegistro,
});

export function crearCalificacionesService({ repo, gc5, gc3 }) {
  return {
    // GET /evaluaciones/{idEvaluacion}/calificaciones → 200 List<CalificacionAlumno>
    async consultarListaCaptura({ ruta, llamada }, quien) {
      const evaluacion = await repo.obtenerEvaluacion(ruta.idEvaluacion);
      if (!evaluacion) throw evaluacionNoEncontrada();
      await exigirGrupoDelDocente(gc3, quien, evaluacion.idGrupo, llamada);
      const inscritos = await gc5.inscritosDelGrupo(evaluacion.idGrupo, evaluacion.periodo, llamada);
      const porBoleta = new Map(
        (await repo.calificacionesDeEvaluacion(evaluacion.idEvaluacion)).map((c) => [c.boleta, c]),
      );
      const lista = inscritos.map((i) => {
        const c = porBoleta.get(i.boleta);
        return {
          idEvaluacion: evaluacion.idEvaluacion,
          boleta: i.boleta,
          nombreCompleto: i.nombreAlumno,
          calificacion: c ? c.calificacion : null,
          fechaRegistro: c ? c.fechaRegistro : null,
        };
      });
      return { status: 200, cuerpo: lista };
    },

    // PUT /evaluaciones/{idEvaluacion}/calificaciones/{boleta} → 201 (nueva) o 200 (corrección)
    async asignarCalificacion({ ruta, cuerpo, llamada }, quien) {
      const evaluacion = await repo.obtenerEvaluacion(ruta.idEvaluacion);
      if (!evaluacion) throw evaluacionNoEncontrada();
      await exigirGrupoDelDocente(gc3, quien, evaluacion.idGrupo, llamada);
      if (evaluacion.estadoActa === 'CERRADA') {
        throw conflicto('ACTA_CERRADA', 'El acta está cerrada: usa una solicitud de corrección.');
      }
      const inscrito = (await gc5.inscritosDelGrupo(evaluacion.idGrupo, evaluacion.periodo, llamada)).find(
        (i) => i.boleta === ruta.boleta,
      );
      if (!inscrito) throw noEncontrado('ALUMNO_NO_INSCRITO', 'El alumno no está inscrito en el grupo.');

      const datos = { idEvaluacion: evaluacion.idEvaluacion, boleta: ruta.boleta, calificacion: cuerpo.calificacion, modificadaPor: quien.usuario };
      const previa = await repo.obtenerCalificacion(evaluacion.idEvaluacion, ruta.boleta);
      if (!previa) {
        const nueva = await repo.insertarCalificacion(datos);
        return { status: 201, cuerpo: aCalificacionAlumno(nueva, inscrito.nombreAlumno) };
      }
      if (!cuerpo.motivo) {
        throw datosInvalidos('Para corregir una calificación se requiere el motivo.', [{ campo: 'motivo', mensaje: 'Obligatorio al corregir' }], 'MOTIVO_REQUERIDO');
      }
      const corregida = await repo.actualizarCalificacion({ ...datos, motivo: cuerpo.motivo });
      return { status: 200, cuerpo: aCalificacionAlumno(corregida, inscrito.nombreAlumno) };
    },

    // POST /solicitudes-correccion → 201 SolicitudCorreccion (PENDIENTE)
    async solicitarCorreccion({ cuerpo, llamada }, quien) {
      const evaluacion = await repo.obtenerEvaluacion(cuerpo.idEvaluacion);
      if (evaluacion) await exigirGrupoDelDocente(gc3, quien, evaluacion.idGrupo, llamada);
      const previa = evaluacion && (await repo.obtenerCalificacion(cuerpo.idEvaluacion, cuerpo.boleta));
      if (!previa) throw noEncontrado('CALIFICACION_NO_ENCONTRADA', 'No existe esa calificación.');
      if (evaluacion.estadoActa === 'ABIERTA') {
        throw conflicto('ACTA_ABIERTA', 'El acta sigue abierta: corrige directamente la calificación.');
      }
      if (await repo.solicitudPendiente(cuerpo.idEvaluacion, cuerpo.boleta)) {
        throw conflicto('SOLICITUD_DUPLICADA', 'Ya hay una solicitud pendiente para esta calificación.');
      }
      const solicitud = await repo.crearSolicitud({
        ...cuerpo,
        calificacionAnterior: previa.calificacion,
        solicitadaPor: quien.usuario,
      });
      return { status: 201, cuerpo: solicitud };
    },

    // GET /solicitudes-correccion?estado → 200 List<SolicitudCorreccion> (el docente solo ve las suyas)
    async consultarSolicitudesCorreccion({ query }, quien) {
      const solicitadaPor = tieneRol(quien, 'Administrador') ? undefined : quien.usuario;
      return { status: 200, cuerpo: await repo.listarSolicitudes({ estado: query.estado, solicitadaPor }) };
    },

    // PATCH /solicitudes-correccion/{id} → 200; si se autoriza, la calificación cambia en la misma transacción
    async resolverCorreccion({ ruta, cuerpo }, quien) {
      const resuelta = await repo.transaccion(async (tx) => {
        const solicitud = await tx.obtenerSolicitud(ruta.id, { bloquear: true });
        if (!solicitud) throw noEncontrado('SOLICITUD_NO_ENCONTRADA', 'La solicitud no existe.');
        if (solicitud.estado !== 'PENDIENTE') throw conflicto('SOLICITUD_NO_PENDIENTE', 'La solicitud ya fue resuelta.');
        if (cuerpo.decision === 'AUTORIZADA') {
          await tx.actualizarCalificacion({
            idEvaluacion: solicitud.idEvaluacion,
            boleta: solicitud.boleta,
            calificacion: solicitud.calificacionNueva,
            motivo: solicitud.motivo,
            modificadaPor: quien.usuario,
          });
        }
        return tx.resolverSolicitud({
          id: solicitud.id,
          estado: cuerpo.decision,
          observaciones: cuerpo.observaciones,
          resueltaPor: quien.usuario,
        });
      });
      return { status: 200, cuerpo: resuelta };
    },
  };
}

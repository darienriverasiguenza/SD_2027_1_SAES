// Repositorio de GC-6 sobre MariaDB (esquema gc6, ver database/001_gc6_evaluacion.sql).
// Devuelve objetos con los nombres del contrato (camelCase). Los servicios solo usan
// estas funciones; las pruebas usan la versión en memoria (test/repositorio-memoria.js).

const evaluacion = (r) =>
  r && {
    idEvaluacion: r.id_evaluacion,
    estadoActa: r.estado_acta,
    idGrupo: r.id_grupo,
    claveMateria: r.clave_materia,
    periodo: r.periodo,
    nombre: r.nombre,
    ponderacion: r.ponderacion,
  };

const calificacion = (r) =>
  r && {
    idEvaluacion: r.id_evaluacion,
    boleta: r.boleta,
    calificacion: r.calificacion,
    motivo: r.motivo,
    fechaRegistro: r.fecha_registro,
    modificadaPor: r.modificada_por,
  };

const solicitud = (r) =>
  r && {
    id: r.id,
    idEvaluacion: r.id_evaluacion,
    boleta: r.boleta,
    calificacionAnterior: r.calificacion_anterior,
    calificacionNueva: r.calificacion_nueva,
    motivo: r.motivo,
    estado: r.estado,
    observaciones: r.observaciones,
    solicitadaPor: r.solicitada_por,
    resueltaPor: r.resuelta_por,
  };

const consolidacion = (r) =>
  r && {
    id: r.id,
    periodo: r.periodo,
    claveMateria: r.clave_materia,
    estado: r.estado,
    fecha: r.fecha,
    totalAlumnos: r.total_alumnos,
  };

// `db` es un pool o una conexión de mysql2/promise (ambos tienen .query)
export function crearRepositorio(db) {
  const filas = async (sql, params = []) => (await db.query(sql, params))[0];
  const una = async (sql, params) => (await filas(sql, params))[0] || null;

  return {
    // ---------- transacciones ----------
    async transaccion(fn) {
      if (!db.getConnection) return fn(this); // ya estamos dentro de una conexión
      const conexion = await db.getConnection();
      try {
        await conexion.beginTransaction();
        const resultado = await fn(crearRepositorio(conexion));
        await conexion.commit();
        return resultado;
      } catch (e) {
        await conexion.rollback();
        throw e;
      } finally {
        conexion.release();
      }
    },

    // ---------- evaluaciones ----------
    async crearEvaluacion(e) {
      const [r] = await db.query(
        `INSERT INTO evaluacion (id_grupo, clave_materia, periodo, nombre, ponderacion, creada_por)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [e.idGrupo, e.claveMateria, e.periodo, e.nombre, e.ponderacion, e.creadaPor],
      );
      return this.obtenerEvaluacion(r.insertId);
    },
    async obtenerEvaluacion(id) {
      return evaluacion(await una('SELECT * FROM evaluacion WHERE id_evaluacion = ?', [id]));
    },
    async listarEvaluaciones({ idGrupo, periodo }) {
      const sql = `SELECT * FROM evaluacion WHERE id_grupo = ?${periodo ? ' AND periodo = ?' : ''} ORDER BY id_evaluacion`;
      return (await filas(sql, periodo ? [idGrupo, periodo] : [idGrupo])).map(evaluacion);
    },
    async sumaPonderacion({ idGrupo, claveMateria, periodo }) {
      const r = await una(
        `SELECT COALESCE(SUM(ponderacion), 0) AS suma FROM evaluacion
         WHERE id_grupo = ? AND clave_materia = ? AND periodo = ?`,
        [idGrupo, claveMateria, periodo],
      );
      return Number(r.suma);
    },
    async cerrarActa(id) {
      await db.query(`UPDATE evaluacion SET estado_acta = 'CERRADA' WHERE id_evaluacion = ?`, [id]);
      return this.obtenerEvaluacion(id);
    },
    async evaluacionesDelAlcance({ periodo, claveMateria }) {
      const sql = `SELECT * FROM evaluacion WHERE periodo = ?${claveMateria ? ' AND clave_materia = ?' : ''}`;
      return (await filas(sql, claveMateria ? [periodo, claveMateria] : [periodo])).map(evaluacion);
    },

    // ---------- calificaciones ----------
    async calificacionesDeEvaluacion(idEvaluacion) {
      return (await filas('SELECT * FROM calificacion WHERE id_evaluacion = ?', [idEvaluacion])).map(calificacion);
    },
    async calificacionesDeEvaluaciones(ids) {
      if (!ids.length) return [];
      return (await filas('SELECT * FROM calificacion WHERE id_evaluacion IN (?)', [ids])).map(calificacion);
    },
    async obtenerCalificacion(idEvaluacion, boleta) {
      return calificacion(
        await una('SELECT * FROM calificacion WHERE id_evaluacion = ? AND boleta = ?', [idEvaluacion, boleta]),
      );
    },
    async insertarCalificacion(c) {
      await db.query(
        `INSERT INTO calificacion (id_evaluacion, boleta, calificacion, modificada_por) VALUES (?, ?, ?, ?)`,
        [c.idEvaluacion, c.boleta, c.calificacion, c.modificadaPor],
      );
      return this.obtenerCalificacion(c.idEvaluacion, c.boleta);
    },
    async actualizarCalificacion(c) {
      await db.query(
        `UPDATE calificacion SET calificacion = ?, motivo = ?, modificada_por = ?, fecha_registro = CURRENT_TIMESTAMP
         WHERE id_evaluacion = ? AND boleta = ?`,
        [c.calificacion, c.motivo, c.modificadaPor, c.idEvaluacion, c.boleta],
      );
      return this.obtenerCalificacion(c.idEvaluacion, c.boleta);
    },

    // ---------- solicitudes de corrección ----------
    async crearSolicitud(s) {
      const [r] = await db.query(
        `INSERT INTO solicitud_correccion
           (id_evaluacion, boleta, calificacion_anterior, calificacion_nueva, motivo, solicitada_por)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [s.idEvaluacion, s.boleta, s.calificacionAnterior, s.calificacionNueva, s.motivo, s.solicitadaPor],
      );
      return this.obtenerSolicitud(r.insertId);
    },
    async obtenerSolicitud(id, { bloquear = false } = {}) {
      return solicitud(
        await una(`SELECT * FROM solicitud_correccion WHERE id = ?${bloquear ? ' FOR UPDATE' : ''}`, [id]),
      );
    },
    async solicitudPendiente(idEvaluacion, boleta) {
      return solicitud(
        await una(
          `SELECT * FROM solicitud_correccion WHERE id_evaluacion = ? AND boleta = ? AND estado = 'PENDIENTE'`,
          [idEvaluacion, boleta],
        ),
      );
    },
    async listarSolicitudes({ estado, solicitadaPor }) {
      const where = [];
      const params = [];
      if (estado) {
        where.push('estado = ?');
        params.push(estado);
      }
      if (solicitadaPor) {
        where.push('solicitada_por = ?');
        params.push(solicitadaPor);
      }
      const sql = `SELECT * FROM solicitud_correccion${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id`;
      return (await filas(sql, params)).map(solicitud);
    },
    async resolverSolicitud({ id, estado, observaciones, resueltaPor }) {
      await db.query(
        `UPDATE solicitud_correccion
         SET estado = ?, observaciones = ?, resuelta_por = ?, fecha_resolucion = CURRENT_TIMESTAMP WHERE id = ?`,
        [estado, observaciones ?? null, resueltaPor, id],
      );
      return this.obtenerSolicitud(id);
    },

    // ---------- consolidación y resultados ----------
    async crearConsolidacion({ periodo, claveMateria, totalAlumnos }, resultados) {
      const [r] = await db.query(
        `INSERT INTO consolidacion (periodo, clave_materia, total_alumnos) VALUES (?, ?, ?)`,
        [periodo, claveMateria ?? null, totalAlumnos],
      );
      if (resultados.length) {
        await db.query(
          `INSERT INTO resultado (id_consolidacion, boleta, clave_materia, id_grupo, promedio, resultado) VALUES ?`,
          [resultados.map((x) => [r.insertId, x.boleta, x.claveMateria, x.idGrupo, x.promedio, x.resultado])],
        );
      }
      return this.obtenerConsolidacion(r.insertId);
    },
    async obtenerConsolidacion(id) {
      return consolidacion(await una('SELECT * FROM consolidacion WHERE id = ?', [id]));
    },
    async publicarConsolidacion(id) {
      await db.query(`UPDATE consolidacion SET estado = 'PUBLICADA' WHERE id = ?`, [id]);
      return this.obtenerConsolidacion(id);
    },
    async boletasDeConsolidacion(id) {
      const [filas] = await db.query('SELECT DISTINCT boleta FROM resultado WHERE id_consolidacion = ? ORDER BY boleta', [id]);
      return filas.map((f) => f.boleta);
    },
    // Último resultado publicado de cada materia del alumno
    async resultadosPublicados({ boleta, periodo }) {
      const rs = await filas(
        `SELECT r.clave_materia, r.id_grupo, r.promedio, r.resultado, c.periodo
         FROM resultado r JOIN consolidacion c ON c.id = r.id_consolidacion
         WHERE r.boleta = ? AND c.estado = 'PUBLICADA'${periodo ? ' AND c.periodo = ?' : ''}
           AND c.id = (SELECT MAX(c2.id) FROM resultado r2 JOIN consolidacion c2 ON c2.id = r2.id_consolidacion
                       WHERE r2.boleta = r.boleta AND r2.clave_materia = r.clave_materia
                         AND c2.periodo = c.periodo AND c2.estado = 'PUBLICADA')
         ORDER BY c.periodo, r.clave_materia`,
        periodo ? [boleta, periodo] : [boleta],
      );
      return rs.map((x) => ({
        claveMateria: x.clave_materia,
        idGrupo: x.id_grupo,
        periodo: x.periodo,
        promedio: x.promedio,
        resultado: x.resultado,
      }));
    },
    async detalleAlumno({ boleta, idGrupo, claveMateria, periodo }) {
      return filas(
        `SELECT e.nombre, e.ponderacion, k.calificacion
         FROM evaluacion e JOIN calificacion k ON k.id_evaluacion = e.id_evaluacion AND k.boleta = ?
         WHERE e.id_grupo = ? AND e.clave_materia = ? AND e.periodo = ? ORDER BY e.id_evaluacion`,
        [boleta, idGrupo, claveMateria, periodo],
      );
    },
  };
}

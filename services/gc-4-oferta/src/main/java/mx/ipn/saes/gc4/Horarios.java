package mx.ipn.saes.gc4;

import java.sql.*;
import java.util.ArrayList;
import java.util.List;

final class Horarios {
    @FunctionalInterface
    interface Conexion { Connection abrir() throws SQLException; }

    record Sesion(String dia, String horaInicio, String horaFin, String aula) {
        boolean seTraslapaCon(Sesion otra) {
            return dia.equals(otra.dia) && horaInicio.compareTo(otra.horaFin) < 0
                    && otra.horaInicio.compareTo(horaFin) < 0;
        }
    }

    record SesionGrupo(long grupoId, String dia, String horaInicio, String horaFin, String aula) {}
    record HorarioGrupo(long grupoId, List<Sesion> sesiones) {}

    private final Conexion conexion;

    Horarios(Conexion conexion) { this.conexion = conexion; }

    List<SesionGrupo> consultar(Long grupoId, String periodo) throws SQLException {
        String sql = """
                SELECT s.grupo_id, s.dia, s.hora_inicio, s.hora_fin, s.aula
                FROM sesiones_horario s JOIN grupos g ON g.id = s.grupo_id
                WHERE 1 = 1
                """ + (grupoId == null ? "" : " AND g.id = ?")
                    + (periodo == null ? "" : " AND g.periodo = ?")
                    + " ORDER BY s.grupo_id, s.dia, s.hora_inicio";
        try (var db = conexion.abrir(); var consulta = db.prepareStatement(sql)) {
            int parametro = 1;
            if (grupoId != null) consulta.setLong(parametro++, grupoId);
            if (periodo != null) consulta.setString(parametro, periodo);
            try (var filas = consulta.executeQuery()) {
                var sesiones = new ArrayList<SesionGrupo>();
                while (filas.next()) {
                    sesiones.add(new SesionGrupo(filas.getLong(1), filas.getString(2),
                            filas.getString(3).substring(0, 5), filas.getString(4).substring(0, 5),
                            filas.getString(5)));
                }
                return sesiones;
            }
        }
    }

    HorarioGrupo asignar(long grupoId, List<Sesion> sesiones) throws SQLException {
        for (int i = 0; i < sesiones.size(); i++) {
            for (int j = i + 1; j < sesiones.size(); j++) {
                if (sesiones.get(i).seTraslapaCon(sesiones.get(j))) throw conflicto();
            }
        }
        try (var db = conexion.abrir()) {
            db.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
            db.setAutoCommit(false);
            try {
                // Todos los PUT de horarios toman el mismo bloqueo antes de verificar aulas.
                try (var lock = db.prepareStatement("SELECT id FROM horario_bloqueo WHERE id = 1 FOR UPDATE");
                     var fila = lock.executeQuery()) {
                    if (!fila.next()) throw new SQLException("Falta inicializar horario_bloqueo");
                }
                String periodo = periodoDelGrupo(db, grupoId);
                for (Sesion sesion : sesiones) verificarAula(db, grupoId, periodo, sesion);
                guardar(db, grupoId, sesiones);
                Eventos.registrar(db, "HORARIO_ASIGNADO", Long.toString(grupoId));
                db.commit();
                return new HorarioGrupo(grupoId, List.copyOf(sesiones));
            } catch (SQLException | RuntimeException error) {
                try { db.rollback(); } catch (SQLException rollback) { error.addSuppressed(rollback); }
                throw error;
            }
        }
    }

    private String periodoDelGrupo(Connection db, long grupoId) throws SQLException {
        try (var consulta = db.prepareStatement("SELECT periodo FROM grupos WHERE id = ? FOR UPDATE")) {
            consulta.setLong(1, grupoId);
            try (var fila = consulta.executeQuery()) {
                if (!fila.next()) throw new ApiError(404, "GRUPO_NO_ENCONTRADO", "El grupo no existe.");
                return fila.getString(1);
            }
        }
    }

    private void verificarAula(Connection db, long grupoId, String periodo, Sesion sesion) throws SQLException {
        try (var consulta = db.prepareStatement("""
                SELECT 1 FROM sesiones_horario s JOIN grupos g ON g.id = s.grupo_id
                WHERE g.periodo = ? AND g.id <> ? AND s.dia = ? AND s.aula = ?
                  AND s.hora_inicio < ? AND s.hora_fin > ?
                LIMIT 1
                """)) {
            consulta.setString(1, periodo);
            consulta.setLong(2, grupoId);
            consulta.setString(3, sesion.dia());
            consulta.setString(4, sesion.aula());
            consulta.setTime(5, Time.valueOf(sesion.horaFin() + ":00"));
            consulta.setTime(6, Time.valueOf(sesion.horaInicio() + ":00"));
            try (var filas = consulta.executeQuery()) {
                if (filas.next()) throw conflicto();
            }
        }
    }

    private void guardar(Connection db, long grupoId, List<Sesion> sesiones) throws SQLException {
        try (var borrar = db.prepareStatement("DELETE FROM sesiones_horario WHERE grupo_id = ?");
             var agregar = db.prepareStatement("""
                     INSERT INTO sesiones_horario (grupo_id, dia, hora_inicio, hora_fin, aula)
                     VALUES (?, ?, ?, ?, ?)
                     """)) {
            borrar.setLong(1, grupoId);
            borrar.executeUpdate();
            for (Sesion sesion : sesiones) {
                agregar.setLong(1, grupoId);
                agregar.setString(2, sesion.dia());
                agregar.setTime(3, Time.valueOf(sesion.horaInicio() + ":00"));
                agregar.setTime(4, Time.valueOf(sesion.horaFin() + ":00"));
                agregar.setString(5, sesion.aula());
                agregar.addBatch();
            }
            agregar.executeBatch();
        }
    }

    private static ApiError conflicto() {
        return new ApiError(409, "CONFLICTO_HORARIO", "El grupo o aula ya tiene una sesión en ese horario.");
    }
}

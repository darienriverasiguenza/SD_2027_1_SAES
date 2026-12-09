package mx.ipn.saes.gc4;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

final class Grupos {
    record Nuevo(String claveMateria, String claveGrupo, String periodo, int cupoTotal) {}
    record Grupo(long id, String claveMateria, String claveGrupo, String periodo, int cupoTotal, int disponibles) {}

    Grupo registrar(Nuevo grupo) throws SQLException {
        try (Connection db = BaseDatos.abrir();
             var alta = db.prepareStatement("""
                 INSERT INTO grupos (clave_materia, clave_grupo, periodo, cupo_total)
                 VALUES (?, ?, ?, ?)
                 """, Statement.RETURN_GENERATED_KEYS)) {
            alta.setString(1, grupo.claveMateria());
            alta.setString(2, grupo.claveGrupo());
            alta.setString(3, grupo.periodo());
            alta.setInt(4, grupo.cupoTotal());
            db.setAutoCommit(false);
            try {
                alta.executeUpdate();
                try (var llave = alta.getGeneratedKeys()) {
                    if (!llave.next()) throw new SQLException("No se obtuvo el ID del grupo");
                    long id = llave.getLong(1);
                    Eventos.registrar(db, "GRUPO_REGISTRADO", Long.toString(id));
                    db.commit();
                    return new Grupo(id, grupo.claveMateria(), grupo.claveGrupo(),
                            grupo.periodo(), grupo.cupoTotal(), grupo.cupoTotal());
                }
            } catch (SQLException | RuntimeException error) {
                db.rollback();
                throw error;
            }
        } catch (SQLException error) {
            if (error.getErrorCode() == 1062) {
                throw new ApiError(409, "GRUPO_DUPLICADO", "La clave del grupo ya existe en el periodo.");
            }
            if (error.getErrorCode() == 1452) {
                throw new ApiError(404, "MATERIA_NO_ENCONTRADA", "La materia no existe.");
            }
            throw error;
        }
    }

    List<Grupo> consultar(String materia, String periodo) throws SQLException {
        String sql = "SELECT id, clave_materia, clave_grupo, periodo, cupo_total, inscritos FROM grupos WHERE 1=1"
                + (materia == null ? "" : " AND clave_materia = ?")
                + (periodo == null ? "" : " AND periodo = ?")
                + " ORDER BY id";
        try (var db = BaseDatos.abrir(); var consulta = db.prepareStatement(sql)) {
            int parametro = 1;
            if (materia != null) consulta.setString(parametro++, materia);
            if (periodo != null) consulta.setString(parametro, periodo);
            try (var filas = consulta.executeQuery()) {
                var grupos = new ArrayList<Grupo>();
                while (filas.next()) {
                    int cupo = filas.getInt("cupo_total");
                    grupos.add(new Grupo(filas.getLong("id"), filas.getString("clave_materia"),
                            filas.getString("clave_grupo"), filas.getString("periodo"),
                            cupo, cupo - filas.getInt("inscritos")));
                }
                return grupos;
            }
        }
    }
}

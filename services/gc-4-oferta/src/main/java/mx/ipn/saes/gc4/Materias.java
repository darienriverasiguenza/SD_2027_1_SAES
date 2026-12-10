package mx.ipn.saes.gc4;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class Materias {
    record Materia(String clave, String nombre, BigDecimal creditos, String descripcion) {}
    record Resumen(String clave, String nombre, BigDecimal creditos) {}
    record GrupoOferta(long id, String claveMateria, String claveGrupo, String periodo,
                       int cupoTotal, int disponibles, List<Horarios.Sesion> sesiones) {}
    record Oferta(String clave, String nombre, BigDecimal creditos, List<GrupoOferta> grupos) {}

    Materia registrar(Materia materia) throws SQLException {
        try (var db = BaseDatos.abrir();
             var alta = db.prepareStatement("INSERT INTO materias (clave, nombre, creditos, descripcion) VALUES (?, ?, ?, ?)")) {
            db.setAutoCommit(false);
            try {
                alta.setString(1, materia.clave());
                alta.setString(2, materia.nombre());
                alta.setBigDecimal(3, materia.creditos());
                alta.setString(4, materia.descripcion());
                alta.executeUpdate();
                Eventos.registrar(db, "MATERIA_REGISTRADA", materia.clave());
                db.commit();
                return materia;
            } catch (SQLException | RuntimeException error) {
                db.rollback();
                throw error;
            }
        } catch (SQLException error) {
            if (error.getErrorCode() == 1062) throw new ApiError(409, "MATERIA_DUPLICADA", "La clave ya existe.");
            throw error;
        }
    }

    List<Resumen> consultar(String periodo) throws SQLException {
        String sql = "SELECT clave, nombre, creditos FROM materias m"
                + (periodo == null ? "" : " WHERE EXISTS (SELECT 1 FROM grupos g WHERE g.clave_materia = m.clave AND g.periodo = ?)")
                + " ORDER BY clave";
        try (var db = BaseDatos.abrir(); var consulta = db.prepareStatement(sql)) {
            if (periodo != null) consulta.setString(1, periodo);
            try (var filas = consulta.executeQuery()) {
                var resultado = new ArrayList<Resumen>();
                while (filas.next()) resultado.add(new Resumen(filas.getString(1), filas.getString(2), filas.getBigDecimal(3)));
                return resultado;
            }
        }
    }

    Materia detalle(String clave) throws SQLException {
        try (var db = BaseDatos.abrir(); var consulta = db.prepareStatement(
                "SELECT clave, nombre, creditos, descripcion FROM materias WHERE clave = ?")) {
            consulta.setString(1, clave);
            try (var fila = consulta.executeQuery()) {
                if (!fila.next()) throw new ApiError(404, "MATERIA_NO_ENCONTRADA", "La materia no existe.");
                return new Materia(fila.getString(1), fila.getString(2), fila.getBigDecimal(3), fila.getString(4));
            }
        }
    }

    List<Oferta> oferta(String periodo) throws SQLException {
        String sql = """
                SELECT m.clave, m.nombre, m.creditos, g.id, g.clave_grupo, g.cupo_total, g.inscritos,
                       s.dia, s.hora_inicio, s.hora_fin, s.aula
                FROM grupos g JOIN materias m ON m.clave = g.clave_materia
                LEFT JOIN sesiones_horario s ON s.grupo_id = g.id
                WHERE g.periodo = ?
                ORDER BY m.clave, g.id, s.dia, s.hora_inicio
                """;
        try (var db = BaseDatos.abrir(); var consulta = db.prepareStatement(sql)) {
            consulta.setString(1, periodo);
            try (var filas = consulta.executeQuery()) {
                return agruparOferta(filas, periodo);
            }
        }
    }

    private List<Oferta> agruparOferta(ResultSet filas, String periodo) throws SQLException {
        Map<String, Oferta> materias = new LinkedHashMap<>();
        Map<Long, GrupoOferta> grupos = new LinkedHashMap<>();
        while (filas.next()) {
            String clave = filas.getString("clave");
            Oferta materia = materias.get(clave);
            if (materia == null) {
                materia = new Oferta(clave, filas.getString("nombre"), filas.getBigDecimal("creditos"), new ArrayList<>());
                materias.put(clave, materia);
            }
            long id = filas.getLong("id");
            GrupoOferta grupo = grupos.get(id);
            if (grupo == null) {
                int total = filas.getInt("cupo_total");
                grupo = new GrupoOferta(id, clave, filas.getString("clave_grupo"), periodo,
                        total, total - filas.getInt("inscritos"), new ArrayList<>());
                grupos.put(id, grupo);
                materia.grupos().add(grupo);
            }
            if (filas.getString("dia") != null) grupo.sesiones().add(new Horarios.Sesion(filas.getString("dia"),
                    filas.getString("hora_inicio").substring(0, 5), filas.getString("hora_fin").substring(0, 5),
                    filas.getString("aula")));
        }
        return new ArrayList<>(materias.values());
    }
}

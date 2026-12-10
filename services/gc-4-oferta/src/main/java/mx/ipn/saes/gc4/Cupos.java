package mx.ipn.saes.gc4;

import java.sql.Connection;
import java.sql.SQLException;

final class Cupos {
    record Cupo(long id, int cupoTotal, int inscritos, int disponibles) {}

    Cupo consultar(long id) throws SQLException {
        try (var db = BaseDatos.abrir()) {
            return leer(db, id, false);
        }
    }

    Cupo modificar(long id, String operacion, int cantidad) throws SQLException {
        try (var db = BaseDatos.abrir()) {
            db.setAutoCommit(false);
            try {
                Cupo previo = leer(db, id, true);
                int inscritos = previo.inscritos();
                int total = previo.cupoTotal();
                switch (operacion) {
                    case "ASIGNAR" -> {
                        if (cantidad < inscritos) throw new ApiError(400, "CUPO_INVALIDO",
                                "El cupo total es menor que el número de inscritos.");
                        total = cantidad;
                    }
                    case "DESCONTAR" -> {
                        if (cantidad > previo.disponibles()) throw new ApiError(409, "SIN_CUPO",
                                "El grupo no tiene suficientes lugares disponibles.");
                        inscritos += cantidad;
                    }
                    case "DEVOLVER" -> {
                        if (cantidad > inscritos) throw ApiError.invalido("cantidad",
                                "La cantidad supera el número de inscritos.");
                        inscritos -= cantidad;
                    }
                    default -> throw ApiError.invalido("operacion", "Operación inválida.");
                }
                try (var cambio = db.prepareStatement("UPDATE grupos SET cupo_total = ?, inscritos = ? WHERE id = ?")) {
                    cambio.setInt(1, total);
                    cambio.setInt(2, inscritos);
                    cambio.setLong(3, id);
                    cambio.executeUpdate();
                }
                Eventos.registrar(db, "CUPO_" + operacion, Long.toString(id));
                db.commit();
                return new Cupo(id, total, inscritos, total - inscritos);
            } catch (SQLException | RuntimeException error) {
                db.rollback();
                throw error;
            }
        }
    }

    private Cupo leer(Connection db, long id, boolean bloquear) throws SQLException {
        String sql = "SELECT cupo_total, inscritos FROM grupos WHERE id = ?" + (bloquear ? " FOR UPDATE" : "");
        try (var consulta = db.prepareStatement(sql)) {
            consulta.setLong(1, id);
            try (var fila = consulta.executeQuery()) {
                if (!fila.next()) throw new ApiError(404, "GRUPO_NO_ENCONTRADO", "El grupo no existe.");
                int total = fila.getInt(1);
                int inscritos = fila.getInt(2);
                return new Cupo(id, total, inscritos, total - inscritos);
            }
        }
    }
}

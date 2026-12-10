package mx.ipn.saes.gc4;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;
import software.amazon.awssdk.services.sns.SnsClient;

final class Eventos {
    private static final ObjectMapper JSON = new ObjectMapper();

    private Eventos() {}

    static void registrar(Connection db, String tipo, String clave) throws SQLException {
        try (var insert = db.prepareStatement(
                "INSERT INTO gc4_eventos_pendientes (id, tipo, clave) VALUES (?, ?, ?)")) {
            insert.setString(1, UUID.randomUUID().toString());
            insert.setString(2, tipo);
            insert.setString(3, clave);
            insert.executeUpdate();
        }
    }

    static int publicar() throws Exception {
        int publicados = 0;
        String tema = System.getenv("GC4_TOPIC_ARN");
        try (var sns = SnsClient.create(); var db = BaseDatos.abrir();
             var pendientes = db.prepareStatement(
                     "SELECT id, tipo, clave FROM gc4_eventos_pendientes ORDER BY creado, id LIMIT 10");
             var borrar = db.prepareStatement("DELETE FROM gc4_eventos_pendientes WHERE id = ?");
             var filas = pendientes.executeQuery()) {
            while (filas.next()) {
                String id = filas.getString("id");
                String mensaje = JSON.writeValueAsString(Map.of("version", 1, "idEvento", id,
                        "origen", "GC-4", "tipo", filas.getString("tipo"), "clave", filas.getString("clave")));
                sns.publish(p -> p.topicArn(tema).message(mensaje));
                borrar.setString(1, id);
                borrar.executeUpdate();
                publicados++;
            }
        }
        return publicados;
    }
}

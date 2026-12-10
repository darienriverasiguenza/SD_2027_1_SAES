package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.SQSBatchResponse;
import com.amazonaws.services.lambda.runtime.events.SQSEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import mx.ipn.saes.gc3.common.DbConnection;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Lambda Gc3RecibirCambiosOfertaFunction: lee la cola SQS Gc4CambiosQueue.
 *
 * GC-4 publica en SNS cada cambio de su oferta ({idEvento, origen, tipo, clave}); la cola de GC-3 está
 * suscrita. Si el cambio es de un grupo con docente asignado (horario o cupo), se guarda un aviso para
 * ese docente en gc3.aviso_docente. Un mensaje que falla se reintenta; tras 5 intentos pasa a Gc4CambiosDlq.
 */
public class RecibirCambiosOfertaHandler implements RequestHandler<SQSEvent, SQSBatchResponse> {

    private static final ObjectMapper JSON = new ObjectMapper();
    private final ConsultarCargaAcademicaHandler.ConnectionProvider connectionProvider;

    public RecibirCambiosOfertaHandler() {
        this(DbConnection::getConnection);
    }

    public RecibirCambiosOfertaHandler(ConsultarCargaAcademicaHandler.ConnectionProvider connectionProvider) {
        this.connectionProvider = Objects.requireNonNull(connectionProvider);
    }

    /** Texto del aviso para el docente; null si el evento no le interesa (materias o grupos nuevos). */
    static String texto(String tipo, String materia) {
        return switch (tipo) {
            case "HORARIO_ASIGNADO" -> "Se actualizó el horario de tu grupo de " + materia + ".";
            case "CUPO_DESCONTAR" -> "Se inscribió un alumno en tu grupo de " + materia + ".";
            case "CUPO_DEVOLVER" -> "Se liberó un lugar en tu grupo de " + materia + " (baja o cambio de un alumno).";
            case "CUPO_ASIGNAR" -> "Cambió el cupo de tu grupo de " + materia + ".";
            default -> null;
        };
    }

    @Override
    public SQSBatchResponse handleRequest(SQSEvent event, Context context) {
        List<SQSBatchResponse.BatchItemFailure> fallidos = new ArrayList<>();
        for (SQSEvent.SQSMessage mensaje : event.getRecords()) {
            try {
                procesar(JSON.readTree(mensaje.getBody()));
            } catch (Exception e) {
                System.err.println("No se pudo procesar el mensaje " + mensaje.getMessageId() + ": " + e);
                fallidos.add(new SQSBatchResponse.BatchItemFailure(mensaje.getMessageId()));
            }
        }
        return new SQSBatchResponse(fallidos);
    }

    void procesar(JsonNode evento) throws SQLException {
        String tipo = evento.path("tipo").asText();
        if (texto(tipo, "") == null) return;
        long idGrupo = Long.parseLong(evento.path("clave").asText());
        try (Connection conn = connectionProvider.get();
             PreparedStatement leer = conn.prepareStatement("SELECT id_docente, clave_materia FROM asignacion WHERE id_grupo = ?");
             // INSERT IGNORE: SQS puede entregar el mismo mensaje dos veces; (id_evento, id_docente) es único.
             PreparedStatement guardar = conn.prepareStatement(
                     "INSERT IGNORE INTO aviso_docente (id_evento, id_docente, id_grupo, tipo, mensaje) VALUES (?, ?, ?, ?, ?)")) {
            leer.setLong(1, idGrupo);
            try (ResultSet rs = leer.executeQuery()) {
                while (rs.next()) {
                    guardar.setString(1, evento.path("idEvento").asText());
                    guardar.setLong(2, rs.getLong("id_docente"));
                    guardar.setLong(3, idGrupo);
                    guardar.setString(4, tipo);
                    guardar.setString(5, texto(tipo, rs.getString("clave_materia")));
                    guardar.executeUpdate();
                }
            }
        }
    }
}

package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.RoleValidator;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * GET /api/v1/docentes/yo/avisos · Lambda Gc3ConsultarAvisosDocenteFunction · rol Docente.
 * Últimos 50 avisos del docente que inició sesión (los genera RecibirCambiosOfertaHandler desde la cola SQS).
 */
public class ConsultarAvisosDocenteHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {

    public record AvisoDto(long idGrupo, String tipo, String mensaje, String fecha) {}

    private final ConsultarCargaAcademicaHandler.ConnectionProvider connectionProvider;

    public ConsultarAvisosDocenteHandler() {
        this(DbConnection::getConnection);
    }

    public ConsultarAvisosDocenteHandler(ConsultarCargaAcademicaHandler.ConnectionProvider connectionProvider) {
        this.connectionProvider = Objects.requireNonNull(connectionProvider);
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        if (!RoleValidator.tieneRol(event, "Docente")) {
            return ApiResponse.error(403, "SIN_PERMISO", "Solo un docente puede consultar sus avisos");
        }
        try (Connection conn = connectionProvider.get();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT a.id_grupo, a.tipo, a.mensaje, a.fecha FROM aviso_docente a JOIN docente d ON d.id = a.id_docente"
                             + " WHERE d.numero_empleado = ? ORDER BY a.fecha DESC, a.id DESC LIMIT 50")) {
            ps.setString(1, RoleValidator.usuario(event));
            List<AvisoDto> avisos = new ArrayList<>();
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    // La BD guarda UTC: se manda con "Z" para que el portal la muestre en hora local.
                    String fecha = rs.getTimestamp("fecha").toLocalDateTime().truncatedTo(ChronoUnit.SECONDS) + "Z";
                    avisos.add(new AvisoDto(rs.getLong("id_grupo"), rs.getString("tipo"), rs.getString("mensaje"), fecha));
                }
            }
            return ApiResponse.ok(200, avisos);
        } catch (SQLException e) {
            System.err.println("Error al consultar avisos: " + e);
            return ApiResponse.error(500, "ERROR_INTERNO", "No se pudieron consultar los avisos");
        }
    }
}

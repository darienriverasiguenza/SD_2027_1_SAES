package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;

import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.ApiResponse.CampoError;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.RoleValidator;
import mx.ipn.saes.gc3.handlers.ConsultarAsignacionesHandler.AsignacionDto;

public class CosultarUnaAsignacion implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {

    @FunctionalInterface
    public interface ConnectionProvider {
        Connection get() throws SQLException;
    }

    private final ConnectionProvider connectionProvider;

    public CosultarUnaAsignacion() {
        this(DbConnection::getConnection);
    }

    public CosultarUnaAsignacion(ConnectionProvider connectionProvider) {
        this.connectionProvider = connectionProvider;
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }

        String idRaw = extraerId(event);
        long idAsignacion;
        if (idRaw == null || idRaw.isBlank()) {
            return ApiResponse.error(
                    400,
                    "DATOS_INVALIDOS",
                    "Identificador de asignación inválido",
                    List.of(new CampoError("id", "Es obligatorio y debe ser un número entero positivo"))
            );
        }

        try {
            idAsignacion = Long.parseLong(idRaw.trim());
            if (idAsignacion <= 0) {
                return ApiResponse.error(
                        400,
                        "DATOS_INVALIDOS",
                        "Identificador de asignación inválido",
                        List.of(new CampoError("id", "Debe ser un número entero positivo"))
                );
            }
        } catch (NumberFormatException ex) {
            return ApiResponse.error(
                    400,
                    "DATOS_INVALIDOS",
                    "Identificador de asignación inválido",
                    List.of(new CampoError("id", "Debe ser un número entero positivo"))
            );
        }

        String sql = "SELECT id, id_docente, clave_materia, id_grupo FROM asignacion WHERE id = ?";

        try (Connection conn = connectionProvider.get();
             PreparedStatement ps = conn.prepareStatement(sql)) {

            ps.setLong(1, idAsignacion);

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return ApiResponse.error(404, "ASIGNACION_NO_ENCONTRADA", "No se encontró la asignación solicitada");
                }
                AsignacionDto dto = new AsignacionDto(
                        rs.getLong("id"),
                        rs.getLong("id_docente"),
                        rs.getString("clave_materia"),
                        rs.getLong("id_grupo")
                );
                return ApiResponse.ok(200, dto);
            }

        } catch (SQLException ex) {
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al consultar la asignación");
        }
    }

    private String extraerId(APIGatewayV2HTTPEvent event) {
        if (event == null) {
            return null;
        }
        Map<String, String> pathParams = event.getPathParameters();
        if (pathParams != null && pathParams.get("id") != null) {
            return pathParams.get("id");
        }
        Map<String, String> queryParams = event.getQueryStringParameters();
        if (queryParams != null && queryParams.get("id") != null) {
            return queryParams.get("id");
        }
        return null;
    }
}
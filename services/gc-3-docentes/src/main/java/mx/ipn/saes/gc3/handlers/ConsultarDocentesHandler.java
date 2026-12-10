package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.ApiResponse.CampoError;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.RoleValidator;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class ConsultarDocentesHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {

    @FunctionalInterface
    public interface ConnectionProvider {
        Connection get() throws SQLException;
    }

    public record DocenteDto(long idDocente, String nombre, String apellidos, String correo, String estatus) {}

    private static final Set<String> ESTATUS_VALIDOS = Set.of("ACTIVO", "INACTIVO", "LICENCIA");
    private final ConnectionProvider connectionProvider;

    public ConsultarDocentesHandler() {
        this(DbConnection::getConnection);
    }

    public ConsultarDocentesHandler(ConnectionProvider connectionProvider) {
        this.connectionProvider = connectionProvider;
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }

        Map<String, String> queryParams = event.getQueryStringParameters();
        String estatus = (queryParams != null) ? queryParams.get("estatus") : null;

        if (estatus != null && !estatus.isBlank()) {
            estatus = estatus.trim().toUpperCase();
            if (!ESTATUS_VALIDOS.contains(estatus)) {
                return ApiResponse.error(
                        400,
                        "DATOS_INVALIDOS",
                        "El parámetro estatus no es válido",
                        List.of(new CampoError("estatus", "Debe ser ACTIVO, INACTIVO o LICENCIA"))
                );
            }
        }

        String sql = (estatus != null && !estatus.isBlank())
                ? "SELECT id, nombre, apellidos, correo, estatus FROM docente WHERE estatus = ? ORDER BY id"
                : "SELECT id, nombre, apellidos, correo, estatus FROM docente ORDER BY id";

        try (Connection conn = connectionProvider.get();
             PreparedStatement ps = conn.prepareStatement(sql)) {

            if (estatus != null && !estatus.isBlank()) {
                ps.setString(1, estatus);
            }

            List<DocenteDto> docentes = new ArrayList<>();
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    docentes.add(new DocenteDto(
                            rs.getLong("id"),
                            rs.getString("nombre"),
                            rs.getString("apellidos"),
                            rs.getString("correo"),
                            rs.getString("estatus")
                    ));
                }
            }
            return ApiResponse.ok(200, docentes);

        } catch (Exception e) {
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al consultar los docentes");
        }
    }
}
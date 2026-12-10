package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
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

public class ConsultarAsignacionesHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {

    @FunctionalInterface
    public interface ConnectionProvider {
        Connection get() throws SQLException;
    }

    public record AsignacionDto(long idAsignacion, long idDocente, String claveMateria, long idGrupo) {}

    private final ConnectionProvider connectionProvider;

    public ConsultarAsignacionesHandler() {
        this(DbConnection::getConnection);
    }

    public ConsultarAsignacionesHandler(ConnectionProvider connectionProvider) {
        this.connectionProvider = connectionProvider;
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }

        Map<String, String> params = event.getQueryStringParameters();
        Long idDocente = null;
        String claveMateria = null;
        Long idGrupo = null;
        List<CampoError> errores = new ArrayList<>();

        if (params != null) {
            String idDocenteParam = params.get("idDocente");
            if (idDocenteParam != null && !idDocenteParam.isBlank()) {
                try {
                    idDocente = Long.valueOf(idDocenteParam.trim());
                } catch (NumberFormatException ex) {
                    errores.add(new CampoError("idDocente", "Debe ser un número entero válido"));
                }
            }

            String claveMateriaParam = params.get("claveMateria");
            if (claveMateriaParam != null && !claveMateriaParam.isBlank()) {
                claveMateria = claveMateriaParam.trim();
            }

            String idGrupoParam = params.get("idGrupo");
            if (idGrupoParam != null && !idGrupoParam.isBlank()) {
                try {
                    idGrupo = Long.valueOf(idGrupoParam.trim());
                } catch (NumberFormatException ex) {
                    errores.add(new CampoError("idGrupo", "Debe ser un número entero válido"));
                }
            }
        }

        if (!errores.isEmpty()) {
            return ApiResponse.error(400, "DATOS_INVALIDOS", "Parámetros de búsqueda inválidos", errores);
        }

        StringBuilder sql = new StringBuilder(
                "SELECT id, id_docente, clave_materia, id_grupo FROM asignacion WHERE 1=1"
        );
        List<Object> sqlParams = new ArrayList<>();

        if (idDocente != null) {
            sql.append(" AND id_docente = ?");
            sqlParams.add(idDocente);
        }
        if (claveMateria != null) {
            sql.append(" AND clave_materia = ?");
            sqlParams.add(claveMateria);
        }
        if (idGrupo != null) {
            sql.append(" AND id_grupo = ?");
            sqlParams.add(idGrupo);
        }
        sql.append(" ORDER BY id");

        try (Connection conn = connectionProvider.get();
             PreparedStatement ps = conn.prepareStatement(sql.toString())) {

            for (int i = 0; i < sqlParams.size(); i++) {
                ps.setObject(i + 1, sqlParams.get(i));
            }

            List<AsignacionDto> asignaciones = new ArrayList<>();
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    asignaciones.add(new AsignacionDto(
                            rs.getLong("id"),
                            rs.getLong("id_docente"),
                            rs.getString("clave_materia"),
                            rs.getLong("id_grupo")
                    ));
                }
            }
            return ApiResponse.ok(200, asignaciones);

        } catch (SQLException ex) {
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al consultar las asignaciones");
        }
    }
}
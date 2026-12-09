package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.DeserializationFeature;
import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.RoleValidator;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;

/** PUT /api/v1/docentes/{id}. No crea infraestructura AWS. */
public class ActualizarDocenteHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final ObjectMapper MAPPER = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        // API Gateway es responsable de autenticar el JWT (401); aquí verificamos el rol (403).
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }
        long id;
        try {
            id = Long.parseLong(event.getPathParameters().get("id"));
            if (id <= 0) throw new IllegalArgumentException();
        } catch (RuntimeException e) {
            return invalido("id", "Identificador positivo requerido");
        }
        JsonNode body;
        try {
            String raw = event.getBody();
            if (Boolean.TRUE.equals(event.getIsBase64Encoded())) {
                raw = new String(Base64.getDecoder().decode(raw),
                        StandardCharsets.UTF_8);
            }
            body = MAPPER.readTree(raw);
            if (body == null || !body.isObject()) throw new IllegalArgumentException();
        } catch (Exception e) {
            return invalido("body", "Se requiere un objeto JSON válido");
        }
        String nombre = texto(body, "nombre");
        String apellidos = texto(body, "apellidos");
        String correo = texto(body, "correo");
        String estatus = texto(body, "estatus");
        List<ApiResponse.CampoError> errores = new ArrayList<>();
        if (nombre == null || nombre.isBlank() || nombre.length() > 100)
            errores.add(new ApiResponse.CampoError("nombre", "Nombre requerido, máximo 100 caracteres"));
        if (apellidos == null || apellidos.isBlank() || apellidos.length() > 200)
            errores.add(new ApiResponse.CampoError("apellidos", "Apellidos requeridos, máximo 200 caracteres"));
        if (correo == null || correo.length() > 150 || !correo.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"))
            errores.add(new ApiResponse.CampoError("correo", "Correo inválido, máximo 150 caracteres"));
        if (estatus == null || !Set.of("ACTIVO", "INACTIVO", "LICENCIA").contains(estatus))
            errores.add(new ApiResponse.CampoError("estatus", "Debe ser ACTIVO, INACTIVO o LICENCIA"));
        if (!errores.isEmpty()) return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", errores);

        try (Connection conn = DbConnection.getConnection()) {
            conn.setAutoCommit(false);
            try {
                // Bloquear el registro para distinguir inexistente de una actualización sin cambios.
                try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM docente WHERE id = ? FOR UPDATE")) {
                    ps.setLong(1, id);
                    try (ResultSet rs = ps.executeQuery()) {
                        if (!rs.next()) {
                            conn.rollback();
                            return ApiResponse.error(404, "DOCENTE_NO_ENCONTRADO", "El docente no existe");
                        }
                    }
                }
                try (PreparedStatement ps = conn.prepareStatement("UPDATE docente SET nombre = ?, apellidos = ?, correo = ?, estatus = ? WHERE id = ?")) {
                    ps.setString(1, nombre); ps.setString(2, apellidos);
                    ps.setString(3, correo); ps.setString(4, estatus); ps.setLong(5, id);
                    ps.executeUpdate();
                }
                conn.commit();
                return ApiResponse.ok(200, Map.of("idDocente", id, "mensajeConfirmacion", "Docente actualizado correctamente"));
            } catch (SQLException e) {
                conn.rollback();
                // MariaDB 1062: el correo tiene una restricción UNIQUE en el esquema compartido.
                if (e.getErrorCode() == 1062) return invalido("correo", "El correo ya está registrado");
                throw e;
            }
        } catch (Exception e) {
            if (context != null) context.getLogger().log("Error al actualizar docente: " + e.getClass().getSimpleName());
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al actualizar docente");
        }
    }

    private static String texto(JsonNode body, String campo) {
        JsonNode valor = body.get(campo);
        return valor != null && valor.isTextual() ? valor.textValue() : null;
    }
    private static APIGatewayV2HTTPResponse invalido(String campo, String mensaje) {
        return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", List.of(new ApiResponse.CampoError(campo, mensaje)));
    }
}

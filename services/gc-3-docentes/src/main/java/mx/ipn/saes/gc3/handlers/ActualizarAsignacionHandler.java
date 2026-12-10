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
import mx.ipn.saes.gc3.common.Gc4Client;
import mx.ipn.saes.gc3.common.Gc4Client.GrupoDto;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;

/** PUT /api/v1/asignaciones/{id}. GC-4 utiliza el cliente compartido simulado. */
public class ActualizarAsignacionHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final ObjectMapper MAPPER = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private final Gc4Client gc4;
    public ActualizarAsignacionHandler() { this(new Gc4Client()); }
    ActualizarAsignacionHandler(Gc4Client gc4) { this.gc4 = Objects.requireNonNull(gc4); }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        Gc4Client gc4 = this.gc4.para(event); // GC-4 real con el token de esta petición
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
        long idDocente = positivo(body.get("idDocente"));
        long idGrupo = positivo(body.get("idGrupo"));
        JsonNode materia = body.get("claveMateria");
        String clave = materia != null && materia.isTextual() ? materia.textValue() : null;
        List<ApiResponse.CampoError> errores = new ArrayList<>();
        if (idDocente <= 0) errores.add(new ApiResponse.CampoError("idDocente", "Identificador positivo requerido"));
        if (idGrupo <= 0) errores.add(new ApiResponse.CampoError("idGrupo", "Identificador positivo requerido"));
        if (clave == null || clave.isBlank() || clave.length() > 20)
            errores.add(new ApiResponse.CampoError("claveMateria", "Clave requerida, máximo 20 caracteres"));
        if (!errores.isEmpty()) return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", errores);

        try (Connection conn = DbConnection.getConnection()) {
            // Serializa las modificaciones destinadas al mismo docente si todos los escritores
            // del GC-3 respetan el mismo bloqueo. READ_COMMITTED evita leer una instantánea anterior.
            conn.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
            conn.setAutoCommit(false);
            try {
                boolean existeDocente = existe(conn, "SELECT id FROM docente WHERE id = ? FOR UPDATE", idDocente);
                if (!existe(conn, "SELECT id FROM asignacion WHERE id = ? FOR UPDATE", id)) {
                    conn.rollback();
                    return ApiResponse.error(404, "ASIGNACION_NO_ENCONTRADA", "La asignación no existe");
                }
                if (!existeDocente) {
                    conn.rollback();
                    return invalido("idDocente", "El docente no existe");
                }
                Optional<GrupoDto> grupo = gc4.obtenerGrupo(idGrupo);
                if (grupo.isEmpty()) {
                    conn.rollback();
                    return invalido("idGrupo", "El grupo no existe en GC-4");
                }
                GrupoDto nuevo = grupo.get();
                if (!clave.equals(nuevo.claveMateria())) {
                    conn.rollback();
                    return invalido("claveMateria", "La materia no corresponde al grupo");
                }
                // La restricción UNIQUE de MariaDB también protege de duplicados concurrentes.
                try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM asignacion WHERE id_grupo = ? AND id <> ?")) {
                    ps.setLong(1, idGrupo); ps.setLong(2, id);
                    try (ResultSet rs = ps.executeQuery()) {
                        if (rs.next()) {
                            conn.rollback();
                            return ApiResponse.error(409, "ASIGNACION_DUPLICADA", "El grupo ya tiene docente asignado");
                        }
                    }
                }
                List<Long> otrosGrupos = new ArrayList<>();
                try (PreparedStatement ps = conn.prepareStatement("SELECT id_grupo FROM asignacion WHERE id_docente = ? AND id <> ?")) {
                    ps.setLong(1, idDocente); ps.setLong(2, id);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) otrosGrupos.add(rs.getLong("id_grupo"));
                    }
                }
                for (long otroId : otrosGrupos) {
                    Optional<GrupoDto> otro = gc4.obtenerGrupo(otroId);
                    // No permitir la modificación si no se puede verificar una asignación existente.
                    if (otro.isEmpty()) {
                        conn.rollback();
                        return ApiResponse.error(500, "ERROR_INTERNO", "No se pudo verificar el horario de una asignación existente");
                    }
                    if (hayTraslape(nuevo, otro.get())) {
                        conn.rollback();
                        return ApiResponse.error(409, "TRASLAPE_HORARIO", "El docente tiene otra clase en ese horario");
                    }
                }
                try (PreparedStatement ps = conn.prepareStatement("UPDATE asignacion SET id_docente = ?, clave_materia = ?, id_grupo = ? WHERE id = ?")) {
                    ps.setLong(1, idDocente); ps.setString(2, clave); ps.setLong(3, idGrupo); ps.setLong(4, id);
                    ps.executeUpdate();
                }
                conn.commit();
                return ApiResponse.ok(200, Map.of("idAsignacion", id, "mensajeConfirmacion", "Asignación actualizada correctamente"));
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                if (e instanceof SQLException sql && sql.getErrorCode() == 1062)
                    return ApiResponse.error(409, "ASIGNACION_DUPLICADA", "El grupo ya tiene docente asignado");
                throw e;
            }
        } catch (Exception e) {
            if (context != null) context.getLogger().log("Error al actualizar asignación: " + e.getClass().getSimpleName());
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al actualizar asignación");
        }
    }
    private static boolean existe(Connection conn, String sql, long id) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) { return rs.next(); }
        }
    }
    private static long positivo(JsonNode n) {
        return n != null && n.isIntegralNumber() && n.canConvertToLong() && n.longValue() > 0 ? n.longValue() : -1;
    }
    static boolean hayTraslape(GrupoDto a, GrupoDto b) {
        if (!a.periodo().equals(b.periodo())) return false;
        for (var x : a.horarios()) {
            for (var y : b.horarios()) {
                if (x.dia().equals(y.dia()) && x.horaInicio().isBefore(y.horaFin()) && y.horaInicio().isBefore(x.horaFin())) return true;
            }
        }
        return false;
    }
    private static APIGatewayV2HTTPResponse invalido(String campo, String mensaje) {
        return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", List.of(new ApiResponse.CampoError(campo, mensaje)));
    }
}

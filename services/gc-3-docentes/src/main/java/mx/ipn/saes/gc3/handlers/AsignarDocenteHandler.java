package mx.ipn.saes.gc3.handlers;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.core.JacksonException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.Gc4Client;
import mx.ipn.saes.gc3.common.Gc4Client.GrupoDto;
import mx.ipn.saes.gc3.common.RoleValidator;

public class AsignarDocenteHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final ObjectMapper MAPPER = new ObjectMapper()
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    private final Gc4Client gc4;

    public AsignarDocenteHandler() {
        this(new Gc4Client());
    }

    AsignarDocenteHandler(Gc4Client gc4) {
        this.gc4 = Objects.requireNonNull(gc4);
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        Gc4Client gc4 = this.gc4.para(event); // GC-4 real con el token de esta petición
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }

        JsonNode body;
        try {
            String raw = event != null ? event.getBody() : null;
            if (raw != null && Boolean.TRUE.equals(event.getIsBase64Encoded())) {
                raw = new String(Base64.getDecoder().decode(raw), StandardCharsets.UTF_8);
            }
            if (raw == null || raw.isBlank()) {
                return invalido("body", "Se requiere un objeto JSON válido");
            }
            body = MAPPER.readTree(raw);
            if (body == null || !body.isObject()) {
                return invalido("body", "Se requiere un objeto JSON válido");
            }
        } catch (JacksonException | IllegalArgumentException e) {
            return invalido("body", "Se requiere un objeto JSON válido");
        }

        long idDocente = positivo(body.get("idDocente"));
        long idGrupo = positivo(body.get("idGrupo"));
        JsonNode materia = body.get("claveMateria");
        String clave = materia != null && materia.isTextual() ? materia.textValue() : null;

        List<ApiResponse.CampoError> errores = new ArrayList<>();
        if (idDocente <= 0) errores.add(new ApiResponse.CampoError("idDocente", "Identificador positivo requerido"));
        if (idGrupo <= 0) errores.add(new ApiResponse.CampoError("idGrupo", "Identificador positivo requerido"));
        if (clave == null || clave.isBlank() || clave.length() > 20) {
            errores.add(new ApiResponse.CampoError("claveMateria", "Clave requerida, máximo 20 caracteres"));
        }
        if (!errores.isEmpty()) {
            return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", errores);
        }

        Optional<GrupoDto> grupoOpt;
        try {
            grupoOpt = gc4.obtenerGrupo(idGrupo);
        } catch (IllegalStateException e) {
            return ApiResponse.error(503, "DEPENDENCIA_NO_DISPONIBLE", "No se pudo consultar el grupo en GC-4");
        }
        if (grupoOpt == null || grupoOpt.isEmpty()) {
            return invalido("idGrupo", "El grupo no existe en GC-4");
        }
        GrupoDto grupoNuevo = grupoOpt.get();
        if (grupoNuevo.claveMateria() == null || !clave.equals(grupoNuevo.claveMateria())) {
            return invalido("claveMateria", "La materia no corresponde al grupo");
        }

        try (Connection conn = DbConnection.getConnection()) {
            conn.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
            conn.setAutoCommit(false);
            try {
                if (!existe(conn, "SELECT id FROM docente WHERE id = ? FOR UPDATE", idDocente)) {
                    conn.rollback();
                    return invalido("idDocente", "El docente no existe");
                }

                if (existe(conn, "SELECT id FROM asignacion WHERE id_grupo = ?", idGrupo)) {
                    conn.rollback();
                    return ApiResponse.error(409, "ASIGNACION_DUPLICADA", "El grupo ya tiene docente asignado");
                }

                List<Long> gruposAsignados = new ArrayList<>();
                try (PreparedStatement ps = conn.prepareStatement("SELECT id_grupo FROM asignacion WHERE id_docente = ?")) {
                    ps.setLong(1, idDocente);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) gruposAsignados.add(rs.getLong("id_grupo"));
                    }
                }

                for (long grupoIdExistente : gruposAsignados) {
                    Optional<GrupoDto> existenteOpt = gc4.obtenerGrupo(grupoIdExistente);
                    if (existenteOpt == null || existenteOpt.isEmpty()) {
                        conn.rollback();
                        return ApiResponse.error(500, "ERROR_INTERNO", "No se pudo verificar el horario de una asignación existente");
                    }
                    if (ActualizarAsignacionHandler.hayTraslape(grupoNuevo, existenteOpt.get())) {
                        conn.rollback();
                        return ApiResponse.error(409, "TRASLAPE_HORARIO", "El docente tiene otra clase en ese horario");
                    }
                }

                long nuevoId = 0L;
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO asignacion (id_docente, clave_materia, id_grupo) VALUES (?, ?, ?)",
                        Statement.RETURN_GENERATED_KEYS)) {
                    ps.setLong(1, idDocente);
                    ps.setString(2, clave);
                    ps.setLong(3, idGrupo);
                    ps.executeUpdate();
                    try (ResultSet keys = ps.getGeneratedKeys()) {
                        if (keys.next()) nuevoId = keys.getLong(1);
                    }
                }

                conn.commit();

                Map<String, Object> resp = new LinkedHashMap<>();
                resp.put("idAsignacion", nuevoId);
                resp.put("idDocente", idDocente);
                resp.put("claveMateria", clave);
                resp.put("idGrupo", idGrupo);
                resp.put("mensajeConfirmacion", "Docente asignado correctamente");
                return ApiResponse.ok(201, resp);
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                if (e instanceof SQLException sql && sql.getErrorCode() == 1062) {
                    return ApiResponse.error(409, "ASIGNACION_DUPLICADA", "El grupo ya tiene docente asignado");
                }
                throw e;
            }
        } catch (Exception e) {
            if (context != null && context.getLogger() != null) {
                context.getLogger().log("Error al asignar docente: " + e.getClass().getSimpleName());
            }
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al asignar docente");
        }
    }

    private static boolean existe(Connection conn, String sql, long id) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        }
    }

    private static long positivo(JsonNode n) {
        return n != null && n.isIntegralNumber() && n.canConvertToLong() && n.longValue() > 0 ? n.longValue() : -1;
    }

    private static APIGatewayV2HTTPResponse invalido(String campo, String mensaje) {
        return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", List.of(new ApiResponse.CampoError(campo, mensaje)));
    }
}
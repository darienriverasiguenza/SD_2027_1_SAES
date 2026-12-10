package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.CuentasDocentes;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.RoleValidator;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;

/**
 * POST /api/v1/docentes (Administrador). Registra al docente en gc3 con estatus ACTIVO, le genera su
 * número de empleado (10 dígitos, consecutivo desde 1000000001) y crea su usuario de Cognito en el
 * grupo Docente, que recibe por correo su usuario y su contraseña temporal. Es el equivalente de
 * POST /api/v1/alumnos de GC-2.
 */
public class RegistrarDocenteHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final ObjectMapper MAPPER = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    static final long PRIMER_NUMERO = 1000000001L;
    private final CuentasDocentes cuentas;

    public RegistrarDocenteHandler() { this(CuentasDocentes.cognito()); }
    RegistrarDocenteHandler(CuentasDocentes cuentas) { this.cuentas = cuentas; }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        if (!RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }
        JsonNode body;
        try {
            String raw = event.getBody();
            if (Boolean.TRUE.equals(event.getIsBase64Encoded())) {
                raw = new String(Base64.getDecoder().decode(raw), StandardCharsets.UTF_8);
            }
            body = MAPPER.readTree(raw);
            if (body == null || !body.isObject()) throw new IllegalArgumentException();
        } catch (Exception e) {
            return invalido("body", "Se requiere un objeto JSON válido");
        }
        String nombre = texto(body, "nombre");
        String apellidos = texto(body, "apellidos");
        String correo = texto(body, "correo");
        List<ApiResponse.CampoError> errores = new ArrayList<>();
        if (nombre == null || nombre.isBlank() || nombre.length() > 100)
            errores.add(new ApiResponse.CampoError("nombre", "Nombre requerido, máximo 100 caracteres"));
        if (apellidos == null || apellidos.isBlank() || apellidos.length() > 200)
            errores.add(new ApiResponse.CampoError("apellidos", "Apellidos requeridos, máximo 200 caracteres"));
        if (correo == null || correo.length() > 150 || !correo.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"))
            errores.add(new ApiResponse.CampoError("correo", "Correo inválido, máximo 150 caracteres"));
        for (Iterator<String> it = body.fieldNames(); it.hasNext(); ) {
            String campo = it.next();
            if (!Set.of("nombre", "apellidos", "correo").contains(campo))
                errores.add(new ApiResponse.CampoError(campo, "Campo desconocido"));
        }
        if (!errores.isEmpty()) return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores", errores);
        nombre = nombre.trim(); apellidos = apellidos.trim(); correo = correo.trim().toLowerCase(Locale.ROOT);

        try (Connection conn = DbConnection.getConnection()) {
            conn.setAutoCommit(false);
            String numero = null;
            boolean cuentaCreada = false;
            try {
                // Bloquea el último número para que dos altas simultáneas no tomen el mismo.
                long siguiente = PRIMER_NUMERO;
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT MAX(CAST(numero_empleado AS UNSIGNED)) FROM docente WHERE numero_empleado REGEXP '^[0-9]{10}$' FOR UPDATE")) {
                    try (ResultSet rs = ps.executeQuery()) {
                        if (rs.next() && rs.getLong(1) >= PRIMER_NUMERO) siguiente = rs.getLong(1) + 1;
                    }
                }
                numero = String.valueOf(siguiente);
                long id;
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO docente (nombre, apellidos, correo, estatus, numero_empleado) VALUES (?, ?, ?, 'ACTIVO', ?)",
                        Statement.RETURN_GENERATED_KEYS)) {
                    ps.setString(1, nombre); ps.setString(2, apellidos); ps.setString(3, correo); ps.setString(4, numero);
                    ps.executeUpdate();
                    try (ResultSet rs = ps.getGeneratedKeys()) { rs.next(); id = rs.getLong(1); }
                }
                cuentas.crear(numero, correo, nombre, apellidos);
                cuentaCreada = true;
                conn.commit();
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("idDocente", id); r.put("numeroEmpleado", numero); r.put("nombre", nombre);
                r.put("apellidos", apellidos); r.put("correo", correo); r.put("estatus", "ACTIVO");
                return ApiResponse.ok(201, r);
            } catch (Exception e) {
                conn.rollback();
                if (cuentaCreada) {
                    try { cuentas.eliminar(numero); } catch (RuntimeException ignorada) { /* se registra abajo */ }
                }
                // MariaDB 1062: el correo tiene una restricción UNIQUE.
                if (e instanceof SQLException sql && sql.getErrorCode() == 1062) return invalido("correo", "El correo ya está registrado");
                if (e.getClass().getSimpleName().equals("UsernameExistsException"))
                    return ApiResponse.error(409, "USUARIO_YA_EXISTE", "Ya existe una cuenta con ese número de empleado; intenta de nuevo");
                throw e;
            }
        } catch (Exception e) {
            if (context != null) context.getLogger().log("Error al registrar docente: " + e.getClass().getSimpleName());
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al registrar docente");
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

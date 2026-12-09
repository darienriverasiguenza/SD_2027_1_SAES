package mx.ipn.saes.gc4;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;

public abstract class Gc4Handler implements RequestHandler<Map<String, Object>, Map<String, Object>> {
    private static final ObjectMapper JSON = new ObjectMapper().enable(com.fasterxml.jackson.databind.DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .setSerializationInclusion(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL);
    private static final Set<String> DIAS = Set.of("LUNES", "MARTES", "MIERCOLES",
            "JUEVES", "VIERNES", "SABADO");
    private static final Set<String> ROLES_LECTURA = Set.of("Administrador", "Docente", "Alumno");
    private final Set<String> rutas;
    private final boolean despachar;
    private final Materias materias = new Materias();
    private final Cupos cupos = new Cupos();
    private final Grupos grupos = new Grupos();
    private final Horarios horarios = new Horarios(BaseDatos::abrir);

    protected Gc4Handler(boolean despachar, String... rutas) {
        this.despachar = despachar;
        this.rutas = Set.of(rutas);
    }

    @Override
    public Map<String, Object> handleRequest(Map<String, Object> evento, Context contexto) {
        JsonNode entrada = JSON.valueToTree(evento);
        if (despachar && "aws.events".equals(entrada.path("source").asText())
                && "Scheduled Event".equals(entrada.path("detail-type").asText())) {
            try {
                return Map.of("publicados", Eventos.publicar());
            } catch (Exception error) {
                throw new IllegalStateException("Falló el despacho de eventos pendientes", error);
            }
        }
        try {
            String ruta = entrada.path("routeKey").asText();
            if (!rutas.contains(ruta)) throw new ApiError(404, "RUTA_NO_ENCONTRADA", "La ruta no está registrada.");
            JsonNode claims = entrada.at("/requestContext/authorizer/jwt/claims");
            if (!claims.isObject() || !"access".equals(claims.path("token_use").asText())) {
                throw new ApiError(401, "NO_AUTENTICADO", "Se requiere un token de acceso.");
            }
            return switch (ruta) {
                case "POST /api/v1/grupos" -> {
                    autorizar(claims, true);
                    JsonNode datos = cuerpo(entrada);
                    String materia = clave(datos, "claveMateria");
                    String grupo = clave(datos, "claveGrupo");
                    String periodo = periodo(campo(datos, "periodo", ""));
                    JsonNode cupo = datos.path("cupoTotal");
                    if (!cupo.isIntegralNumber() || !cupo.canConvertToInt() || cupo.intValue() < 1) {
                        throw ApiError.invalido("cupoTotal", "Usa un entero positivo.");
                    }
                    yield respuesta(201, grupos.registrar(new Grupos.Nuevo(materia, grupo, periodo, cupo.intValue())));
                }
                case "GET /api/v1/grupos" -> {
                    autorizar(claims, false);
                    JsonNode filtros = entrada.path("queryStringParameters");
                    String materia = filtros.has("claveMateria") ? clave(filtros, "claveMateria") : null;
                    String periodo = filtros.has("periodo") ? periodo(filtros.path("periodo").asText()) : null;
                    yield respuesta(200, grupos.consultar(materia, periodo));
                }
                case "GET /api/v1/grupos/{id}/cupo" -> {
                    autorizar(claims, false);
                    yield respuesta(200, cupos.consultar(id(entrada.at("/pathParameters/id"), "id")));
                }
                case "PUT /api/v1/grupos/{id}/cupo" -> {
                    autorizar(claims, true);
                    JsonNode cupo = cuerpo(entrada).path("cupoTotal");
                    if (!cupo.isIntegralNumber() || !cupo.canConvertToInt() || cupo.intValue() < 1) {
                        throw new ApiError(400, "CUPO_INVALIDO", "El cupo debe ser un entero positivo.", "cupoTotal");
                    }
                    yield respuesta(200, cupos.modificar(id(entrada.at("/pathParameters/id"), "id"), "ASIGNAR", cupo.intValue()));
                }
                case "PATCH /api/v1/grupos/{id}/cupo" -> {
                    if (!gc5(claims, "GC5_CUPO_SCOPE")) {
                        throw new ApiError(403, "SIN_PERMISO", "La operación está reservada al GC-5.");
                    }
                    JsonNode datos = cuerpo(entrada);
                    String operacion = campo(datos, "operacion", "");
                    if (!Set.of("DESCONTAR", "DEVOLVER").contains(operacion)) {
                        throw ApiError.invalido("operacion", "Usa DESCONTAR o DEVOLVER.");
                    }
                    JsonNode cantidad = datos.path("cantidad");
                    if (!cantidad.isIntegralNumber() || !cantidad.canConvertToInt() || cantidad.intValue() < 1) {
                        throw ApiError.invalido("cantidad", "Usa un entero positivo.");
                    }
                    yield respuesta(200, cupos.modificar(id(entrada.at("/pathParameters/id"), "id"), operacion, cantidad.intValue()));
                }
                case "POST /api/v1/materias" -> {
                    autorizar(claims, true);
                    JsonNode datos = cuerpo(entrada);
                    String clave = clave(datos, "clave");
                    String nombre = campo(datos, "nombre", "");
                    if (nombre.length() > 100) throw ApiError.invalido("nombre", "Máximo 100 caracteres.");
                    JsonNode creditos = datos.path("creditos");
                    if (!creditos.isNumber() || creditos.decimalValue().signum() < 0
                            || creditos.decimalValue().compareTo(new java.math.BigDecimal("99999999.9999")) > 0
                            || creditos.decimalValue().stripTrailingZeros().scale() > 4) {
                        throw ApiError.invalido("creditos", "Usa un número no negativo con hasta cuatro decimales.");
                    }
                    JsonNode descripcion = datos.path("descripcion");
                    if (!descripcion.isMissingNode() && !descripcion.isTextual()) {
                        throw ApiError.invalido("descripcion", "Usa un texto.");
                    }
                    yield respuesta(201, materias.registrar(new Materias.Materia(clave, nombre,
                            creditos.decimalValue(), descripcion.asText(null))));
                }
                case "GET /api/v1/materias" -> {
                    autorizar(claims, false, false);
                    JsonNode filtros = entrada.path("queryStringParameters");
                    String periodo = filtros.has("periodo") ? periodo(filtros.path("periodo").asText()) : null;
                    yield respuesta(200, materias.consultar(periodo));
                }
                case "GET /api/v1/materias/{clave}" -> {
                    autorizar(claims, false, false);
                    yield respuesta(200, materias.detalle(clave(entrada.path("pathParameters"), "clave")));
                }
                case "GET /api/v1/oferta-academica" -> {
                    autorizar(claims, false, false);
                    yield respuesta(200, materias.oferta(periodo(entrada.at("/queryStringParameters/periodo").asText())));
                }
                case "GET /api/v1/horarios" -> {
                    autorizar(claims, false);
                    JsonNode filtros = entrada.path("queryStringParameters");
                    Long grupo = filtros.has("grupoId") ? id(filtros.path("grupoId"), "grupoId") : null;
                    String periodo = filtros.has("periodo") ? periodo(filtros.path("periodo").asText()) : null;
                    yield respuesta(200, horarios.consultar(grupo, periodo));
                }
                case "PUT /api/v1/grupos/{id}/horario" -> {
                    autorizar(claims, true);
                    long grupo = id(entrada.at("/pathParameters/id"), "id");
                    yield respuesta(200, horarios.asignar(grupo, sesiones(entrada)));
                }
                default -> throw new ApiError(404, "RUTA_NO_ENCONTRADA", "La ruta no está registrada.");
            };
        } catch (ApiError error) {
            return error(error);
        } catch (Exception error) {
            if (contexto != null) contexto.getLogger().log("GC-4 " + contexto.getAwsRequestId()
                    + " " + error.getClass().getSimpleName());
            return error(new ApiError(500, "ERROR_INTERNO", "No se pudo procesar la solicitud."));
        }
    }

    private static void autorizar(JsonNode claims, boolean escritura) {
        autorizar(claims, escritura, !escritura);
    }

    private static void autorizar(JsonNode claims, boolean escritura, boolean permiteGc5) {
        JsonNode grupos = claims.path("cognito:groups");
        Set<String> permitidos = escritura ? Set.of("Administrador") : ROLES_LECTURA;
        for (String rol : permitidos) {
            if (grupos.isArray()) {
                for (JsonNode grupo : grupos) if (rol.equals(grupo.asText())) return;
            } else {
                for (String grupo : grupos.asText().replace("[", "").replace("]", "")
                        .replace("\"", "").split("[,\\s]+")) {
                    if (rol.equals(grupo)) return;
                }
            }
        }
        if (permiteGc5 && gc5(claims, "GC5_LECTURA_SCOPE")) return;
        throw new ApiError(403, "SIN_PERMISO", "La identidad no tiene permiso para esta operación.");
    }

    private static boolean gc5(JsonNode claims, String variableScope) {
        String cliente = System.getenv("GC5_CLIENT_ID");
        String scope = System.getenv(variableScope);
        return cliente != null && !cliente.isBlank() && scope != null && !scope.isBlank()
                && cliente.equals(claims.path("client_id").asText())
                && List.of(claims.path("scope").asText().split("\\s+")).contains(scope);
    }

    private static long id(JsonNode nodo, String campo) {
        try {
            long id = Long.parseLong(nodo.asText());
            if (id > 0) return id;
        } catch (NumberFormatException error) {
            throw ApiError.invalido(campo, "Se requiere un identificador entero positivo.");
        }
        throw ApiError.invalido(campo, "Se requiere un identificador entero positivo.");
    }

    private static String clave(JsonNode datos, String nombre) {
        String clave = campo(datos, nombre, "");
        if (clave.length() > 20) throw ApiError.invalido(nombre, "Máximo 20 caracteres.");
        return clave;
    }

    private static String periodo(String valor) {
        if (!valor.matches("[0-9]{4}-[12]")) {
            throw ApiError.invalido("periodo", "Usa un periodo con formato AAAA-1 o AAAA-2.");
        }
        return valor;
    }

    private static JsonNode cuerpo(JsonNode evento) {
        String cuerpo = evento.path("body").asText();
        try {
            if (evento.path("isBase64Encoded").asBoolean()) {
                cuerpo = new String(Base64.getDecoder().decode(cuerpo), StandardCharsets.UTF_8);
            }
            JsonNode datos = JSON.readTree(cuerpo);
            if (datos == null || !datos.isObject()) {
                throw ApiError.invalido("body", "Se requiere un objeto JSON.");
            }
            return datos;
        } catch (JsonProcessingException | IllegalArgumentException error) {
            throw ApiError.invalido("body", "El cuerpo debe ser JSON válido.");
        }
    }

    private static List<Horarios.Sesion> sesiones(JsonNode evento) {
        JsonNode lista = cuerpo(evento).path("sesiones");
        if (!lista.isArray() || lista.isEmpty()) {
            throw ApiError.invalido("sesiones", "Incluye al menos una sesión.");
        }
        var resultado = new ArrayList<Horarios.Sesion>();
        for (JsonNode sesion : lista) {
            String prefijo = "sesiones[" + resultado.size() + "].";
            String dia = campo(sesion, "dia", prefijo);
            String inicio = campo(sesion, "horaInicio", prefijo);
            String fin = campo(sesion, "horaFin", prefijo);
            String aula = campo(sesion, "aula", prefijo);
            if (aula.length() > 100) throw ApiError.invalido(prefijo + "aula", "Máximo 100 caracteres.");
            if (!DIAS.contains(dia)) throw ApiError.invalido(prefijo + "dia", "Día inválido.");
            String formato = "(?:[01][0-9]|2[0-3]):[0-5][0-9]";
            if (!inicio.matches(formato)) throw ApiError.invalido(prefijo + "horaInicio", "Usa HH:mm.");
            if (!fin.matches(formato) || fin.compareTo(inicio) <= 0) {
                throw ApiError.invalido(prefijo + "horaFin", "Usa HH:mm y una hora posterior al inicio.");
            }
            resultado.add(new Horarios.Sesion(dia, inicio, fin, aula));
        }
        return resultado;
    }

    private static String campo(JsonNode sesion, String nombre, String prefijo) {
        JsonNode valor = sesion.path(nombre);
        if (!valor.isTextual() || valor.asText().isBlank()) {
            throw ApiError.invalido(prefijo + nombre, "Se requiere un texto.");
        }
        return valor.asText().strip();
    }

    private static Map<String, Object> error(ApiError error) {
        var campos = error.campo == null ? List.of()
                : List.of(Map.of("campo", error.campo, "mensaje", error.getMessage()));
        return respuesta(error.status, Map.of("codigo", error.codigo, "mensaje", error.getMessage(), "campos", campos));
    }

    private static Map<String, Object> respuesta(int status, Object cuerpo) {
        try {
            return Map.of("statusCode", status, "headers", Map.of("content-type", "application/json"),
                    "body", JSON.writeValueAsString(cuerpo));
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("No fue posible serializar la respuesta", error);
        }
    }
}

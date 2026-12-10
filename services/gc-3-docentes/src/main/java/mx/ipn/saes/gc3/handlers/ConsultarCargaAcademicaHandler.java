package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import mx.ipn.saes.gc3.common.ApiResponse;
import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.Gc4Client;
import mx.ipn.saes.gc3.common.Gc4Client.GrupoDto;
import mx.ipn.saes.gc3.common.RoleValidator;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * GET /api/v1/docentes/{id}/carga-academica?periodo=AAAA-N
 *
 * Devuelve las materias, grupos y horarios asignados a un docente. Las asignaciones salen del
 * esquema gc3; la clave del grupo, el nombre de la materia, el periodo y los horarios salen de GC-4
 * (por ahora, el cliente compartido simulado). Sin periodo se devuelven todas las asignaciones;
 * con periodo, solo las de ese periodo. Roles: Administrador (cualquier docente) y Docente con id "yo"
 * (su propia carga; se liga por docente.numero_empleado = usuario de Cognito).
 */
public class ConsultarCargaAcademicaHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {

    @FunctionalInterface
    public interface ConnectionProvider {
        Connection get() throws SQLException;
    }

    // DTO de respuesta, con los nombres y tipos del contrato (CargaAcademica).
    public record SesionHorarioDto(String dia, String horaInicio, String horaFin, String aula) {}
    public record GrupoCargaDto(long idGrupo, String claveGrupo, List<SesionHorarioDto> horarios) {}
    public record MateriaCargaDto(String claveMateria, String nombre, List<GrupoCargaDto> grupos) {}
    public record CargaAcademicaDto(long idDocente, String periodo, List<MateriaCargaDto> materias) {}

    private record Asignacion(String claveMateria, long idGrupo) {}

    private static final Pattern PERIODO = Pattern.compile("^\\d{4}-[12]$");
    // El contrato pide horas como "07:00"; sin esto Jackson serializaría LocalTime como arreglo.
    private static final DateTimeFormatter HORA = DateTimeFormatter.ofPattern("HH:mm");

    private final ConnectionProvider connectionProvider;
    private final Gc4Client gc4;

    public ConsultarCargaAcademicaHandler() {
        this(DbConnection::getConnection, new Gc4Client());
    }

    public ConsultarCargaAcademicaHandler(ConnectionProvider connectionProvider, Gc4Client gc4) {
        this.connectionProvider = Objects.requireNonNull(connectionProvider);
        this.gc4 = Objects.requireNonNull(gc4);
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        Gc4Client gc4 = this.gc4.para(event); // GC-4 real con el token de esta petición
        // API Gateway autentica el JWT (401); aquí solo se verifica el rol (403).
        String idTexto = event.getPathParameters() == null ? null : event.getPathParameters().get("id");
        boolean propia = "yo".equals(idTexto);
        if (propia && !RoleValidator.tieneRol(event, "Docente")) {
            return ApiResponse.error(403, "SIN_PERMISO", "Solo un docente puede consultar su propia carga");
        }
        if (!propia && !RoleValidator.esAdministrador(event)) {
            return ApiResponse.error(403, "SIN_PERMISO", "Se requiere rol de Administrador");
        }
        long idDocente = 0;
        if (!propia) {
            try {
                idDocente = Long.parseLong(idTexto);
                if (idDocente <= 0) throw new IllegalArgumentException();
            } catch (RuntimeException e) {
                return invalido("id", "Identificador positivo requerido");
            }
        }
        Map<String, String> query = event.getQueryStringParameters();
        String periodo = query == null ? null : query.get("periodo");
        if (periodo != null) {
            periodo = periodo.trim();
            if (periodo.isEmpty()) periodo = null;
        }
        if (periodo != null && !PERIODO.matcher(periodo).matches()) {
            return invalido("periodo", "Formato AAAA-N, por ejemplo 2027-1");
        }

        try (Connection conn = connectionProvider.get()) {
            if (propia) {
                Long id = docenteDeUsuario(conn, RoleValidator.usuario(event));
                if (id == null) {
                    return ApiResponse.error(404, "DOCENTE_NO_VINCULADO", "Tu usuario no está ligado a un docente de GC-3");
                }
                idDocente = id;
            } else if (!existeDocente(conn, idDocente)) {
                return ApiResponse.error(404, "DOCENTE_NO_ENCONTRADO", "El docente no existe");
            }
            List<Asignacion> asignaciones = leerAsignaciones(conn, idDocente);

            Map<String, String> nombres = new LinkedHashMap<>();
            Map<String, List<GrupoCargaDto>> gruposPorMateria = new LinkedHashMap<>();
            for (Asignacion a : asignaciones) {
                Optional<GrupoDto> grupo = gc4.obtenerGrupo(a.idGrupo());
                // Con filtro de periodo, un grupo que GC-4 no conoce no se puede verificar y se omite.
                if (periodo != null && (grupo.isEmpty() || !periodo.equals(grupo.get().periodo()))) continue;
                GrupoCargaDto dto = grupo.map(ConsultarCargaAcademicaHandler::aDto)
                        .orElseGet(() -> new GrupoCargaDto(a.idGrupo(), null, List.of()));
                gruposPorMateria.computeIfAbsent(a.claveMateria(), k -> new ArrayList<>()).add(dto);
                grupo.map(GrupoDto::nombreMateria).ifPresent(n -> nombres.putIfAbsent(a.claveMateria(), n));
            }
            List<MateriaCargaDto> materias = new ArrayList<>();
            for (Map.Entry<String, List<GrupoCargaDto>> e : gruposPorMateria.entrySet()) {
                materias.add(new MateriaCargaDto(e.getKey(), nombres.get(e.getKey()), e.getValue()));
            }
            return ApiResponse.ok(200, new CargaAcademicaDto(idDocente, periodo, materias));
        } catch (Exception e) {
            if (context != null) context.getLogger().log("Error al consultar carga académica: " + e.getClass().getSimpleName());
            return ApiResponse.error(500, "ERROR_INTERNO", "Error al consultar la carga académica");
        }
    }

    private static Long docenteDeUsuario(Connection conn, String usuario) throws SQLException {
        if (usuario == null || usuario.isBlank()) return null;
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM docente WHERE numero_empleado = ?")) {
            ps.setString(1, usuario);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getLong("id") : null;
            }
        }
    }

    private static boolean existeDocente(Connection conn, long idDocente) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM docente WHERE id = ?")) {
            ps.setLong(1, idDocente);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        }
    }

    private static List<Asignacion> leerAsignaciones(Connection conn, long idDocente) throws SQLException {
        List<Asignacion> lista = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT clave_materia, id_grupo FROM asignacion WHERE id_docente = ? ORDER BY id")) {
            ps.setLong(1, idDocente);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    lista.add(new Asignacion(rs.getString("clave_materia"), rs.getLong("id_grupo")));
                }
            }
        }
        return lista;
    }

    private static GrupoCargaDto aDto(GrupoDto g) {
        List<SesionHorarioDto> horarios = new ArrayList<>();
        for (Gc4Client.HorarioDto h : g.horarios()) {
            horarios.add(new SesionHorarioDto(h.dia(), HORA.format(h.horaInicio()), HORA.format(h.horaFin()), h.aula()));
        }
        return new GrupoCargaDto(g.idGrupo(), g.claveGrupo(), horarios);
    }

    private static APIGatewayV2HTTPResponse invalido(String campo, String mensaje) {
        return ApiResponse.error(400, "DATOS_INVALIDOS", "Hay campos con errores",
                List.of(new ApiResponse.CampoError(campo, mensaje)));
    }
}

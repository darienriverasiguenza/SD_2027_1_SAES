package mx.ipn.saes.gc3.common;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Datos de grupos de GC-4 (materia, clave, periodo y horario).
 * - new Gc4Client(): datos simulados (pruebas y eventos sin token).
 * - para(evento): en AWS consulta GC-4 por la API con el token del usuario que llamó a GC-3
 *   (Administrador, rol que GC-4 acepta en lectura). Así no hace falta un App Client M2M de Cognito.
 */
public class Gc4Client {
    public record HorarioDto(String dia, LocalTime horaInicio, LocalTime horaFin, String aula) {}
    public record GrupoDto(long idGrupo, String claveGrupo, String claveMateria, String nombreMateria, String periodo, List<HorarioDto> horarios) {}
    private static final Map<Long, GrupoDto> MOCK_GRUPOS = Map.of(
        501L, new GrupoDto(501L, "3CM1", "C101", "Sistemas Distribuidos", "2027-1", List.of(
            new HorarioDto("LUNES", LocalTime.of(7, 0), LocalTime.of(8, 30), "2105"),
            new HorarioDto("MIERCOLES", LocalTime.of(7, 0), LocalTime.of(8, 30), "2105"))),
        502L, new GrupoDto(502L, "3CM2", "C102", "Ingeniería de Software", "2027-1", List.of(
            new HorarioDto("MARTES", LocalTime.of(8, 30), LocalTime.of(10, 0), "2106"))),
        503L, new GrupoDto(503L, "3CM3", "C103", "Compiladores", "2027-1", List.of(
            new HorarioDto("LUNES", LocalTime.of(8, 0), LocalTime.of(9, 30), "2107")))
    );

    public Optional<GrupoDto> obtenerGrupo(long idGrupo) {
        return Optional.ofNullable(MOCK_GRUPOS.get(idGrupo));
    }

    /** Cliente para una petición: real si el evento trae token y dominio de la API; si no, este mismo. */
    public Gc4Client para(APIGatewayV2HTTPEvent evento) {
        if (evento == null || evento.getHeaders() == null || evento.getRequestContext() == null) return this;
        String token = evento.getHeaders().get("authorization");
        String dominio = evento.getRequestContext().getDomainName();
        if (token == null || token.isBlank() || dominio == null || dominio.isBlank()
                || "simulado".equals(System.getenv("GC4_MODO"))) return this;
        return new Http("https://" + dominio + "/api/v1", token);
    }

    static final class Http extends Gc4Client {
        private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
        private static final ObjectMapper MAPPER = new ObjectMapper();
        private final String base;
        private final String token;
        private JsonNode grupos; // GC-4 no tiene GET /grupos/{id}: se pide la lista una vez por petición

        Http(String base, String token) {
            this.base = base;
            this.token = token;
        }

        @Override
        public Optional<GrupoDto> obtenerGrupo(long idGrupo) {
            if (grupos == null) grupos = pedir("/grupos");
            for (JsonNode g : grupos) {
                if (g.path("id").asLong() != idGrupo) continue;
                String clave = g.path("claveMateria").asText();
                JsonNode materia = pedir("/materias/" + URLEncoder.encode(clave, StandardCharsets.UTF_8));
                List<HorarioDto> horarios = new ArrayList<>();
                for (JsonNode s : pedir("/horarios?grupoId=" + idGrupo)) {
                    horarios.add(new HorarioDto(s.path("dia").asText(), LocalTime.parse(s.path("horaInicio").asText()),
                            LocalTime.parse(s.path("horaFin").asText()), s.path("aula").asText()));
                }
                return Optional.of(new GrupoDto(idGrupo, g.path("claveGrupo").asText(), clave,
                        materia.path("nombre").asText(null), g.path("periodo").asText(), horarios));
            }
            return Optional.empty();
        }

        private JsonNode pedir(String ruta) {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(base + ruta)).timeout(Duration.ofSeconds(5))
                        .header("Authorization", token).GET().build();
                HttpResponse<String> r = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
                if (r.statusCode() == 404) return MAPPER.createObjectNode();
                if (r.statusCode() != 200) throw new IllegalStateException("GC-4 respondió " + r.statusCode() + " a " + ruta);
                return MAPPER.readTree(r.body());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("GC-4 no respondió a " + ruta, e);
            } catch (java.io.IOException e) {
                throw new IllegalStateException("GC-4 no respondió a " + ruta, e);
            }
        }
    }
}

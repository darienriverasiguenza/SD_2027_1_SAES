package mx.ipn.saes.gc3.common;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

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
}

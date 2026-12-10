package mx.ipn.saes.gc3.handlers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import mx.ipn.saes.gc3.common.Gc4Client;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.evento;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.respuesta;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

/** Pruebas de GET /api/v1/docentes/{id}/carga-academica. No requieren MariaDB, AWS ni credenciales. */
class ConsultarCargaAcademicaHandlerTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test void sinPermiso() throws Exception {
        var res = handler(true, new String[0], new long[0], new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_403"), null);
        respuesta(res, 403, "SIN_PERMISO");
    }

    @Test void idInvalido() throws Exception {
        var event = evento("consultar_carga_academica_ok");
        event.setPathParameters(Map.of("id", "-1"));
        var res = handler(true, new String[0], new long[0], new Gc4Client()).handleRequest(event, null);
        respuesta(res, 400, "DATOS_INVALIDOS");
        assertEquals("id", MAPPER.readTree(res.getBody()).get("campos").get(0).get("campo").asText());
    }

    @Test void periodoInvalido() throws Exception {
        var res = handler(true, new String[0], new long[0], new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_400"), null);
        respuesta(res, 400, "DATOS_INVALIDOS");
        assertEquals("periodo", MAPPER.readTree(res.getBody()).get("campos").get(0).get("campo").asText());
    }

    @Test void docenteInexistente() throws Exception {
        var res = handler(false, new String[0], new long[0], new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_404"), null);
        respuesta(res, 404, "DOCENTE_NO_ENCONTRADO");
    }

    @Test void docenteSinAsignaciones() throws Exception {
        var res = handler(true, new String[0], new long[0], new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_ok"), null);
        respuesta(res, 200, null);
        JsonNode json = MAPPER.readTree(res.getBody());
        assertEquals(1001L, json.get("idDocente").asLong());
        assertEquals(0, json.get("materias").size());
    }

    @Test void cargaCompletaDelPeriodo() throws Exception {
        var res = handler(true, new String[]{"C101", "C102"}, new long[]{501, 502}, new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_ok"), null);
        respuesta(res, 200, null);
        JsonNode json = MAPPER.readTree(res.getBody());
        assertEquals("2027-1", json.get("periodo").asText());
        assertEquals(2, json.get("materias").size());
        JsonNode primera = json.get("materias").get(0);
        assertEquals("C101", primera.get("claveMateria").asText());
        assertEquals("Sistemas Distribuidos", primera.get("nombre").asText());
        JsonNode grupo = primera.get("grupos").get(0);
        assertEquals(501L, grupo.get("idGrupo").asLong());
        assertEquals("3CM1", grupo.get("claveGrupo").asText());
        assertEquals(2, grupo.get("horarios").size());
        JsonNode sesion = grupo.get("horarios").get(0);
        assertEquals("LUNES", sesion.get("dia").asText());
        assertEquals("07:00", sesion.get("horaInicio").asText());   // texto "HH:mm", no arreglo
        assertEquals("08:30", sesion.get("horaFin").asText());
        assertEquals("2105", sesion.get("aula").asText());
    }

    @Test void sinPeriodoDevuelveTodoYPeriodoNulo() throws Exception {
        var res = handler(true, new String[]{"C101", "C102"}, new long[]{501, 502}, new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_sin_periodo"), null);
        respuesta(res, 200, null);
        JsonNode json = MAPPER.readTree(res.getBody());
        assertTrue(json.get("periodo").isNull());
        assertEquals(2, json.get("materias").size());
    }

    @Test void periodoSinCoincidenciasDevuelveListaVacia() throws Exception {
        var event = evento("consultar_carga_academica_ok");
        event.setQueryStringParameters(Map.of("periodo", "2027-2"));
        var res = handler(true, new String[]{"C101", "C102"}, new long[]{501, 502}, new Gc4Client()).handleRequest(event, null);
        respuesta(res, 200, null);
        JsonNode json = MAPPER.readTree(res.getBody());
        assertEquals("2027-2", json.get("periodo").asText());
        assertEquals(0, json.get("materias").size());
    }

    @Test void variosGruposDeUnaMateriaSeAgrupan() throws Exception {
        Gc4Client gc4 = mock(Gc4Client.class);
        when(gc4.para(org.mockito.ArgumentMatchers.any())).thenReturn(gc4);
        when(gc4.obtenerGrupo(601L)).thenReturn(Optional.of(new Gc4Client.GrupoDto(601L, "4CM1", "C200", "Redes", "2027-1",
                List.of(new Gc4Client.HorarioDto("JUEVES", LocalTime.of(10, 0), LocalTime.of(11, 30), "3001")))));
        when(gc4.obtenerGrupo(602L)).thenReturn(Optional.of(new Gc4Client.GrupoDto(602L, "4CM2", "C200", "Redes", "2027-1", List.of())));
        var res = handler(true, new String[]{"C200", "C200"}, new long[]{601, 602}, gc4)
                .handleRequest(evento("consultar_carga_academica_ok"), null);
        respuesta(res, 200, null);
        JsonNode materias = MAPPER.readTree(res.getBody()).get("materias");
        assertEquals(1, materias.size());
        assertEquals(2, materias.get(0).get("grupos").size());
        assertEquals("Redes", materias.get(0).get("nombre").asText());
    }

    @Test void grupoDesconocidoPorGc4() throws Exception {
        // Sin periodo se conserva la asignación con los datos que se tienen; con periodo se omite.
        var sinFiltro = handler(true, new String[]{"C101"}, new long[]{999}, new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_sin_periodo"), null);
        respuesta(sinFiltro, 200, null);
        JsonNode grupo = MAPPER.readTree(sinFiltro.getBody()).get("materias").get(0).get("grupos").get(0);
        assertEquals(999L, grupo.get("idGrupo").asLong());
        assertTrue(grupo.get("claveGrupo").isNull());
        assertEquals(0, grupo.get("horarios").size());

        var conFiltro = handler(true, new String[]{"C101"}, new long[]{999}, new Gc4Client())
                .handleRequest(evento("consultar_carga_academica_ok"), null);
        respuesta(conFiltro, 200, null);
        assertEquals(0, MAPPER.readTree(conFiltro.getBody()).get("materias").size());
    }

    @Test void errorDeBaseDeDatos() throws Exception {
        var handler = new ConsultarCargaAcademicaHandler(() -> { throw new SQLException("sin conexión"); }, new Gc4Client());
        respuesta(handler.handleRequest(evento("consultar_carga_academica_ok"), null), 500, "ERROR_INTERNO");
    }

    @Test void errorDeGc4() throws Exception {
        Gc4Client gc4 = mock(Gc4Client.class);
        when(gc4.para(org.mockito.ArgumentMatchers.any())).thenReturn(gc4);
        when(gc4.obtenerGrupo(anyLong())).thenThrow(new RuntimeException("GC-4 no responde"));
        respuesta(handler(true, new String[]{"C101"}, new long[]{501}, gc4)
                .handleRequest(evento("consultar_carga_academica_ok"), null), 500, "ERROR_INTERNO");
    }

    /** Evento de un docente que pide su propia carga (id "yo"). */
    private static com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent propia(String rol) throws Exception {
        var event = evento("consultar_carga_academica_ok");
        event.setPathParameters(Map.of("id", "yo"));
        event.getRequestContext().getAuthorizer().getJwt().setClaims(Map.of("cognito:groups", "[" + rol + "]", "username", "1000000001"));
        return event;
    }

    @Test void docenteConsultaSuPropiaCarga() throws Exception {
        var res = handler(true, new String[]{"C101"}, new long[]{501}, new Gc4Client()).handleRequest(propia("Docente"), null);
        respuesta(res, 200, null);
        assertEquals(7L, MAPPER.readTree(res.getBody()).get("idDocente").asLong());
    }

    @Test void docenteSinVinculoDevuelve404() throws Exception {
        respuesta(handler(false, new String[0], new long[0], new Gc4Client()).handleRequest(propia("Docente"), null), 404, "DOCENTE_NO_VINCULADO");
    }

    @Test void alumnoNoPuedePedirCargaPropia() throws Exception {
        respuesta(handler(true, new String[0], new long[0], new Gc4Client()).handleRequest(propia("Alumno"), null), 403, "SIN_PERMISO");
    }

    /** Arma el handler con una conexión simulada: existeDocente y la lista de asignaciones (materia, grupo). */
    private static ConsultarCargaAcademicaHandler handler(boolean existeDocente, String[] materias, long[] grupos, Gc4Client gc4) throws Exception {
        Connection conn = mock(Connection.class);
        PreparedStatement psDocente = mock(PreparedStatement.class);
        ResultSet rsDocente = mock(ResultSet.class);
        when(conn.prepareStatement(startsWith("SELECT id FROM docente"))).thenReturn(psDocente);
        when(psDocente.executeQuery()).thenReturn(rsDocente);
        when(rsDocente.next()).thenReturn(existeDocente);
        when(rsDocente.getLong("id")).thenReturn(7L);

        PreparedStatement psAsignaciones = mock(PreparedStatement.class);
        ResultSet rsAsignaciones = mock(ResultSet.class);
        when(conn.prepareStatement(startsWith("SELECT clave_materia"))).thenReturn(psAsignaciones);
        when(psAsignaciones.executeQuery()).thenReturn(rsAsignaciones);
        int[] fila = {-1};
        when(rsAsignaciones.next()).thenAnswer(inv -> ++fila[0] < grupos.length);
        when(rsAsignaciones.getString("clave_materia")).thenAnswer(inv -> materias[fila[0]]);
        when(rsAsignaciones.getLong("id_grupo")).thenAnswer(inv -> grupos[fila[0]]);
        return new ConsultarCargaAcademicaHandler(() -> conn, gc4);
    }
}

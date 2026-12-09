package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.MockedStatic;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;

import mx.ipn.saes.gc3.common.RoleValidator;

class ConsultarDocentesHandlerTest {

    @Test
    void devuelve403SinPermiso() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(false);

            var handler = new ConsultarDocentesHandler(
                    () -> {
                        throw new AssertionError(
                                "No debe consultar la base de datos");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(403, res.getStatusCode());
            assertTrue(res.getBody().contains("SIN_PERMISO"));
        }
    }

    @Test
    void devuelve400EstatusInvalido() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        event.setQueryStringParameters(
                Map.of("estatus", "DESCONOCIDO"));

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarDocentesHandler(
                    () -> {
                        throw new AssertionError(
                                "No debe consultar la base de datos");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(400, res.getStatusCode());
            assertTrue(res.getBody().contains("DATOS_INVALIDOS"));
            assertTrue(res.getBody().contains("estatus"));
        }
    }

    @Test
    void devuelve200ConsultaSinFiltros() throws Exception {

        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(true, false);

        when(rs.getLong("id")).thenReturn(10L);
        when(rs.getString("nombre")).thenReturn("Juan");
        when(rs.getString("apellidos")).thenReturn("Perez");
        when(rs.getString("correo")).thenReturn("juan@example.com");
        when(rs.getString("estatus")).thenReturn("ACTIVO");

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarDocentesHandler(() -> conn);

            var res = handler.handleRequest(event, null);

            assertEquals(200, res.getStatusCode());
            assertTrue(res.getBody().contains("idDocente"));
            assertTrue(res.getBody().contains("Juan"));
            assertTrue(res.getBody().contains("Perez"));
            assertTrue(res.getBody().contains("juan@example.com"));
            assertTrue(res.getBody().contains("ACTIVO"));

            verify(conn).prepareStatement(
                    "SELECT id, nombre, apellidos, correo, estatus "
                    + "FROM docente ORDER BY id");

            verify(ps, never()).setString(anyInt(), anyString());
        }
    }

    @Test
    void devuelve200EstatusActivo() throws Exception {
        verificarConsultaConEstatus("ACTIVO", "ACTIVO");
    }

    @Test
    void devuelve200EstatusInactivo() throws Exception {
        verificarConsultaConEstatus("INACTIVO", "INACTIVO");
    }

    @Test
    void devuelve200EstatusLicencia() throws Exception {
        verificarConsultaConEstatus("LICENCIA", "LICENCIA");
    }

    @Test
    void devuelve200EstatusNormalizado() throws Exception {
        verificarConsultaConEstatus("  activo  ", "ACTIVO");
    }

    private void verificarConsultaConEstatus(
            String estatusEntrada,
            String estatusEsperado) throws Exception {

        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(true, false);

        when(rs.getLong("id")).thenReturn(10L);
        when(rs.getString("nombre")).thenReturn("Juan");
        when(rs.getString("apellidos")).thenReturn("Perez");
        when(rs.getString("correo")).thenReturn("juan@example.com");
        when(rs.getString("estatus")).thenReturn(estatusEsperado);

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        event.setQueryStringParameters(
                Map.of("estatus", estatusEntrada));

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarDocentesHandler(() -> conn);

            var res = handler.handleRequest(event, null);

            assertEquals(200, res.getStatusCode());
            assertTrue(res.getBody().contains(estatusEsperado));

            verify(conn).prepareStatement(
                    "SELECT id, nombre, apellidos, correo, estatus "
                    + "FROM docente WHERE estatus = ? ORDER BY id");

            verify(ps).setString(1, estatusEsperado);
        }
    }

    @Test
    void devuelve200SinDocentes() throws Exception {

        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(false);

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarDocentesHandler(() -> conn);

            var res = handler.handleRequest(event, null);

            assertEquals(200, res.getStatusCode());
            assertTrue(res.getBody().contains("[]"));
        }
    }

    @Test
    void devuelve500SiFallaSql() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarDocentesHandler(
                    () -> {
                        throw new SQLException("Error de conexión");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(500, res.getStatusCode());
            assertTrue(res.getBody().contains("ERROR_INTERNO"));
        }
    }
}
package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.MockedStatic;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;

import mx.ipn.saes.gc3.common.RoleValidator;

class ConsultarAsignacionesHandlerTest {

    @Test
    void devuelve403SinPermiso() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(false);

            var handler = new ConsultarAsignacionesHandler(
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
    void devuelve400IdDocenteInvalido() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        event.setQueryStringParameters(
                Map.of("idDocente", "abc"));

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarAsignacionesHandler(
                    () -> {
                        throw new AssertionError(
                                "No debe consultar la base de datos");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(400, res.getStatusCode());
            assertTrue(res.getBody().contains("DATOS_INVALIDOS"));
        }
    }

    @Test
    void devuelve400IdGrupoInvalido() {

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        event.setQueryStringParameters(
                Map.of("idGrupo", "abc"));

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarAsignacionesHandler(
                    () -> {
                        throw new AssertionError(
                                "No debe consultar la base de datos");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(400, res.getStatusCode());
            assertTrue(res.getBody().contains("DATOS_INVALIDOS"));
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

        when(rs.getLong("id")).thenReturn(15L);
        when(rs.getLong("id_docente")).thenReturn(10L);
        when(rs.getString("clave_materia")).thenReturn("MAT01");
        when(rs.getLong("id_grupo")).thenReturn(5L);

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarAsignacionesHandler(() -> conn);

            var res = handler.handleRequest(event, null);

            assertEquals(200, res.getStatusCode());
            assertTrue(res.getBody().contains("MAT01"));
            assertTrue(res.getBody().contains("idAsignacion"));

            verify(conn).prepareStatement(
                    "SELECT id, id_docente, clave_materia, id_grupo "
                    + "FROM asignacion WHERE 1=1 ORDER BY id");
        }
    }

    @Test
    void devuelve200ConsultaConFiltros() throws Exception {

        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(true, false);

        when(rs.getLong("id")).thenReturn(15L);
        when(rs.getLong("id_docente")).thenReturn(10L);
        when(rs.getString("clave_materia")).thenReturn("MAT01");
        when(rs.getLong("id_grupo")).thenReturn(5L);

        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();

        event.setQueryStringParameters(Map.of(
                "idDocente", "10",
                "claveMateria", "MAT01",
                "idGrupo", "5"
        ));

        try (MockedStatic<RoleValidator> roles =
                     mockStatic(RoleValidator.class)) {

            roles.when(() -> RoleValidator.esAdministrador(event))
                 .thenReturn(true);

            var handler = new ConsultarAsignacionesHandler(() -> conn);

            var res = handler.handleRequest(event, null);

            assertEquals(200, res.getStatusCode());
            assertTrue(res.getBody().contains("MAT01"));

            verify(conn).prepareStatement(
                    "SELECT id, id_docente, clave_materia, id_grupo "
                    + "FROM asignacion WHERE 1=1"
                    + " AND id_docente = ?"
                    + " AND clave_materia = ?"
                    + " AND id_grupo = ?"
                    + " ORDER BY id");

            verify(ps).setObject(1, 10L);
            verify(ps).setObject(2, "MAT01");
            verify(ps).setObject(3, 5L);
        }
    }

    @Test
    void devuelve200SinAsignaciones() throws Exception {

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

            var handler = new ConsultarAsignacionesHandler(() -> conn);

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

            var handler = new ConsultarAsignacionesHandler(
                    () -> {
                        throw new SQLException("Error de conexión");
                    });

            var res = handler.handleRequest(event, null);

            assertEquals(500, res.getStatusCode());
            assertTrue(res.getBody().contains("ERROR_INTERNO"));
        }
    }
}
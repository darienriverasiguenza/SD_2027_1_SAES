package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;

import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.evento;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.respuesta;

class CosultarUnaAsignacionTest {

    @Test
    void rechazaCuandoNoEsAdministrador() throws Exception {
        var handler = new CosultarUnaAsignacion(() -> mock(Connection.class));
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setRequestContext(null);

        var res = handler.handleRequest(event, null);
        respuesta(res, 403, "SIN_PERMISO");
    }

    @Test
    void rechazaIdInvalidoCon400() throws Exception {
        var handler = new CosultarUnaAsignacion(() -> mock(Connection.class));
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setPathParameters(Map.of("id", "-5"));

        var res = handler.handleRequest(event, null);
        respuesta(res, 400, "DATOS_INVALIDOS");
    }

    @Test
    void devuelve404CuandoNoExisteAsignacion() throws Exception {
        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(false);

        var handler = new CosultarUnaAsignacion(() -> conn);
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setPathParameters(Map.of("id", "999"));

        var res = handler.handleRequest(event, null);
        respuesta(res, 404, "ASIGNACION_NO_ENCONTRADA");
    }

    @Test
    void devuelve200CuandoExisteAsignacion() throws Exception {
        Connection conn = mock(Connection.class);
        PreparedStatement ps = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);

        when(conn.prepareStatement(anyString())).thenReturn(ps);
        when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(true);
        when(rs.getLong("id")).thenReturn(15L);
        when(rs.getLong("id_docente")).thenReturn(1001L);
        when(rs.getString("clave_materia")).thenReturn("C101");
        when(rs.getLong("id_grupo")).thenReturn(501L);

        var handler = new CosultarUnaAsignacion(() -> conn);
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setPathParameters(Map.of("id", "15"));

        var res = handler.handleRequest(event, null);
        assertNotNull(res);
        assertEquals(200, res.getStatusCode());
        assertTrue(res.getBody().contains("15"));
        assertTrue(res.getBody().contains("C101"));
        verify(ps).setLong(1, 15L);
    }

    @Test
    void devuelve500SiFallaSql() throws Exception {
        var handler = new CosultarUnaAsignacion(() -> {
            throw new SQLException("Error de conexión");
        });
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setPathParameters(Map.of("id", "15"));

        var res = handler.handleRequest(event, null);
        respuesta(res, 500, "ERROR_INTERNO");
    }
}
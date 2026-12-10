package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import mx.ipn.saes.gc3.common.DbConnection;
import org.junit.jupiter.api.Test;
import java.nio.file.Path;
import java.sql.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ActualizarDocenteHandlerTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    static APIGatewayV2HTTPEvent evento(String nombre) throws Exception {
        var json = (com.fasterxml.jackson.databind.node.ObjectNode) MAPPER.readTree(Path.of("events", nombre + ".json").toFile());
        // El nombre JSON de API Gateway difiere de la propiedad JavaBeans de Lombok.
        var base64 = json.remove("isBase64Encoded");
        var event = MAPPER.treeToValue(json, APIGatewayV2HTTPEvent.class);
        event.setIsBase64Encoded(base64 != null && base64.asBoolean());
        return event;
    }
    static void respuesta(APIGatewayV2HTTPResponse res, int estado, String codigo) throws Exception {
        assertEquals(estado, res.getStatusCode());
        if (codigo != null) assertEquals(codigo, MAPPER.readTree(res.getBody()).get("codigo").asText());
    }
    @Test void permiso() throws Exception {
        respuesta(new ActualizarDocenteHandler().handleRequest(evento("actualizar_docente_sin_permiso"), null),403,"SIN_PERMISO");
    }
    @Test void correoInvalido() throws Exception {
        respuesta(new ActualizarDocenteHandler().handleRequest(evento("actualizar_docente_invalido"),null),400,"DATOS_INVALIDOS");
    }
    @Test void idInvalido() throws Exception {
        var event = evento("actualizar_docente_ok"); event.setPathParameters(java.util.Map.of("id","-1"));
        respuesta(new ActualizarDocenteHandler().handleRequest(event,null),400,"DATOS_INVALIDOS");
    }
    @Test void jsonInvalido() throws Exception {
        var event = evento("actualizar_docente_ok"); event.setBody("{");
        respuesta(new ActualizarDocenteHandler().handleRequest(event,null),400,"DATOS_INVALIDOS");
    }
    @Test void actualizacionCorrectaInclusoSinCambios() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            Connection conn = mock(Connection.class); db.when(DbConnection::getConnection).thenReturn(conn);
            PreparedStatement select = mock(PreparedStatement.class), update = mock(PreparedStatement.class);
            ResultSet rs = mock(ResultSet.class);
            when(conn.prepareStatement(startsWith("SELECT"))).thenReturn(select);
            when(conn.prepareStatement(startsWith("UPDATE"))).thenReturn(update);
            when(select.executeQuery()).thenReturn(rs); when(rs.next()).thenReturn(true);
            when(update.executeUpdate()).thenReturn(0);
            var res = new ActualizarDocenteHandler().handleRequest(evento("actualizar_docente_ok"),null);
            respuesta(res,200,null);
            assertEquals(1001L,MAPPER.readTree(res.getBody()).get("idDocente").asLong());
            verify(update).setString(1,"Carlos Alberto"); verify(update).setLong(5,1001L); verify(conn).commit();
        }
    }
    @Test void docenteInexistente() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            Connection conn = mock(Connection.class); db.when(DbConnection::getConnection).thenReturn(conn);
            PreparedStatement select = mock(PreparedStatement.class); ResultSet rs = mock(ResultSet.class);
            when(conn.prepareStatement(startsWith("SELECT"))).thenReturn(select); when(select.executeQuery()).thenReturn(rs);
            respuesta(new ActualizarDocenteHandler().handleRequest(evento("actualizar_docente_no_encontrado"),null),404,"DOCENTE_NO_ENCONTRADO");
            verify(conn).rollback(); verify(conn,never()).commit();
        }
    }
    @Test void correoDuplicado() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            Connection conn = mock(Connection.class); db.when(DbConnection::getConnection).thenReturn(conn);
            PreparedStatement select = mock(PreparedStatement.class), update = mock(PreparedStatement.class); ResultSet rs = mock(ResultSet.class);
            when(conn.prepareStatement(startsWith("SELECT"))).thenReturn(select); when(select.executeQuery()).thenReturn(rs); when(rs.next()).thenReturn(true);
            when(conn.prepareStatement(startsWith("UPDATE"))).thenReturn(update); when(update.executeUpdate()).thenThrow(new SQLException("duplicate","23000",1062));
            respuesta(new ActualizarDocenteHandler().handleRequest(evento("actualizar_docente_correo_duplicado"),null),400,"DATOS_INVALIDOS");
            verify(conn).rollback(); verify(conn,never()).commit();
        }
    }
}

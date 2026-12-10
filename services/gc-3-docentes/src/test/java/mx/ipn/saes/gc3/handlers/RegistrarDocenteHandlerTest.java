package mx.ipn.saes.gc3.handlers;

import com.fasterxml.jackson.databind.ObjectMapper;
import mx.ipn.saes.gc3.common.CuentasDocentes;
import mx.ipn.saes.gc3.common.DbConnection;
import org.junit.jupiter.api.Test;
import java.sql.*;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.evento;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.respuesta;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RegistrarDocenteHandlerTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test void soloAdministrador() throws Exception {
        CuentasDocentes cuentas = mock(CuentasDocentes.class);
        respuesta(new RegistrarDocenteHandler(cuentas).handleRequest(evento("registrar_docente_sin_permiso"), null), 403, "SIN_PERMISO");
        verifyNoInteractions(cuentas);
    }

    @Test void datosInvalidosListaTodosLosCampos() throws Exception {
        var res = new RegistrarDocenteHandler(mock(CuentasDocentes.class)).handleRequest(evento("registrar_docente_invalido"), null);
        respuesta(res, 400, "DATOS_INVALIDOS");
        var campos = new java.util.TreeSet<String>();
        MAPPER.readTree(res.getBody()).get("campos").forEach(c -> campos.add(c.get("campo").asText()));
        assertEquals(new java.util.TreeSet<>(java.util.List.of("nombre", "correo", "estatus")), campos);
    }

    /** Conexión simulada: el último número de empleado es ultimo (0 = ninguno) y el INSERT devuelve el id 7. */
    private static Connection conexion(long ultimo, PreparedStatement insert) throws SQLException {
        Connection conn = mock(Connection.class);
        PreparedStatement select = mock(PreparedStatement.class);
        ResultSet max = mock(ResultSet.class), llaves = mock(ResultSet.class);
        when(conn.prepareStatement(startsWith("SELECT"))).thenReturn(select);
        when(select.executeQuery()).thenReturn(max);
        when(max.next()).thenReturn(true); when(max.getLong(1)).thenReturn(ultimo);
        when(conn.prepareStatement(startsWith("INSERT"), eq(Statement.RETURN_GENERATED_KEYS))).thenReturn(insert);
        when(insert.getGeneratedKeys()).thenReturn(llaves);
        when(llaves.next()).thenReturn(true); when(llaves.getLong(1)).thenReturn(7L);
        return conn;
    }

    @Test void registraConSiguienteNumeroYCreaLaCuenta() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            PreparedStatement insert = mock(PreparedStatement.class);
            Connection conn = conexion(1000000001L, insert);
            db.when(DbConnection::getConnection).thenReturn(conn);
            CuentasDocentes cuentas = mock(CuentasDocentes.class);
            var res = new RegistrarDocenteHandler(cuentas).handleRequest(evento("registrar_docente_ok"), null);
            respuesta(res, 201, null);
            var cuerpo = MAPPER.readTree(res.getBody());
            assertEquals("1000000002", cuerpo.get("numeroEmpleado").asText());
            assertEquals(7L, cuerpo.get("idDocente").asLong());
            assertEquals("lgomez@ipn.mx", cuerpo.get("correo").asText());
            verify(insert).setString(4, "1000000002");
            verify(cuentas).crear("1000000002", "lgomez@ipn.mx", "Laura", "Gómez Ríos");
            verify(conn).commit();
        }
    }

    @Test void primerDocenteRecibeElPrimerNumero() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            PreparedStatement insert = mock(PreparedStatement.class);
            Connection conn = conexion(0L, insert);
            db.when(DbConnection::getConnection).thenReturn(conn);
            var res = new RegistrarDocenteHandler(mock(CuentasDocentes.class)).handleRequest(evento("registrar_docente_ok"), null);
            assertEquals("1000000001", MAPPER.readTree(res.getBody()).get("numeroEmpleado").asText());
        }
    }

    @Test void siCognitoFallaNoQuedaElDocente() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            PreparedStatement insert = mock(PreparedStatement.class);
            Connection conn = conexion(1000000001L, insert);
            db.when(DbConnection::getConnection).thenReturn(conn);
            CuentasDocentes cuentas = mock(CuentasDocentes.class);
            doThrow(new RuntimeException("Cognito caído")).when(cuentas).crear(any(), any(), any(), any());
            respuesta(new RegistrarDocenteHandler(cuentas).handleRequest(evento("registrar_docente_ok"), null), 500, "ERROR_INTERNO");
            verify(conn).rollback();
            verify(conn, never()).commit();
        }
    }

    @Test void correoDuplicado() throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            PreparedStatement insert = mock(PreparedStatement.class);
            Connection conn = conexion(1000000001L, insert);
            when(insert.executeUpdate()).thenThrow(new SQLException("dup", "23000", 1062));
            db.when(DbConnection::getConnection).thenReturn(conn);
            CuentasDocentes cuentas = mock(CuentasDocentes.class);
            respuesta(new RegistrarDocenteHandler(cuentas).handleRequest(evento("registrar_docente_ok"), null), 400, "DATOS_INVALIDOS");
            verifyNoInteractions(cuentas);
        }
    }
}

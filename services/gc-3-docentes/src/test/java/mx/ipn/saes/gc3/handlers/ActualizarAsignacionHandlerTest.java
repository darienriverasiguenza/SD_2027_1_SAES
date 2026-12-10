package mx.ipn.saes.gc3.handlers;

import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.Gc4Client;
import org.junit.jupiter.api.Test;
import java.sql.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.*;

class ActualizarAsignacionHandlerTest {
    @Test void traslapeDeGrupos() {
        var gc4 = new Gc4Client();
        assertTrue(ActualizarAsignacionHandler.hayTraslape(gc4.obtenerGrupo(501L).orElseThrow(),gc4.obtenerGrupo(503L).orElseThrow()));
        assertFalse(ActualizarAsignacionHandler.hayTraslape(gc4.obtenerGrupo(501L).orElseThrow(),gc4.obtenerGrupo(502L).orElseThrow()));
    }
    @Test void horarioContiguoNoEsTraslape() {
        var a = new Gc4Client.GrupoDto(1,"A","A","A","2027-1",java.util.List.of(new Gc4Client.HorarioDto("LUNES",java.time.LocalTime.of(7,0),java.time.LocalTime.of(8,30),"1")));
        var b = new Gc4Client.GrupoDto(2,"B","B","B","2027-1",java.util.List.of(new Gc4Client.HorarioDto("LUNES",java.time.LocalTime.of(8,30),java.time.LocalTime.of(10,0),"2")));
        assertFalse(ActualizarAsignacionHandler.hayTraslape(a,b));
    }
    @Test void datosInvalidos() throws Exception {
        var event = evento("actualizar_asignacion_ok"); event.setBody("{\"idDocente\":\"1004\",\"claveMateria\":\"C103\",\"idGrupo\":503}");
        respuesta(new ActualizarAsignacionHandler().handleRequest(event,null),400,"DATOS_INVALIDOS");
    }
    @Test void permiso() throws Exception {
        var event = evento("actualizar_asignacion_ok"); event.setRequestContext(null);
        respuesta(new ActualizarAsignacionHandler().handleRequest(event,null),403,"SIN_PERMISO");
    }
    @Test void actualiza() throws Exception { caso("ok",true,true,false,null,200,null); }
    @Test void sinCambios() throws Exception { caso("sin_cambios",true,true,false,501L,200,null); }
    @Test void duplicado() throws Exception { caso("duplicada",true,true,true,null,409,"ASIGNACION_DUPLICADA"); }
    @Test void traslape() throws Exception { caso("traslape",true,true,false,501L,409,"TRASLAPE_HORARIO"); }
    @Test void grupoInvalido() throws Exception { caso("grupo_invalido",true,true,false,null,400,"DATOS_INVALIDOS"); }
    @Test void materiaInvalida() throws Exception { caso("materia_invalida",true,true,false,null,400,"DATOS_INVALIDOS"); }
    @Test void noEncontrada() throws Exception { caso("no_encontrada",true,false,false,null,404,"ASIGNACION_NO_ENCONTRADA"); }
    @Test void docenteInvalido() throws Exception { caso("docente_invalido",false,true,false,null,400,"DATOS_INVALIDOS"); }

    private void caso(String nombre, boolean docente, boolean asignacion, boolean duplicado, Long otroGrupo, int estado, String codigo) throws Exception {
        try (var db = mockStatic(DbConnection.class)) {
            Connection conn = mock(Connection.class); db.when(DbConnection::getConnection).thenReturn(conn);
            consulta(conn,"SELECT id FROM docente",docente,null);
            consulta(conn,"SELECT id FROM asignacion WHERE id =",asignacion,null);
            consulta(conn,"SELECT id FROM asignacion WHERE id_grupo",duplicado,null);
            consulta(conn,"SELECT id_grupo FROM asignacion",otroGrupo != null,otroGrupo);
            PreparedStatement update = mock(PreparedStatement.class);
            when(conn.prepareStatement(startsWith("UPDATE asignacion"))).thenReturn(update);
            var res = new ActualizarAsignacionHandler().handleRequest(evento("actualizar_asignacion_"+nombre),null);
            respuesta(res,estado,codigo);
            if (estado==200) { verify(update).executeUpdate(); verify(conn).commit(); }
            else { verify(update,never()).executeUpdate(); verify(conn).rollback(); verify(conn,never()).commit(); }
        }
    }
    private void consulta(Connection conn,String prefijo,boolean existe,Long grupo) throws Exception {
        PreparedStatement ps = mock(PreparedStatement.class); ResultSet rs = mock(ResultSet.class);
        when(conn.prepareStatement(startsWith(prefijo))).thenReturn(ps); when(ps.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(existe,false);
        if (grupo!=null) when(rs.getLong("id_grupo")).thenReturn(grupo);
    }
}

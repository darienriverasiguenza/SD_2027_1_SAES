package mx.ipn.saes.gc3.handlers;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;

import mx.ipn.saes.gc3.common.DbConnection;
import mx.ipn.saes.gc3.common.Gc4Client;
import mx.ipn.saes.gc3.common.Gc4Client.GrupoDto;
import mx.ipn.saes.gc3.common.Gc4Client.HorarioDto;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.evento;
import static mx.ipn.saes.gc3.handlers.ActualizarDocenteHandlerTest.respuesta;

class AsignarDocenteHandlerTest {

    @Test
    void rechazaCuandoNoEsAdministrador() throws Exception {
        var handler = new AsignarDocenteHandler(new FakeGc4Client(Optional.empty()));
        var event = evento("actualizar_asignacion_ok");
        event.setRequestContext(null);

        var res = handler.handleRequest(event, null);
        respuesta(res, 403, "SIN_PERMISO");
    }

    @Test
    void rechazaCamposInvalidosCon400() throws Exception {
        var handler = new AsignarDocenteHandler(new FakeGc4Client(Optional.empty()));
        var event = evento("actualizar_asignacion_ok");
        event.setBody("{\"idDocente\":0,\"idGrupo\":-2,\"claveMateria\":\"\"}");

        var res = handler.handleRequest(event, null);
        respuesta(res, 400, "DATOS_INVALIDOS");
    }

    @Test
    void rechazaCuandoMateriaNoCorrespondeAlGrupo() throws Exception {
        GrupoDto grupo = new GrupoDto(
                501L,
                "3CM1",
                "C101",
                "Sistemas Distribuidos",
                "2027-1",
                List.of(new HorarioDto("LUNES", LocalTime.of(7, 0), LocalTime.of(8, 30), "2105"))
        );
        var handler = new AsignarDocenteHandler(new FakeGc4Client(Optional.of(grupo)));
        var event = evento("actualizar_asignacion_ok");
        event.setBody("{\"idDocente\":1001,\"idGrupo\":501,\"claveMateria\":\"C102\"}");

        var res = handler.handleRequest(event, null);
        respuesta(res, 400, "DATOS_INVALIDOS");
    }

    @Test
    void asignaDocenteCorrectamenteCon201() throws Exception {
        GrupoDto grupo = new GrupoDto(
                501L,
                "3CM1",
                "C101",
                "Sistemas Distribuidos",
                "2027-1",
                List.of(new HorarioDto("LUNES", LocalTime.of(7, 0), LocalTime.of(8, 30), "2105"))
        );
        var handler = new AsignarDocenteHandler(new FakeGc4Client(Optional.of(grupo)));
        APIGatewayV2HTTPEvent event = evento("actualizar_asignacion_ok");
        event.setBody("{\"idDocente\":1001,\"idGrupo\":501,\"claveMateria\":\"C101\"}");

        try (var db = mockStatic(DbConnection.class)) {
            Connection conn = mock(Connection.class);
            db.when(DbConnection::getConnection).thenReturn(conn);

            PreparedStatement psDocente = mock(PreparedStatement.class);
            ResultSet rsDocente = mock(ResultSet.class);
            when(conn.prepareStatement("SELECT id FROM docente WHERE id = ? FOR UPDATE")).thenReturn(psDocente);
            when(psDocente.executeQuery()).thenReturn(rsDocente);
            when(rsDocente.next()).thenReturn(true);

            PreparedStatement psDuplicado = mock(PreparedStatement.class);
            ResultSet rsDuplicado = mock(ResultSet.class);
            when(conn.prepareStatement("SELECT id FROM asignacion WHERE id_grupo = ?")).thenReturn(psDuplicado);
            when(psDuplicado.executeQuery()).thenReturn(rsDuplicado);
            when(rsDuplicado.next()).thenReturn(false);

            PreparedStatement psHorarios = mock(PreparedStatement.class);
            ResultSet rsHorarios = mock(ResultSet.class);
            when(conn.prepareStatement("SELECT id_grupo FROM asignacion WHERE id_docente = ?")).thenReturn(psHorarios);
            when(psHorarios.executeQuery()).thenReturn(rsHorarios);
            when(rsHorarios.next()).thenReturn(false);

            PreparedStatement psInsert = mock(PreparedStatement.class);
            ResultSet rsKeys = mock(ResultSet.class);
            when(conn.prepareStatement(startsWith("INSERT INTO asignacion"), anyInt())).thenReturn(psInsert);
            when(psInsert.getGeneratedKeys()).thenReturn(rsKeys);
            when(rsKeys.next()).thenReturn(true);
            when(rsKeys.getLong(1)).thenReturn(99L);

            var res = handler.handleRequest(event, null);
            assertNotNull(res);
            assertEquals(201, res.getStatusCode());
            verify(psInsert).executeUpdate();
            verify(conn).commit();
            verify(conn, never()).rollback();
        }
    }

    private static final class FakeGc4Client extends Gc4Client {
        private final Optional<GrupoDto> grupo;

        FakeGc4Client(Optional<GrupoDto> grupo) {
            this.grupo = grupo;
        }

        @Override
        public Optional<GrupoDto> obtenerGrupo(long idGrupo) {
            return grupo;
        }
    }
}
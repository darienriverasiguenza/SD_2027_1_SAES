package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.events.SQSEvent;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.*;

/** Cola SQS de GC-3 con los eventos de GC-4: avisos para el docente del grupo. Sin BD ni AWS. */
class RecibirCambiosOfertaHandlerTest {

    private static SQSEvent cola(String... cuerpos) {
        SQSEvent evento = new SQSEvent();
        evento.setRecords(java.util.stream.IntStream.range(0, cuerpos.length).mapToObj(i -> {
            SQSEvent.SQSMessage m = new SQSEvent.SQSMessage();
            m.setMessageId("m" + i);
            m.setBody(cuerpos[i]);
            return m;
        }).toList());
        return evento;
    }

    @Test void horarioDeUnGrupoAsignadoAvisaAlDocente() throws Exception {
        Connection conn = mock(Connection.class);
        PreparedStatement leer = mock(PreparedStatement.class), guardar = mock(PreparedStatement.class);
        ResultSet rs = mock(ResultSet.class);
        when(conn.prepareStatement(startsWith("SELECT"))).thenReturn(leer);
        when(conn.prepareStatement(startsWith("INSERT"))).thenReturn(guardar);
        when(leer.executeQuery()).thenReturn(rs);
        when(rs.next()).thenReturn(true, false);
        when(rs.getLong("id_docente")).thenReturn(1L);
        when(rs.getString("clave_materia")).thenReturn("C101");

        var r = new RecibirCambiosOfertaHandler(() -> conn).handleRequest(cola(
                "{\"idEvento\":\"e1\",\"origen\":\"GC-4\",\"tipo\":\"HORARIO_ASIGNADO\",\"clave\":\"1\"}"), null);

        assertTrue(r.getBatchItemFailures().isEmpty());
        verify(leer).setLong(1, 1L);
        verify(guardar).setString(1, "e1");
        verify(guardar).setString(5, "Se actualizó el horario de tu grupo de C101.");
        verify(guardar).executeUpdate();
    }

    @Test void materiaNuevaNoTocaLaBd() {
        var r = new RecibirCambiosOfertaHandler(() -> { throw new AssertionError("no debía conectar"); })
                .handleRequest(cola("{\"idEvento\":\"e2\",\"tipo\":\"MATERIA_REGISTRADA\",\"clave\":\"C101\"}"), null);
        assertTrue(r.getBatchItemFailures().isEmpty());
    }

    @Test void mensajesQueFallanSeReintentan() {
        var r = new RecibirCambiosOfertaHandler(() -> { throw new java.sql.SQLException("BD apagada"); })
                .handleRequest(cola("{\"idEvento\":\"e3\",\"tipo\":\"CUPO_DESCONTAR\",\"clave\":\"2\"}", "no es json"), null);
        assertEquals(List.of("m0", "m1"), r.getBatchItemFailures().stream().map(f -> f.getItemIdentifier()).toList());
    }

    @Test void textos() {
        assertEquals("Se inscribió un alumno en tu grupo de C102.", RecibirCambiosOfertaHandler.texto("CUPO_DESCONTAR", "C102"));
        assertNull(RecibirCambiosOfertaHandler.texto("GRUPO_REGISTRADO", "C102"));
    }
}

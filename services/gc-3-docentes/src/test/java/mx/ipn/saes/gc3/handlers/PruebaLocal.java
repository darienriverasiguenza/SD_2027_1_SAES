package mx.ipn.saes.gc3.handlers;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;

/** Ejecutar como Java Application desde Eclipse. Usa exclusivamente MariaDB local. */
public class PruebaLocal {
    public static void main(String[] args) throws Exception {
        String host = System.getenv("DB_HOST");
        if (!("localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host))) {
            System.err.println("Configura DB_HOST=localhost o 127.0.0.1 para evitar conexiones a AWS o a una BD remota."); return;
        }
        String nombre = args.length > 0 ? args[0] : "actualizar_docente_ok";
        if (!nombre.matches("actualizar_(docente|asignacion)_[a-z_]+")) throw new IllegalArgumentException("Nombre de evento inválido");
        var event = ActualizarDocenteHandlerTest.evento(nombre);
        var res = nombre.startsWith("actualizar_docente_") ? new ActualizarDocenteHandler().handleRequest(event,null) : new ActualizarAsignacionHandler().handleRequest(event,null);
        System.out.println("HTTP " + res.getStatusCode());
        System.out.println(new ObjectMapper().readTree(res.getBody()).toPrettyString());
    }
}

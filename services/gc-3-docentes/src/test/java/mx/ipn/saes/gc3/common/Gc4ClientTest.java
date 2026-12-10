package mx.ipn.saes.gc3.common;

import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertSame;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import java.util.Map;
import org.junit.jupiter.api.Test;

class Gc4ClientTest {
    @Test
    void sinTokenUsaLosDatosSimulados() {
        var cliente = new Gc4Client();
        assertSame(cliente, cliente.para(null));
        assertSame(cliente, cliente.para(APIGatewayV2HTTPEvent.builder().withHeaders(Map.of()).build()));
    }

    @Test
    void conTokenYDominioConsultaGc4PorLaApi() {
        var evento = APIGatewayV2HTTPEvent.builder()
                .withHeaders(Map.of("authorization", "Bearer x"))
                .withRequestContext(APIGatewayV2HTTPEvent.RequestContext.builder().withDomainName("api.ejemplo").build())
                .build();
        assertInstanceOf(Gc4Client.Http.class, new Gc4Client().para(evento));
    }
}

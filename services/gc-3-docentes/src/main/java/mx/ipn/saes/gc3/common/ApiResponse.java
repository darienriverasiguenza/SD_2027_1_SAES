package mx.ipn.saes.gc3.common;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.util.Collections;
import java.util.List;
import java.util.Map;

public class ApiResponse {
    private static final ObjectMapper MAPPER = new ObjectMapper().registerModule(new JavaTimeModule());
    public record CampoError(String campo, String mensaje) {}
    public record ErrorBody(String codigo, String mensaje, List<CampoError> campos) {}

    public static APIGatewayV2HTTPResponse ok(int statusCode, Object body) {
        try {
            return APIGatewayV2HTTPResponse.builder().withStatusCode(statusCode)
                    .withHeaders(Map.of("Content-Type", "application/json"))
                    .withBody(MAPPER.writeValueAsString(body)).build();
        } catch (Exception e) {
            return error(500, "ERROR_INTERNO", "Error al serializar la respuesta", Collections.emptyList());
        }
    }
    public static APIGatewayV2HTTPResponse error(int statusCode, String codigo, String mensaje) {
        return error(statusCode, codigo, mensaje, Collections.emptyList());
    }
    public static APIGatewayV2HTTPResponse error(int statusCode, String codigo, String mensaje, List<CampoError> campos) {
        try {
            ErrorBody errorBody = new ErrorBody(codigo, mensaje, campos == null ? Collections.emptyList() : campos);
            return APIGatewayV2HTTPResponse.builder().withStatusCode(statusCode)
                    .withHeaders(Map.of("Content-Type", "application/json"))
                    .withBody(MAPPER.writeValueAsString(errorBody)).build();
        } catch (Exception e) {
            return APIGatewayV2HTTPResponse.builder().withStatusCode(500)
                    .withHeaders(Map.of("Content-Type", "application/json"))
                    .withBody("{\"codigo\":\"ERROR_INTERNO\",\"mensaje\":\"Error interno del servidor\",\"campos\":[]}").build();
        }
    }
}

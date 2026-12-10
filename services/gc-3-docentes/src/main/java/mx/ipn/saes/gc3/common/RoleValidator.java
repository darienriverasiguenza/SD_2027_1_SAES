package mx.ipn.saes.gc3.common;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import java.util.Map;

public class RoleValidator {
    public static boolean esAdministrador(APIGatewayV2HTTPEvent event) {
        return tieneRol(event, "Administrador");
    }

    public static boolean tieneRol(APIGatewayV2HTTPEvent event, String rolBuscado) {
        Map<String, String> claims = claims(event);
        String groups = claims == null ? null : claims.get("cognito:groups");
        if (groups == null || groups.isBlank()) return false;
        String limpio = groups.replace("[", "").replace("]", "").replace("\"", "");
        for (String rol : limpio.split("[,\\s]+")) {
            if (rolBuscado.equals(rol.trim())) return true;
        }
        return false;
    }

    /** Usuario de Cognito que hizo la petición (para un docente, su número de empleado). */
    public static String usuario(APIGatewayV2HTTPEvent event) {
        Map<String, String> claims = claims(event);
        if (claims == null) return null;
        String u = claims.get("username");
        return u != null ? u : claims.get("cognito:username");
    }

    private static Map<String, String> claims(APIGatewayV2HTTPEvent event) {
        if (event == null || event.getRequestContext() == null
                || event.getRequestContext().getAuthorizer() == null
                || event.getRequestContext().getAuthorizer().getJwt() == null) return null;
        return event.getRequestContext().getAuthorizer().getJwt().getClaims();
    }
}

package mx.ipn.saes.gc3.common;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import java.util.Map;

public class RoleValidator {
    public static boolean esAdministrador(APIGatewayV2HTTPEvent event) {
        if (event == null || event.getRequestContext() == null
                || event.getRequestContext().getAuthorizer() == null
                || event.getRequestContext().getAuthorizer().getJwt() == null) return false;
        Map<String, String> claims = event.getRequestContext().getAuthorizer().getJwt().getClaims();
        if (claims == null || !claims.containsKey("cognito:groups")) return false;
        String groups = claims.get("cognito:groups");
        if (groups == null || groups.isBlank()) return false;
        String limpio = groups.replace("[", "").replace("]", "").replace("\"", "");
        for (String rol : limpio.split("[,\\s]+")) {
            if ("Administrador".equals(rol.trim())) return true;
        }
        return false;
    }
}

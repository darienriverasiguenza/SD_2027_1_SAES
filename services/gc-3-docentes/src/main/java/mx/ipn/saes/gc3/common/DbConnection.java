package mx.ipn.saes.gc3.common;
import software.amazon.awssdk.services.ssm.SsmClient;
import software.amazon.awssdk.services.ssm.model.GetParameterRequest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

public class DbConnection {
    private static String cachedHost;
    private static String cachedUser;
    private static String cachedPass;

    public static Connection getConnection() throws SQLException {
        String dbName = System.getenv().getOrDefault("DB_NAME", "gc3");
        String port = System.getenv().getOrDefault("DB_PORT", "3306");
        boolean useSsl = Boolean.parseBoolean(System.getenv().getOrDefault("DB_SSL", "true"));
        if (cachedHost == null) {
            String localHost = System.getenv("DB_HOST");
            if (localHost != null && !localHost.isBlank()) {
                cachedHost = localHost;
                cachedUser = System.getenv().getOrDefault("DB_USER", "root");
                cachedPass = System.getenv().getOrDefault("DB_PASS", "");
            } else {
                String prefix = System.getenv().getOrDefault("DB_PARAM_PREFIX", "/saes/db");
                try (SsmClient ssm = SsmClient.create()) {
                    cachedHost = getParam(ssm, prefix + "/host", false);
                    cachedUser = getParam(ssm, prefix + "/user", false);
                    cachedPass = getParam(ssm, prefix + "/password", true);
                }
            }
        }
        String url = String.format("jdbc:mariadb://%s:%s/%s?useSsl=%b", cachedHost, port, dbName, useSsl);
        return DriverManager.getConnection(url, cachedUser, cachedPass);
    }
    private static String getParam(SsmClient ssm, String name, boolean decrypt) {
        return ssm.getParameter(GetParameterRequest.builder().name(name).withDecryption(decrypt).build()).parameter().value();
    }
}

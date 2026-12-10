package mx.ipn.saes.gc4;

import java.sql.Connection;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.SQLException;
import software.amazon.awssdk.services.ssm.SsmClient;

final class BaseDatos {
    private record Config(String url, String usuario, String password) {}
    private static HikariDataSource pool;

    private BaseDatos() {}

    static Connection abrir() throws SQLException {
        return pool().getConnection();
    }

    private static synchronized HikariDataSource pool() {
        if (pool == null) {
            Config actual = configuracion();
            HikariConfig opciones = new HikariConfig();
            opciones.setJdbcUrl(actual.url());
            opciones.setUsername(actual.usuario());
            opciones.setPassword(actual.password());
            opciones.setMaximumPoolSize(1);
            opciones.setMinimumIdle(0);
            opciones.setConnectionTimeout(650);
            opciones.setValidationTimeout(500);
            opciones.setInitializationFailTimeout(-1);
            pool = new HikariDataSource(opciones);
        }
        return pool;
    }

    private static Config configuracion() {
        String urlLocal = System.getenv("GC4_LOCAL_JDBC_URL");
        if (urlLocal != null && !urlLocal.isBlank() && "true".equals(System.getenv("AWS_SAM_LOCAL"))) {
            return new Config(urlLocal, requerido("GC4_LOCAL_DB_USER"), requerido("GC4_LOCAL_DB_PASSWORD"));
        }
        try (var ssm = SsmClient.create()) {
            String host = leer(ssm, "DB_HOST_PARAMETER");
            if (host.endsWith("/gc4")) host = host.substring(0, host.length() - 4);
            if (host.contains("/") || host.contains("?")) {
                throw new IllegalStateException("DB_HOST_PARAMETER debe indicar host[:puerto] o host[:puerto]/gc4");
            }
            String usuario = leer(ssm, "DB_USER_PARAMETER");
            String password = leer(ssm, "DB_PASSWORD_PARAMETER");
            return new Config("jdbc:mariadb://" + host + "/gc4?sslMode=verify-full&connectTimeout=550",
                    usuario, password);
        }
    }

    private static String leer(SsmClient ssm, String variable) {
        return ssm.getParameter(p -> p.name(requerido(variable)).withDecryption(true)).parameter().value();
    }

    private static String requerido(String variable) {
        String valor = System.getenv(variable);
        if (valor == null || valor.isBlank()) throw new IllegalStateException("Falta " + variable);
        return valor;
    }
}

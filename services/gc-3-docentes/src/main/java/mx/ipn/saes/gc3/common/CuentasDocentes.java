package mx.ipn.saes.gc3.common;

import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminAddUserToGroupRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminCreateUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminDeleteUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.DeliveryMediumType;

/**
 * Usuarios de docentes en Cognito (pool saes-usuarios), igual que GC-2 con los alumnos:
 * username = número de empleado, grupo Docente, contraseña temporal enviada por correo.
 */
public interface CuentasDocentes {
    void crear(String numeroEmpleado, String correo, String nombre, String apellidos);
    void eliminar(String numeroEmpleado);

    static CuentasDocentes cognito() {
        return new CuentasDocentes() {
            private CognitoIdentityProviderClient cliente;
            private final String pool = System.getenv("USER_POOL_ID");

            private CognitoIdentityProviderClient cliente() {
                if (cliente == null) cliente = CognitoIdentityProviderClient.create();
                return cliente;
            }

            @Override public void crear(String numeroEmpleado, String correo, String nombre, String apellidos) {
                cliente().adminCreateUser(AdminCreateUserRequest.builder()
                        .userPoolId(pool).username(numeroEmpleado)
                        .userAttributes(
                                AttributeType.builder().name("email").value(correo).build(),
                                AttributeType.builder().name("email_verified").value("true").build(),
                                AttributeType.builder().name("given_name").value(nombre).build(),
                                AttributeType.builder().name("family_name").value(apellidos).build())
                        .desiredDeliveryMediums(DeliveryMediumType.EMAIL)
                        .build());
                try {
                    cliente().adminAddUserToGroup(AdminAddUserToGroupRequest.builder()
                            .userPoolId(pool).username(numeroEmpleado).groupName("Docente").build());
                } catch (RuntimeException e) {
                    eliminar(numeroEmpleado); // sin grupo no sirve: no dejar un usuario a medias
                    throw e;
                }
            }

            @Override public void eliminar(String numeroEmpleado) {
                cliente().adminDeleteUser(AdminDeleteUserRequest.builder().userPoolId(pool).username(numeroEmpleado).build());
            }
        };
    }
}

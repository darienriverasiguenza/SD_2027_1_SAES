package mx.ipn.saes.gc4;

final class ApiError extends RuntimeException {
    final int status;
    final String codigo;
    final String campo;

    ApiError(int status, String codigo, String mensaje) {
        this(status, codigo, mensaje, null);
    }

    ApiError(int status, String codigo, String mensaje, String campo) {
        super(mensaje);
        this.status = status;
        this.codigo = codigo;
        this.campo = campo;
    }

    static ApiError invalido(String campo, String mensaje) {
        return new ApiError(400, "DATOS_INVALIDOS", mensaje, campo);
    }
}

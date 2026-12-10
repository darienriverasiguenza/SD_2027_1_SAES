package mx.ipn.saes.gc4;

public final class MateriasOfertaHandler extends Gc4Handler {
    public MateriasOfertaHandler() {
        super(false, "POST /api/v1/materias",
              "GET /api/v1/materias",
              "GET /api/v1/materias/{clave}",
              "GET /api/v1/oferta-academica");
    }
}

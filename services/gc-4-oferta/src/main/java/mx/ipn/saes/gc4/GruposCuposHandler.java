package mx.ipn.saes.gc4;

public final class GruposCuposHandler extends Gc4Handler {
    public GruposCuposHandler() {
        super(false, "POST /api/v1/grupos",
              "GET /api/v1/grupos",
              "GET /api/v1/grupos/{id}/cupo",
              "PUT /api/v1/grupos/{id}/cupo",
              "PATCH /api/v1/grupos/{id}/cupo");
    }
}

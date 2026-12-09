package mx.ipn.saes.gc4;

public final class HorariosHandler extends Gc4Handler {
    public HorariosHandler() {
        super(true, "GET /api/v1/horarios",
              "PUT /api/v1/grupos/{id}/horario");
    }
}

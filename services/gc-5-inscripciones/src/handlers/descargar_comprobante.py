"""GET /api/v1/reinscripciones/{id}/comprobante?boleta=   (Alumno, Administrador)
{id} es el folio (ej. R-2027-1-000123). Responde application/pdf.
"""
from gc5 import contexto, pdf, seguridad
from gc5.entrada import Campos
from gc5.http import ErrorApi, manejador, query, respuesta_pdf, ruta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    c = Campos()
    boleta = c.boleta(query(event, "boleta"))
    folio = c.texto(ruta(event, "id"), "id", 30)
    c.lanzar_si_hay()
    seguridad.exigir_dueno(usuario, boleta)

    carga = contexto.repo().obtener_carga(folio)
    if not carga or carga["tipo"] != "REINSCRIPCION":
        raise ErrorApi(404, "REINSCRIPCION_NO_ENCONTRADA", f"No existe la reinscripción {folio}.")
    if carga["boleta"] != boleta:
        raise ErrorApi(403, "SIN_PERMISO", "La reinscripción no pertenece al alumno.")
    return respuesta_pdf(pdf.comprobante(carga), f"comprobante-{folio}.pdf")

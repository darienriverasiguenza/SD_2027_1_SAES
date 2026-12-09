"""GET /api/v1/alumnos/{boleta} · consultarAlumno · Lambda Gc2ConsultarAlumnoFunction.

Responsable: Paola Becerra. Roles: Administrador, Alumno (solo su boleta).
"""
from errores import alumno_no_encontrado
from formato import ficha
from seguridad import ADMINISTRADOR
from validaciones import boleta_valida


def consultar_alumno(boleta, usuario, repo):
    """Ficha completa. Un Alumno solo puede ver su propia boleta (si no, 404)."""
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()
    es_admin = usuario.tiene_alguno({ADMINISTRADOR})
    if not es_admin and usuario.username != boleta:
        raise alumno_no_encontrado()  # 404 y no 403: no revela si la boleta existe

    with repo.transaccion():
        fila = repo.obtener_alumno(boleta)
        if fila is None:
            raise alumno_no_encontrado()
        historial = repo.historial(fila["id"])
    return 200, ficha(fila, historial)

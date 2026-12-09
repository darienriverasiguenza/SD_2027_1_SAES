"""GET /api/v1/inscripciones/{id}   (Alumno, Administrador)
Si la inscripción no es del alumno se responde 404 (no se revela que existe).
"""
from gc5 import contexto
from gc5.entrada import Campos
from gc5.http import ErrorApi, manejador, respuesta, ruta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    c = Campos()
    id_inscripcion = c.entero(ruta(event, "id"), "id")
    c.lanzar_si_hay()

    inscripcion = contexto.repo().obtener_inscripcion(id_inscripcion)
    if not inscripcion or (usuario.solo_alumno and inscripcion["boleta"] != usuario.username):
        raise ErrorApi(404, "INSCRIPCION_NO_ENCONTRADA", f"No existe la inscripción {id_inscripcion}.")
    return respuesta(200, inscripcion)

"""POST /api/v1/reinscripciones   (Alumno, Administrador)
Igual que la inscripción, pero exige cita vigente y la marca como UTILIZADA.
"""
from gc5 import contexto, seguridad, servicios
from gc5.http import manejador, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO
from handlers.realizar_inscripcion import leer_solicitud

TIPO = "REINSCRIPCION"


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    boleta, periodo, grupos = leer_solicitud(event)
    seguridad.exigir_dueno(usuario, boleta)
    registro = servicios.realizar_carga(contexto.repo(), contexto.dependencias(event),
                                        boleta, periodo, grupos, TIPO)
    return respuesta(201, registro)

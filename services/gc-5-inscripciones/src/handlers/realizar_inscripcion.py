"""POST /api/v1/inscripciones   (Alumno, Administrador)
Cuerpo SolicitudCarga: {boleta, periodo, grupos[]}  ->  201 {folio, estado}
"""
from gc5 import contexto, seguridad, servicios
from gc5.entrada import Campos
from gc5.http import cuerpo_json, manejador, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO

TIPO = "INSCRIPCION"


def leer_solicitud(event):
    """Compartido con realizar_reinscripcion: valida el cuerpo SolicitudCarga."""
    cuerpo = cuerpo_json(event)
    c = Campos()
    boleta = c.boleta(cuerpo.get("boleta"))
    periodo = c.periodo(cuerpo.get("periodo"))
    grupos = c.lista_ids(cuerpo.get("grupos"), "grupos")
    c.lanzar_si_hay()
    return boleta, periodo, grupos


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    boleta, periodo, grupos = leer_solicitud(event)
    seguridad.exigir_dueno(usuario, boleta)
    registro = servicios.realizar_carga(contexto.repo(), contexto.dependencias(event),
                                        boleta, periodo, grupos, TIPO)
    return respuesta(201, registro)

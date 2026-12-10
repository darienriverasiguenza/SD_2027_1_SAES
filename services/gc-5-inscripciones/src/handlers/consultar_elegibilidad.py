"""GET /api/v1/inscripciones/elegibilidad?boleta=&tipoProceso=   (Alumno, Administrador)"""
from gc5 import contexto, seguridad, servicios
from gc5.entrada import Campos
from gc5.http import manejador, query, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    c = Campos()
    boleta = c.boleta(query(event, "boleta"))
    tipo = c.opcion(query(event, "tipoProceso"), servicios.TIPOS_PROCESO, "tipoProceso")
    c.lanzar_si_hay()
    seguridad.exigir_dueno(usuario, boleta)

    eleg = servicios.evaluar_elegibilidad(contexto.repo(), contexto.dependencias(event), boleta, tipo)
    return respuesta(200, eleg.contrato())

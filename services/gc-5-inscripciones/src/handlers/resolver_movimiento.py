"""PATCH /api/v1/movimientos-academicos/{id}/estado   (Administrador)
Cuerpo: {decision: AUTORIZADA|RECHAZADA, observaciones?}. Solo para bajas PENDIENTE.
"""
from gc5 import contexto, servicios
from gc5.entrada import Campos
from gc5.http import cuerpo_json, manejador, respuesta, ruta
from gc5.seguridad import ADMINISTRADOR


@manejador(ADMINISTRADOR)
def handler(event, usuario):
    cuerpo = cuerpo_json(event)
    c = Campos()
    folio = c.texto(ruta(event, "id"), "id", 30)
    decision = c.opcion(cuerpo.get("decision"), ("AUTORIZADA", "RECHAZADA"), "decision")
    observaciones = c.texto(cuerpo.get("observaciones"), "observaciones", 500, requerido=False)
    c.lanzar_si_hay()

    registro = servicios.resolver_movimiento(contexto.repo(), contexto.dependencias(event),
                                             usuario, folio, decision, observaciones)
    return respuesta(200, registro)

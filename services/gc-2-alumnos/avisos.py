"""Avisos del alumno que llegan por SQS · Lambdas Gc2RecibirAvisosFunction y Gc2ConsultarAvisosFunction.

GC-5 (inscripciones y movimientos) y GC-6 (calificaciones publicadas) publican eventos en SNS;
la cola Gc2AvisosQueue está suscrita a los dos temas. GC-2 los convierte en avisos para el alumno.
  - recibir:   evento SQS (lotes de hasta 10 mensajes). Un mensaje que falla se reintenta;
               tras 5 intentos pasa a la cola de errores Gc2AvisosDlq.
  - consultar: GET /api/v1/alumnos/{boleta}/avisos · Administrador, Alumno (solo los suyos).
"""
import json
import logging

from errores import alumno_no_encontrado
from seguridad import ADMINISTRADOR
from validaciones import boleta_valida

log = logging.getLogger()

_RESULTADO_MOVIMIENTO = {"APLICADA": "autorizada y aplicada", "RECHAZADA": "rechazada", "PENDIENTE": "pendiente de autorización"}


def mensajes(evento):
    """Evento de GC-5 o GC-6 -> [(boleta, texto)]. Un tipo desconocido no genera avisos."""
    tipo = evento.get("tipo")
    if tipo in ("INSCRIPCION_REALIZADA", "REINSCRIPCION_REALIZADA"):
        proceso = "inscripción" if tipo == "INSCRIPCION_REALIZADA" else "reinscripción"
        materias = ", ".join(f"{m['claveMateria']} ({m['claveGrupo']})" for m in evento.get("materias", []))
        return [(evento["boleta"], f"Tu {proceso} del periodo {evento['periodo']} quedó registrada con folio {evento['folio']}: {materias}.")]
    if tipo == "MOVIMIENTO_REGISTRADO":
        estado = _RESULTADO_MOVIMIENTO.get(evento["estado"], evento["estado"].lower())
        return [(evento["boleta"], f"Registramos tu solicitud de {evento['tipoMovimiento'].lower()} con folio {evento['folio']}: {estado}.")]
    if tipo == "MOVIMIENTO_RESUELTO":
        estado = _RESULTADO_MOVIMIENTO.get(evento["estado"], evento["estado"].lower())
        return [(evento["boleta"], f"Tu solicitud de {evento['tipoMovimiento'].lower()} {evento['folio']} fue {estado}.")]
    if tipo == "RESULTADOS_PUBLICADOS":
        materia = f" de {evento['claveMateria']}" if evento.get("claveMateria") else ""
        texto = f"Ya están publicadas tus calificaciones{materia} del periodo {evento['periodo']}."
        return [(b, texto) for b in evento.get("boletas", [])]
    return []


def procesar(registros, repo):
    """Guarda los avisos de cada mensaje; regresa los messageId que fallaron (se reintentan)."""
    fallidos = []
    for r in registros:
        try:
            evento = json.loads(r["body"])
            with repo.transaccion():
                for boleta, texto in mensajes(evento):
                    repo.guardar_aviso(evento["idEvento"], boleta, evento.get("origen", "?"), evento["tipo"], texto)
        except Exception:
            log.exception("No se pudo procesar el mensaje %s", r.get("messageId"))
            fallidos.append({"itemIdentifier": r["messageId"]})
    return fallidos


def consultar_avisos(boleta, usuario, repo):
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()
    if not usuario.tiene_alguno({ADMINISTRADOR}) and usuario.username != boleta:
        raise alumno_no_encontrado()  # 404 y no 403: no revela si la boleta existe
    with repo.transaccion():
        return 200, repo.avisos(boleta)

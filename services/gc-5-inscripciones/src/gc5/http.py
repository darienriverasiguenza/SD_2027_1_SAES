"""Utilidades HTTP: leer el evento de API Gateway y armar respuestas.

API Gateway (HTTP API, payload 2.0) entrega a la Lambda un `event` (dict) con:
  - queryStringParameters: {"boleta": "..."}       -> parámetros ?a=b
  - pathParameters:        {"id": "..."}           -> partes {id} de la ruta
  - body:                  '{"boleta": ...}'       -> texto JSON (o base64)
  - requestContext.authorizer.jwt.claims           -> datos del token de Cognito
y espera de vuelta {"statusCode", "headers", "body"}.
"""
import base64
import functools
import json
import logging
import traceback
from datetime import datetime
from decimal import Decimal

log = logging.getLogger()
log.setLevel(logging.INFO)


class ErrorApi(Exception):
    """Error que se convierte en una respuesta con el esquema `Error` del contrato."""

    def __init__(self, status, codigo, mensaje, campos=None):
        super().__init__(mensaje)
        self.status = status
        self.codigo = codigo
        self.mensaje = mensaje
        self.campos = campos or []


def _a_json(valor):
    if isinstance(valor, datetime):  # fechas UTC -> "2027-01-15T10:30:00Z" (date-time del contrato)
        return valor.replace(microsecond=0).isoformat() + "Z"
    if isinstance(valor, Decimal):
        return float(valor)
    return str(valor)


def respuesta(status, cuerpo):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(cuerpo, ensure_ascii=False, default=_a_json),
    }


def respuesta_error(status, codigo, mensaje, campos=None):
    return respuesta(status, {"codigo": codigo, "mensaje": mensaje, "campos": campos or []})


def respuesta_pdf(contenido: bytes, nombre_archivo):
    # Para devolver binarios por API Gateway se manda en base64 con isBase64Encoded.
    return {
        "statusCode": 200,
        "headers": {
            "Content-Type": "application/pdf",
            "Content-Disposition": f'attachment; filename="{nombre_archivo}"',
        },
        "body": base64.b64encode(contenido).decode("ascii"),
        "isBase64Encoded": True,
    }


def query(event, nombre):
    return (event.get("queryStringParameters") or {}).get(nombre)


def ruta(event, nombre):
    return (event.get("pathParameters") or {}).get(nombre)


def cuerpo_json(event):
    texto = event.get("body") or ""
    if event.get("isBase64Encoded"):
        texto = base64.b64decode(texto).decode("utf-8")
    try:
        datos = json.loads(texto) if texto else None
    except json.JSONDecodeError:
        raise ErrorApi(400, "DATOS_INVALIDOS", "El cuerpo no es JSON válido.")
    if not isinstance(datos, dict):
        raise ErrorApi(400, "DATOS_INVALIDOS", "Se esperaba un objeto JSON en el cuerpo.")
    return datos


def manejador(*roles_permitidos):
    """Decorador para cada Lambda: revisa el rol y convierte excepciones en respuestas.

    Uso:
        @manejador(ALUMNO, ADMINISTRADOR)
        def handler(event, usuario): ...
    El handler que ve AWS sigue siendo `handler(event, context)`.
    """
    from . import seguridad  # import local para evitar ciclos
    from .dependencias import DependenciaNoDisponible

    def decorar(funcion):
        @functools.wraps(funcion)
        def handler(event, context=None):
            try:
                usuario = seguridad.usuario_de(event)
                seguridad.exigir_rol(usuario, roles_permitidos)
                return funcion(event, usuario)
            except ErrorApi as e:
                log.info("Error %s %s: %s", e.status, e.codigo, e.mensaje)
                return respuesta_error(e.status, e.codigo, e.mensaje, e.campos)
            except DependenciaNoDisponible as e:  # otro GC caído, 5xx o 401/403 → 503 (igual que GC-6)
                log.error(json.dumps({"nivel": "error", "ruta": event.get("routeKey"), "dependencia": e.ruta,
                                      "status": e.status, "mensaje": str(e)}, ensure_ascii=False))
                return respuesta_error(503, "DEPENDENCIA_NO_DISPONIBLE",
                                       "Otro módulo del SAES no está disponible. Intenta más tarde.")
            except Exception:  # cualquier otro error: 500 sin filtrar detalles al cliente
                log.error("Error no controlado:\n%s", traceback.format_exc())
                return respuesta_error(500, "ERROR_INTERNO", "Ocurrió un error inesperado.")

        return handler

    return decorar

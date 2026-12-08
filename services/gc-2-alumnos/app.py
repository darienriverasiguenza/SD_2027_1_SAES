"""Lambda GC-2 · Gestión de alumnos (Gc2AlumnosFunction).

Una sola Lambda atiende las 6 rutas del contrato docs/contratos/GC-2_GestionAlumnos.json.
Para cada petición:
  1. Busca la operación por método + ruta (routeKey de API Gateway).
  2. Revisa que el grupo de Cognito del usuario esté en el x-roles de esa operación (si no, 403).
  3. Ejecuta la operación y regresa el JSON del contrato.
"""
import json
import logging
from datetime import date, datetime

import alumnos
import situacion
from errores import ErrorApi
from seguridad import ADMINISTRADOR, ALUMNO, exigir_rol, usuario_del_evento
from validaciones import leer_json

log = logging.getLogger()
log.setLevel(logging.INFO)

BASE = "/api/v1/alumnos"


def _no_implementado(**_):
    raise ErrorApi(501, "NO_IMPLEMENTADO", "Esta operación todavía no está disponible.")


def _registrar(evento, usuario, deps):
    return alumnos.registrar_alumno(leer_json(evento), usuario, deps["repo"], deps["cognito"])


def _consultar_alumnos(evento, usuario, deps):
    criterio = (evento.get("queryStringParameters") or {}).get("criterio")
    return alumnos.consultar_alumnos(criterio, deps["repo"])


def _consultar_alumno(evento, usuario, deps):
    boleta = (evento.get("pathParameters") or {}).get("boleta")
    return alumnos.consultar_alumno(boleta, usuario, deps["repo"])


def _actualizar_alumno(evento, usuario, deps):
    boleta = (evento.get("pathParameters") or {}).get("boleta")
    return alumnos.actualizar_alumno(boleta, leer_json(evento), usuario, deps["repo"], deps["cognito"])


def _actualizar_situacion(evento, usuario, deps):
    boleta = (evento.get("pathParameters") or {}).get("boleta")
    return situacion.actualizar_situacion(boleta, leer_json(evento), usuario, deps["repo"], deps["cognito"])


# routeKey -> (operationId del contrato, roles permitidos (x-roles), función)
OPERACIONES = {
    f"POST {BASE}": ("registrarAlumno", {ADMINISTRADOR}, _registrar),
    f"GET {BASE}": ("consultarAlumnos", {ADMINISTRADOR}, _consultar_alumnos),
    # "Servicio GC-5" (token M2M) se agrega cuando exista el App Client M2M en Cognito.
    f"GET {BASE}/{{boleta}}": ("consultarAlumno", {ADMINISTRADOR, ALUMNO}, _consultar_alumno),
    f"PUT {BASE}/{{boleta}}": ("actualizarAlumno", {ADMINISTRADOR, ALUMNO}, _actualizar_alumno),
    f"GET {BASE}/{{boleta}}/expediente": ("consultarExpediente", {ADMINISTRADOR}, _no_implementado),
    f"PATCH {BASE}/{{boleta}}/situacion": ("actualizarSituacion", {ADMINISTRADOR}, _actualizar_situacion),
}


class _Perezoso:
    """Crea el objeto real hasta que se usa: así un 400 o 403 no necesita BD ni Cognito."""

    def __init__(self, fabrica):
        self._fabrica = fabrica
        self._objeto = None

    def __getattr__(self, nombre):
        if self._objeto is None:
            self._objeto = self._fabrica()
        return getattr(self._objeto, nombre)


def _repo_real():
    from db import obtener_conexion
    from repositorio import RepositorioAlumnos

    return RepositorioAlumnos(obtener_conexion())


def _cognito_real():
    from cognito_usuarios import CognitoAlumnos

    return CognitoAlumnos()


def _dependencias():
    """BD y Cognito reales; se conectan solo cuando una operación los usa."""
    return {"repo": _Perezoso(_repo_real), "cognito": _Perezoso(_cognito_real)}


def _a_json(valor):
    if isinstance(valor, datetime):
        texto = valor.replace(microsecond=0).isoformat()
        return texto.replace("+00:00", "Z") if valor.tzinfo else texto + "Z"
    if isinstance(valor, date):
        return valor.isoformat()
    raise TypeError(f"No se puede convertir {type(valor).__name__} a JSON")


def _respuesta(estado, cuerpo):
    return {
        "statusCode": estado,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(cuerpo, default=_a_json, ensure_ascii=False),
    }


def handler(evento, contexto=None):
    ruta = evento.get("routeKey", "")
    operacion = OPERACIONES.get(ruta)
    if operacion is None:
        return _respuesta(404, {"codigo": "RUTA_NO_ENCONTRADA", "mensaje": f"No existe {ruta}.", "campos": []})

    nombre, roles, funcion = operacion
    usuario = usuario_del_evento(evento)
    try:
        exigir_rol(usuario, roles)
        if funcion is _no_implementado:
            _no_implementado()
        estado, cuerpo = funcion(evento, usuario, _dependencias())
        log.info("%s ok · usuario=%s · %s", nombre, usuario.username, estado)
        return _respuesta(estado, cuerpo)
    except ErrorApi as e:
        log.info("%s rechazado · usuario=%s · %s %s", nombre, usuario.username, e.estado, e.codigo)
        return _respuesta(e.estado, e.cuerpo())
    except Exception:
        log.exception("%s falló · usuario=%s", nombre, usuario.username)
        return _respuesta(500, {"codigo": "ERROR_INTERNO", "mensaje": "Ocurrió un error inesperado.", "campos": []})

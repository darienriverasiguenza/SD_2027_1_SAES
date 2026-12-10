"""Puntos de entrada de las Lambdas de GC-2 · Gestión de alumnos.

Hay UNA Lambda por endpoint del contrato docs/contratos/GC-2_GestionAlumnos.json; todas comparten
este código y cada una usa su propio handler (ver infrastructure/template.yaml, sección GC-2):

  Lambda                            Handler                      Endpoint
  Gc2RegistrarAlumnoFunction        app.registrar_alumno         POST  /api/v1/alumnos
  Gc2ConsultarAlumnosFunction       app.consultar_alumnos        GET   /api/v1/alumnos
  Gc2ConsultarAlumnoFunction        app.consultar_alumno         GET   /api/v1/alumnos/{boleta}
  Gc2ActualizarAlumnoFunction       app.actualizar_alumno        PUT   /api/v1/alumnos/{boleta}
  Gc2ConsultarExpedienteFunction    app.consultar_expediente     GET   /api/v1/alumnos/{boleta}/expediente
  Gc2ActualizarSituacionFunction    app.actualizar_situacion     PATCH /api/v1/alumnos/{boleta}/situacion
  Gc2ConsultarAvisosFunction        app.consultar_avisos         GET   /api/v1/alumnos/{boleta}/avisos
  Gc2RecibirAvisosFunction          app.recibir_avisos           (cola SQS Gc2AvisosQueue, ver avisos.py)

Cada handler:
  1. Revisa que el grupo de Cognito del usuario esté en el x-roles de su operación (si no, 403).
  2. Ejecuta la operación y regresa el JSON del contrato (errores: {codigo, mensaje, campos}).
"""
import json
import logging
from datetime import date, datetime

import actualizar
import avisos
import buscar
import consultar
import expediente
import registrar
import situacion
from errores import ErrorApi
from seguridad import ADMINISTRADOR, ALUMNO, exigir_rol, usuario_del_evento
from validaciones import leer_json

log = logging.getLogger()
log.setLevel(logging.INFO)

BASE = "/api/v1/alumnos"


def _boleta(evento):
    return (evento.get("pathParameters") or {}).get("boleta")


def _registrar(evento, usuario, deps):
    return registrar.registrar_alumno(leer_json(evento), usuario, deps["repo"], deps["cognito"])


def _consultar_alumnos(evento, usuario, deps):
    criterio = (evento.get("queryStringParameters") or {}).get("criterio")
    return buscar.consultar_alumnos(criterio, deps["repo"])


def _consultar_alumno(evento, usuario, deps):
    return consultar.consultar_alumno(_boleta(evento), usuario, deps["repo"])


def _actualizar_alumno(evento, usuario, deps):
    return actualizar.actualizar_alumno(_boleta(evento), leer_json(evento), usuario, deps["repo"], deps["cognito"])


def _consultar_expediente(evento, usuario, deps):
    return expediente.consultar_expediente(_boleta(evento), deps["repo"])


def _consultar_avisos(evento, usuario, deps):
    return avisos.consultar_avisos(_boleta(evento), usuario, deps["repo"])


def _actualizar_situacion(evento, usuario, deps):
    return situacion.actualizar_situacion(_boleta(evento), leer_json(evento), usuario, deps["repo"], deps["cognito"])


# routeKey -> (operationId del contrato, roles permitidos (x-roles), función)
OPERACIONES = {
    f"POST {BASE}": ("registrarAlumno", {ADMINISTRADOR}, _registrar),
    f"GET {BASE}": ("consultarAlumnos", {ADMINISTRADOR}, _consultar_alumnos),
    # "Servicio GC-5" (token M2M) no aplica: el equipo acordó que no hay comunicación entre GC.
    f"GET {BASE}/{{boleta}}": ("consultarAlumno", {ADMINISTRADOR, ALUMNO}, _consultar_alumno),
    f"PUT {BASE}/{{boleta}}": ("actualizarAlumno", {ADMINISTRADOR, ALUMNO}, _actualizar_alumno),
    f"GET {BASE}/{{boleta}}/expediente": ("consultarExpediente", {ADMINISTRADOR}, _consultar_expediente),
    f"PATCH {BASE}/{{boleta}}/situacion": ("actualizarSituacion", {ADMINISTRADOR}, _actualizar_situacion),
    f"GET {BASE}/{{boleta}}/avisos": ("consultarAvisos", {ADMINISTRADOR, ALUMNO}, _consultar_avisos),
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


def _atender(ruta, evento):
    nombre, roles, funcion = OPERACIONES[ruta]
    usuario = usuario_del_evento(evento)
    try:
        exigir_rol(usuario, roles)
        estado, cuerpo = funcion(evento, usuario, _dependencias())
        log.info("%s ok · usuario=%s · %s", nombre, usuario.username, estado)
        return _respuesta(estado, cuerpo)
    except ErrorApi as e:
        log.info("%s rechazado · usuario=%s · %s %s", nombre, usuario.username, e.estado, e.codigo)
        return _respuesta(e.estado, e.cuerpo())
    except Exception:
        log.exception("%s falló · usuario=%s", nombre, usuario.username)
        return _respuesta(500, {"codigo": "ERROR_INTERNO", "mensaje": "Ocurrió un error inesperado.", "campos": []})


# --- Un handler por Lambda (cada uno atiende SOLO su endpoint) ---

def registrar_alumno(evento, contexto=None):
    return _atender(f"POST {BASE}", evento)


def consultar_alumnos(evento, contexto=None):
    return _atender(f"GET {BASE}", evento)


def consultar_alumno(evento, contexto=None):
    return _atender(f"GET {BASE}/{{boleta}}", evento)


def actualizar_alumno(evento, contexto=None):
    return _atender(f"PUT {BASE}/{{boleta}}", evento)


def consultar_expediente(evento, contexto=None):
    return _atender(f"GET {BASE}/{{boleta}}/expediente", evento)


def actualizar_situacion(evento, contexto=None):
    return _atender(f"PATCH {BASE}/{{boleta}}/situacion", evento)


def consultar_avisos(evento, contexto=None):
    return _atender(f"GET {BASE}/{{boleta}}/avisos", evento)


def recibir_avisos(evento, contexto=None):
    """Lambda Gc2RecibirAvisosFunction: lee la cola SQS Gc2AvisosQueue (ver avisos.py)."""
    return {"batchItemFailures": avisos.procesar(evento.get("Records", []), _repo_real())}


def handler(evento, contexto=None):
    """Elige la operación por routeKey. Se usa en las pruebas y con `sam local invoke`."""
    ruta = evento.get("routeKey", "")
    if ruta not in OPERACIONES:
        return _respuesta(404, {"codigo": "RUTA_NO_ENCONTRADA", "mensaje": f"No existe {ruta}.", "campos": []})
    return _atender(ruta, evento)

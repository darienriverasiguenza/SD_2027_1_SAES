"""Llamadas a otros GC (GC-2 alumnos, GC-4 oferta, GC-7 trayectoria, GC-10 periodos).

Regla del proyecto: un GC NUNCA lee la base de datos de otro; le pregunta por HTTP según su contrato.

Hay dos implementaciones con los mismos métodos:
  - DependenciasHttp:      llama de verdad a https://<domainName del evento>/api/v1/...
  - DependenciasSimuladas: datos de prueba en memoria, para programar y probar sin que
                           los otros GC existan todavía (GC5_DEPENDENCIAS=simulado).

Supuestos (GC-7 y GC-10 aún no tienen contrato en docs/contratos):
  - periodo_vigente(): {"clave": "2027-1",
                        "inscripcion":   {"inicio": datetime, "fin": datetime},
                        "reinscripcion": {"inicio": datetime, "fin": datetime}}
  - situacion_academica(boleta): {"bloqueado": bool}
  - aprobadas(boleta): set de claves de materia aprobadas (de /historial)
  - limite_creditos(boleta): número máximo de créditos del periodo (de /avance)
  - materia(clave) puede traer "prerrequisitos": [claves]; si no, no se valida esa regla.
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

LIMITE_CREDITOS_DEFAULT = float(os.environ.get("LIMITE_CREDITOS", "40"))


class SinCupo(Exception):
    pass


class GrupoNoEncontrado(Exception):
    pass


class DependenciaNoDisponible(Exception):
    """Otro GC no respondió, respondió 5xx o rechazó la llamada (401/403). El handler responde 503.

    ruta y status quedan para el log (status None si no hubo respuesta)."""

    def __init__(self, mensaje, ruta=None, status=None):
        super().__init__(mensaje)
        self.ruta = ruta
        self.status = status


def ahora():
    return datetime.now(timezone.utc).replace(tzinfo=None)  # UTC sin zona, igual que en la BD


# ---------------------------------------------------------------- HTTP (producción)
class DependenciasHttp:
    def __init__(self, url_base, token):
        self.url = url_base.rstrip("/") + "/api/v1"
        # shortcut: se reenvía el token del usuario. Lo correcto es un token M2M
        # (client credentials) cuando GC-1 cree ese App Client en Cognito.
        self.token = token
        self._grupos = {}

    def _pedir(self, metodo, ruta, params=None, cuerpo=None):
        url = self.url + ruta
        if params:
            url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
        req = urllib.request.Request(url, data=datos, method=metodo)
        req.add_header("Content-Type", "application/json")
        if self.token:
            req.add_header("Authorization", self.token)
        try:
            with urllib.request.urlopen(req, timeout=4) as r:
                return r.status, json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            if e.code in (404, 409):
                return e.code, None
            # 401/403 (p. ej. GC-4 solo acepta "Servicio GC-5" en PATCH /grupos/{id}/cupo) y 5xx
            raise DependenciaNoDisponible(f"{metodo} {ruta} respondió {e.code}.", f"{metodo} {ruta}", e.code)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
            raise DependenciaNoDisponible(f"{metodo} {ruta} no respondió: {e}", f"{metodo} {ruta}")

    def alumno(self, boleta):
        status, datos = self._pedir("GET", f"/alumnos/{boleta}")
        return datos if status == 200 else None

    def periodo_vigente(self):
        _, periodos = self._pedir("GET", "/periodos", {"vigente": "true"})
        if not periodos:
            return None
        p = periodos[0]
        fecha = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc).replace(tzinfo=None)
        return {
            "clave": p["clave"],
            "inscripcion": {"inicio": fecha(p["inicioInscripciones"]), "fin": fecha(p["finInscripciones"])},
            "reinscripcion": {"inicio": fecha(p["inicioReinscripciones"]), "fin": fecha(p["finReinscripciones"])},
        }

    def situacion_academica(self, boleta):
        _, datos = self._pedir("GET", f"/alumnos/{boleta}/situacion-academica")
        return datos or {}

    def aprobadas(self, boleta):
        _, datos = self._pedir("GET", f"/alumnos/{boleta}/historial")
        return {m["claveMateria"] for m in (datos or []) if m.get("aprobada")}

    def limite_creditos(self, boleta):
        _, datos = self._pedir("GET", f"/alumnos/{boleta}/avance")
        return (datos or {}).get("creditosMaximos", LIMITE_CREDITOS_DEFAULT)

    def grupo(self, id_grupo, periodo):
        # GC-4 no tiene GET /grupos/{id}; se pide la lista del periodo una vez y se guarda.
        if periodo not in self._grupos:
            _, lista = self._pedir("GET", "/grupos", {"periodo": periodo})
            self._grupos[periodo] = {g["id"]: g for g in (lista or [])}
        return self._grupos[periodo].get(id_grupo)

    def materia(self, clave):
        status, datos = self._pedir("GET", f"/materias/{clave}")
        return datos if status == 200 else None

    def sesiones(self, id_grupo, periodo):
        _, datos = self._pedir("GET", "/horarios", {"grupoId": id_grupo, "periodo": periodo})
        return datos or []

    def grupos_docente(self, usuario=None):
        """Ids de los grupos asignados en GC-3 al docente del token (vacío si no está ligado a un docente)."""
        status, carga = self._pedir("GET", "/docentes/yo/carga-academica")
        if status != 200 or not carga:
            return set()
        return {g["idGrupo"] for m in carga.get("materias") or [] for g in m.get("grupos") or []}

    def ajustar_cupo(self, id_grupo, operacion):
        status, _ = self._pedir("PATCH", f"/grupos/{id_grupo}/cupo", cuerpo={"operacion": operacion, "cantidad": 1})
        if status == 404:
            raise GrupoNoEncontrado(id_grupo)
        if status == 409:
            raise SinCupo(id_grupo)


# ---------------------------------------------------------------- Simuladas (desarrollo/pruebas)
class DependenciasSimuladas:
    """Datos de prueba. Los cupos cambian en memoria mientras la Lambda/proceso siga vivo."""

    def __init__(self):
        self.alumnos = {
            "2027630001": {"boleta": "2027630001", "nombre": "Ana", "primerApellido": "López", "segundoApellido": "Díaz", "situacionActual": "REGULAR"},
            "2027630002": {"boleta": "2027630002", "nombre": "Luis", "primerApellido": "Pérez", "segundoApellido": None, "situacionActual": "IRREGULAR"},
            "2027630003": {"boleta": "2027630003", "nombre": "Marta", "primerApellido": "Ruiz", "segundoApellido": None, "situacionActual": "BAJA_TEMPORAL"},
        }
        self.materias = {
            "C101": {"clave": "C101", "nombre": "Cálculo", "creditos": 7.5},
            "C102": {"clave": "C102", "nombre": "Fundamentos de Programación", "creditos": 7.5},
            "C103": {"clave": "C103", "nombre": "Física", "creditos": 6},
            "C104": {"clave": "C104", "nombre": "Química", "creditos": 6},
            "C201": {"clave": "C201", "nombre": "Cálculo Avanzado", "creditos": 7.5, "prerrequisitos": ["C101"]},
        }
        g = lambda id_, materia, clave, disp: {"id": id_, "claveMateria": materia, "claveGrupo": clave, "periodo": "2027-1", "cupoTotal": 30, "disponibles": disp}
        self.grupos = {
            1: g(1, "C101", "1CM1", 30),
            2: g(2, "C102", "1CM5", 30),
            3: g(3, "C103", "1CM2", 30),   # traslapa con el grupo 1 (lunes 8:00)
            4: g(4, "C104", "1CM3", 0),    # sin cupo
            5: g(5, "C201", "2CM1", 30),   # requiere C101 aprobada
            6: g(6, "C102", "1CM4", 30),   # otra opción de C102 (para CAMBIO)
        }
        s = lambda dia, ini, fin: {"dia": dia, "horaInicio": ini, "horaFin": fin, "aula": "2105"}
        self.horarios = {
            1: [s("LUNES", "07:00", "08:30"), s("MIERCOLES", "07:00", "08:30")],
            2: [s("MARTES", "07:00", "08:30")],
            3: [s("LUNES", "08:00", "09:30")],
            4: [s("VIERNES", "10:00", "11:30")],
            5: [s("JUEVES", "07:00", "08:30")],
            6: [s("JUEVES", "10:00", "11:30")],
        }
        self.historial = {"2027630002": {"C101"}}
        self.asignaciones = {"D000123": {1, 2}}  # grupos de cada docente (GC-3)
        self.bloqueados = set()
        self.limite = LIMITE_CREDITOS_DEFAULT
        hoy = ahora()
        ventana = {"inicio": hoy - timedelta(days=30), "fin": hoy + timedelta(days=30)}
        self.periodo = {"clave": "2027-1", "inscripcion": dict(ventana), "reinscripcion": dict(ventana)}

    def alumno(self, boleta):
        return self.alumnos.get(boleta)

    def grupos_docente(self, usuario=None):
        return set(self.asignaciones.get(usuario, set()))

    def periodo_vigente(self):
        return self.periodo

    def situacion_academica(self, boleta):
        return {"bloqueado": boleta in self.bloqueados}

    def aprobadas(self, boleta):
        return set(self.historial.get(boleta, set()))

    def limite_creditos(self, boleta):
        return self.limite

    def grupo(self, id_grupo, periodo):
        grupo = self.grupos.get(id_grupo)
        return dict(grupo) if grupo and grupo["periodo"] == periodo else None

    def materia(self, clave):
        return self.materias.get(clave)

    def sesiones(self, id_grupo, periodo):
        return self.horarios.get(id_grupo, [])

    def ajustar_cupo(self, id_grupo, operacion):
        grupo = self.grupos.get(id_grupo)
        if not grupo:
            raise GrupoNoEncontrado(id_grupo)
        if operacion == "DESCONTAR":
            if grupo["disponibles"] < 1:
                raise SinCupo(id_grupo)
            grupo["disponibles"] -= 1
        else:
            grupo["disponibles"] = min(grupo["cupoTotal"], grupo["disponibles"] + 1)


# ---------------------------------------------------------------- Mixtas (GC-4 real, el resto simulado)
class DependenciasMixtas(DependenciasSimuladas):
    """Grupos, horarios y cupos reales de GC-4; alumno, periodo, historial y materias siguen simulados
    (GC-7 y GC-10 no existen y GC-4 no guarda prerrequisitos).

    Los grupos y horarios se leen por la API con el token del usuario (Alumno puede leer GC-4).
    El cupo se ajusta invocando directo la Lambda de GC-4 con la identidad de servicio de GC-5:
    solo quien tiene permiso IAM de invocarla puede usar ese client_id, por la API no se puede falsificar.
    """

    def __init__(self, url_base, token, funcion_cupo, client_id, scope, lambda_cliente=None):
        super().__init__()
        self.http = DependenciasHttp(url_base, token)
        self.funcion_cupo, self.client_id, self.scope = funcion_cupo, client_id, scope
        self._lambda = lambda_cliente

    def grupo(self, id_grupo, periodo):
        return self.http.grupo(id_grupo, periodo)

    def sesiones(self, id_grupo, periodo):
        return self.http.sesiones(id_grupo, periodo)

    def grupos_docente(self, usuario=None):
        return self.http.grupos_docente()  # siempre real: es una regla de seguridad

    def ajustar_cupo(self, id_grupo, operacion):
        if self._lambda is None:
            import boto3
            self._lambda = boto3.client("lambda")
        evento = {
            "version": "2.0", "routeKey": "PATCH /api/v1/grupos/{id}/cupo",
            "rawPath": f"/api/v1/grupos/{id_grupo}/cupo", "pathParameters": {"id": str(id_grupo)},
            "headers": {"content-type": "application/json"}, "isBase64Encoded": False,
            "body": json.dumps({"operacion": operacion, "cantidad": 1}),
            "requestContext": {"http": {"method": "PATCH"}, "authorizer": {"jwt": {"claims": {
                "token_use": "access", "client_id": self.client_id, "scope": self.scope}}}},
        }
        try:
            r = json.loads(self._lambda.invoke(FunctionName=self.funcion_cupo, Payload=json.dumps(evento))["Payload"].read())
        except Exception as e:
            raise DependenciaNoDisponible(f"Cupo de GC-4 no respondió: {e}", "PATCH /grupos/{id}/cupo")
        status = r.get("statusCode") if isinstance(r, dict) else None
        if status == 404:
            raise GrupoNoEncontrado(id_grupo)
        if status == 409:
            raise SinCupo(id_grupo)
        if status != 200:
            raise DependenciaNoDisponible(f"Cupo de GC-4 respondió {status}.", "PATCH /grupos/{id}/cupo", status)

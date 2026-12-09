"""Pruebas de los ajustes de la revisión: SSL, URL de la API, 503, bitácora, bajas duplicadas y eventos."""
import io
import json
import logging
import re
import ssl
import urllib.error
from pathlib import Path

import pymysql
import pytest

from conftest import ANA, LUIS, RAIZ, evento, evento_de_archivo, llamar
from gc5 import contexto, repositorio_mysql
from gc5.dependencias import DependenciaNoDisponible, DependenciasHttp, DependenciasSimuladas

ADMIN = {"usuario": "admin01", "grupos": "[Administrador]"}


# ------------------------------------------------------------------ SSL de la BD (punto 3)
def test_ssl_usa_el_certificado_empaquetado_y_verifica():
    ruta = Path(repositorio_mysql.CA_RDS).resolve()
    assert ruta == (RAIZ / "src" / "certs" / "rds-global-bundle.pem").resolve() and ruta.is_file()
    ctx = repositorio_mysql._contexto_ssl()
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname is True
    assert len(ctx.get_ca_certs()) > 50  # el bundle global de RDS trae más de 100 certificados


def test_ssl_db_ssl_ca_es_override(monkeypatch):
    usados = []
    real = ssl.create_default_context
    monkeypatch.setattr(ssl, "create_default_context", lambda cafile=None: usados.append(cafile) or real(cafile=cafile))
    monkeypatch.setenv("DB_SSL_CA", repositorio_mysql.CA_RDS)
    repositorio_mysql._contexto_ssl()
    monkeypatch.delenv("DB_SSL_CA")
    repositorio_mysql._contexto_ssl()
    assert usados == [repositorio_mysql.CA_RDS, repositorio_mysql.CA_RDS]


def test_conexion_caida_se_reabre_sin_reconnect(monkeypatch):
    class Caida:
        def ping(self, *args, **kwargs):
            assert not args and not kwargs  # sin reconnect=True
            raise pymysql.err.OperationalError(2006, "MySQL server has gone away")

    nueva = object()
    monkeypatch.setattr(repositorio_mysql, "_conexion", Caida())
    monkeypatch.setattr(repositorio_mysql, "_abrir", lambda: nueva)
    assert repositorio_mysql.conexion() is nueva


# ------------------------------------------------------------------ URL de la API (punto 4)
def test_url_desde_domain_name(monkeypatch):
    monkeypatch.delenv("SAES_API_URL", raising=False)
    ev = evento()
    ev["requestContext"]["domainName"] = "abc123.execute-api.us-east-2.amazonaws.com"
    assert contexto.url_api(ev) == "https://abc123.execute-api.us-east-2.amazonaws.com"
    monkeypatch.setenv("SAES_API_URL", "http://127.0.0.1:3000")
    assert contexto.url_api(ev) == "http://127.0.0.1:3000"


def test_modo_http_arma_el_cliente_con_domain_name(monkeypatch):
    contexto.configurar(None, None)
    monkeypatch.setenv("GC5_DEPENDENCIAS", "http")
    monkeypatch.delenv("SAES_API_URL", raising=False)
    ev = evento()
    ev["requestContext"]["domainName"] = "abc123.execute-api.us-east-2.amazonaws.com"
    deps = contexto.dependencias(ev)
    assert isinstance(deps, DependenciasHttp)
    assert deps.url == "https://abc123.execute-api.us-east-2.amazonaws.com/api/v1"
    assert deps.token == "Bearer prueba"


def test_template_no_usa_saes_api_url_en_gc5():
    template = (RAIZ.parents[1] / "infrastructure" / "template.yaml").read_text(encoding="utf-8")
    seccion = template.split("# --- GC-5 Inscripciones ---")[1].split("# --- GC-6")[0]
    variables = re.findall(r"Variables: \{([^}]*)\}", seccion)
    assert len(variables) == 11
    assert all("SAES_API_URL" not in v and "SaesApi" not in v and "!Sub" not in v for v in variables)


# ------------------------------------------------------------------ 503 por dependencias (puntos 5 y 8)
class DepsQueFallanAlApartar(DependenciasSimuladas):
    """GC-4 rechaza el PATCH de cupo del grupo 2 (como un 403 por rol, o un 5xx)."""

    def ajustar_cupo(self, id_grupo, operacion):
        if id_grupo == 2 and operacion == "DESCONTAR":
            raise DependenciaNoDisponible("PATCH /grupos/2/cupo respondió 403.", "PATCH /grupos/2/cupo", 403)
        super().ajustar_cupo(id_grupo, operacion)


def test_503_al_apartar_cupo_devuelve_los_ya_apartados(entorno, caplog):
    repo, _ = entorno
    deps = DepsQueFallanAlApartar()
    contexto.configurar(repo, deps)
    with caplog.at_level(logging.ERROR):
        s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1, 2]}))
    assert s == 503 and c == {"codigo": "DEPENDENCIA_NO_DISPONIBLE", "mensaje": c["mensaje"], "campos": []}
    assert deps.grupos[1]["disponibles"] == 30  # compensación: se devolvió el lugar del grupo 1
    assert repo.listar_inscripciones(boleta=ANA) == []
    assert "PATCH /grupos/2/cupo" in caplog.text and '"status": 403' in caplog.text


def _urlopen_que_responde(status):
    def urlopen(req, timeout=None):
        raise urllib.error.HTTPError(req.full_url, status, "error", {}, io.BytesIO(b""))
    return urlopen


@pytest.mark.parametrize("status", [401, 403, 500, 502])
def test_http_403_o_5xx_es_dependencia_no_disponible(monkeypatch, status):
    monkeypatch.setattr("urllib.request.urlopen", _urlopen_que_responde(status))
    deps = DependenciasHttp("https://x.execute-api.us-east-2.amazonaws.com", "Bearer t")
    with pytest.raises(DependenciaNoDisponible) as e:
        deps.ajustar_cupo(1, "DESCONTAR")
    assert e.value.status == status and e.value.ruta == "PATCH /grupos/1/cupo"


def test_http_404_y_409_siguen_siendo_errores_de_negocio(monkeypatch):
    from gc5.dependencias import GrupoNoEncontrado, SinCupo
    deps = DependenciasHttp("https://x", None)
    monkeypatch.setattr("urllib.request.urlopen", _urlopen_que_responde(409))
    with pytest.raises(SinCupo):
        deps.ajustar_cupo(1, "DESCONTAR")
    monkeypatch.setattr("urllib.request.urlopen", _urlopen_que_responde(404))
    with pytest.raises(GrupoNoEncontrado):
        deps.ajustar_cupo(1, "DESCONTAR")


def test_otro_gc_sin_respuesta_da_503_en_el_handler(monkeypatch):
    def sin_red(req, timeout=None):
        raise urllib.error.URLError("timed out")

    contexto.configurar(None, None)
    monkeypatch.setenv("GC5_DEPENDENCIAS", "http")
    monkeypatch.setattr("urllib.request.urlopen", sin_red)
    ev = evento(query={"boleta": ANA, "tipoProceso": "INSCRIPCION"})
    ev["requestContext"]["domainName"] = "abc123.execute-api.us-east-2.amazonaws.com"
    s, c = llamar("consultar_elegibilidad", ev)
    assert s == 503 and c["codigo"] == "DEPENDENCIA_NO_DISPONIBLE"
    contexto.configurar(None, None)


def test_sin_domain_name_en_modo_http_da_503(monkeypatch):
    contexto.configurar(None, None)
    monkeypatch.setenv("GC5_DEPENDENCIAS", "http")
    monkeypatch.delenv("SAES_API_URL", raising=False)
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": ANA, "tipoProceso": "INSCRIPCION"}))
    assert s == 503
    contexto.configurar(None, None)


# ------------------------------------------------------------------ bitácora (punto 6)
def _inscribir(grupos):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": grupos}))
    assert s == 201, c


def _baja(datos):
    return llamar("registrar_movimiento", evento("POST", cuerpo={"boleta": ANA, "tipo": "BAJA", "datos": datos}))


def test_bitacora_conserva_al_solicitante_despues_de_resolver(entorno):
    repo, _ = entorno
    _inscribir([1, 2])
    _, c = _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Horario"})
    folio = c["folio"]
    fecha_solicitud = repo.obtener_movimiento(folio)["fechaHora"]
    llamar("resolver_movimiento", evento("PATCH", path={"id": folio}, cuerpo={"decision": "AUTORIZADA"}, **ADMIN))

    # El movimiento guardado sigue siendo del solicitante y con su fecha
    guardado = repo.obtener_movimiento(folio)
    assert guardado["responsable"]["usuario"] == ANA and guardado["fechaHora"] == fecha_solicitud
    assert guardado["accion"] == "SOLICITUD"

    # La respuesta del contrato: responsable = última acción, detalle = historial completo
    s, mov = llamar("consultar_movimiento", evento(path={"id": folio}, **ADMIN))
    assert s == 200 and mov["estado"] == "APLICADA"
    assert mov["responsable"] == {"idResponsable": "admin01", "rol": "Administrador", "usuario": "admin01"}
    assert mov["accion"] == "AUTORIZADA"
    acciones = [(d["accion"], d["responsable"]["usuario"]) for d in mov["detalle"]]
    assert acciones[0] == ("SOLICITUD", ANA)
    assert set(acciones[1:]) == {("AUTORIZADA", "admin01")}

    s, lista = llamar("consultar_movimientos", evento(query={"boleta": ANA}, **ADMIN))
    assert lista[0]["detalle"][0]["responsable"]["rol"] == "Alumno"


# ------------------------------------------------------------------ bajas duplicadas (punto 7)
def test_baja_parcial_duplicada_es_409(entorno):
    _inscribir([1, 2])
    s, c = _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Horario"})
    assert s == 201
    s, c = _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Otra vez"})
    assert s == 409 and c["codigo"] == "VALIDACION_FALLIDA"
    assert c["campos"][0]["campo"] == "datos.idGrupo" and "pendiente" in c["campos"][0]["mensaje"]


def test_baja_parcial_de_otro_grupo_si_se_permite(entorno):
    _inscribir([1, 2])
    assert _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Horario"})[0] == 201
    assert _baja({"tipoBaja": "PARCIAL", "idGrupo": 1, "motivo": "Horario"})[0] == 201


def test_baja_total_con_otra_pendiente_es_409(entorno):
    _inscribir([1, 2])
    assert _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Horario"})[0] == 201
    s, c = _baja({"tipoBaja": "DEFINITIVA", "motivo": "Cambio de escuela"})
    assert s == 409 and c["campos"][0]["campo"] == "datos.tipoBaja"


def test_baja_parcial_con_una_total_pendiente_es_409(entorno):
    _inscribir([1, 2])
    assert _baja({"tipoBaja": "TEMPORAL", "motivo": "Salud"})[0] == 201
    s, c = _baja({"tipoBaja": "PARCIAL", "idGrupo": 1, "motivo": "Horario"})
    assert s == 409 and c["codigo"] == "VALIDACION_FALLIDA"


def test_baja_resuelta_ya_no_bloquea(entorno):
    _inscribir([1, 2])
    _, c = _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "Horario"})
    llamar("resolver_movimiento", evento("PATCH", path={"id": c["folio"]}, cuerpo={"decision": "RECHAZADA"}, **ADMIN))
    assert _baja({"tipoBaja": "PARCIAL", "idGrupo": 2, "motivo": "De nuevo"})[0] == 201


# ------------------------------------------------------------------ eventos de sam local invoke (punto 9)
def _funciones_gc5():
    """{handler: (METODO, ruta)} leído de la sección GC-5 del template."""
    template = (RAIZ.parents[1] / "infrastructure" / "template.yaml").read_text(encoding="utf-8")
    seccion = template.split("# --- GC-5 Inscripciones ---")[1].split("# --- GC-6")[0]
    handlers = re.findall(r"Handler: handlers\.(\w+)\.handler", seccion)
    rutas = re.findall(r'Path: "?([^",]+)"?, Method: (\w+)', seccion)
    return {h: (m, p) for h, (p, m) in zip(handlers, rutas)}


def test_hay_un_evento_por_funcion_y_coincide_con_el_template():
    funciones = _funciones_gc5()
    assert len(funciones) == 11
    eventos = {p.stem for p in (RAIZ / "events").glob("*.json")}
    assert eventos == set(funciones)
    for nombre, (metodo, ruta) in funciones.items():
        e = evento_de_archivo(nombre)
        assert e["routeKey"] == f"{metodo} {ruta}" == e["requestContext"]["routeKey"], nombre
        assert e["requestContext"]["http"]["method"] == metodo
        assert e["requestContext"]["domainName"].endswith(".amazonaws.com")
        assert e["body"] is None or isinstance(e["body"], str)  # API Gateway manda el cuerpo como texto
        if e["body"]:
            json.loads(e["body"])
        assert set(re.findall(r"\{(\w+)\}", ruta)) == set(e.get("pathParameters") or {}), nombre


@pytest.mark.parametrize("nombre", sorted(_funciones_gc5()))
def test_cada_evento_corre_su_lambda_sin_error_interno(con_cita, nombre):
    # Sin datos previos algunos dan 404 (folio inexistente) o 409 (baja sin inscripción): lo que
    # importa es que el evento llega bien a su Lambda y no truena (ni 500 ni 400 por formato).
    s, c = llamar(nombre, evento_de_archivo(nombre))
    assert s in (200, 201, 404, 409), (nombre, s, c)

"""Configuración común de pytest.

Cada prueba arranca con un repositorio en memoria y dependencias simuladas nuevas,
así las pruebas no se afectan entre sí y no hace falta AWS ni MariaDB.
"""
import importlib
import json
import sys
from datetime import timedelta
from pathlib import Path

import pytest

RAIZ = Path(__file__).absolute().parents[1]
sys.path.insert(0, str(RAIZ / "src"))  # para poder hacer "import gc5" y "import handlers"

from gc5 import contexto  # noqa: E402
from gc5.dependencias import DependenciasSimuladas, ahora  # noqa: E402
from gc5.repositorio_memoria import RepositorioMemoria  # noqa: E402

ANA, LUIS, MARTA = "2027630001", "2027630002", "2027630003"


@pytest.fixture
def entorno():
    repo, deps = RepositorioMemoria(), DependenciasSimuladas()
    contexto.configurar(repo, deps)
    yield repo, deps
    contexto.configurar(None, None)


@pytest.fixture
def con_cita(entorno):
    repo, _ = entorno
    for boleta in (ANA, LUIS):
        repo.agregar_cita(boleta, "2027-1", ahora() - timedelta(days=1), ahora() + timedelta(days=7))
    return entorno


def evento(metodo="GET", query=None, path=None, cuerpo=None, usuario=ANA, grupos="[Alumno]"):
    """Arma un evento como el que manda API Gateway HTTP API (payload 2.0)."""
    claims = {"username": usuario, "cognito:groups": grupos} if grupos else {"scope": "saes/gc5.read"}
    return {
        "requestContext": {"http": {"method": metodo}, "authorizer": {"jwt": {"claims": claims}}},
        "headers": {"authorization": "Bearer prueba"},
        "queryStringParameters": query,
        "pathParameters": path,
        "body": json.dumps(cuerpo) if cuerpo is not None else None,
        "isBase64Encoded": False,
    }


def llamar(nombre_handler, ev):
    """Ejecuta handlers/<nombre>.handler como lo haría Lambda. Regresa (status, cuerpo)."""
    modulo = importlib.import_module(f"handlers.{nombre_handler}")
    r = modulo.handler(ev, None)
    if r["headers"]["Content-Type"].startswith("application/json"):
        return r["statusCode"], json.loads(r["body"])
    return r["statusCode"], r


def evento_de_archivo(nombre):
    """Carga un ejemplo de events/<nombre>.json (los mismos que usa `sam local invoke -e`)."""
    return json.loads((RAIZ / "events" / f"{nombre}.json").read_text(encoding="utf-8"))

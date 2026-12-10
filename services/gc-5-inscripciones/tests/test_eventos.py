"""GC-5 publica en SNS lo que GC-2 convierte en avisos (cola SQS Gc2AvisosQueue)."""
import json

import pytest

from conftest import ANA, evento, llamar  # noqa: F401
from gc5 import eventos


class SnsFalso:
    def __init__(self):
        self.mensajes = []

    def publish(self, TopicArn, Message):
        self.mensajes.append(json.loads(Message))


@pytest.fixture
def sns(monkeypatch):
    falso = SnsFalso()
    monkeypatch.setenv("GC5_TOPIC_ARN", "arn:tema")
    monkeypatch.setattr(eventos, "_sns", falso)
    return falso


def test_inscripcion_publica_evento(con_cita, sns):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1, 2]}))
    assert s == 201
    [m] = sns.mensajes
    assert m["origen"] == "GC-5" and m["tipo"] == "INSCRIPCION_REALIZADA" and m["folio"] == c["folio"]
    assert m["boleta"] == ANA and [x["idGrupo"] for x in m["materias"]] == [1, 2] and m["idEvento"]


def test_validacion_fallida_no_publica(con_cita, sns):
    s, _ = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [4]}))
    assert s == 409 and sns.mensajes == []


def test_si_sns_falla_la_inscripcion_sigue(con_cita, monkeypatch):
    class Roto:
        def publish(self, **_):
            raise RuntimeError("SNS caído")
    monkeypatch.setenv("GC5_TOPIC_ARN", "arn:tema")
    monkeypatch.setattr(eventos, "_sns", Roto())
    s, _ = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1]}))
    assert s == 201

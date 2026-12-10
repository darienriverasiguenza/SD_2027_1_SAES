"""Modo mixto: el cupo se ajusta invocando la Lambda de GC-4 con la identidad de servicio de GC-5."""
import io
import json

import pytest

from gc5.dependencias import DependenciaNoDisponible, DependenciasMixtas, SinCupo


class LambdaFalsa:
    def __init__(self, status):
        self.status, self.llamadas = status, []

    def invoke(self, FunctionName, Payload):
        self.llamadas.append((FunctionName, json.loads(Payload)))
        return {"Payload": io.BytesIO(json.dumps({"statusCode": self.status}).encode())}


def deps(status):
    return DependenciasMixtas("https://api", "Bearer t", "fn-cupo", "servicio-gc5", "saes/gc4.cupo", LambdaFalsa(status))


def test_descontar_manda_identidad_de_servicio():
    d = deps(200)
    d.ajustar_cupo(3, "DESCONTAR")
    funcion, evento = d._lambda.llamadas[0]
    assert funcion == "fn-cupo"
    assert evento["routeKey"] == "PATCH /api/v1/grupos/{id}/cupo" and evento["pathParameters"] == {"id": "3"}
    assert evento["requestContext"]["authorizer"]["jwt"]["claims"] == {
        "token_use": "access", "client_id": "servicio-gc5", "scope": "saes/gc4.cupo"}
    assert json.loads(evento["body"]) == {"operacion": "DESCONTAR", "cantidad": 1}


def test_sin_cupo_y_errores():
    with pytest.raises(SinCupo):
        deps(409).ajustar_cupo(4, "DESCONTAR")
    with pytest.raises(DependenciaNoDisponible):
        deps(403).ajustar_cupo(4, "DESCONTAR")

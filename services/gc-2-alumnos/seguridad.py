"""Rol y usuario del token de Cognito.

API Gateway ya validó el token (firma, vigencia y App Client) antes de llamar a la Lambda;
aquí solo se lee quién es el usuario y a qué grupo pertenece, y se compara con el x-roles
de la operación en el contrato.
"""
import base64
import json
import os
from dataclasses import dataclass

from errores import sin_permiso

ADMINISTRADOR = "Administrador"
ALUMNO = "Alumno"
DOCENTE = "Docente"


@dataclass(frozen=True)
class Usuario:
    username: str
    grupos: frozenset

    def tiene_alguno(self, roles):
        return bool(self.grupos & set(roles))


def _leer_grupos(valor):
    """cognito:groups llega como lista o como texto "[Administrador Alumno]"."""
    if not valor:
        return frozenset()
    if isinstance(valor, (list, tuple)):
        return frozenset(str(g).strip() for g in valor if str(g).strip())
    texto = str(valor).strip().strip("[]")
    return frozenset(g.strip().strip('"') for g in texto.replace(",", " ").split() if g.strip())


def _claims_en_sam_local(evento):
    """Solo para `sam local start-api`, que no tiene el authorizer de Cognito.

    SAM pone AWS_SAM_LOCAL=true únicamente en tu computadora; en AWS esta función regresa {}
    y los claims salen siempre del authorizer de API Gateway (token ya verificado).
    Aquí el token NO se verifica: sirve solo para probar roles en local.
    """
    if os.environ.get("AWS_SAM_LOCAL") != "true":
        return {}
    headers = {k.lower(): v for k, v in (evento.get("headers") or {}).items()}
    token = (headers.get("authorization") or "").removeprefix("Bearer ").strip()
    try:
        carga = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(carga + "=" * (-len(carga) % 4)))
    except (IndexError, ValueError):
        return {}


def usuario_del_evento(evento):
    claims = (
        (evento.get("requestContext") or {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    ) or _claims_en_sam_local(evento)
    username = claims.get("username") or claims.get("cognito:username") or ""
    return Usuario(username=username, grupos=_leer_grupos(claims.get("cognito:groups")))


def exigir_rol(usuario, roles_permitidos):
    """Responde 403 SIN_PERMISO si el usuario no está en ningún grupo permitido."""
    if not usuario.tiene_alguno(roles_permitidos):
        raise sin_permiso()

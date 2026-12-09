"""Quién hace la petición y qué puede hacer.

API Gateway ya validó el token (firma, expiración, client_id). Aquí solo leemos sus claims:
  - username         -> la boleta o número de empleado (contrato GC-1)
  - cognito:groups   -> los roles. En HTTP API llega como texto: "[Alumno Administrador]"
  - scope            -> en tokens M2M (servicio a servicio, ej. GC-6) que no traen grupos
"""
from dataclasses import dataclass, field

from .http import ErrorApi

ALUMNO = "Alumno"
DOCENTE = "Docente"
ADMINISTRADOR = "Administrador"
SERVICIO = "Servicio"  # token M2M de otro GC (ej. "Servicio GC-6" en el contrato)


@dataclass
class Usuario:
    username: str | None
    roles: set = field(default_factory=set)

    def es(self, rol):
        return rol in self.roles

    @property
    def solo_alumno(self):
        """True si es alumno y nada más: solo puede ver/modificar SU boleta."""
        return ALUMNO in self.roles and not (self.roles & {ADMINISTRADOR, DOCENTE, SERVICIO})


def _leer_grupos(valor):
    if not valor:
        return set()
    if isinstance(valor, list):
        return set(valor)
    return {g for g in str(valor).strip("[]").replace(",", " ").split() if g}


def usuario_de(event):
    claims = (
        event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    ) or {}
    roles = _leer_grupos(claims.get("cognito:groups"))
    username = claims.get("username") or claims.get("cognito:username")
    if not roles and claims.get("scope") and not username:
        roles = {SERVICIO}  # shortcut: falta definir los scopes M2M exactos con GC-1
    return Usuario(username=username, roles=roles)


def exigir_rol(usuario, permitidos):
    if not usuario.roles & set(permitidos):
        raise ErrorApi(403, "SIN_PERMISO", "Tu rol no tiene permiso para esta operación.")


def exigir_dueno(usuario, boleta):
    """Un alumno solo puede operar sobre su propia boleta."""
    if usuario.solo_alumno and usuario.username != boleta:
        raise ErrorApi(403, "SIN_PERMISO", "Solo puedes operar sobre tu propia boleta.")

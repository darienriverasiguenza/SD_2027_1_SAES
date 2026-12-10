"""Genera un token de PRUEBA para usar con `sam local start-api` (no sirve en AWS).

Uso (desde services/gc-2-alumnos):
    py -3.12 tests/token_prueba.py Administrador
    py -3.12 tests/token_prueba.py Alumno 2027350001
    py -3.12 tests/token_prueba.py Docente

El token no está firmado: en tu computadora la Lambda solo lee el rol (cognito:groups) y el usuario.
En AWS, API Gateway rechaza este token porque no viene de Cognito.
"""
import base64
import json
import sys


def _b64(datos):
    return base64.urlsafe_b64encode(json.dumps(datos).encode()).decode().rstrip("=")


def token(grupo, username):
    return f"{_b64({'alg': 'none'})}.{_b64({'username': username, 'cognito:groups': [grupo]})}.prueba"


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in ("Administrador", "Alumno", "Docente"):
        sys.exit("Uso: py -3.12 tests/token_prueba.py <Administrador|Alumno|Docente> [username]")
    grupo = sys.argv[1]
    usuario = sys.argv[2] if len(sys.argv) > 2 else f"{grupo.lower()}.prueba"
    print(token(grupo, usuario))

"""Servidor local de GC-5: simula API Gateway sin Docker, sin AWS y sin base de datos.

    python servidor_local.py            ->  http://127.0.0.1:3005/api/v1/...

Cada petición se convierte en el mismo `event` que manda API Gateway y se pasa a la Lambda
del endpoint. Usa repositorio en memoria y dependencias simuladas (se pierden al cerrar).
El "token" se simula con dos encabezados:
    X-Usuario: 2027630001         (boleta o usuario)
    X-Roles:   Alumno             (Alumno, Docente o Administrador; varios separados por coma)
"""
import importlib
import json
import re
import sys
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlparse

sys.path.insert(0, str(Path(__file__).absolute().parent / "src"))

from gc5 import contexto  # noqa: E402
from gc5.dependencias import DependenciasSimuladas, ahora  # noqa: E402
from gc5.repositorio_memoria import RepositorioMemoria  # noqa: E402

# Misma tabla que infrastructure/template.yaml: (método, ruta) -> handler
RUTAS = [
    ("GET", "/api/v1/inscripciones/elegibilidad", "consultar_elegibilidad"),
    ("POST", "/api/v1/inscripciones/validacion", "validar_seleccion"),
    ("POST", "/api/v1/inscripciones", "realizar_inscripcion"),
    ("GET", "/api/v1/inscripciones", "consultar_inscripciones"),
    ("GET", "/api/v1/inscripciones/{id}", "consultar_inscripcion"),
    ("POST", "/api/v1/reinscripciones", "realizar_reinscripcion"),
    ("GET", "/api/v1/reinscripciones/{id}/comprobante", "descargar_comprobante"),
    ("POST", "/api/v1/movimientos-academicos", "registrar_movimiento"),
    ("GET", "/api/v1/movimientos-academicos", "consultar_movimientos"),
    ("GET", "/api/v1/movimientos-academicos/{id}", "consultar_movimiento"),
    ("PATCH", "/api/v1/movimientos-academicos/{id}/estado", "resolver_movimiento"),
]
PATRONES = [(m, r, re.compile("^" + re.sub(r"\{(\w+)\}", r"(?P<\1>[^/]+)", r) + "$"), h) for m, r, h in RUTAS]


class Manejador(BaseHTTPRequestHandler):
    def _atender(self):
        url = urlparse(self.path)
        for metodo, plantilla, patron, nombre in PATRONES:
            coincide = patron.match(url.path)
            if coincide and metodo == self.command:
                break
        else:
            return self._enviar(404, {"Content-Type": "application/json"}, b'{"codigo":"RUTA_NO_ENCONTRADA"}')

        largo = int(self.headers.get("Content-Length") or 0)
        event = {
            "routeKey": f"{metodo} {plantilla}",
            "headers": {k.lower(): v for k, v in self.headers.items()},
            "queryStringParameters": dict(parse_qsl(url.query)) or None,
            "pathParameters": coincide.groupdict() or None,
            "body": self.rfile.read(largo).decode("utf-8") if largo else None,
            "isBase64Encoded": False,
            "requestContext": {"http": {"method": self.command, "path": url.path},
                               "domainName": self.headers.get("Host", "127.0.0.1"),
                               "authorizer": {"jwt": {"claims": {
                "username": self.headers.get("X-Usuario", "2027630001"),
                "cognito:groups": "[" + self.headers.get("X-Roles", "Alumno").replace(",", " ") + "]",
            }}}},
        }
        r = importlib.import_module(f"handlers.{nombre}").handler(event, None)
        cuerpo = r["body"].encode() if not r.get("isBase64Encoded") else __import__("base64").b64decode(r["body"])
        self._enviar(r["statusCode"], r.get("headers", {}), cuerpo)

    def _enviar(self, status, headers, cuerpo):
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    do_GET = do_POST = do_PATCH = do_PUT = _atender


if __name__ == "__main__":
    repo = RepositorioMemoria()
    for boleta in ("2027630001", "2027630002"):  # citas de reinscripción de prueba
        repo.agregar_cita(boleta, "2027-1", ahora() - timedelta(days=1), ahora() + timedelta(days=7))
    contexto.configurar(repo, DependenciasSimuladas())
    puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 3005
    print(f"GC-5 local en http://127.0.0.1:{puerto}/api/v1  (Ctrl+C para salir)")
    ThreadingHTTPServer(("127.0.0.1", puerto), Manejador).serve_forever()

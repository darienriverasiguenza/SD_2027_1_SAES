"""Punto único donde se decide QUÉ repositorio y QUÉ dependencias usar.

- En AWS: RepositorioMySQL + DependenciasHttp (o simuladas si GC5_DEPENDENCIAS=simulado;
  mixto = GC-4 real y lo demás simulado).
- En pruebas y en el servidor local: se llama configurar(...) con las versiones en memoria.
Los servicios nunca crean estas piezas por su cuenta; las piden aquí ("inyección de dependencias").
"""
import os

_repo = None
_deps = None


def configurar(repo=None, deps=None):
    global _repo, _deps
    _repo, _deps = repo, deps


def repo():
    global _repo
    if _repo is None:
        from .repositorio_mysql import RepositorioMySQL
        _repo = RepositorioMySQL()
    return _repo


def url_api(event):
    """URL base de la API por la que llegó la petición: la misma SaesApi donde están los demás GC.

    Se toma del evento y NO del template: si una Lambda pone ${SaesApi} en sus variables,
    CloudFormation forma una dependencia circular (la API también depende de la Lambda).
    Igual que urlApi() de GC-6 (services/gc-6-evaluacion/src/lib/http.js).
    SAES_API_URL queda solo como override opcional para pruebas locales.
    """
    if os.environ.get("SAES_API_URL"):
        return os.environ["SAES_API_URL"]
    dominio = (event.get("requestContext") or {}).get("domainName")
    return f"https://{dominio}" if dominio else None


def dependencias(event):
    global _deps
    if _deps is not None:
        return _deps
    if os.environ.get("GC5_DEPENDENCIAS", "simulado") == "simulado":
        from .dependencias import DependenciasSimuladas
        _deps = DependenciasSimuladas()
        return _deps
    from .dependencias import DependenciaNoDisponible, DependenciasHttp
    base = url_api(event)
    if not base:
        raise DependenciaNoDisponible("No se conoce la URL de la API para llamar a los otros GC.")
    token = (event.get("headers") or {}).get("authorization")
    if os.environ.get("GC5_DEPENDENCIAS") == "mixto":
        from .dependencias import DependenciasMixtas
        return DependenciasMixtas(base, token, os.environ["GC4_CUPO_FUNCION"],
                                  os.environ["GC5_CLIENT_ID"], os.environ["GC5_CUPO_SCOPE"])
    return DependenciasHttp(base, token)  # una por petición (lleva el token)

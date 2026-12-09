"""GET /api/v1/alumnos?criterio= · consultarAlumnos · Lambda Gc2ConsultarAlumnosFunction.

Responsable: Alejandro Ramos. Roles: Administrador.
"""
from errores import datos_invalidos
from formato import resumen
from validaciones import PATRON_BOLETA, PATRON_CURP

MAXIMO_RESULTADOS = 50


def consultar_alumnos(criterio, repo):
    """Boleta o CURP exactas, o nombre parcial (todas las palabras). Lista vacía si no hay."""
    criterio = (criterio or "").strip()
    if len(criterio) < 2:
        raise datos_invalidos([{"campo": "criterio", "mensaje": "Escribe al menos 2 caracteres."}])

    if PATRON_BOLETA.match(criterio):
        filtro = {"boleta": criterio}
    elif PATRON_CURP.match(criterio.upper()):
        filtro = {"curp": criterio.upper()}
    else:
        filtro = {"palabras": criterio.split()}

    with repo.transaccion():
        filas = repo.buscar_alumnos(limite=MAXIMO_RESULTADOS, **filtro)
    return 200, [resumen(f) for f in filas]

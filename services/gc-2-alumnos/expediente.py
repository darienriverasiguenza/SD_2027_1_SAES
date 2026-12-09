"""GET /api/v1/alumnos/{boleta}/expediente · consultarExpediente · Lambda Gc2ConsultarExpedienteFunction.

Responsable: Itzel Arroyo. Roles: Administrador.
"""
from errores import alumno_no_encontrado
from validaciones import TIPOS_DOCUMENTO, boleta_valida


def consultar_expediente(boleta, repo):
    """Documentos entregados, faltantes y si el expediente está completo.

    `calificaciones` va siempre vacía: el equipo acordó que no hay comunicación entre GC
    (el contrato ya permite [] cuando GC-6 no responde).
    """
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()

    with repo.transaccion():
        alumno = repo.obtener_alumno(boleta)
        if alumno is None:
            raise alumno_no_encontrado()
        documentos = repo.documentos(alumno["id"])

    entregados = {d["tipo_documento"] for d in documentos}
    faltantes = [t for t in TIPOS_DOCUMENTO if t not in entregados]
    return 200, {
        "id": alumno["id"],
        "boleta": alumno["boleta"],
        "situacionActual": alumno["situacion_actual"],
        "documentos": [{"documentoId": d["id"], "tipoDocumento": d["tipo_documento"]} for d in documentos],
        "documentosFaltantes": faltantes,
        "expedienteCompleto": not faltantes,
        "calificaciones": [],
    }

"""PATCH /api/v1/alumnos/{boleta}/situacion · actualizarSituacion · Lambda Gc2ActualizarSituacionFunction.

Responsable: Itzel Arroyo. Roles: Administrador.
"""
from datetime import datetime, timezone

from errores import ErrorApi, alumno_no_encontrado
from validaciones import boleta_valida, validar_cambio_situacion

BAJA_DEFINITIVA = "BAJA_DEFINITIVA"


def actualizar_situacion(boleta, cuerpo, usuario, repo, cognito, ahora=None):
    """Cambia la situación y la agrega al historial en una sola transacción.

    Con BAJA_DEFINITIVA también se desactiva el usuario de Cognito, para que ya no pueda entrar.
    Desde BAJA_DEFINITIVA no se permite ningún cambio.
    """
    ahora = ahora or datetime.now(timezone.utc).replace(microsecond=0)
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()
    situacion_nueva, motivo = validar_cambio_situacion(cuerpo)

    desactivado = False
    try:
        with repo.transaccion():
            alumno = repo.bloquear_alumno(boleta)
            if alumno is None:
                raise alumno_no_encontrado()
            situacion_anterior = alumno["situacion_actual"]
            if situacion_anterior == BAJA_DEFINITIVA:
                raise ErrorApi(
                    400, "CAMBIO_NO_PERMITIDO", "Un alumno en BAJA_DEFINITIVA ya no puede cambiar de situación."
                )
            if situacion_anterior == situacion_nueva:
                raise ErrorApi(400, "CAMBIO_NO_PERMITIDO", f"El alumno ya está en {situacion_nueva}.")

            repo.actualizar_situacion(alumno["id"], situacion_nueva)
            cambio_id = repo.insertar_historial(
                alumno["id"], situacion_anterior, situacion_nueva, motivo, ahora, usuario.username
            )
            if situacion_nueva == BAJA_DEFINITIVA:
                cognito.desactivar(boleta)
                desactivado = True
            historial = repo.historial(alumno["id"])
    except Exception:
        if desactivado:
            cognito.activar(boleta)
        raise

    return 200, {
        "id": cambio_id,
        "boleta": boleta,
        "situacionAnterior": situacion_anterior,
        "situacionActual": situacion_nueva,
        "motivo": motivo,
        "fechaCambio": ahora,
        "cambiadoPor": usuario.username,
        "historial": historial,
    }

"""POST /api/v1/alumnos · registrarAlumno · Lambda Gc2RegistrarAlumnoFunction.

Responsable: Alejandro Luna. Roles: Administrador.
"""
from datetime import datetime, timezone

from errores import ErrorApi
from validaciones import validar_alumno_nuevo

SITUACION_INICIAL = "REGULAR"


def registrar_alumno(cuerpo, usuario, repo, cognito, ahora=None):
    """Valida, guarda el alumno en gc2 y crea su usuario en Cognito.

    Todo pasa en una transacción: si Cognito falla, no se guarda nada en la BD;
    si la BD falla después de crear el usuario en Cognito, ese usuario se borra.
    """
    ahora = ahora or datetime.now(timezone.utc).replace(microsecond=0)
    datos = validar_alumno_nuevo(cuerpo, hoy=ahora.date())

    usuario_creado = None
    try:
        with repo.transaccion():
            if repo.existe_curp(datos["curp"]):
                raise ErrorApi(409, "ALUMNO_DUPLICADO", "Ya existe un alumno con esa CURP.")
            if repo.existe_correo(datos["correo"]):
                raise ErrorApi(409, "CORREO_DUPLICADO", "Ya existe un alumno con ese correo.")

            boleta = repo.siguiente_boleta(ahora.year)
            alumno_id = repo.insertar_alumno(datos, boleta, SITUACION_INICIAL, ahora)
            repo.insertar_historial(
                alumno_id, None, SITUACION_INICIAL, "Registro inicial", ahora, usuario.username
            )

            cognito.crear_alumno(
                boleta=boleta,
                correo=datos["correo"],
                nombre=datos["nombre"],
                apellidos=" ".join(a for a in (datos["primer_apellido"], datos["segundo_apellido"]) if a),
            )
            usuario_creado = boleta
    except Exception:
        if usuario_creado:
            cognito.eliminar(usuario_creado)
        raise

    return 201, {
        "id": alumno_id,
        "boleta": boleta,
        "situacionActual": SITUACION_INICIAL,
        "fechaRegistro": ahora,
    }

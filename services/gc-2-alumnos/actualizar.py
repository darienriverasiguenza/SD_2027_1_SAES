"""PUT /api/v1/alumnos/{boleta} · actualizarAlumno · Lambda Gc2ActualizarAlumnoFunction.

Responsable: Karina. Roles: Administrador, Alumno (solo su boleta y solo contacto).
"""
from errores import alumno_no_encontrado, datos_invalidos
from formato import contacto, ficha
from seguridad import ADMINISTRADOR
from validaciones import boleta_valida, validar_actualizacion


def _atributos_cognito(fila):
    return {
        "correo": fila["correo"],
        "nombre": fila["nombre"],
        "apellidos": " ".join(a for a in (fila["primer_apellido"], fila["segundo_apellido"]) if a),
    }


def actualizar_alumno(boleta, cuerpo, usuario, repo, cognito, hoy=None):
    """Cambia solo los campos enviados y permitidos para el rol.

    Alumno: correo, teléfono y domicilio, solo de su boleta. Administrador: datos personales,
    teléfono, domicilio y documentos del expediente. Si cambian correo o nombre, también se
    actualizan en Cognito (ahí llegan los correos de contraseña).
    """
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()
    es_admin = usuario.tiene_alguno({ADMINISTRADOR})
    if not es_admin and usuario.username != boleta:
        raise alumno_no_encontrado()
    cambios = validar_actualizacion(cuerpo, es_admin, hoy=hoy)
    datos = cambios["datos"]

    atributos_previos = None
    try:
        with repo.transaccion():
            fila = repo.obtener_alumno(boleta, bloquear=True)
            if fila is None:
                raise alumno_no_encontrado()

            errores = []
            if datos.get("correo") and datos["correo"] != fila["correo"] \
                    and repo.correo_de_otro(datos["correo"], fila["id"]):
                errores.append({"campo": "correo", "mensaje": "Ese correo ya lo usa otro alumno."})
            if datos.get("curp") and datos["curp"] != fila["curp"] \
                    and repo.curp_de_otro(datos["curp"], fila["id"]):
                errores.append({"campo": "curp", "mensaje": "Esa CURP ya la tiene otro alumno."})
            if cambios["documentos"]:
                ajenos = repo.documentos_de_otro([d["documento_id"] for d in cambios["documentos"] if d["documento_id"]], fila["id"])
                errores.extend({"campo": "expediente.documentos", "mensaje": f"El documento {d} es de otro alumno."}
                               for d in ajenos)
            if errores:
                raise datos_invalidos(errores)

            if datos:
                repo.actualizar_datos(fila["id"], datos)
            if cambios["domicilio"] is not None:
                repo.guardar_domicilio(fila["id"], cambios["domicilio"])
            if cambios["documentos"] is not None:
                repo.reemplazar_documentos(fila["id"], cambios["documentos"])

            nueva = repo.obtener_alumno(boleta)
            historial = repo.historial(fila["id"])

            antes, despues = _atributos_cognito(fila), _atributos_cognito(nueva)
            if antes != despues:
                cognito.actualizar_atributos(boleta, **despues)
                atributos_previos = antes
    except Exception:
        if atributos_previos:
            cognito.actualizar_atributos(boleta, **atributos_previos)
        raise

    return 200, (ficha(nueva, historial) if es_admin else contacto(nueva))

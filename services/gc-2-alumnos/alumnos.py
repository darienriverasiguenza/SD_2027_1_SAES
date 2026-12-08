"""AlumnosService: alta, búsqueda y consulta de alumnos."""
from datetime import datetime, timezone

from errores import ErrorApi, alumno_no_encontrado, datos_invalidos
from seguridad import ADMINISTRADOR
from validaciones import (
    PATRON_BOLETA,
    PATRON_CURP,
    boleta_valida,
    validar_actualizacion,
    validar_alumno_nuevo,
)

SITUACION_INICIAL = "REGULAR"
MAXIMO_RESULTADOS = 50


def _resumen(fila):
    """AlumnoResumen del contrato."""
    return {
        "id": fila["id"],
        "boleta": fila["boleta"],
        "nombre": fila["nombre"],
        "primerApellido": fila["primer_apellido"],
        "segundoApellido": fila["segundo_apellido"],
        "curp": fila["curp"],
        "situacionActual": fila["situacion_actual"],
    }


def _domicilio(d):
    return {
        "calle": d["calle"],
        "numeroExterior": d["numero_exterior"],
        "numeroInterior": d["numero_interior"],
        "colonia": d["colonia"],
        "codigoPostal": d["codigo_postal"],
        "municipioAlcaldia": d["municipio_alcaldia"],
        "entidad": d["entidad"],
    }


def consultar_alumnos(criterio, repo):
    """GET /alumnos?criterio= · boleta o CURP exactas, o nombre parcial (todas las palabras)."""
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
    return 200, [_resumen(f) for f in filas]


def consultar_alumno(boleta, usuario, repo):
    """GET /alumnos/{boleta} · un Alumno solo puede ver su propia boleta (si no, 404)."""
    if not boleta_valida(boleta):
        raise alumno_no_encontrado()
    es_admin = usuario.tiene_alguno({ADMINISTRADOR})
    if not es_admin and usuario.username != boleta:
        raise alumno_no_encontrado()  # 404 y no 403: no revela si la boleta existe

    with repo.transaccion():
        fila = repo.obtener_alumno(boleta)
        if fila is None:
            raise alumno_no_encontrado()
        historial = repo.historial(fila["id"])
    return 200, _ficha(fila, historial)


def _ficha(fila, historial):
    """Alumno del contrato: resumen + contacto + historial."""
    alumno = _resumen(fila)
    alumno.update(
        {
            "fechaNacimiento": fila["fecha_nacimiento"],
            "correo": fila["correo"],
            "telefono": fila["telefono"],
            "fechaRegistro": fila["fecha_registro"],
            "historialSituacion": historial,
        }
    )
    if fila.get("domicilio"):
        alumno["domicilio"] = _domicilio(fila["domicilio"])
    return alumno


def _contacto(fila):
    """Lo que recibe un Alumno al actualizar: solo sus datos de contacto."""
    contacto = {"id": fila["id"], "boleta": fila["boleta"], "correo": fila["correo"], "telefono": fila["telefono"]}
    if fila.get("domicilio"):
        contacto["domicilio"] = _domicilio(fila["domicilio"])
    return contacto


def _atributos_cognito(fila):
    return {
        "correo": fila["correo"],
        "nombre": fila["nombre"],
        "apellidos": " ".join(a for a in (fila["primer_apellido"], fila["segundo_apellido"]) if a),
    }


def actualizar_alumno(boleta, cuerpo, usuario, repo, cognito, hoy=None):
    """PUT /alumnos/{boleta} · cambia solo los campos enviados y permitidos para el rol.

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
                ajenos = repo.documentos_de_otro([d["documento_id"] for d in cambios["documentos"]], fila["id"])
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

    return 200, (_ficha(nueva, historial) if es_admin else _contacto(nueva))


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

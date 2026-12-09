"""Convierte filas de la BD (snake_case) a los JSON del contrato (camelCase). Lo usan varios endpoints."""


def resumen(fila):
    """AlumnoResumen."""
    return {
        "id": fila["id"],
        "boleta": fila["boleta"],
        "nombre": fila["nombre"],
        "primerApellido": fila["primer_apellido"],
        "segundoApellido": fila["segundo_apellido"],
        "curp": fila["curp"],
        "situacionActual": fila["situacion_actual"],
    }


def domicilio(d):
    """Domicilio."""
    return {
        "calle": d["calle"],
        "numeroExterior": d["numero_exterior"],
        "numeroInterior": d["numero_interior"],
        "colonia": d["colonia"],
        "codigoPostal": d["codigo_postal"],
        "municipioAlcaldia": d["municipio_alcaldia"],
        "entidad": d["entidad"],
    }


def ficha(fila, historial):
    """Alumno: resumen + contacto + historial de situación."""
    alumno = resumen(fila)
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
        alumno["domicilio"] = domicilio(fila["domicilio"])
    return alumno


def contacto(fila):
    """Lo que recibe un Alumno al actualizar: solo sus datos de contacto."""
    datos = {"id": fila["id"], "boleta": fila["boleta"], "correo": fila["correo"], "telefono": fila["telefono"]}
    if fila.get("domicilio"):
        datos["domicilio"] = domicilio(fila["domicilio"])
    return datos

"""Validación de los cuerpos JSON según el contrato GC-2."""
import json
import re
from datetime import date

from errores import datos_invalidos

SITUACIONES = ("REGULAR", "IRREGULAR", "BAJA_TEMPORAL", "BAJA_DEFINITIVA", "EGRESADO")

PATRON_CURP = re.compile(r"^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$")
PATRON_CORREO = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PATRON_BOLETA = re.compile(r"^\d{10}$")


def leer_json(evento):
    texto = evento.get("body")
    if evento.get("isBase64Encoded") and texto:
        import base64

        texto = base64.b64decode(texto).decode("utf-8")
    try:
        cuerpo = json.loads(texto or "")
    except (TypeError, ValueError):
        raise datos_invalidos([{"campo": "cuerpo", "mensaje": "El cuerpo debe ser JSON válido."}])
    if not isinstance(cuerpo, dict):
        raise datos_invalidos([{"campo": "cuerpo", "mensaje": "El cuerpo debe ser un objeto JSON."}])
    return cuerpo


def boleta_valida(boleta):
    return bool(boleta) and bool(PATRON_BOLETA.match(boleta))


def _texto(cuerpo, campo, errores, obligatorio=True, maximo=100):
    valor = cuerpo.get(campo)
    if valor is None or (isinstance(valor, str) and not valor.strip()):
        if obligatorio:
            errores.append({"campo": campo, "mensaje": "Es obligatorio."})
        return None
    if not isinstance(valor, str):
        errores.append({"campo": campo, "mensaje": "Debe ser texto."})
        return None
    valor = valor.strip()
    if len(valor) > maximo:
        errores.append({"campo": campo, "mensaje": f"Máximo {maximo} caracteres."})
    return valor


def _curp(cuerpo, errores, obligatorio=True):
    curp = _texto(cuerpo, "curp", errores, obligatorio=obligatorio, maximo=18)
    if curp:
        curp = curp.upper()
        if not PATRON_CURP.match(curp):
            errores.append({"campo": "curp", "mensaje": "La CURP no tiene un formato válido."})
    return curp


def _fecha_nacimiento(cuerpo, errores, hoy, obligatorio=True):
    texto = _texto(cuerpo, "fechaNacimiento", errores, obligatorio=obligatorio, maximo=10)
    if not texto:
        return None
    try:
        fecha = date.fromisoformat(texto)
    except ValueError:
        errores.append({"campo": "fechaNacimiento", "mensaje": "Usa el formato AAAA-MM-DD."})
        return None
    if fecha >= hoy:
        errores.append({"campo": "fechaNacimiento", "mensaje": "Debe ser una fecha pasada."})
    return fecha


def _correo(cuerpo, errores, obligatorio=True):
    correo = _texto(cuerpo, "correo", errores, obligatorio=obligatorio, maximo=254)
    if correo:
        correo = correo.lower()
        if not PATRON_CORREO.match(correo):
            errores.append({"campo": "correo", "mensaje": "El correo no tiene un formato válido."})
    return correo


def validar_alumno_nuevo(cuerpo, hoy=None):
    """AlumnoNuevo: nombre, primerApellido, curp, fechaNacimiento y correo obligatorios."""
    hoy = hoy or date.today()
    errores = []
    datos = {
        "nombre": _texto(cuerpo, "nombre", errores),
        "primer_apellido": _texto(cuerpo, "primerApellido", errores),
        "segundo_apellido": _texto(cuerpo, "segundoApellido", errores, obligatorio=False),
        "curp": _curp(cuerpo, errores),
        "fecha_nacimiento": _fecha_nacimiento(cuerpo, errores, hoy),
        "correo": _correo(cuerpo, errores),
    }
    if errores:
        raise datos_invalidos(errores)
    return datos


# --- Actualizar alumno (PUT /alumnos/{boleta}) ---

CAMPOS_ALUMNO = ("correo", "telefono", "domicilio")  # ContactoAlumno
CAMPOS_ADMINISTRADOR = (  # AlumnoEdicion
    "nombre", "primerApellido", "segundoApellido", "curp", "fechaNacimiento",
    "correo", "telefono", "domicilio", "expediente",
)
TIPOS_DOCUMENTO = (
    "ACTA_NACIMIENTO", "CURP", "CERTIFICADO_BACHILLERATO", "COMPROBANTE_DOMICILIO", "FOTOGRAFIA",
)
PATRON_TELEFONO = re.compile(r"^\d{10}$")
PATRON_CODIGO_POSTAL = re.compile(r"^\d{5}$")

# campo del domicilio en el JSON -> (columna, máximo, obligatorio)
CAMPOS_DOMICILIO = {
    "calle": ("calle", 150, True),
    "numeroExterior": ("numero_exterior", 20, True),
    "numeroInterior": ("numero_interior", 20, False),
    "colonia": ("colonia", 100, True),
    "codigoPostal": ("codigo_postal", 5, True),
    "municipioAlcaldia": ("municipio_alcaldia", 100, True),
    "entidad": ("entidad", 100, True),
}


def _domicilio(valor, errores):
    if not isinstance(valor, dict):
        errores.append({"campo": "domicilio", "mensaje": "Debe ser un objeto con calle, colonia, etc."})
        return None
    domicilio = {}
    for campo, (columna, maximo, obligatorio) in CAMPOS_DOMICILIO.items():
        propios = []
        domicilio[columna] = _texto(valor, campo, propios, obligatorio=obligatorio, maximo=maximo)
        errores.extend({"campo": f"domicilio.{e['campo']}", "mensaje": e["mensaje"]} for e in propios)
    cp = domicilio["codigo_postal"]
    if cp and not PATRON_CODIGO_POSTAL.match(cp):
        errores.append({"campo": "domicilio.codigoPostal", "mensaje": "Deben ser 5 dígitos."})
    for campo in valor:
        if campo not in CAMPOS_DOMICILIO:
            errores.append({"campo": f"domicilio.{campo}", "mensaje": "Campo desconocido."})
    return domicilio


def _documentos(expediente, errores):
    if not isinstance(expediente, dict) or not isinstance(expediente.get("documentos"), list):
        errores.append({"campo": "expediente.documentos", "mensaje": "Debe ser una lista de documentos."})
        return None
    documentos, ids, tipos = [], set(), set()
    for i, doc in enumerate(expediente["documentos"]):
        campo = f"expediente.documentos[{i}]"
        if not isinstance(doc, dict):
            errores.append({"campo": campo, "mensaje": "Debe ser {documentoId?, tipoDocumento}."})
            continue
        doc_id, tipo = doc.get("documentoId"), doc.get("tipoDocumento")
        if doc_id is None:
            pass  # documento nuevo: la base le asigna su id
        elif not isinstance(doc_id, int) or isinstance(doc_id, bool) or doc_id <= 0:
            errores.append({"campo": f"{campo}.documentoId", "mensaje": "Debe ser un entero positivo."})
        elif doc_id in ids:
            errores.append({"campo": f"{campo}.documentoId", "mensaje": "Está repetido."})
        if tipo not in TIPOS_DOCUMENTO:
            errores.append({"campo": f"{campo}.tipoDocumento",
                            "mensaje": "Debe ser uno de: " + ", ".join(TIPOS_DOCUMENTO) + "."})
        elif tipo in tipos:
            errores.append({"campo": f"{campo}.tipoDocumento", "mensaje": "Ese tipo ya viene en la lista."})
        if doc_id is not None:
            ids.add(doc_id)
        tipos.add(tipo)
        documentos.append({"documento_id": doc_id, "tipo_documento": tipo})
    return documentos


def validar_actualizacion(cuerpo, es_administrador, hoy=None):
    """Regresa solo los cambios enviados: {datos: {columna: valor}, domicilio, documentos}.

    domicilio / documentos quedan en None si no se enviaron.
    """
    hoy = hoy or date.today()
    permitidos = CAMPOS_ADMINISTRADOR if es_administrador else CAMPOS_ALUMNO
    errores = []
    for campo in cuerpo:
        if campo not in CAMPOS_ADMINISTRADOR:
            errores.append({"campo": campo, "mensaje": "Campo desconocido."})
        elif campo not in permitidos:
            errores.append({"campo": campo, "mensaje": "Tu rol no puede modificar este campo."})
    if not cuerpo:
        errores.append({"campo": "cuerpo", "mensaje": "Envía al menos un campo para actualizar."})
    if errores:
        raise datos_invalidos(errores)

    datos = {}
    if "nombre" in cuerpo:
        datos["nombre"] = _texto(cuerpo, "nombre", errores)
    if "primerApellido" in cuerpo:
        datos["primer_apellido"] = _texto(cuerpo, "primerApellido", errores)
    if "segundoApellido" in cuerpo:  # null lo borra
        datos["segundo_apellido"] = _texto(cuerpo, "segundoApellido", errores, obligatorio=False)
    if "curp" in cuerpo:
        datos["curp"] = _curp(cuerpo, errores)
    if "fechaNacimiento" in cuerpo:
        datos["fecha_nacimiento"] = _fecha_nacimiento(cuerpo, errores, hoy)
    if "correo" in cuerpo:
        datos["correo"] = _correo(cuerpo, errores)
    if "telefono" in cuerpo:
        telefono = cuerpo["telefono"]
        if not isinstance(telefono, str) or not PATRON_TELEFONO.match(telefono):
            errores.append({"campo": "telefono", "mensaje": "Deben ser 10 dígitos."})
        datos["telefono"] = telefono

    domicilio = _domicilio(cuerpo["domicilio"], errores) if "domicilio" in cuerpo else None
    documentos = _documentos(cuerpo["expediente"], errores) if "expediente" in cuerpo else None

    if errores:
        raise datos_invalidos(errores)
    return {"datos": datos, "domicilio": domicilio, "documentos": documentos}


def validar_cambio_situacion(cuerpo):
    """{situacionNueva, motivo}: motivo de 5 a 500 caracteres."""
    errores = []
    situacion = cuerpo.get("situacionNueva")
    if situacion not in SITUACIONES:
        errores.append(
            {"campo": "situacionNueva", "mensaje": "Debe ser una de: " + ", ".join(SITUACIONES) + "."}
        )
    motivo = cuerpo.get("motivo")
    if not isinstance(motivo, str) or not (5 <= len(motivo.strip()) <= 500):
        errores.append({"campo": "motivo", "mensaje": "Es obligatorio, de 5 a 500 caracteres."})
    if errores:
        raise datos_invalidos(errores)
    return situacion, motivo.strip()

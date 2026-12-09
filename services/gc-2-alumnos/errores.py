"""Errores del contrato: {codigo, mensaje, campos[{campo, mensaje}]}."""


class ErrorApi(Exception):
    """Error que se regresa tal cual al cliente con su código HTTP."""

    def __init__(self, estado, codigo, mensaje, campos=None):
        super().__init__(mensaje)
        self.estado = estado
        self.codigo = codigo
        self.mensaje = mensaje
        self.campos = campos or []

    def cuerpo(self):
        return {"codigo": self.codigo, "mensaje": self.mensaje, "campos": self.campos}


def datos_invalidos(campos):
    return ErrorApi(400, "DATOS_INVALIDOS", "Hay campos con errores.", campos)


def sin_permiso():
    return ErrorApi(403, "SIN_PERMISO", "Tu rol no tiene permiso para esta operación.")


def alumno_no_encontrado():
    return ErrorApi(404, "ALUMNO_NO_ENCONTRADO", "No existe un alumno con esa boleta.")

"""Validación de datos de entrada según los esquemas del contrato.

Se acumulan todos los errores y al final se lanza un solo 400 DATOS_INVALIDOS con la lista
en `campos`, para que el frontend marque todos los campos de una vez.
"""
import re

from .http import ErrorApi

BOLETA = re.compile(r"^\d{10}$")
PERIODO = re.compile(r"^\d{4}-[12]$")


class Campos:
    def __init__(self):
        self.errores = []

    def _error(self, campo, mensaje):
        self.errores.append({"campo": campo, "mensaje": mensaje})
        return None

    def boleta(self, valor, campo="boleta", requerido=True):
        if valor is None or valor == "":
            return self._error(campo, "La boleta es obligatoria.") if requerido else None
        if not isinstance(valor, str) or not BOLETA.match(valor):
            return self._error(campo, "La boleta debe tener 10 dígitos.")
        return valor

    def periodo(self, valor, campo="periodo", requerido=True):
        if valor is None or valor == "":
            return self._error(campo, "El periodo es obligatorio.") if requerido else None
        if not isinstance(valor, str) or not PERIODO.match(valor):
            return self._error(campo, "El periodo debe tener el formato AAAA-1 o AAAA-2.")
        return valor

    def opcion(self, valor, opciones, campo, requerido=True):
        if valor is None or valor == "":
            return self._error(campo, "Es obligatorio.") if requerido else None
        if valor not in opciones:
            return self._error(campo, f"Debe ser uno de: {', '.join(opciones)}.")
        return valor

    def entero(self, valor, campo, requerido=True):
        if valor is None or valor == "":
            return self._error(campo, "Es obligatorio.") if requerido else None
        if isinstance(valor, bool):
            return self._error(campo, "Debe ser un número entero.")
        try:
            numero = int(valor)
        except (TypeError, ValueError):
            return self._error(campo, "Debe ser un número entero.")
        if isinstance(valor, float) and valor != numero:
            return self._error(campo, "Debe ser un número entero.")
        if numero < 1:
            return self._error(campo, "Debe ser mayor que 0.")
        return numero

    def lista_ids(self, valor, campo):
        if not isinstance(valor, list) or not valor:
            return self._error(campo, "Debe ser una lista con al menos un grupo.")
        ids = []
        for i, v in enumerate(valor):
            n = self.entero(v, f"{campo}[{i}]")
            if n is not None:
                ids.append(n)
        if len(set(ids)) != len(ids):
            return self._error(campo, "Hay grupos repetidos.")
        return ids

    def texto(self, valor, campo, maximo, requerido=True):
        if valor is None or (isinstance(valor, str) and not valor.strip()):
            return self._error(campo, "Es obligatorio.") if requerido else None
        if not isinstance(valor, str):
            return self._error(campo, "Debe ser texto.")
        if len(valor) > maximo:
            return self._error(campo, f"Máximo {maximo} caracteres.")
        return valor.strip()

    def lanzar_si_hay(self):
        if self.errores:
            raise ErrorApi(400, "DATOS_INVALIDOS", "Hay campos con errores.", self.errores)

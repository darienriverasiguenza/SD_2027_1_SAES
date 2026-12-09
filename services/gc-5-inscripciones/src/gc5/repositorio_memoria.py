"""Repositorio en memoria: mismos métodos que RepositorioMySQL, sin base de datos.

Sirve para las pruebas unitarias y para el servidor local (servidor_local.py).
Si cambias un método aquí, cámbialo igual en repositorio_mysql.py.
"""
import copy
import itertools

from .dependencias import ahora


def folio(prefijo, periodo, numero):
    return f"{prefijo}-{periodo}-{numero:06d}"


PREFIJO = {"INSCRIPCION": "I", "REINSCRIPCION": "R"}


class RepositorioMemoria:
    def __init__(self):
        self.citas = []
        self.cargas = {}
        self.inscripciones = {}
        self.movimientos = {}
        self._ids = itertools.count(1)

    # ------------------------------------------------ citas de reinscripción
    def agregar_cita(self, boleta, periodo, inicio, fin):
        self.citas.append({"idCita": next(self._ids), "boleta": boleta, "periodo": periodo,
                           "inicio": inicio, "fin": fin, "estado": "VIGENTE"})

    def obtener_cita(self, boleta, periodo):
        for c in self.citas:
            if c["boleta"] == boleta and c["periodo"] == periodo:
                return dict(c)
        return None

    # ------------------------------------------------ inscripciones / reinscripciones
    def crear_carga(self, tipo, boleta, periodo, inscripciones, id_cita=None):
        numero = next(self._ids)
        f = folio(PREFIJO[tipo], periodo, numero)
        fecha = ahora()
        ids = [self._insertar_inscripcion(i, fecha, f) for i in inscripciones]
        self.cargas[f] = {"folio": f, "tipo": tipo, "boleta": boleta, "periodo": periodo,
                          "fecha": fecha, "estado": "CONFIRMADA", "ids": ids}
        for c in self.citas:
            if c["idCita"] == id_cita:
                c["estado"] = "UTILIZADA"
        return f

    def _insertar_inscripcion(self, datos, fecha, folio_origen):
        id_ = next(self._ids)
        self.inscripciones[id_] = {**datos, "idInscripcion": id_, "fecha": fecha,
                                   "estado": "ACTIVA", "_folio": folio_origen}
        return id_

    def obtener_carga(self, f):
        carga = self.cargas.get(f)
        if not carga:
            return None
        resultado = {k: v for k, v in carga.items() if k != "ids"}
        resultado["inscripciones"] = [self._publica(self.inscripciones[i]) for i in carga["ids"]]
        return resultado

    @staticmethod
    def _publica(inscripcion):
        return {k: v for k, v in inscripcion.items() if not k.startswith("_")}

    def listar_inscripciones(self, boleta=None, id_grupo=None, periodo=None, estado=None):
        return [
            self._publica(i) for i in self.inscripciones.values()
            if (boleta is None or i["boleta"] == boleta)
            and (id_grupo is None or i["idGrupo"] == id_grupo)
            and (periodo is None or i["periodo"] == periodo)
            and (estado is None or i["estado"] == estado)
        ]

    def obtener_inscripcion(self, id_inscripcion):
        i = self.inscripciones.get(id_inscripcion)
        return self._publica(i) if i else None

    # ------------------------------------------------ movimientos académicos
    def crear_movimiento(self, mov, detalle, alta=None, bajas=()):
        numero = next(self._ids)
        f = folio("M", mov["periodo"], numero)
        fecha = ahora()
        if alta:
            self._insertar_inscripcion(alta, fecha, f)
        for id_ in bajas:
            self.inscripciones[id_]["estado"] = "BAJA"
        # El movimiento guarda la SOLICITUD (quién y cuándo); cada renglón de detalle, su acción.
        self.movimientos[f] = {
            **copy.deepcopy(mov), "idMovimiento": numero, "folio": f, "fechaHora": fecha,
            "observaciones": None,
            "detalle": [self._renglon(d, fecha, mov["accion"], mov["responsable"]) for d in detalle],
        }
        return f

    @staticmethod
    def _renglon(d, fecha, accion, responsable):
        return {**d, "fechaHora": fecha, "accion": accion, "responsable": dict(responsable)}

    def obtener_movimiento(self, f):
        m = self.movimientos.get(f)
        return copy.deepcopy(m) if m else None

    def listar_movimientos(self, boleta=None, tipo=None, estado=None):
        return [
            copy.deepcopy(m) for m in self.movimientos.values()
            if (boleta is None or m["boleta"] == boleta)
            and (tipo is None or m["tipo"] == tipo)
            and (estado is None or m["estado"] == estado)
        ]

    def resolver_movimiento(self, f, estado, accion, responsable, detalle, bajas=(), observaciones=None):
        """Cambia un movimiento PENDIENTE. Regresa False si ya no estaba PENDIENTE.
        No toca al solicitante ni la fecha de solicitud: la resolución va en renglones de detalle."""
        m = self.movimientos.get(f)
        if not m or m["estado"] != "PENDIENTE":
            return False
        fecha = ahora()
        for id_ in bajas:
            self.inscripciones[id_]["estado"] = "BAJA"
        m.update(estado=estado, observaciones=observaciones)
        m["detalle"] += [self._renglon(d, fecha, accion, responsable) for d in detalle]
        return True

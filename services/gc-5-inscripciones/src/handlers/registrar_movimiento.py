"""POST /api/v1/movimientos-academicos   (Alumno, Administrador)
Cuerpo MovimientoNuevo: {boleta, tipo: ALTA|CAMBIO|BAJA, datos}
  ALTA:   datos.idGrupo                      -> se aplica (APLICADA)
  CAMBIO: datos.idGrupo, datos.idGrupoAnterior -> se aplica (APLICADA)
  BAJA:   datos.tipoBaja, datos.motivo (+ idGrupo si PARCIAL) -> PENDIENTE
"""
from gc5 import contexto, seguridad, servicios
from gc5.entrada import Campos
from gc5.http import cuerpo_json, manejador, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO

TIPOS = ("ALTA", "CAMBIO", "BAJA")
TIPOS_BAJA = ("PARCIAL", "TEMPORAL", "DEFINITIVA")


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    cuerpo = cuerpo_json(event)
    c = Campos()
    boleta = c.boleta(cuerpo.get("boleta"))
    tipo = c.opcion(cuerpo.get("tipo"), TIPOS, "tipo")
    entrada = cuerpo.get("datos")
    if not isinstance(entrada, dict):
        c._error("datos", "Es obligatorio y debe ser un objeto.")
        entrada = {}

    datos = {}
    if tipo in ("ALTA", "CAMBIO"):
        datos["idGrupo"] = c.entero(entrada.get("idGrupo"), "datos.idGrupo")
    if tipo == "CAMBIO":
        datos["idGrupoAnterior"] = c.entero(entrada.get("idGrupoAnterior"), "datos.idGrupoAnterior")
        if datos["idGrupo"] is not None and datos["idGrupo"] == datos["idGrupoAnterior"]:
            c._error("datos.idGrupo", "El grupo nuevo debe ser distinto al anterior.")
    if tipo == "BAJA":
        datos["tipoBaja"] = c.opcion(entrada.get("tipoBaja"), TIPOS_BAJA, "datos.tipoBaja")
        datos["motivo"] = c.texto(entrada.get("motivo"), "datos.motivo", 500)
        if datos["tipoBaja"] == "PARCIAL":
            datos["idGrupo"] = c.entero(entrada.get("idGrupo"), "datos.idGrupo")
    c.lanzar_si_hay()
    seguridad.exigir_dueno(usuario, boleta)

    registro = servicios.registrar_movimiento(contexto.repo(), contexto.dependencias(event),
                                              usuario, boleta, tipo, datos)
    return respuesta(201, registro)

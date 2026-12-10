"""GET /api/v1/movimientos-academicos?boleta=&tipo=&estado=   (Administrador) -> bitácora"""
from gc5 import contexto, servicios
from gc5.entrada import Campos
from gc5.http import manejador, query, respuesta
from gc5.seguridad import ADMINISTRADOR


@manejador(ADMINISTRADOR)
def handler(event, usuario):
    c = Campos()
    boleta = c.boleta(query(event, "boleta"), requerido=False)
    tipo = c.opcion(query(event, "tipo"), ("ALTA", "CAMBIO", "BAJA"), "tipo", requerido=False)
    estado = c.opcion(query(event, "estado"), ("PENDIENTE", "APLICADA", "RECHAZADA"), "estado", requerido=False)
    c.lanzar_si_hay()

    lista = contexto.repo().listar_movimientos(boleta=boleta, tipo=tipo, estado=estado)
    return respuesta(200, [servicios.bitacora_publica(m) for m in lista])

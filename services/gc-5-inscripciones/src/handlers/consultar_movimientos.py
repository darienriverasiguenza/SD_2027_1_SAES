"""GET /api/v1/movimientos-academicos?boleta=&tipo=&estado=   (Administrador, Alumno) -> bitácora.
Un alumno solo ve sus propios movimientos (se ignora otra boleta)."""
from gc5 import contexto, servicios
from gc5.entrada import Campos
from gc5.http import manejador, query, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ADMINISTRADOR, ALUMNO)
def handler(event, usuario):
    c = Campos()
    boleta = c.boleta(query(event, "boleta"), requerido=False)
    tipo = c.opcion(query(event, "tipo"), ("ALTA", "CAMBIO", "BAJA"), "tipo", requerido=False)
    estado = c.opcion(query(event, "estado"), ("PENDIENTE", "APLICADA", "RECHAZADA"), "estado", requerido=False)
    c.lanzar_si_hay()
    if usuario.solo_alumno:
        boleta = usuario.username

    lista = contexto.repo().listar_movimientos(boleta=boleta, tipo=tipo, estado=estado)
    return respuesta(200, [servicios.bitacora_publica(m) for m in lista])

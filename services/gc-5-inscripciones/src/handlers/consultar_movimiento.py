"""GET /api/v1/movimientos-academicos/{id}   (Alumno, Administrador). {id} = folio."""
from gc5 import contexto, servicios
from gc5.entrada import Campos
from gc5.http import ErrorApi, manejador, respuesta, ruta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    c = Campos()
    folio = c.texto(ruta(event, "id"), "id", 30)
    c.lanzar_si_hay()

    mov = contexto.repo().obtener_movimiento(folio)
    if not mov or (usuario.solo_alumno and mov["boleta"] != usuario.username):
        raise ErrorApi(404, "MOVIMIENTO_NO_ENCONTRADO", f"No existe el movimiento {folio}.")
    return respuesta(200, servicios.bitacora_publica(mov))

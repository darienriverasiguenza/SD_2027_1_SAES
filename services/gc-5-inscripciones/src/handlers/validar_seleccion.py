"""POST /api/v1/inscripciones/validacion   (Alumno, Administrador)
Cuerpo: {boleta, periodo, grupos[], tipoOperacion}. No modifica datos.
"""
from gc5 import contexto, seguridad, servicios
from gc5.entrada import Campos
from gc5.http import ErrorApi, cuerpo_json, manejador, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO


@manejador(ALUMNO, ADMINISTRADOR)
def handler(event, usuario):
    cuerpo = cuerpo_json(event)
    c = Campos()
    boleta = c.boleta(cuerpo.get("boleta"))
    periodo = c.periodo(cuerpo.get("periodo"))
    grupos = c.lista_ids(cuerpo.get("grupos"), "grupos")
    c.opcion(cuerpo.get("tipoOperacion"), servicios.TIPOS_PROCESO, "tipoOperacion")
    c.lanzar_si_hay()
    seguridad.exigir_dueno(usuario, boleta)

    try:
        resultado, _ = servicios.validar_seleccion(contexto.repo(), contexto.dependencias(event),
                                                   boleta, periodo, grupos)
    except ErrorApi as e:
        if e.codigo == "GRUPO_NO_ENCONTRADO":  # el contrato de esta ruta no define 404
            raise ErrorApi(400, "DATOS_INVALIDOS", e.mensaje, e.campos)
        raise
    return respuesta(200, resultado)

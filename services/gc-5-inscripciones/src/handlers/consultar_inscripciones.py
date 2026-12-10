"""GET /api/v1/inscripciones?boleta=|idGrupo=&periodo=   (Alumno, Docente, Administrador, Servicio GC-6)
- Alumno: solo su boleta.  - Docente/GC-6: por idGrupo (lista de captura de calificaciones);
  un Docente sin idGrupo recibe 403, no puede ver la carga de un alumno por boleta,
  y solo puede pedir grupos que GC-3 le tenga asignados.
"""
from gc5 import contexto, seguridad
from gc5.entrada import Campos
from gc5.http import ErrorApi, manejador, query, respuesta
from gc5.seguridad import ADMINISTRADOR, ALUMNO, DOCENTE, SERVICIO


@manejador(ALUMNO, DOCENTE, ADMINISTRADOR, SERVICIO)
def handler(event, usuario):
    c = Campos()
    boleta = c.boleta(query(event, "boleta"), requerido=False)
    id_grupo = c.entero(query(event, "idGrupo"), "idGrupo", requerido=False)
    periodo = c.periodo(query(event, "periodo"), requerido=False)
    if boleta is None and id_grupo is None and not c.errores:
        c._error("boleta", "Envía boleta o idGrupo.")
    c.lanzar_si_hay()

    if usuario.solo_alumno:
        if boleta is None:
            raise ErrorApi(403, "SIN_PERMISO", "Un alumno solo puede consultar por su boleta.")
        seguridad.exigir_dueno(usuario, boleta)

    # El docente solo arma listas de su grupo (captura de calificaciones), no la carga de un alumno.
    if usuario.es(DOCENTE) and not usuario.roles & {ADMINISTRADOR, SERVICIO} and id_grupo is None:
        raise ErrorApi(403, "SIN_PERMISO", "Un docente solo puede consultar por grupo (idGrupo).")
    if usuario.es(DOCENTE) and not usuario.roles & {ADMINISTRADOR, SERVICIO}:
        if id_grupo not in contexto.dependencias(event).grupos_docente(usuario.username):
            raise ErrorApi(403, "SIN_PERMISO", "Ese grupo no está asignado a tu carga académica.")

    lista = contexto.repo().listar_inscripciones(boleta=boleta, id_grupo=id_grupo, periodo=periodo)
    return respuesta(200, lista)

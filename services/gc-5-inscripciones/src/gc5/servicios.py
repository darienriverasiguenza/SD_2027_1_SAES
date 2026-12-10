"""Lógica de negocio de GC-5 (lo que dibuja docs/GC-5/GC-5_DiagramaSecuencia.puml).

Los handlers solo leen el evento y llaman a estas funciones; aquí no hay nada de HTTP salvo
lanzar ErrorApi con el código del contrato.
"""
from dataclasses import dataclass

from . import eventos, reglas
from .dependencias import GrupoNoEncontrado, SinCupo, ahora
from .http import ErrorApi
from .seguridad import ADMINISTRADOR, ALUMNO, DOCENTE

TIPOS_PROCESO = ("INSCRIPCION", "REINSCRIPCION")
SITUACIONES_PERMITIDAS = ("REGULAR", "IRREGULAR")


# =============================================================== 1. Elegibilidad
@dataclass
class Elegibilidad:
    es_elegible: bool
    motivo: str | None
    alumno: dict
    periodo: dict | None
    cita: dict | None = None

    def contrato(self):
        return {"esElegible": self.es_elegible, "motivo": self.motivo}


def obtener_alumno(deps, boleta):
    alumno = deps.alumno(boleta)
    if not alumno:
        raise ErrorApi(404, "ALUMNO_NO_ENCONTRADO", f"No existe un alumno con boleta {boleta}.")
    return alumno


def evaluar_elegibilidad(repo, deps, boleta, tipo_proceso):
    alumno = obtener_alumno(deps, boleta)
    periodo = deps.periodo_vigente()
    no = lambda motivo, cita=None: Elegibilidad(False, motivo, alumno, periodo, cita)

    ventana = (periodo or {}).get(tipo_proceso.lower())
    momento = ahora()
    if not ventana or not (ventana["inicio"] <= momento <= ventana["fin"]):
        return no("FUERA_DE_PERIODO")

    if alumno.get("situacionActual") not in SITUACIONES_PERMITIDAS \
            or deps.situacion_academica(boleta).get("bloqueado"):
        return no("SITUACION_NO_PERMITE")

    cita = None
    if tipo_proceso == "REINSCRIPCION":
        cita = repo.obtener_cita(boleta, periodo["clave"])
        if not cita:
            return no("SIN_CITA")
        if cita["estado"] != "VIGENTE" or not (cita["inicio"] <= momento <= cita["fin"]):
            return no("CITA_NO_VIGENTE", cita)

    return Elegibilidad(True, None, alumno, periodo, cita)


# =============================================================== 2. Validación de la selección
def _grupo_completo(deps, id_grupo, periodo):
    """Junta datos de GC-4: grupo + materia (créditos, nombre) + sesiones de horario."""
    grupo = deps.grupo(id_grupo, periodo)
    if not grupo:
        raise ErrorApi(404, "GRUPO_NO_ENCONTRADO", f"No existe el grupo {id_grupo} en el periodo {periodo}.",
                       [{"campo": "grupos", "mensaje": f"El grupo {id_grupo} no existe."}])
    materia = deps.materia(grupo["claveMateria"]) or {}
    return {
        **grupo,
        "nombreMateria": materia.get("nombre", grupo["claveMateria"]),
        "creditos": materia.get("creditos", 0),
        "prerrequisitos": materia.get("prerrequisitos", []),
        "sesiones": deps.sesiones(id_grupo, periodo),
    }


def validar_seleccion(repo, deps, boleta, periodo, ids_grupo, excluir_grupo=None):
    """Regresa (resultado del contrato ResultadoValidacion, grupos enriquecidos)."""
    nuevos = [_grupo_completo(deps, i, periodo) for i in ids_grupo]
    actuales = [
        _grupo_completo(deps, i["idGrupo"], periodo)
        for i in repo.listar_inscripciones(boleta=boleta, periodo=periodo, estado="ACTIVA")
        if i["idGrupo"] != excluir_grupo
    ]
    resultado = reglas.validar_carga(nuevos, actuales, deps.aprobadas(boleta), deps.limite_creditos(boleta))
    return resultado, nuevos


def _fallo_validacion(resultado):
    campos = [{"campo": f"grupos[{e['idGrupo']}]" if e["idGrupo"] else "grupos", "mensaje": e["detalle"]}
              for e in resultado["errores"]]
    return ErrorApi(409, "VALIDACION_FALLIDA", resultado["mensaje"], campos)


# =============================================================== Cupos en GC-4 (compensación)
def apartar_cupos(deps, ids_grupo):
    """Descuenta 1 lugar en cada grupo. Si uno falla, devuelve los ya descontados (patrón saga):
    no hay transacción que abarque la BD de GC-4 y la nuestra, así que se deshace a mano."""
    apartados = []
    try:
        for id_grupo in ids_grupo:
            deps.ajustar_cupo(id_grupo, "DESCONTAR")
            apartados.append(id_grupo)
    except (SinCupo, GrupoNoEncontrado) as e:
        devolver_cupos(deps, apartados)
        if isinstance(e, SinCupo):
            raise ErrorApi(409, "SIN_CUPO", f"El grupo {e.args[0]} se quedó sin lugares.",
                           [{"campo": "grupos", "mensaje": f"El grupo {e.args[0]} no tiene cupo."}])
        raise ErrorApi(404, "GRUPO_NO_ENCONTRADO", f"No existe el grupo {e.args[0]}.")
    except Exception:
        devolver_cupos(deps, apartados)
        raise
    return apartados


def devolver_cupos(deps, ids_grupo):
    for id_grupo in ids_grupo:
        try:
            deps.ajustar_cupo(id_grupo, "DEVOLVER")
        except Exception:  # se registra y se sigue: mejor devolver los demás
            import logging
            logging.getLogger().error("No se pudo devolver el cupo del grupo %s", id_grupo)


# =============================================================== 3 y 4. Inscripción / reinscripción
def nombre_completo(alumno):
    return " ".join(p for p in (alumno.get("nombre"), alumno.get("primerApellido"), alumno.get("segundoApellido")) if p)


def _datos_inscripcion(alumno, boleta, periodo, grupo):
    return {"boleta": boleta, "nombreAlumno": nombre_completo(alumno), "periodo": periodo,
            "idGrupo": grupo["id"], "claveGrupo": grupo["claveGrupo"],
            "claveMateria": grupo["claveMateria"], "nombreMateria": grupo["nombreMateria"]}


def realizar_carga(repo, deps, boleta, periodo, ids_grupo, tipo):
    eleg = evaluar_elegibilidad(repo, deps, boleta, tipo)
    if not eleg.es_elegible:
        raise ErrorApi(409, "VALIDACION_FALLIDA", "El alumno no es elegible.",
                       [{"campo": "elegibilidad", "mensaje": eleg.motivo}])
    if eleg.periodo["clave"] != periodo:
        raise ErrorApi(409, "VALIDACION_FALLIDA", "El periodo no es el vigente.",
                       [{"campo": "periodo", "mensaje": f"El periodo vigente es {eleg.periodo['clave']}."}])

    resultado, grupos = validar_seleccion(repo, deps, boleta, periodo, ids_grupo)
    if not resultado["valido"]:
        raise _fallo_validacion(resultado)

    apartados = apartar_cupos(deps, ids_grupo)
    try:
        folio = repo.crear_carga(tipo, boleta, periodo,
                                 [_datos_inscripcion(eleg.alumno, boleta, periodo, g) for g in grupos],
                                 id_cita=eleg.cita["idCita"] if eleg.cita else None)
    except Exception:
        devolver_cupos(deps, apartados)  # la BD falló: soltar los lugares apartados en GC-4
        raise
    eventos.publicar("INSCRIPCION_REALIZADA" if tipo == "INSCRIPCION" else "REINSCRIPCION_REALIZADA",
                     boleta=boleta, periodo=periodo, folio=folio,
                     materias=[{"idGrupo": g["id"], "claveGrupo": g["claveGrupo"], "claveMateria": g["claveMateria"],
                                "nombreMateria": g["nombreMateria"]} for g in grupos])
    return {"folio": folio, "estado": "CONFIRMADA"}


# =============================================================== 6 y 7. Movimientos académicos
def responsable(usuario):
    rol = ADMINISTRADOR if usuario.es(ADMINISTRADOR) else ALUMNO if usuario.es(ALUMNO) else DOCENTE
    return {"idResponsable": usuario.username, "rol": rol, "usuario": usuario.username}


def _inscripcion_activa(repo, boleta, periodo, id_grupo):
    for i in repo.listar_inscripciones(boleta=boleta, periodo=periodo, estado="ACTIVA"):
        if i["idGrupo"] == id_grupo:
            return i
    return None


def _baja_pendiente_que_cubre(repo, boleta, periodo, datos):
    """Busca una BAJA PENDIENTE del mismo alumno y periodo que ya cubra lo que se pide:
    - nueva PARCIAL: otra PARCIAL del mismo grupo, o una TEMPORAL/DEFINITIVA (cubre todos los grupos);
    - nueva TEMPORAL/DEFINITIVA: cualquier baja pendiente."""
    for m in repo.listar_movimientos(boleta=boleta, tipo="BAJA", estado="PENDIENTE"):
        if m["periodo"] != periodo:
            continue
        previa = m["datos"]
        if datos["tipoBaja"] != "PARCIAL" or previa.get("tipoBaja") != "PARCIAL" \
                or previa.get("idGrupo") == datos.get("idGrupo"):
            return m
    return None


def registrar_movimiento(repo, deps, usuario, boleta, tipo, datos):
    alumno = obtener_alumno(deps, boleta)
    periodo = (deps.periodo_vigente() or {}).get("clave")
    if not periodo:
        raise ErrorApi(409, "VALIDACION_FALLIDA", "No hay un periodo vigente.",
                       [{"campo": "periodo", "mensaje": "FUERA_DE_PERIODO"}])
    mov = {"boleta": boleta, "periodo": periodo, "tipo": tipo, "datos": datos,
           "responsable": responsable(usuario)}

    if tipo == "BAJA":
        if datos["tipoBaja"] == "PARCIAL" and not _inscripcion_activa(repo, boleta, periodo, datos["idGrupo"]):
            raise ErrorApi(409, "VALIDACION_FALLIDA", "No tienes inscripción activa en ese grupo.",
                           [{"campo": "datos.idGrupo", "mensaje": "Sin inscripción activa en el grupo."}])
        if datos["tipoBaja"] != "PARCIAL" and not repo.listar_inscripciones(boleta=boleta, periodo=periodo, estado="ACTIVA"):
            raise ErrorApi(409, "VALIDACION_FALLIDA", "No tienes inscripciones activas en el periodo.")
        duplicada = _baja_pendiente_que_cubre(repo, boleta, periodo, datos)
        if duplicada:
            raise ErrorApi(409, "VALIDACION_FALLIDA", "Ya hay una solicitud de baja pendiente.",
                           [{"campo": "datos.tipoBaja" if datos["tipoBaja"] != "PARCIAL" else "datos.idGrupo",
                             "mensaje": f"Ya existe la solicitud {duplicada['folio']} pendiente de resolver."}])
        detalle = [{"campoModificado": "estado", "valorAnterior": None, "valorNuevo": "PENDIENTE"}]
        folio = repo.crear_movimiento({**mov, "estado": "PENDIENTE", "accion": "SOLICITUD"}, detalle)
        eventos.publicar("MOVIMIENTO_REGISTRADO", boleta=boleta, folio=folio, tipoMovimiento=tipo, estado="PENDIENTE")
        return {"folio": folio, "estado": "PENDIENTE"}

    # ALTA o CAMBIO: se aplican de inmediato
    anterior = None
    if tipo == "CAMBIO":
        anterior = _inscripcion_activa(repo, boleta, periodo, datos["idGrupoAnterior"])
        if not anterior:
            raise ErrorApi(409, "VALIDACION_FALLIDA", "No tienes inscripción activa en el grupo anterior.",
                           [{"campo": "datos.idGrupoAnterior", "mensaje": "Sin inscripción activa en el grupo."}])
    resultado, grupos = validar_seleccion(repo, deps, boleta, periodo, [datos["idGrupo"]],
                                          excluir_grupo=datos.get("idGrupoAnterior") if anterior else None)
    if not resultado["valido"]:
        raise _fallo_validacion(resultado)

    apartados = apartar_cupos(deps, [datos["idGrupo"]])
    try:
        detalle = [{"campoModificado": "idGrupo",
                    "valorAnterior": str(anterior["idGrupo"]) if anterior else None,
                    "valorNuevo": str(datos["idGrupo"])}]
        folio = repo.crear_movimiento(
            {**mov, "estado": "APLICADA", "accion": tipo},
            detalle,
            alta=_datos_inscripcion(alumno, boleta, periodo, grupos[0]),
            bajas=[anterior["idInscripcion"]] if anterior else [],
        )
    except Exception:
        devolver_cupos(deps, apartados)
        raise
    if anterior:
        devolver_cupos(deps, [anterior["idGrupo"]])
    eventos.publicar("MOVIMIENTO_REGISTRADO", boleta=boleta, folio=folio, tipoMovimiento=tipo, estado="APLICADA")
    return {"folio": folio, "estado": "APLICADA"}


def resolver_movimiento(repo, deps, usuario, folio, decision, observaciones):
    mov = repo.obtener_movimiento(folio)
    if not mov:
        raise ErrorApi(404, "MOVIMIENTO_NO_ENCONTRADO", f"No existe el movimiento {folio}.")
    if mov["estado"] != "PENDIENTE":
        raise ErrorApi(409, "MOVIMIENTO_NO_PENDIENTE", f"El movimiento {folio} ya está {mov['estado']}.")

    bajas = []
    if decision == "AUTORIZADA":
        activas = repo.listar_inscripciones(boleta=mov["boleta"], periodo=mov["periodo"], estado="ACTIVA")
        if mov["datos"].get("tipoBaja") == "PARCIAL":
            activas = [i for i in activas if i["idGrupo"] == mov["datos"].get("idGrupo")]
        bajas = activas
    nuevo_estado = "APLICADA" if decision == "AUTORIZADA" else "RECHAZADA"
    detalle = [{"campoModificado": "estado", "valorAnterior": "PENDIENTE", "valorNuevo": nuevo_estado}]
    detalle += [{"campoModificado": f"inscripcion[{i['idInscripcion']}].estado",
                 "valorAnterior": "ACTIVA", "valorNuevo": "BAJA"} for i in bajas]

    if not repo.resolver_movimiento(folio, nuevo_estado, decision, responsable(usuario), detalle,
                                    bajas=[i["idInscripcion"] for i in bajas], observaciones=observaciones):
        raise ErrorApi(409, "MOVIMIENTO_NO_PENDIENTE", f"El movimiento {folio} ya fue resuelto.")
    # Primero se guarda la baja y después se devuelve el cupo: si GC-4 falla, el lugar queda
    # "perdido" (se corrige a mano), pero nunca hay dos alumnos en el mismo lugar.
    devolver_cupos(deps, [i["idGrupo"] for i in bajas])
    eventos.publicar("MOVIMIENTO_RESUELTO", boleta=mov["boleta"], folio=folio, tipoMovimiento=mov["tipo"], estado=nuevo_estado)
    return {"folio": folio, "estado": nuevo_estado}


def bitacora_publica(mov):
    """Arma el esquema BitacoraMovimiento del contrato (sin cambiarlo):
    - responsable, accion y fechaHora: los de la ÚLTIMA acción (p. ej. el administrador que resolvió);
    - detalle: el historial completo; cada renglón trae su accion, fechaHora y responsable,
      así el solicitante original no se pierde (queda en los primeros renglones)."""
    ultimo = mov["detalle"][-1] if mov["detalle"] else None
    return {
        "idMovimiento": mov["idMovimiento"],
        "folio": mov["folio"],
        "boleta": mov["boleta"],
        "tipo": mov["tipo"],
        "estado": mov["estado"],
        "fechaHora": ultimo["fechaHora"] if ultimo else mov["fechaHora"],
        "accion": ultimo["accion"] if ultimo else mov["accion"],
        "detalle": mov["detalle"],
        "responsable": ultimo["responsable"] if ultimo else mov["responsable"],
    }

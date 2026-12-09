"""Reglas de la carga académica. Funciones puras: no tocan BD ni red, así se prueban fácil.

Cada grupo llega "enriquecido":
  {"id", "claveGrupo", "claveMateria", "nombreMateria", "disponibles", "creditos",
   "prerrequisitos": [...], "sesiones": [{"dia", "horaInicio", "horaFin"}]}
"""


def _minutos(hhmm):
    horas, minutos = hhmm.split(":")
    return int(horas) * 60 + int(minutos)


def se_traslapan(sesiones_a, sesiones_b):
    for a in sesiones_a:
        for b in sesiones_b:
            if a["dia"] == b["dia"] and _minutos(a["horaInicio"]) < _minutos(b["horaFin"]) \
                    and _minutos(b["horaInicio"]) < _minutos(a["horaFin"]):
                return True
    return False


def _error(regla, grupo, detalle):
    return {"regla": regla, "idGrupo": grupo["id"] if grupo else None, "detalle": detalle}


def validar_carga(nuevos, actuales, aprobadas, limite_creditos):
    """nuevos: grupos que se quieren agregar; actuales: grupos donde ya está inscrito (ACTIVA)."""
    errores = []

    for g in nuevos:
        if g["disponibles"] < 1:
            errores.append(_error("CUPO", g, f"El grupo {g['claveGrupo']} no tiene lugares disponibles."))
        faltan = [c for c in g.get("prerrequisitos") or [] if c not in aprobadas]
        if faltan:
            errores.append(_error("PRERREQUISITO", g,
                                  f"{g['nombreMateria']} requiere aprobar: {', '.join(faltan)}."))

    # Cada grupo nuevo contra los actuales y contra los nuevos anteriores a él.
    for i, g in enumerate(nuevos):
        for otro in list(actuales) + nuevos[:i]:
            if otro["id"] == g["id"]:
                errores.append(_error("TRASLAPE", g, f"Ya estás inscrito en el grupo {g['claveGrupo']}."))
            elif otro["claveMateria"] == g["claveMateria"]:
                errores.append(_error("TRASLAPE", g,
                                      f"{g['nombreMateria']} ya está en tu carga (grupo {otro['claveGrupo']})."))
            elif se_traslapan(otro["sesiones"], g["sesiones"]):
                errores.append(_error("TRASLAPE", g,
                                      f"El horario de {g['claveGrupo']} ({g['nombreMateria']}) se cruza con "
                                      f"{otro['claveGrupo']} ({otro['nombreMateria']})."))

    total = sum(g["creditos"] for g in list(actuales) + list(nuevos))
    if total > limite_creditos:
        errores.append(_error("CREDITOS", None, f"La carga suma {total:g} créditos y el máximo es {limite_creditos:g}."))

    return {
        "valido": not errores,
        "mensaje": "La selección es válida." if not errores else f"La selección tiene {len(errores)} problema(s).",
        "errores": errores,
    }

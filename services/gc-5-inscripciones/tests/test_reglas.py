"""Pruebas de las reglas puras (sin BD ni red)."""
from gc5.reglas import se_traslapan, validar_carga


def grupo(id_, materia="M1", disponibles=10, creditos=7.5, prerrequisitos=(), sesiones=None):
    return {"id": id_, "claveGrupo": f"G{id_}", "claveMateria": materia, "nombreMateria": materia,
            "disponibles": disponibles, "creditos": creditos, "prerrequisitos": list(prerrequisitos),
            "sesiones": sesiones or []}


def ses(dia, ini, fin):
    return {"dia": dia, "horaInicio": ini, "horaFin": fin}


def test_traslape_mismo_dia_cruzado():
    assert se_traslapan([ses("LUNES", "07:00", "08:30")], [ses("LUNES", "08:00", "09:30")])


def test_sin_traslape_si_una_termina_cuando_empieza_la_otra():
    assert not se_traslapan([ses("LUNES", "07:00", "08:30")], [ses("LUNES", "08:30", "10:00")])


def test_sin_traslape_en_dias_distintos():
    assert not se_traslapan([ses("LUNES", "07:00", "08:30")], [ses("MARTES", "07:00", "08:30")])


def test_carga_valida():
    r = validar_carga([grupo(1, "A"), grupo(2, "B")], [], set(), 40)
    assert r == {"valido": True, "mensaje": "La selección es válida.", "errores": []}


def test_detecta_cada_regla():
    nuevos = [
        grupo(1, "A", disponibles=0),                                   # CUPO
        grupo(2, "B", prerrequisitos=["X"]),                            # PRERREQUISITO
        grupo(3, "C", sesiones=[ses("LUNES", "07:00", "09:00")]),
        grupo(4, "D", sesiones=[ses("LUNES", "08:00", "10:00")]),       # TRASLAPE con 3
    ]
    r = validar_carga(nuevos, [], set(), 20)                            # CREDITOS: 30 > 20
    reglas = sorted(e["regla"] for e in r["errores"])
    assert reglas == ["CREDITOS", "CUPO", "PRERREQUISITO", "TRASLAPE"]
    assert not r["valido"]


def test_cuenta_las_inscripciones_actuales():
    actual = grupo(9, "A", sesiones=[ses("MARTES", "07:00", "08:30")])
    r = validar_carga([grupo(1, "A")], [actual], set(), 40)  # misma materia que ya lleva
    assert [e["regla"] for e in r["errores"]] == ["TRASLAPE"]

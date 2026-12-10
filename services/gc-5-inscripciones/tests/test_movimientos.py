"""Pruebas de movimientos académicos: alta, cambio, baja y su resolución."""
from conftest import ANA, LUIS, evento, evento_de_archivo, llamar

ADMIN = {"usuario": "admin01", "grupos": "[Administrador]"}


def inscribir(grupos):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": grupos}))
    assert s == 201, c


def mover(tipo, datos, usuario=ANA):
    return llamar("registrar_movimiento", evento("POST", cuerpo={"boleta": ANA, "tipo": tipo, "datos": datos},
                                                   usuario=usuario))


def activas(repo):
    return sorted(i["idGrupo"] for i in repo.listar_inscripciones(boleta=ANA, estado="ACTIVA"))


def test_alta_se_aplica(entorno):
    repo, deps = entorno
    inscribir([1])
    s, c = mover("ALTA", {"idGrupo": 2})
    assert s == 201 and c["estado"] == "APLICADA" and c["folio"].startswith("M-2027-1-")
    assert activas(repo) == [1, 2] and deps.grupos[2]["disponibles"] == 29


def test_alta_con_traslape_es_409(entorno):
    inscribir([1])
    s, c = mover("ALTA", {"idGrupo": 3})
    assert s == 409 and c["codigo"] == "VALIDACION_FALLIDA"


def test_cambio_de_grupo(entorno):
    repo, deps = entorno
    inscribir([1, 2])
    s, c = mover("CAMBIO", {"idGrupo": 6, "idGrupoAnterior": 2})
    assert s == 201 and c["estado"] == "APLICADA"
    assert activas(repo) == [1, 6]
    assert deps.grupos[2]["disponibles"] == 30 and deps.grupos[6]["disponibles"] == 29

    s, mov = llamar("consultar_movimiento", evento(path={"id": c["folio"]}))
    assert s == 200 and mov["detalle"][0]["valorAnterior"] == "2" and mov["detalle"][0]["valorNuevo"] == "6"
    assert mov["responsable"] == {"idResponsable": ANA, "rol": "Alumno", "usuario": ANA}


def test_cambio_sin_inscripcion_anterior_es_409(entorno):
    s, c = mover("CAMBIO", {"idGrupo": 6, "idGrupoAnterior": 2})
    assert s == 409


def test_datos_incompletos_por_tipo(entorno):
    s, c = mover("BAJA", {"tipoBaja": "PARCIAL"})
    assert s == 400 and {e["campo"] for e in c["campos"]} == {"datos.motivo", "datos.idGrupo"}


def test_baja_parcial_pendiente_y_autorizada(entorno):
    repo, deps = entorno
    inscribir([1, 2])
    s, c = llamar("registrar_movimiento", evento_de_archivo("registrar_movimiento"))  # baja parcial del grupo 2
    assert s == 201 and c["estado"] == "PENDIENTE"
    folio = c["folio"]
    assert activas(repo) == [1, 2]  # todavía no se aplica

    s, pendientes = llamar("consultar_movimientos", evento(query={"estado": "PENDIENTE"}, **ADMIN))
    assert [m["folio"] for m in pendientes] == [folio]

    s, c = llamar("resolver_movimiento", evento("PATCH", path={"id": folio},
                                                  cuerpo={"decision": "AUTORIZADA", "observaciones": "Procede"}, **ADMIN))
    assert s == 200 and c == {"folio": folio, "estado": "APLICADA"}
    assert activas(repo) == [1] and deps.grupos[2]["disponibles"] == 30

    s, c = llamar("resolver_movimiento", evento("PATCH", path={"id": folio}, cuerpo={"decision": "RECHAZADA"}, **ADMIN))
    assert s == 409 and c["codigo"] == "MOVIMIENTO_NO_PENDIENTE"


def test_baja_definitiva_rechazada_no_cambia_nada(entorno):
    repo, _ = entorno
    inscribir([1, 2])
    _, c = mover("BAJA", {"tipoBaja": "DEFINITIVA", "motivo": "Cambio de ciudad"})
    s, r = llamar("resolver_movimiento", evento("PATCH", path={"id": c["folio"]}, cuerpo={"decision": "RECHAZADA"}, **ADMIN))
    assert r["estado"] == "RECHAZADA" and activas(repo) == [1, 2]


def test_solo_admin_resuelve_y_alumno_ve_solo_sus_movimientos(entorno):
    s, _ = llamar("resolver_movimiento", evento("PATCH", path={"id": "M-2027-1-000001"}, cuerpo={"decision": "RECHAZADA"}))
    assert s == 403
    inscribir([1])
    mover("BAJA", {"tipoBaja": "DEFINITIVA", "motivo": "Cambio de ciudad"})
    s, lista = llamar("consultar_movimientos", evento(query={"boleta": "2027630002"}))
    assert s == 200 and lista and all(m["boleta"] == "2027630001" for m in lista)
    s, lista = llamar("consultar_movimientos", evento(usuario="2027630002"))
    assert s == 200 and lista == []


def test_resolver_inexistente_es_404(entorno):
    s, c = llamar("resolver_movimiento", evento("PATCH", path={"id": "M-2027-1-999999"},
                                                  cuerpo={"decision": "AUTORIZADA"}, **ADMIN))
    assert s == 404 and c["codigo"] == "MOVIMIENTO_NO_ENCONTRADO"


def test_alumno_no_ve_movimiento_ajeno(entorno):
    inscribir([1])
    _, c = mover("ALTA", {"idGrupo": 2})
    s, _ = llamar("consultar_movimiento", evento(path={"id": c["folio"]}, usuario=LUIS))
    assert s == 404

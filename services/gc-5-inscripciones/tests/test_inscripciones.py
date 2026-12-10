"""Pruebas de elegibilidad, validación, inscripción, reinscripción y comprobante."""
import base64

from conftest import ANA, LUIS, MARTA, evento, evento_de_archivo, llamar


# ------------------------------------------------------------------ seguridad y entrada
def test_rol_no_permitido_da_403(entorno):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": ANA, "tipoProceso": "INSCRIPCION"},
                                                     grupos="[Docente]"))
    assert s == 403 and c["codigo"] == "SIN_PERMISO"


def test_alumno_no_puede_consultar_otra_boleta(entorno):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": LUIS, "tipoProceso": "INSCRIPCION"}))
    assert s == 403


def test_datos_invalidos_lista_todos_los_campos(entorno):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": "123", "periodo": "2027", "grupos": []}))
    assert s == 400 and c["codigo"] == "DATOS_INVALIDOS"
    assert {e["campo"] for e in c["campos"]} == {"boleta", "periodo", "grupos"}


# ------------------------------------------------------------------ elegibilidad
def test_elegibilidad_desde_archivo_de_evento(entorno):
    s, c = llamar("consultar_elegibilidad", evento_de_archivo("consultar_elegibilidad"))
    assert (s, c) == (200, {"esElegible": True, "motivo": None})


def test_elegibilidad_alumno_inexistente(entorno):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": "2027999999", "tipoProceso": "INSCRIPCION"},
                                                     grupos="[Administrador]", usuario="admin"))
    assert s == 404 and c["codigo"] == "ALUMNO_NO_ENCONTRADO"


def test_elegibilidad_situacion_no_permite(entorno):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": MARTA, "tipoProceso": "INSCRIPCION"}, usuario=MARTA))
    assert c == {"esElegible": False, "motivo": "SITUACION_NO_PERMITE"}


def test_elegibilidad_fuera_de_periodo(entorno):
    _, deps = entorno
    deps.periodo = None
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": ANA, "tipoProceso": "INSCRIPCION"}))
    assert c["motivo"] == "FUERA_DE_PERIODO"


def test_reinscripcion_sin_cita(entorno):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": ANA, "tipoProceso": "REINSCRIPCION"}))
    assert c == {"esElegible": False, "motivo": "SIN_CITA"}


def test_reinscripcion_con_cita(con_cita):
    s, c = llamar("consultar_elegibilidad", evento(query={"boleta": ANA, "tipoProceso": "REINSCRIPCION"}))
    assert c == {"esElegible": True, "motivo": None}


# ------------------------------------------------------------------ validación
def test_validacion_reporta_traslape_y_prerrequisito(entorno):
    cuerpo = {"boleta": ANA, "periodo": "2027-1", "grupos": [1, 3, 5], "tipoOperacion": "INSCRIPCION"}
    s, c = llamar("validar_seleccion", evento("POST", cuerpo=cuerpo))
    assert s == 200 and c["valido"] is False
    assert sorted(e["regla"] for e in c["errores"]) == ["PRERREQUISITO", "TRASLAPE"]


def test_validacion_grupo_inexistente_es_400(entorno):
    cuerpo = {"boleta": ANA, "periodo": "2027-1", "grupos": [99], "tipoOperacion": "INSCRIPCION"}
    s, c = llamar("validar_seleccion", evento("POST", cuerpo=cuerpo))
    assert s == 400


# ------------------------------------------------------------------ inscripción
def test_inscripcion_completa_y_consultas(entorno):
    _, deps = entorno
    s, c = llamar("realizar_inscripcion", evento_de_archivo("realizar_inscripcion"))
    assert s == 201 and c["estado"] == "CONFIRMADA" and c["folio"].startswith("I-2027-1-")
    assert deps.grupos[1]["disponibles"] == 29  # se apartó el cupo en GC-4

    s, lista = llamar("consultar_inscripciones", evento(query={"boleta": ANA}))
    assert s == 200 and [i["idGrupo"] for i in lista] == [1, 2]
    assert lista[0]["nombreAlumno"] == "Ana López Díaz" and lista[0]["fecha"].endswith("Z")

    # GC-6 (token M2M) pide la lista del grupo
    s, lista_grupo = llamar("consultar_inscripciones", evento(query={"idGrupo": "1"}, grupos=None, usuario=None))
    assert s == 200 and [i["boleta"] for i in lista_grupo] == [ANA]

    id_ = lista[0]["idInscripcion"]
    s, una = llamar("consultar_inscripcion", evento(path={"id": str(id_)}))
    assert s == 200 and una["idGrupo"] == 1
    s, _ = llamar("consultar_inscripcion", evento(path={"id": str(id_)}, usuario=LUIS))
    assert s == 404  # no es suya


def test_alumno_no_puede_listar_por_grupo(entorno):
    s, _ = llamar("consultar_inscripciones", evento(query={"idGrupo": "1"}))
    assert s == 403


def test_docente_solo_consulta_por_grupo(entorno):
    llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1]}))
    docente = {"usuario": "D000123", "grupos": "[Docente]"}
    s, c = llamar("consultar_inscripciones", evento(query={"boleta": ANA}, **docente))
    assert s == 403 and c["codigo"] == "SIN_PERMISO"
    s, lista = llamar("consultar_inscripciones", evento(query={"idGrupo": "1"}, **docente))
    assert s == 200 and [i["boleta"] for i in lista] == [ANA]
    s, lista = llamar("consultar_inscripciones", evento(query={"boleta": ANA}, usuario="A1", grupos="[Docente Administrador]"))
    assert s == 200 and len(lista) == 1  # si también es Administrador, sí puede


def test_docente_no_consulta_grupo_ajeno(entorno):
    docente = {"usuario": "D000123", "grupos": "[Docente]"}  # tiene asignados los grupos 1 y 2
    s, c = llamar("consultar_inscripciones", evento(query={"idGrupo": "3"}, **docente))
    assert s == 403 and c["codigo"] == "SIN_PERMISO"
    s, c = llamar("consultar_inscripciones", evento(query={"idGrupo": "1"}, usuario="D999", grupos="[Docente]"))
    assert s == 403  # docente sin asignaciones


def test_consultar_sin_filtros_es_400(entorno):
    s, _ = llamar("consultar_inscripciones", evento(query=None, grupos="[Administrador]"))
    assert s == 400


def test_inscripcion_sin_cupo_es_409(entorno):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [4]}))
    assert s == 409 and c["codigo"] == "VALIDACION_FALLIDA"  # la validación ya detecta CUPO


def test_sin_cupo_al_apartar_devuelve_los_ya_apartados(entorno):
    """Carrera: la validación vio cupo pero GC-4 responde 409 al descontar."""
    _, deps = entorno
    original = deps.ajustar_cupo

    def falla_en_grupo_2(id_grupo, operacion):
        if id_grupo == 2 and operacion == "DESCONTAR":
            from gc5.dependencias import SinCupo
            raise SinCupo(2)
        original(id_grupo, operacion)

    deps.ajustar_cupo = falla_en_grupo_2
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1, 2]}))
    assert s == 409 and c["codigo"] == "SIN_CUPO"
    assert deps.grupos[1]["disponibles"] == 30  # se devolvió el lugar del grupo 1


def test_doble_clic_no_duplica_la_inscripcion_ni_pierde_cupo(entorno, monkeypatch):
    """Carrera: las dos peticiones pasan la validación antes de que la otra escriba en la BD."""
    _, deps = entorno
    from gc5 import servicios
    original = servicios.validar_seleccion

    def ciega(*args, **kwargs):  # como si la otra petición todavía no hubiera escrito
        resultado, grupos = original(*args, **kwargs)
        return {**resultado, "valido": True, "errores": []}, grupos

    monkeypatch.setattr(servicios, "validar_seleccion", ciega)
    cuerpo = {"boleta": ANA, "periodo": "2027-1", "grupos": [1]}
    s1, _ = llamar("realizar_inscripcion", evento("POST", cuerpo=cuerpo))
    s2, c2 = llamar("realizar_inscripcion", evento("POST", cuerpo=cuerpo))
    assert (s1, s2) == (201, 409) and c2["codigo"] == "VALIDACION_FALLIDA"
    assert deps.grupos[1]["disponibles"] == 29  # el lugar del segundo intento se devolvió a GC-4
    s, lista = llamar("consultar_inscripciones", evento(query={"boleta": ANA}))
    assert [i["idGrupo"] for i in lista] == [1]


def test_mysql_llave_duplicada_se_convierte_en_409():
    import pymysql
    import pytest
    from gc5 import repositorio_mysql
    from gc5.repositorio_memoria import InscripcionDuplicada

    class Falso:
        revertida = False
        def rollback(self): self.revertida = True
        def close(self): pass

    t = repositorio_mysql._Transaccion()
    t.con = t.cur = Falso()
    error = pymysql.err.IntegrityError(1062, "Duplicate entry '2027630001-2027-1-C101' for key 'uq_insc_materia_activa'")
    with pytest.raises(InscripcionDuplicada):
        t.__exit__(type(error), error, None)
    assert t.con.revertida


def test_inscripcion_periodo_distinto_al_vigente(entorno):
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2026-2", "grupos": [1]}))
    assert s == 409 and c["campos"][0]["campo"] == "periodo"


def test_no_puede_inscribirse_dos_veces_al_mismo_grupo(entorno):
    llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1]}))
    s, c = llamar("realizar_inscripcion", evento("POST", cuerpo={"boleta": ANA, "periodo": "2027-1", "grupos": [1]}))
    assert s == 409 and c["codigo"] == "VALIDACION_FALLIDA"


# ------------------------------------------------------------------ reinscripción y comprobante
def test_reinscripcion_y_comprobante(con_cita):
    repo, _ = con_cita
    s, c = llamar("realizar_reinscripcion", evento_de_archivo("realizar_reinscripcion"))
    assert s == 201 and c["folio"].startswith("R-2027-1-")
    folio = c["folio"]
    assert repo.obtener_cita(LUIS, "2027-1")["estado"] == "UTILIZADA"

    s, r = llamar("descargar_comprobante", evento(query={"boleta": LUIS}, path={"id": folio}, usuario=LUIS))
    assert s == 200 and r["headers"]["Content-Type"] == "application/pdf" and r["isBase64Encoded"]
    contenido = base64.b64decode(r["body"])
    assert contenido.startswith(b"%PDF-1.4") and contenido.rstrip().endswith(b"%%EOF")

    # con la cita ya usada no puede reinscribirse otra vez
    s, c = llamar("realizar_reinscripcion", evento("POST", cuerpo={"boleta": LUIS, "periodo": "2027-1", "grupos": [6]},
                                                     usuario=LUIS))
    assert s == 409 and c["campos"][0]["mensaje"] == "CITA_NO_VIGENTE"


def test_comprobante_de_otro_alumno_es_403(con_cita):
    _, c = llamar("realizar_reinscripcion", evento("POST", cuerpo={"boleta": LUIS, "periodo": "2027-1", "grupos": [2]},
                                                     usuario=LUIS))
    s, r = llamar("descargar_comprobante", evento(query={"boleta": ANA}, path={"id": c["folio"]}, grupos="[Administrador]"))
    assert s == 403


def test_comprobante_inexistente_es_404(entorno):
    s, c = llamar("descargar_comprobante", evento(query={"boleta": ANA}, path={"id": "R-2027-1-999999"}))
    assert s == 404 and c["codigo"] == "REINSCRIPCION_NO_ENCONTRADA"


def test_error_inesperado_da_500_sin_detalles(entorno):
    repo, _ = entorno
    repo.listar_inscripciones = lambda **kw: 1 / 0
    s, c = llamar("consultar_inscripciones", evento(query={"boleta": ANA}))
    assert s == 500 and c["codigo"] == "ERROR_INTERNO"

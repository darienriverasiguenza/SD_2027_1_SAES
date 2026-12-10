"""Pruebas de la Lambda GC-2 sin AWS: la BD y Cognito son simulados.

Correr desde services/gc-2-alumnos:   python -m unittest discover -s tests -v
"""
import json
import os
import sys
import unittest
from contextlib import contextmanager
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))

import app  # noqa: E402


def evento(nombre, **cambios):
    with open(os.path.join(os.path.dirname(AQUI), "events", nombre), encoding="utf-8") as f:
        e = json.load(f)
    if "body" in cambios:
        e["body"] = json.dumps(cambios.pop("body"))
    e.update(cambios)
    return e


class RepoFalso:
    """BD en memoria con el mismo comportamiento transaccional (rollback si algo falla)."""

    def __init__(self):
        self.alumnos = {}  # boleta -> dict
        self.historial_filas = []
        self.consecutivo = {}
        self.documentos_por_id = {}  # documento_id -> (alumno_id, tipo)
        self.commits = 0
        self.rollbacks = 0

    @contextmanager
    def transaccion(self):
        import copy

        respaldo = copy.deepcopy((self.alumnos, self.historial_filas, self.consecutivo, self.documentos_por_id))
        try:
            yield
            self.commits += 1
        except Exception:
            self.alumnos, self.historial_filas, self.consecutivo, self.documentos_por_id = respaldo
            self.rollbacks += 1
            raise

    def _por_id(self, alumno_id):
        return next(a for a in self.alumnos.values() if a["id"] == alumno_id)

    def correo_de_otro(self, correo, alumno_id):
        return any(a["correo"] == correo and a["id"] != alumno_id for a in self.alumnos.values())

    def curp_de_otro(self, curp, alumno_id):
        return any(a["curp"] == curp and a["id"] != alumno_id for a in self.alumnos.values())

    def actualizar_datos(self, alumno_id, datos):
        self._por_id(alumno_id).update(datos)

    def guardar_domicilio(self, alumno_id, domicilio):
        self._por_id(alumno_id)["domicilio"] = dict(domicilio)

    def documentos(self, alumno_id):
        return [{"id": i, "tipo_documento": t} for i, (a, t) in sorted(self.documentos_por_id.items())
                if a == alumno_id]

    def documentos_de_otro(self, ids, alumno_id):
        return [i for i in ids if i in self.documentos_por_id and self.documentos_por_id[i][0] != alumno_id]

    def reemplazar_documentos(self, alumno_id, documentos):
        self.documentos_por_id = {i: v for i, v in self.documentos_por_id.items() if v[0] != alumno_id}
        for d in documentos:
            nuevo = d["documento_id"] or max(self.documentos_por_id, default=0) + 1  # AUTO_INCREMENT
            self.documentos_por_id[nuevo] = (alumno_id, d["tipo_documento"])

    def existe_curp(self, curp):
        return any(a["curp"] == curp for a in self.alumnos.values())

    def existe_correo(self, correo):
        return any(a["correo"] == correo for a in self.alumnos.values())

    def siguiente_boleta(self, anio):
        self.consecutivo[anio] = self.consecutivo.get(anio, 0) + 1
        return f"{anio}35{self.consecutivo[anio]:04d}"

    def insertar_alumno(self, datos, boleta, situacion, fecha):
        alumno_id = len(self.alumnos) + 1
        self.alumnos[boleta] = dict(datos, id=alumno_id, boleta=boleta, situacion_actual=situacion,
                                    fecha_registro=fecha.replace(tzinfo=None), telefono=None,
                                    domicilio=None)
        return alumno_id

    def buscar_alumnos(self, limite, boleta=None, curp=None, palabras=None):
        def coincide(a):
            if boleta:
                return a["boleta"] == boleta
            if curp:
                return a["curp"] == curp
            completo = " ".join(filter(None, (a["nombre"], a["primer_apellido"], a["segundo_apellido"])))
            return all(p.lower() in completo.lower() for p in palabras)

        return [dict(a) for a in self.alumnos.values() if coincide(a)][:limite]

    def obtener_alumno(self, boleta, bloquear=False):
        import copy

        a = self.alumnos.get(boleta)
        return copy.deepcopy(a) if a else None

    def insertar_historial(self, alumno_id, anterior, nueva, motivo, fecha, cambiado_por):
        self.historial_filas.append(
            {"alumno_id": alumno_id, "situacionAnterior": anterior, "situacionNueva": nueva,
             "motivo": motivo, "fechaCambio": fecha, "cambiadoPor": cambiado_por}
        )
        return len(self.historial_filas)

    def bloquear_alumno(self, boleta):
        a = self.alumnos.get(boleta)
        return {"id": a["id"], "situacion_actual": a["situacion_actual"]} if a else None

    def actualizar_situacion(self, alumno_id, situacion):
        for a in self.alumnos.values():
            if a["id"] == alumno_id:
                a["situacion_actual"] = situacion

    def historial(self, alumno_id):
        return [{k: v for k, v in h.items() if k != "alumno_id"}
                for h in self.historial_filas if h["alumno_id"] == alumno_id]


class CognitoFalso:
    def __init__(self, fallar_al_crear=False):
        self.usuarios = {}  # boleta -> {"activo": bool, "correo": str}
        self.fallar_al_crear = fallar_al_crear

    def crear_alumno(self, boleta, correo, nombre, apellidos):
        if self.fallar_al_crear:
            raise RuntimeError("Cognito no disponible")
        self.usuarios[boleta] = {"activo": True, "correo": correo, "grupo": "Alumno"}

    def desactivar(self, boleta):
        self.usuarios[boleta]["activo"] = False

    def activar(self, boleta):
        self.usuarios[boleta]["activo"] = True

    def eliminar(self, boleta):
        self.usuarios.pop(boleta, None)

    def actualizar_atributos(self, boleta, correo, nombre, apellidos):
        self.usuarios[boleta].update(correo=correo, nombre=nombre, apellidos=apellidos)


class BaseGc2(unittest.TestCase):
    def setUp(self):
        self.repo = RepoFalso()
        self.cognito = CognitoFalso()
        parche = mock.patch.object(app, "_dependencias", lambda: {"repo": self.repo, "cognito": self.cognito})
        parche.start()
        self.addCleanup(parche.stop)

    def llamar(self, ev):
        r = app.handler(ev)
        return r["statusCode"], json.loads(r["body"])


class TestRoles(BaseGc2):
    """Lo que pidió GC-1: solo un Administrador da de alta y de baja."""

    def test_administrador_puede_dar_de_alta(self):
        estado, cuerpo = self.llamar(evento("registrar-administrador.json"))
        self.assertEqual(estado, 201)
        self.assertEqual(cuerpo["boleta"][4:6], "35")

    def test_alumno_no_puede_dar_de_alta(self):
        estado, cuerpo = self.llamar(evento("registrar-alumno.json"))
        self.assertEqual((estado, cuerpo["codigo"]), (403, "SIN_PERMISO"))
        self.assertEqual(self.repo.alumnos, {})

    def test_docente_no_puede_dar_de_alta(self):
        estado, cuerpo = self.llamar(evento("registrar-docente.json"))
        self.assertEqual((estado, cuerpo["codigo"]), (403, "SIN_PERMISO"))

    def test_sin_rol_no_puede_dar_de_alta(self):
        estado, _ = self.llamar(evento("registrar-sin-rol.json"))
        self.assertEqual(estado, 403)

    def test_alumno_no_puede_dar_de_baja(self):
        estado, cuerpo = self.llamar(evento("baja-alumno.json"))
        self.assertEqual((estado, cuerpo["codigo"]), (403, "SIN_PERMISO"))

    def test_grupos_como_lista(self):
        ev = evento("registrar-administrador.json")
        ev["requestContext"]["authorizer"]["jwt"]["claims"]["cognito:groups"] = ["Administrador"]
        self.assertEqual(self.llamar(ev)[0], 201)

    def test_ruta_inexistente(self):
        self.assertEqual(self.llamar(evento("registrar-administrador.json", routeKey="DELETE /x"))[0], 404)

    def test_docente_no_puede_buscar(self):
        ev = evento("registrar-docente.json", routeKey="GET /api/v1/alumnos")
        self.assertEqual(self.llamar(ev)[0], 403)


class TestUnaLambdaPorEndpoint(BaseGc2):
    """Cada handler del template atiende SOLO su endpoint, aunque el evento diga otra ruta."""

    HANDLERS = {
        "registrar_alumno": "POST /api/v1/alumnos",
        "consultar_alumnos": "GET /api/v1/alumnos",
        "consultar_alumno": "GET /api/v1/alumnos/{boleta}",
        "actualizar_alumno": "PUT /api/v1/alumnos/{boleta}",
        "consultar_expediente": "GET /api/v1/alumnos/{boleta}/expediente",
        "actualizar_situacion": "PATCH /api/v1/alumnos/{boleta}/situacion",
        "consultar_avisos": "GET /api/v1/alumnos/{boleta}/avisos",
    }

    def test_hay_un_handler_por_cada_ruta_del_contrato(self):
        self.assertEqual(set(self.HANDLERS.values()), set(app.OPERACIONES))
        for nombre in self.HANDLERS:
            self.assertTrue(callable(getattr(app, nombre)), nombre)

    def test_cada_handler_usa_su_operacion(self):
        # Un docente recibe 403 en todas: prueba que cada handler aplica los x-roles de SU ruta.
        for nombre in self.HANDLERS:
            r = getattr(app, nombre)(evento("registrar-docente.json"))
            self.assertEqual(r["statusCode"], 403, nombre)

    def test_handler_de_registro_ignora_la_ruta_del_evento(self):
        ev = evento("registrar-administrador.json", routeKey="PATCH /api/v1/alumnos/{boleta}/situacion")
        self.assertEqual(app.registrar_alumno(ev)["statusCode"], 201)

    def test_handler_de_busqueda_no_da_de_alta(self):
        r = app.consultar_alumnos(evento("registrar-administrador.json"))  # trae cuerpo de alta, sin criterio
        self.assertEqual(json.loads(r["body"])["codigo"], "DATOS_INVALIDOS")
        self.assertEqual(self.repo.alumnos, {})


class TestExpediente(BaseGc2):
    def setUp(self):
        super().setUp()
        self.ana = self.llamar(evento("registrar-administrador.json"))[1]["boleta"]

    def expediente(self, boleta, grupos="[Administrador]", username="admin.prueba"):
        ev = evento("registrar-administrador.json", routeKey="GET /api/v1/alumnos/{boleta}/expediente")
        ev["body"] = None
        ev["requestContext"]["authorizer"]["jwt"]["claims"] = {"username": username, "cognito:groups": grupos}
        ev["pathParameters"] = {"boleta": boleta}
        return self.llamar(ev)

    def test_expediente_sin_documentos(self):
        estado, e = self.expediente(self.ana)
        self.assertEqual(estado, 200)
        self.assertEqual(e["documentos"], [])
        self.assertEqual(len(e["documentosFaltantes"]), 5)
        self.assertFalse(e["expedienteCompleto"])
        self.assertEqual(e["calificaciones"], [])
        self.assertEqual((e["boleta"], e["situacionActual"]), (self.ana, "REGULAR"))

    def test_expediente_con_documentos_y_faltantes(self):
        self.repo.reemplazar_documentos(1, [{"documento_id": 7, "tipo_documento": "CURP"},
                                            {"documento_id": 8, "tipo_documento": "FOTOGRAFIA"}])
        _, e = self.expediente(self.ana)
        self.assertEqual(e["documentos"], [{"documentoId": 7, "tipoDocumento": "CURP"},
                                           {"documentoId": 8, "tipoDocumento": "FOTOGRAFIA"}])
        self.assertEqual(e["documentosFaltantes"],
                         ["ACTA_NACIMIENTO", "CERTIFICADO_BACHILLERATO", "COMPROBANTE_DOMICILIO"])

    def test_expediente_completo(self):
        tipos = ["ACTA_NACIMIENTO", "CURP", "CERTIFICADO_BACHILLERATO", "COMPROBANTE_DOMICILIO", "FOTOGRAFIA"]
        self.repo.reemplazar_documentos(1, [{"documento_id": i + 1, "tipo_documento": t} for i, t in enumerate(tipos)])
        _, e = self.expediente(self.ana)
        self.assertEqual((e["documentosFaltantes"], e["expedienteCompleto"]), ([], True))

    def test_solo_administrador(self):
        self.assertEqual(self.expediente(self.ana, grupos="[Alumno]", username=self.ana)[0], 403)
        self.assertEqual(self.expediente(self.ana, grupos="[Docente]")[0], 403)

    def test_alumno_inexistente_o_boleta_mal(self):
        self.assertEqual(self.expediente("2027359999")[1]["codigo"], "ALUMNO_NO_ENCONTRADO")
        self.assertEqual(self.expediente("abc")[0], 404)


class TestRegistrarAlumno(BaseGc2):
    def test_alta_crea_alumno_historial_y_usuario_cognito(self):
        estado, cuerpo = self.llamar(evento("registrar-administrador.json"))
        self.assertEqual(estado, 201)
        self.assertEqual(set(cuerpo), {"id", "boleta", "situacionActual", "fechaRegistro"})
        self.assertEqual(cuerpo["situacionActual"], "REGULAR")
        self.assertTrue(cuerpo["fechaRegistro"].endswith("Z"))
        boleta = cuerpo["boleta"]
        self.assertRegex(boleta, r"^\d{10}$")
        self.assertEqual(self.repo.historial_filas[0]["situacionAnterior"], None)
        self.assertEqual(self.repo.historial_filas[0]["cambiadoPor"], "admin.prueba")
        self.assertEqual(self.cognito.usuarios[boleta]["grupo"], "Alumno")

    def test_boletas_consecutivas(self):
        b1 = self.llamar(evento("registrar-administrador.json"))[1]["boleta"]
        otro = {"nombre": "Luis", "primerApellido": "Mora", "curp": "MOLU040202HDFRSSA2",
                "fechaNacimiento": "2004-02-02", "correo": "luis@ejemplo.com"}
        b2 = self.llamar(evento("registrar-administrador.json", body=otro))[1]["boleta"]
        self.assertEqual(int(b2) - int(b1), 1)

    def test_curp_duplicada(self):
        self.llamar(evento("registrar-administrador.json"))
        estado, cuerpo = self.llamar(evento("registrar-administrador.json"))
        self.assertEqual((estado, cuerpo["codigo"]), (409, "ALUMNO_DUPLICADO"))
        self.assertEqual(len(self.repo.alumnos), 1)

    def test_correo_duplicado(self):
        self.llamar(evento("registrar-administrador.json"))
        otro = {"nombre": "Luis", "primerApellido": "Mora", "curp": "MOLU040202HDFRSSA2",
                "fechaNacimiento": "2004-02-02", "correo": "ANA.LOPEZ@ejemplo.com"}
        estado, cuerpo = self.llamar(evento("registrar-administrador.json", body=otro))
        self.assertEqual((estado, cuerpo["codigo"]), (409, "CORREO_DUPLICADO"))

    def test_datos_invalidos_lista_cada_campo(self):
        malo = {"nombre": "", "primerApellido": "X", "curp": "ABC", "fechaNacimiento": "2999-01-01",
                "correo": "no-es-correo"}
        estado, cuerpo = self.llamar(evento("registrar-administrador.json", body=malo))
        self.assertEqual((estado, cuerpo["codigo"]), (400, "DATOS_INVALIDOS"))
        self.assertEqual({c["campo"] for c in cuerpo["campos"]},
                         {"nombre", "curp", "fechaNacimiento", "correo"})

    def test_cuerpo_que_no_es_json(self):
        ev = evento("registrar-administrador.json")
        ev["body"] = "esto no es json"
        self.assertEqual(self.llamar(ev)[0], 400)

    def test_si_cognito_falla_no_se_guarda_nada(self):
        self.cognito.fallar_al_crear = True
        estado, cuerpo = self.llamar(evento("registrar-administrador.json"))
        self.assertEqual((estado, cuerpo["codigo"]), (500, "ERROR_INTERNO"))
        self.assertEqual(self.repo.alumnos, {})
        self.assertEqual(self.repo.historial_filas, [])

    def test_si_la_bd_falla_despues_se_borra_de_cognito(self):
        original = self.repo.transaccion

        @contextmanager
        def falla_al_confirmar():
            with original():
                yield
                raise RuntimeError("se cayó la BD al hacer commit")

        self.repo.transaccion = falla_al_confirmar
        estado, _ = self.llamar(evento("registrar-administrador.json"))
        self.assertEqual(estado, 500)
        self.assertEqual(self.cognito.usuarios, {})


class TestBaja(BaseGc2):
    def setUp(self):
        super().setUp()
        self.boleta = self.llamar(evento("registrar-administrador.json"))[1]["boleta"]

    def baja(self, situacion="BAJA_DEFINITIVA", motivo="Solicitud del alumno", boleta=None):
        boleta = boleta or self.boleta
        return self.llamar(evento("baja-administrador.json",
                                  pathParameters={"boleta": boleta},
                                  body={"situacionNueva": situacion, "motivo": motivo}))

    def test_baja_definitiva_desactiva_en_cognito(self):
        estado, cuerpo = self.baja()
        self.assertEqual(estado, 200)
        self.assertEqual((cuerpo["situacionAnterior"], cuerpo["situacionActual"]),
                         ("REGULAR", "BAJA_DEFINITIVA"))
        self.assertEqual(len(cuerpo["historial"]), 2)
        self.assertFalse(self.cognito.usuarios[self.boleta]["activo"])

    def test_baja_temporal_no_desactiva_en_cognito(self):
        estado, _ = self.baja("BAJA_TEMPORAL")
        self.assertEqual(estado, 200)
        self.assertTrue(self.cognito.usuarios[self.boleta]["activo"])

    def test_desde_baja_definitiva_no_hay_cambios(self):
        self.baja()
        estado, cuerpo = self.baja("REGULAR")
        self.assertEqual((estado, cuerpo["codigo"]), (400, "CAMBIO_NO_PERMITIDO"))

    def test_misma_situacion_no_permitida(self):
        estado, cuerpo = self.baja("REGULAR")
        self.assertEqual((estado, cuerpo["codigo"]), (400, "CAMBIO_NO_PERMITIDO"))

    def test_alumno_inexistente(self):
        estado, cuerpo = self.baja(boleta="2027359999")
        self.assertEqual((estado, cuerpo["codigo"]), (404, "ALUMNO_NO_ENCONTRADO"))

    def test_boleta_mal_formada(self):
        self.assertEqual(self.baja(boleta="abc")[0], 404)

    def test_motivo_corto_o_situacion_invalida(self):
        estado, cuerpo = self.baja("EXPULSADO", "no")
        self.assertEqual((estado, cuerpo["codigo"]), (400, "DATOS_INVALIDOS"))
        self.assertEqual({c["campo"] for c in cuerpo["campos"]}, {"situacionNueva", "motivo"})


def evento_get(grupos, username, ruta, boleta=None, criterio=None):
    ev = evento("registrar-administrador.json", routeKey=f"GET {ruta}", body=None)
    ev["body"] = None
    ev["requestContext"]["authorizer"]["jwt"]["claims"] = {"username": username, "cognito:groups": grupos}
    ev["pathParameters"] = {"boleta": boleta} if boleta else None
    ev["queryStringParameters"] = {"criterio": criterio} if criterio is not None else None
    return ev


class TestConsultas(BaseGc2):
    def setUp(self):
        super().setUp()
        self.ana = self.llamar(evento("registrar-administrador.json"))[1]["boleta"]
        luis = {"nombre": "Luis", "primerApellido": "Mora", "segundoApellido": "Lopez",
                "curp": "MOLU040202HDFRSSA2", "fechaNacimiento": "2004-02-02", "correo": "luis@ejemplo.com"}
        self.luis = self.llamar(evento("registrar-administrador.json", body=luis))[1]["boleta"]

    def buscar(self, criterio, grupos="[Administrador]"):
        return self.llamar(evento_get(grupos, "admin.prueba", "/api/v1/alumnos", criterio=criterio))

    def consultar(self, boleta, grupos="[Administrador]", username="admin.prueba"):
        return self.llamar(evento_get(grupos, username, "/api/v1/alumnos/{boleta}", boleta=boleta))

    # --- Buscar alumnos ---
    def test_buscar_por_boleta(self):
        estado, lista = self.buscar(self.luis)
        self.assertEqual((estado, [a["boleta"] for a in lista]), (200, [self.luis]))
        self.assertEqual(set(lista[0]), {"id", "boleta", "nombre", "primerApellido", "segundoApellido",
                                         "curp", "situacionActual"})

    def test_buscar_por_curp_en_minusculas(self):
        estado, lista = self.buscar("lora050101mdfpzna1")
        self.assertEqual([a["boleta"] for a in lista], [self.ana])

    def test_buscar_por_nombre_parcial_varias_palabras(self):
        self.assertEqual(len(self.buscar("lopez")[1]), 2)       # Ana Lopez y Luis Mora Lopez
        self.assertEqual([a["boleta"] for a in self.buscar("luis lop")[1]], [self.luis])

    def test_buscar_sin_resultados_regresa_lista_vacia(self):
        self.assertEqual(self.buscar("Zacarias"), (200, []))

    def test_buscar_criterio_corto_o_faltante(self):
        self.assertEqual(self.buscar("a")[1]["codigo"], "DATOS_INVALIDOS")
        self.assertEqual(self.buscar(None)[0], 400)

    def test_alumno_no_puede_buscar(self):
        self.assertEqual(self.buscar("lopez", grupos="[Alumno]")[0], 403)

    # --- Consultar alumno ---
    def test_admin_consulta_ficha_completa(self):
        estado, a = self.consultar(self.ana)
        self.assertEqual(estado, 200)
        self.assertEqual((a["boleta"], a["correo"], a["fechaNacimiento"]),
                         (self.ana, "ana.lopez@ejemplo.com", "2005-01-01"))
        self.assertEqual(a["historialSituacion"][0]["situacionNueva"], "REGULAR")
        self.assertTrue(a["fechaRegistro"].endswith("Z"))
        self.assertNotIn("domicilio", a)  # todavía no tiene domicilio registrado

    def test_alumno_consulta_su_propia_ficha(self):
        estado, a = self.consultar(self.ana, grupos="[Alumno]", username=self.ana)
        self.assertEqual((estado, a["boleta"]), (200, self.ana))

    def test_alumno_no_puede_ver_a_otro_alumno(self):
        estado, cuerpo = self.consultar(self.luis, grupos="[Alumno]", username=self.ana)
        self.assertEqual((estado, cuerpo["codigo"]), (404, "ALUMNO_NO_ENCONTRADO"))

    def test_docente_no_puede_consultar(self):
        self.assertEqual(self.consultar(self.ana, grupos="[Docente]")[0], 403)

    def test_boleta_inexistente_o_mal_formada(self):
        self.assertEqual(self.consultar("2027359999")[0], 404)
        self.assertEqual(self.consultar("abc")[0], 404)


DOMICILIO = {"calle": "Av. IPN", "numeroExterior": "2080", "colonia": "Zacatenco", "codigoPostal": "07738",
             "municipioAlcaldia": "Gustavo A. Madero", "entidad": "CDMX"}


class TestActualizar(BaseGc2):
    def setUp(self):
        super().setUp()
        self.ana = self.llamar(evento("registrar-administrador.json"))[1]["boleta"]
        luis = {"nombre": "Luis", "primerApellido": "Mora", "curp": "MOLU040202HDFRSSA2",
                "fechaNacimiento": "2004-02-02", "correo": "luis@ejemplo.com"}
        self.luis = self.llamar(evento("registrar-administrador.json", body=luis))[1]["boleta"]

    def put(self, boleta, cuerpo, grupos="[Administrador]", username="admin.prueba"):
        ev = evento("registrar-administrador.json", routeKey="PUT /api/v1/alumnos/{boleta}", body=cuerpo)
        ev["requestContext"]["authorizer"]["jwt"]["claims"] = {"username": username, "cognito:groups": grupos}
        ev["pathParameters"] = {"boleta": boleta}
        return self.llamar(ev)

    def como_ana(self, boleta, cuerpo):
        return self.put(boleta, cuerpo, grupos="[Alumno]", username=self.ana)

    # --- Alumno ---
    def test_alumno_actualiza_su_contacto(self):
        estado, r = self.como_ana(self.ana, {"telefono": "5512345678", "domicilio": DOMICILIO})
        self.assertEqual(estado, 200)
        self.assertEqual(set(r), {"id", "boleta", "correo", "telefono", "domicilio"})  # solo contacto
        self.assertEqual((r["telefono"], r["domicilio"]["codigoPostal"]), ("5512345678", "07738"))

    def test_alumno_cambia_correo_y_se_actualiza_en_cognito(self):
        self.assertEqual(self.como_ana(self.ana, {"correo": "Nuevo@Ejemplo.com"})[0], 200)
        self.assertEqual(self.cognito.usuarios[self.ana]["correo"], "nuevo@ejemplo.com")

    def test_alumno_no_puede_cambiar_datos_personales(self):
        estado, r = self.como_ana(self.ana, {"nombre": "Otra", "correo": "x@ejemplo.com"})
        self.assertEqual((estado, r["codigo"]), (400, "DATOS_INVALIDOS"))
        self.assertEqual(r["campos"], [{"campo": "nombre", "mensaje": "Tu rol no puede modificar este campo."}])
        self.assertEqual(self.repo.alumnos[self.ana]["correo"], "ana.lopez@ejemplo.com")  # nada cambió

    def test_alumno_no_puede_editar_a_otro(self):
        estado, r = self.como_ana(self.luis, {"telefono": "5512345678"})
        self.assertEqual((estado, r["codigo"]), (404, "ALUMNO_NO_ENCONTRADO"))

    def test_docente_no_puede_actualizar(self):
        self.assertEqual(self.put(self.ana, {"telefono": "5512345678"}, grupos="[Docente]")[0], 403)

    # --- Administrador ---
    def test_admin_actualiza_datos_y_recibe_ficha_completa(self):
        estado, r = self.put(self.ana, {"nombre": "Ana María", "segundoApellido": None, "telefono": "5500000000"})
        self.assertEqual(estado, 200)
        self.assertEqual((r["nombre"], r["segundoApellido"], r["telefono"]), ("Ana María", None, "5500000000"))
        self.assertIn("historialSituacion", r)
        self.assertEqual(self.cognito.usuarios[self.ana]["nombre"], "Ana María")

    def test_solo_cambia_lo_enviado(self):
        self.put(self.ana, {"telefono": "5500000000"})
        a = self.repo.alumnos[self.ana]
        self.assertEqual((a["nombre"], a["correo"], a["telefono"]), ("Ana", "ana.lopez@ejemplo.com", "5500000000"))

    def test_correo_de_otro_alumno(self):
        estado, r = self.put(self.ana, {"correo": "luis@ejemplo.com"})
        self.assertEqual((estado, r["codigo"], r["campos"][0]["campo"]), (400, "DATOS_INVALIDOS", "correo"))

    def test_curp_de_otro_alumno(self):
        estado, r = self.put(self.ana, {"curp": "molu040202hdfrssa2"})
        self.assertEqual((estado, r["campos"][0]["campo"]), (400, "curp"))

    def test_mismo_correo_que_ya_tiene_no_es_error(self):
        self.assertEqual(self.put(self.ana, {"correo": "ana.lopez@ejemplo.com"})[0], 200)

    def test_admin_registra_documentos(self):
        docs = {"documentos": [{"documentoId": 10, "tipoDocumento": "CURP"},
                               {"documentoId": 11, "tipoDocumento": "FOTOGRAFIA"}]}
        self.assertEqual(self.put(self.ana, {"expediente": docs})[0], 200)
        self.assertEqual(sorted(t for _, t in self.repo.documentos_por_id.values()), ["CURP", "FOTOGRAFIA"])
        # la lista nueva reemplaza la anterior
        self.put(self.ana, {"expediente": {"documentos": [{"documentoId": 12, "tipoDocumento": "CURP"}]}})
        self.assertEqual(list(self.repo.documentos_por_id), [12])

    def test_admin_registra_documentos_nuevos_sin_id(self):
        docs = {"documentos": [{"documentoId": 10, "tipoDocumento": "CURP"}, {"tipoDocumento": "FOTOGRAFIA"}]}
        self.assertEqual(self.put(self.ana, {"expediente": docs})[0], 200)
        self.assertEqual(self.repo.documentos_por_id, {10: (self.repo.documentos_por_id[10][0], "CURP"),
                                                       11: (self.repo.documentos_por_id[10][0], "FOTOGRAFIA")})

    def test_documento_de_otro_alumno(self):
        self.put(self.luis, {"expediente": {"documentos": [{"documentoId": 10, "tipoDocumento": "CURP"}]}})
        estado, r = self.put(self.ana, {"expediente": {"documentos": [{"documentoId": 10, "tipoDocumento": "CURP"}]}})
        self.assertEqual((estado, r["campos"][0]["campo"]), (400, "expediente.documentos"))

    def test_documentos_invalidos_o_repetidos(self):
        docs = {"documentos": [{"documentoId": 1, "tipoDocumento": "CURP"},
                               {"documentoId": 1, "tipoDocumento": "CURP"},
                               {"documentoId": -5, "tipoDocumento": "PASAPORTE"}]}
        estado, r = self.put(self.ana, {"expediente": docs})
        self.assertEqual(estado, 400)
        self.assertEqual({c["campo"] for c in r["campos"]},
                         {"expediente.documentos[1].documentoId", "expediente.documentos[1].tipoDocumento",
                          "expediente.documentos[2].documentoId", "expediente.documentos[2].tipoDocumento"})

    def test_domicilio_incompleto_o_mal(self):
        estado, r = self.put(self.ana, {"domicilio": {"calle": "X", "codigoPostal": "123", "piso": 3}})
        campos = {c["campo"] for c in r["campos"]}
        self.assertEqual(estado, 400)
        self.assertTrue({"domicilio.numeroExterior", "domicilio.codigoPostal", "domicilio.piso"} <= campos)

    def test_cuerpo_vacio_campo_desconocido_y_telefono_mal(self):
        self.assertEqual(self.put(self.ana, {})[1]["campos"][0]["campo"], "cuerpo")
        self.assertEqual(self.put(self.ana, {"edad": 20})[1]["campos"][0]["mensaje"], "Campo desconocido.")
        self.assertEqual(self.put(self.ana, {"telefono": "55-1234"})[1]["campos"][0]["campo"], "telefono")

    def test_alumno_inexistente(self):
        self.assertEqual(self.put("2027359999", {"telefono": "5500000000"})[0], 404)

    def test_si_falla_la_bd_se_revierte_cognito(self):
        original = self.repo.transaccion

        @contextmanager
        def falla_al_confirmar():
            with original():
                yield
                raise RuntimeError("se cayó la BD al hacer commit")

        self.repo.transaccion = falla_al_confirmar
        self.assertEqual(self.put(self.ana, {"correo": "otro@ejemplo.com"})[0], 500)
        self.assertEqual(self.cognito.usuarios[self.ana]["correo"], "ana.lopez@ejemplo.com")
        self.assertEqual(self.repo.alumnos[self.ana]["correo"], "ana.lopez@ejemplo.com")


def token_falso(grupos, username="prueba"):
    """JWT sin firma válida, como los que se usan con sam local start-api."""
    import base64

    def b64(d):
        return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")

    return f"{b64({'alg': 'none'})}.{b64({'username': username, 'cognito:groups': grupos})}.firma"


def evento_sin_authorizer(grupos):
    ev = evento("registrar-administrador.json")
    ev["requestContext"].pop("authorizer")
    ev["headers"]["Authorization"] = "Bearer " + token_falso(grupos)
    return ev


class TestSamLocal(BaseGc2):
    def test_en_sam_local_lee_el_rol_del_token(self):
        with mock.patch.dict(os.environ, {"AWS_SAM_LOCAL": "true"}):
            self.assertEqual(self.llamar(evento_sin_authorizer(["Administrador"]))[0], 201)
            self.assertEqual(self.llamar(evento_sin_authorizer(["Docente"]))[0], 403)

    def test_en_aws_se_ignora_el_token_del_header(self):
        """Seguridad: fuera de sam local, un token inventado no da ningún rol."""
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AWS_SAM_LOCAL", None)
            self.assertEqual(self.llamar(evento_sin_authorizer(["Administrador"]))[0], 403)

    def test_el_authorizer_tiene_prioridad(self):
        ev = evento("registrar-docente.json")
        ev["headers"]["Authorization"] = "Bearer " + token_falso(["Administrador"])
        with mock.patch.dict(os.environ, {"AWS_SAM_LOCAL": "true"}):
            self.assertEqual(self.llamar(ev)[0], 403)


class TestSinBaseDeDatos(unittest.TestCase):
    """Con las dependencias reales: 400 y 403 no deben tocar la BD ni Cognito."""

    def test_datos_invalidos_no_conecta_a_la_bd(self):
        ev = evento("registrar-administrador.json", body={"nombre": ""})
        with mock.patch.object(app, "_repo_real", side_effect=AssertionError("no debía conectar")), \
             mock.patch.object(app, "_cognito_real", side_effect=AssertionError("no debía conectar")):
            self.assertEqual(app.handler(ev)["statusCode"], 400)

    def test_sin_bd_el_alta_valida_responde_500(self):
        with mock.patch.object(app, "_repo_real", side_effect=RuntimeError("BD apagada")):
            r = app.handler(evento("registrar-administrador.json"))
        self.assertEqual((r["statusCode"], json.loads(r["body"])["codigo"]), (500, "ERROR_INTERNO"))


if __name__ == "__main__":
    unittest.main()

"""Repositorio sobre MariaDB (esquema gc5 en RDS). Mismos métodos que RepositorioMemoria.

Conexión:
  - host/usuario/contraseña se leen de SSM Parameter Store (/saes/db/host, /user, /password).
    Para correrlo en tu máquina puedes usar variables DB_HOST, DB_USER, DB_PASSWORD (.env).
  - La conexión se guarda en una variable global: Lambda reutiliza el mismo proceso entre
    invocaciones ("warm start"), así no se abre una conexión nueva en cada petición.
  - RDS exige SSL (require_secure_transport=1).
"""
import json
import os
import ssl

import pymysql
import pymysql.cursors

from .dependencias import ahora
from .repositorio_memoria import PREFIJO, InscripcionDuplicada, folio

_conexion = None
# Certificado raíz de RDS empaquetado con la Lambda (src/certs, mismo archivo que usa GC-2).
CA_RDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "certs", "rds-global-bundle.pem")


def _parametros_ssm():
    import boto3  # viene incluido en el runtime de Lambda

    prefijo = os.environ.get("DB_PARAM_PREFIX", "/saes/db")
    ssm = boto3.client("ssm")
    r = ssm.get_parameters(Names=[f"{prefijo}/host", f"{prefijo}/user", f"{prefijo}/password"],
                           WithDecryption=True)
    valores = {p["Name"].rsplit("/", 1)[1]: p["Value"] for p in r["Parameters"]}
    return valores["host"], valores["user"], valores["password"]


def _contexto_ssl():
    """SSL verificando hostname y certificado contra la CA de RDS.
    DB_SSL_CA solo sirve para usar otro archivo (override opcional)."""
    ctx = ssl.create_default_context(cafile=os.environ.get("DB_SSL_CA") or CA_RDS)
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


def _abrir():
    if os.environ.get("DB_HOST"):
        host, user, password = os.environ["DB_HOST"], os.environ["DB_USER"], os.environ["DB_PASSWORD"]
    else:
        host, user, password = _parametros_ssm()
    return pymysql.connect(
        host=host, port=int(os.environ.get("DB_PORT", "3306")), user=user, password=password,
        database=os.environ.get("DB_NAME", "gc5"), ssl=_contexto_ssl(),
        cursorclass=pymysql.cursors.DictCursor, autocommit=False, connect_timeout=5,
        charset="utf8mb4",
    )


def conexion():
    """Reusa la conexión entre invocaciones; si se cayó, abre una nueva."""
    global _conexion
    if _conexion is not None:
        try:
            _conexion.ping()  # sin reconnect=True (deprecado): si falla se abre otra
            return _conexion
        except pymysql.MySQLError:
            _conexion = None
    _conexion = _abrir()
    return _conexion


class _Transaccion:
    """with _Transaccion() as cur: ...  -> COMMIT si todo sale bien, ROLLBACK si hay error."""

    def __enter__(self):
        self.con = conexion()
        self.cur = self.con.cursor()
        return self.cur

    def __exit__(self, tipo, valor, tb):
        if tipo is None:
            self.con.commit()
        else:
            self.con.rollback()
        self.cur.close()
        # 1062 = llave duplicada en uq_insc_materia_activa (database/052): la materia ya está ACTIVA.
        if isinstance(valor, pymysql.err.IntegrityError) and valor.args[0] == 1062 \
                and "uq_insc_materia_activa" in str(valor):
            raise InscripcionDuplicada() from valor


INSCRIPCION_SQL = """
    SELECT id_inscripcion AS idInscripcion, boleta, nombre_alumno AS nombreAlumno, periodo,
           id_grupo AS idGrupo, clave_grupo AS claveGrupo, clave_materia AS claveMateria,
           nombre_materia AS nombreMateria, fecha, estado
    FROM inscripcion"""


class RepositorioMySQL:
    # ------------------------------------------------ citas de reinscripción
    def agregar_cita(self, boleta, periodo, inicio, fin):
        with _Transaccion() as cur:
            cur.execute("INSERT INTO cita_reinscripcion (boleta, periodo, inicio, fin) VALUES (%s,%s,%s,%s)",
                        (boleta, periodo, inicio, fin))

    def obtener_cita(self, boleta, periodo):
        with _Transaccion() as cur:
            cur.execute("""SELECT id_cita AS idCita, boleta, periodo, inicio, fin, estado
                           FROM cita_reinscripcion WHERE boleta=%s AND periodo=%s""", (boleta, periodo))
            return cur.fetchone()

    # ------------------------------------------------ inscripciones / reinscripciones
    def crear_carga(self, tipo, boleta, periodo, inscripciones, id_cita=None):
        fecha = ahora()
        with _Transaccion() as cur:
            cur.execute("""INSERT INTO carga (tipo, boleta, periodo, fecha, estado, id_cita)
                           VALUES (%s,%s,%s,%s,'CONFIRMADA',%s)""", (tipo, boleta, periodo, fecha, id_cita))
            id_carga = cur.lastrowid
            f = folio(PREFIJO[tipo], periodo, id_carga)
            cur.execute("UPDATE carga SET folio=%s WHERE id_carga=%s", (f, id_carga))
            for i in inscripciones:
                self._insertar_inscripcion(cur, i, fecha, id_carga=id_carga)
            if id_cita:
                cur.execute("UPDATE cita_reinscripcion SET estado='UTILIZADA' WHERE id_cita=%s", (id_cita,))
        return f

    @staticmethod
    def _insertar_inscripcion(cur, i, fecha, id_carga=None, id_movimiento=None):
        cur.execute(
            """INSERT INTO inscripcion (id_carga, id_movimiento, boleta, nombre_alumno, periodo, id_grupo,
                   clave_grupo, clave_materia, nombre_materia, fecha, estado)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'ACTIVA')""",
            (id_carga, id_movimiento, i["boleta"], i["nombreAlumno"], i["periodo"], i["idGrupo"],
             i["claveGrupo"], i["claveMateria"], i["nombreMateria"], fecha))

    def obtener_carga(self, f):
        with _Transaccion() as cur:
            cur.execute("SELECT id_carga, folio, tipo, boleta, periodo, fecha, estado FROM carga WHERE folio=%s", (f,))
            carga = cur.fetchone()
            if not carga:
                return None
            cur.execute(INSCRIPCION_SQL + " WHERE id_carga=%s ORDER BY id_inscripcion", (carga.pop("id_carga"),))
            carga["inscripciones"] = cur.fetchall()
            return carga

    def listar_inscripciones(self, boleta=None, id_grupo=None, periodo=None, estado=None):
        filtros, valores = [], []
        for columna, valor in (("boleta", boleta), ("id_grupo", id_grupo), ("periodo", periodo), ("estado", estado)):
            if valor is not None:
                filtros.append(f"{columna}=%s")  # la columna es fija (no viene del usuario): seguro
                valores.append(valor)
        where = " WHERE " + " AND ".join(filtros) if filtros else ""
        with _Transaccion() as cur:
            cur.execute(INSCRIPCION_SQL + where + " ORDER BY id_inscripcion", valores)
            return cur.fetchall()

    def obtener_inscripcion(self, id_inscripcion):
        with _Transaccion() as cur:
            cur.execute(INSCRIPCION_SQL + " WHERE id_inscripcion=%s", (id_inscripcion,))
            return cur.fetchone()

    # ------------------------------------------------ movimientos académicos
    def crear_movimiento(self, mov, detalle, alta=None, bajas=()):
        fecha = ahora()
        r = mov["responsable"]
        with _Transaccion() as cur:
            cur.execute(
                """INSERT INTO movimiento (boleta, periodo, tipo, estado, datos, accion, fecha_hora,
                       id_responsable, rol_responsable, usuario_responsable)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (mov["boleta"], mov["periodo"], mov["tipo"], mov["estado"], json.dumps(mov["datos"]),
                 mov["accion"], fecha, r["idResponsable"], r["rol"], r["usuario"]))
            id_mov = cur.lastrowid
            f = folio("M", mov["periodo"], id_mov)
            cur.execute("UPDATE movimiento SET folio=%s WHERE id_movimiento=%s", (f, id_mov))
            # Primero las bajas: en un CAMBIO de la misma materia la anterior debe dejar de estar ACTIVA.
            self._bajas(cur, bajas)
            if alta:
                self._insertar_inscripcion(cur, alta, fecha, id_movimiento=id_mov)
            self._detalle(cur, id_mov, fecha, mov["accion"], r, detalle)
        return f

    @staticmethod
    def _bajas(cur, ids):
        for id_ in ids:
            cur.execute("UPDATE inscripcion SET estado='BAJA' WHERE id_inscripcion=%s", (id_,))

    @staticmethod
    def _detalle(cur, id_mov, fecha, accion, responsable, detalle):
        """Cada renglón guarda su acción, su responsable y su fecha (historial completo)."""
        for d in detalle:
            cur.execute("""INSERT INTO bitacora_detalle (id_movimiento, fecha_hora, accion, id_responsable,
                               rol_responsable, usuario_responsable, campo_modificado, valor_anterior, valor_nuevo)
                           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                        (id_mov, fecha, accion, responsable["idResponsable"], responsable["rol"],
                         responsable["usuario"], d["campoModificado"], d["valorAnterior"], d["valorNuevo"]))

    def _movimientos(self, where, valores):
        with _Transaccion() as cur:
            cur.execute(
                """SELECT id_movimiento AS idMovimiento, folio, boleta, periodo, tipo, estado, datos, accion,
                          fecha_hora AS fechaHora, observaciones, id_responsable, rol_responsable, usuario_responsable
                   FROM movimiento""" + where + " ORDER BY id_movimiento", valores)
            movimientos = cur.fetchall()
            for m in movimientos:
                m["datos"] = json.loads(m["datos"]) if m["datos"] else {}
                m["responsable"] = {"idResponsable": m.pop("id_responsable"), "rol": m.pop("rol_responsable"),
                                    "usuario": m.pop("usuario_responsable")}
                cur.execute("""SELECT campo_modificado AS campoModificado, valor_anterior AS valorAnterior,
                                      valor_nuevo AS valorNuevo, fecha_hora AS fechaHora, accion,
                                      id_responsable, rol_responsable, usuario_responsable
                               FROM bitacora_detalle WHERE id_movimiento=%s ORDER BY id_detalle""",
                            (m["idMovimiento"],))
                m["detalle"] = cur.fetchall()
                for d in m["detalle"]:
                    d["responsable"] = {"idResponsable": d.pop("id_responsable"), "rol": d.pop("rol_responsable"),
                                        "usuario": d.pop("usuario_responsable")}
            return movimientos

    def obtener_movimiento(self, f):
        lista = self._movimientos(" WHERE folio=%s", (f,))
        return lista[0] if lista else None

    def listar_movimientos(self, boleta=None, tipo=None, estado=None):
        filtros, valores = [], []
        for columna, valor in (("boleta", boleta), ("tipo", tipo), ("estado", estado)):
            if valor is not None:
                filtros.append(f"{columna}=%s")
                valores.append(valor)
        return self._movimientos(" WHERE " + " AND ".join(filtros) if filtros else "", valores)

    def resolver_movimiento(self, f, estado, accion, responsable, detalle, bajas=(), observaciones=None):
        fecha = ahora()
        with _Transaccion() as cur:
            # UPDATE condicional: si dos administradores resuelven a la vez, solo uno gana.
            # No se tocan solicitante ni fecha de solicitud: la resolución va en bitacora_detalle.
            cur.execute("""UPDATE movimiento SET estado=%s, observaciones=%s
                           WHERE folio=%s AND estado='PENDIENTE'""", (estado, observaciones, f))
            if cur.rowcount == 0:
                return False
            cur.execute("SELECT id_movimiento FROM movimiento WHERE folio=%s", (f,))
            id_mov = cur.fetchone()["id_movimiento"]
            self._bajas(cur, bajas)
            self._detalle(cur, id_mov, fecha, accion, responsable, detalle)
        return True

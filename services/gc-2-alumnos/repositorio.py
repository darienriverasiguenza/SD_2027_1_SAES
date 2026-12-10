"""Consultas SQL del esquema gc2 (ver database/001_gc2_alumnos.sql)."""
from contextlib import contextmanager

import pymysql

from errores import ErrorApi, datos_invalidos

# La boleta es: año (4) + código de escuela (2) + consecutivo (4). Ej. 2027350001.
CODIGO_ESCUELA = "35"


def _escapar_like(texto):
    """Que % y _ escritos por el usuario se busquen como texto y no como comodines."""
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class RepositorioAlumnos:
    def __init__(self, conexion):
        self.conexion = conexion

    @contextmanager
    def transaccion(self):
        self.conexion.begin()
        try:
            yield
            self.conexion.commit()
        except Exception:
            self.conexion.rollback()
            raise

    def _uno(self, sql, parametros):
        with self.conexion.cursor() as cur:
            cur.execute(sql, parametros)
            return cur.fetchone()

    def existe_curp(self, curp):
        return self._uno("SELECT 1 FROM alumno WHERE curp = %s", (curp,)) is not None

    def existe_correo(self, correo):
        return self._uno("SELECT 1 FROM alumno WHERE correo = %s", (correo,)) is not None

    def siguiente_boleta(self, anio):
        """Consecutivo por año, seguro con varias Lambdas a la vez (bloquea la fila del año)."""
        with self.conexion.cursor() as cur:
            cur.execute(
                "INSERT INTO consecutivo_boleta (anio, ultimo) VALUES (%s, LAST_INSERT_ID(1)) "
                "ON DUPLICATE KEY UPDATE ultimo = LAST_INSERT_ID(ultimo + 1)",
                (anio,),
            )
            cur.execute("SELECT LAST_INSERT_ID() AS n")
            n = cur.fetchone()["n"]
        if n > 9999:
            raise ErrorApi(409, "BOLETAS_AGOTADAS", f"Ya no hay boletas disponibles para {anio}.")
        return f"{anio}{CODIGO_ESCUELA}{n:04d}"

    def insertar_alumno(self, datos, boleta, situacion, fecha):
        try:
            with self.conexion.cursor() as cur:
                cur.execute(
                    "INSERT INTO alumno (boleta, nombre, primer_apellido, segundo_apellido, curp, "
                    "fecha_nacimiento, correo, situacion_actual, fecha_registro) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (
                        boleta,
                        datos["nombre"],
                        datos["primer_apellido"],
                        datos["segundo_apellido"],
                        datos["curp"],
                        datos["fecha_nacimiento"],
                        datos["correo"],
                        situacion,
                        fecha.replace(tzinfo=None),
                    ),
                )
                return cur.lastrowid
        except pymysql.err.IntegrityError as e:
            # Dos altas al mismo tiempo con la misma CURP o correo: la BD lo detiene.
            if "uq_alumno_curp" in str(e):
                raise ErrorApi(409, "ALUMNO_DUPLICADO", "Ya existe un alumno con esa CURP.")
            if "uq_alumno_correo" in str(e):
                raise ErrorApi(409, "CORREO_DUPLICADO", "Ya existe un alumno con ese correo.")
            raise

    def insertar_historial(self, alumno_id, anterior, nueva, motivo, fecha, cambiado_por):
        with self.conexion.cursor() as cur:
            cur.execute(
                "INSERT INTO historial_situacion (alumno_id, situacion_anterior, situacion_nueva, "
                "motivo, fecha_cambio, cambiado_por) VALUES (%s, %s, %s, %s, %s, %s)",
                (alumno_id, anterior, nueva, motivo, fecha.replace(tzinfo=None), cambiado_por),
            )
            return cur.lastrowid

    def buscar_alumnos(self, limite, boleta=None, curp=None, palabras=None):
        """Boleta o CURP exactas; o cada palabra contenida en el nombre completo.

        La intercalación utf8mb4_unicode_ci ignora mayúsculas y acentos (josé = JOSE).
        """
        sql = (
            "SELECT id, boleta, nombre, primer_apellido, segundo_apellido, curp, situacion_actual "
            "FROM alumno WHERE "
        )
        if boleta:
            sql, parametros = sql + "boleta = %s", [boleta]
        elif curp:
            sql, parametros = sql + "curp = %s", [curp]
        else:
            nombre_completo = "CONCAT_WS(' ', nombre, primer_apellido, segundo_apellido)"
            sql += " AND ".join(f"{nombre_completo} LIKE %s" for _ in palabras)
            parametros = ["%" + _escapar_like(p) + "%" for p in palabras]
        sql += " ORDER BY primer_apellido, segundo_apellido, nombre LIMIT %s"
        with self.conexion.cursor() as cur:
            cur.execute(sql, parametros + [limite])
            return cur.fetchall()

    def obtener_alumno(self, boleta, bloquear=False):
        """Ficha del alumno con su domicilio (None si no tiene).

        bloquear=True bloquea la fila hasta terminar la transacción (para actualizar).
        """
        fila = self._uno(
            "SELECT a.id, a.boleta, a.nombre, a.primer_apellido, a.segundo_apellido, a.curp, "
            "a.fecha_nacimiento, a.correo, a.telefono, a.situacion_actual, a.fecha_registro, "
            "d.alumno_id AS d_alumno, d.calle, d.numero_exterior, d.numero_interior, d.colonia, "
            "d.codigo_postal, d.municipio_alcaldia, d.entidad "
            "FROM alumno a LEFT JOIN domicilio d ON d.alumno_id = a.id WHERE a.boleta = %s"
            + (" FOR UPDATE" if bloquear else ""),
            (boleta,),
        )
        if fila is None:
            return None
        campos_domicilio = ("calle", "numero_exterior", "numero_interior", "colonia",
                            "codigo_postal", "municipio_alcaldia", "entidad")
        domicilio = {c: fila.pop(c) for c in campos_domicilio}
        fila["domicilio"] = domicilio if fila.pop("d_alumno") is not None else None
        return fila

    def correo_de_otro(self, correo, alumno_id):
        return self._uno("SELECT 1 FROM alumno WHERE correo = %s AND id <> %s", (correo, alumno_id)) is not None

    def curp_de_otro(self, curp, alumno_id):
        return self._uno("SELECT 1 FROM alumno WHERE curp = %s AND id <> %s", (curp, alumno_id)) is not None

    # Columnas que se pueden cambiar con PUT (lista cerrada: nunca se arma SQL con texto del usuario).
    COLUMNAS_EDITABLES = ("nombre", "primer_apellido", "segundo_apellido", "curp",
                          "fecha_nacimiento", "correo", "telefono")

    def actualizar_datos(self, alumno_id, datos):
        columnas = [c for c in self.COLUMNAS_EDITABLES if c in datos]
        if not columnas:
            return
        asignaciones = ", ".join(f"{c} = %s" for c in columnas)
        try:
            with self.conexion.cursor() as cur:
                cur.execute(f"UPDATE alumno SET {asignaciones} WHERE id = %s",
                            [datos[c] for c in columnas] + [alumno_id])
        except pymysql.err.IntegrityError as e:
            # Otro alumno tomó el mismo correo o CURP al mismo tiempo.
            if "uq_alumno_correo" in str(e):
                raise datos_invalidos([{"campo": "correo", "mensaje": "Ese correo ya lo usa otro alumno."}])
            if "uq_alumno_curp" in str(e):
                raise datos_invalidos([{"campo": "curp", "mensaje": "Esa CURP ya la tiene otro alumno."}])
            raise

    def guardar_domicilio(self, alumno_id, d):
        """Crea o reemplaza el domicilio completo."""
        with self.conexion.cursor() as cur:
            cur.execute(
                "INSERT INTO domicilio (alumno_id, calle, numero_exterior, numero_interior, colonia, "
                "codigo_postal, municipio_alcaldia, entidad) VALUES (%s, %s, %s, %s, %s, %s, %s, %s) "
                "ON DUPLICATE KEY UPDATE calle = VALUES(calle), numero_exterior = VALUES(numero_exterior), "
                "numero_interior = VALUES(numero_interior), colonia = VALUES(colonia), "
                "codigo_postal = VALUES(codigo_postal), municipio_alcaldia = VALUES(municipio_alcaldia), "
                "entidad = VALUES(entidad)",
                (alumno_id, d["calle"], d["numero_exterior"], d["numero_interior"], d["colonia"],
                 d["codigo_postal"], d["municipio_alcaldia"], d["entidad"]),
            )

    def documentos(self, alumno_id):
        with self.conexion.cursor() as cur:
            cur.execute("SELECT id, tipo_documento FROM documento WHERE alumno_id = %s ORDER BY id", (alumno_id,))
            return cur.fetchall()

    def documentos_de_otro(self, ids, alumno_id):
        if not ids:
            return []
        marcas = ", ".join(["%s"] * len(ids))
        with self.conexion.cursor() as cur:
            cur.execute(f"SELECT id FROM documento WHERE id IN ({marcas}) AND alumno_id <> %s",
                        list(ids) + [alumno_id])
            return [f["id"] for f in cur.fetchall()]

    def reemplazar_documentos(self, alumno_id, documentos):
        """La lista enviada pasa a ser la lista completa de documentos del alumno.

        Un documento sin documento_id es nuevo: se inserta con id NULL y la base le da el siguiente."""
        with self.conexion.cursor() as cur:
            cur.execute("DELETE FROM documento WHERE alumno_id = %s", (alumno_id,))
            for d in documentos:
                cur.execute("INSERT INTO documento (id, alumno_id, tipo_documento) VALUES (%s, %s, %s)",
                            (d["documento_id"], alumno_id, d["tipo_documento"]))

    def bloquear_alumno(self, boleta):
        """Lee el alumno y bloquea su fila hasta terminar la transacción."""
        return self._uno(
            "SELECT id, situacion_actual FROM alumno WHERE boleta = %s FOR UPDATE", (boleta,)
        )

    def actualizar_situacion(self, alumno_id, situacion):
        with self.conexion.cursor() as cur:
            cur.execute(
                "UPDATE alumno SET situacion_actual = %s WHERE id = %s", (situacion, alumno_id)
            )

    def guardar_aviso(self, id_evento, boleta, origen, tipo, mensaje):
        # INSERT IGNORE: SQS puede entregar el mismo mensaje dos veces; (id_evento, boleta) es único.
        with self.conexion.cursor() as cur:
            cur.execute(
                "INSERT IGNORE INTO aviso (id_evento, boleta, origen, tipo, mensaje) VALUES (%s, %s, %s, %s, %s)",
                (id_evento, boleta, origen, tipo, mensaje),
            )

    def avisos(self, boleta, limite=50):
        with self.conexion.cursor() as cur:
            cur.execute(
                "SELECT origen, tipo, mensaje, fecha FROM aviso WHERE boleta = %s ORDER BY fecha DESC, id DESC LIMIT %s",
                (boleta, limite),
            )
            return [{"origen": f["origen"], "tipo": f["tipo"], "mensaje": f["mensaje"], "fecha": f["fecha"]} for f in cur.fetchall()]

    def historial(self, alumno_id):
        with self.conexion.cursor() as cur:
            cur.execute(
                "SELECT situacion_anterior, situacion_nueva, motivo, fecha_cambio, cambiado_por "
                "FROM historial_situacion WHERE alumno_id = %s ORDER BY fecha_cambio, id",
                (alumno_id,),
            )
            return [
                {
                    "situacionAnterior": f["situacion_anterior"],
                    "situacionNueva": f["situacion_nueva"],
                    "motivo": f["motivo"],
                    "fechaCambio": f["fecha_cambio"],
                    "cambiadoPor": f["cambiado_por"],
                }
                for f in cur.fetchall()
            ]

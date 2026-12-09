"""Conexión a MariaDB (esquema gc2) con SSL. Datos de conexión en Parameter Store /saes/db/*."""
import os
import ssl

_conexion = None
_CA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "certs", "rds-global-bundle.pem")


def _parametros_ssm():
    import boto3

    prefijo = os.environ.get("DB_PARAM_PREFIX", "/saes/db").rstrip("/")
    nombres = [f"{prefijo}/host", f"{prefijo}/user", f"{prefijo}/password"]
    respuesta = boto3.client("ssm").get_parameters(Names=nombres, WithDecryption=True)
    valores = {p["Name"].rsplit("/", 1)[-1]: p["Value"] for p in respuesta["Parameters"]}
    faltan = [n for n in ("host", "user", "password") if n not in valores]
    if faltan:
        raise RuntimeError(f"Faltan parámetros en Parameter Store: {faltan}")
    return valores


def obtener_conexion():
    """Reusa la conexión entre invocaciones de la misma Lambda (más rápido)."""
    global _conexion
    import pymysql

    if _conexion is not None:
        try:
            _conexion.ping(reconnect=True)
            return _conexion
        except pymysql.MySQLError:
            _conexion = None

    p = _parametros_ssm()
    _conexion = pymysql.connect(
        host=p["host"],
        user=p["user"],
        password=p["password"],
        database=os.environ.get("DB_NAME", "gc2"),
        port=int(os.environ.get("DB_PORT", "3306")),
        ssl=ssl.create_default_context(cafile=_CA),  # RDS exige SSL; se verifica el certificado de AWS
        autocommit=False,
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=5,
    )
    return _conexion

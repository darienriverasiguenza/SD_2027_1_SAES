"""Usuarios de alumnos en Cognito (pool saes-usuarios). GC-2 es quien da de alta a los alumnos."""
import logging
import os

log = logging.getLogger()

GRUPO_ALUMNO = "Alumno"


class CognitoAlumnos:
    def __init__(self, user_pool_id=None, cliente=None):
        self.user_pool_id = user_pool_id or os.environ["USER_POOL_ID"]
        if cliente is None:
            import boto3  # viene incluido en el runtime de Lambda

            cliente = boto3.client("cognito-idp")
        self.cliente = cliente

    def crear_alumno(self, boleta, correo, nombre, apellidos):
        """username = boleta. Cognito le manda al alumno un correo con su contraseña temporal."""
        self.cliente.admin_create_user(
            UserPoolId=self.user_pool_id,
            Username=boleta,
            UserAttributes=[
                {"Name": "email", "Value": correo},
                {"Name": "email_verified", "Value": "true"},
                {"Name": "given_name", "Value": nombre},
                {"Name": "family_name", "Value": apellidos},
            ],
            DesiredDeliveryMediums=["EMAIL"],
        )
        try:
            self.cliente.admin_add_user_to_group(
                UserPoolId=self.user_pool_id, Username=boleta, GroupName=GRUPO_ALUMNO
            )
        except Exception:
            self.eliminar(boleta)  # sin grupo no sirve: no dejar un usuario a medias
            raise

    def actualizar_atributos(self, boleta, correo, nombre, apellidos):
        """Mantiene en Cognito el mismo correo y nombre que en la BD."""
        try:
            self.cliente.admin_update_user_attributes(
                UserPoolId=self.user_pool_id,
                Username=boleta,
                UserAttributes=[
                    {"Name": "email", "Value": correo},
                    {"Name": "email_verified", "Value": "true"},
                    {"Name": "given_name", "Value": nombre},
                    {"Name": "family_name", "Value": apellidos},
                ],
            )
        except self.cliente.exceptions.UserNotFoundException:
            log.warning("El alumno %s no tiene usuario en Cognito; solo se cambia en la BD.", boleta)

    def desactivar(self, boleta):
        try:
            self.cliente.admin_disable_user(UserPoolId=self.user_pool_id, Username=boleta)
        except self.cliente.exceptions.UserNotFoundException:
            log.warning("El alumno %s no tiene usuario en Cognito; solo se cambia en la BD.", boleta)

    def activar(self, boleta):
        try:
            self.cliente.admin_enable_user(UserPoolId=self.user_pool_id, Username=boleta)
        except Exception:
            log.exception("No se pudo reactivar en Cognito al alumno %s", boleta)

    def eliminar(self, boleta):
        try:
            self.cliente.admin_delete_user(UserPoolId=self.user_pool_id, Username=boleta)
        except Exception:
            log.exception("No se pudo borrar de Cognito al alumno %s", boleta)

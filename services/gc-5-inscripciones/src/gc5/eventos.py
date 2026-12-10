"""Eventos de GC-5 para los demás GC: se publican en SNS (tema Gc5EventosTopic) y cada GC
interesado los recibe en su propia cola SQS. Hoy los usa GC-2 para avisar al alumno.

Sin GC5_TOPIC_ARN (pruebas, servidor local) no se publica nada.
shortcut: es un aviso "best effort": si SNS falla se registra en el log y la inscripción sigue;
si algún día un evento debe llegar siempre, guardarlo antes en una tabla (outbox, como GC-4).
"""
import json
import logging
import os
import uuid

log = logging.getLogger()
_sns = None


def publicar(tipo, **datos):
    tema = os.environ.get("GC5_TOPIC_ARN")
    if not tema:
        return
    global _sns
    try:
        if _sns is None:
            import boto3
            _sns = boto3.client("sns")
        mensaje = {"version": 1, "idEvento": str(uuid.uuid4()), "origen": "GC-5", "tipo": tipo, **datos}
        _sns.publish(TopicArn=tema, Message=json.dumps(mensaje, ensure_ascii=False, default=str))
    except Exception:
        log.exception("No se pudo publicar el evento %s", tipo)

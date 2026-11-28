"""Envío de notificaciones Web Push con VAPID."""

import json
import logging

from pywebpush import WebPushException, webpush
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import ajustes
from app.models import PushSubscription

log = logging.getLogger(__name__)


def configurado() -> bool:
    a = ajustes()
    return bool(a.vapid_publica and a.vapid_privada)


def _enviar_uno(sub: PushSubscription, carga: str) -> None:
    a = ajustes()
    webpush(
        subscription_info={
            "endpoint": sub.endpoint,
            "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
        },
        data=carga,
        vapid_private_key=a.vapid_privada,
        vapid_claims={"sub": a.vapid_contacto},
        ttl=60 * 60,
    )


def enviar_a_usuario(s: Session, user_id, titulo: str, cuerpo: str, url: str = "/") -> int:
    """Envía a todos los navegadores del usuario. Devuelve cuántos la recibieron.

    Las suscripciones vencidas (404/410) se borran.
    """
    carga = json.dumps({"titulo": titulo, "cuerpo": cuerpo, "url": url})
    enviados = 0
    subs = s.scalars(select(PushSubscription).where(PushSubscription.user_id == user_id)).all()
    for sub in subs:
        try:
            _enviar_uno(sub, carga)
            enviados += 1
        except WebPushException as error:
            estado = error.response.status_code if error.response is not None else None
            if estado in (404, 410):
                s.delete(sub)
            else:
                log.warning("push fallido (%s)", estado)
    s.commit()
    return enviados

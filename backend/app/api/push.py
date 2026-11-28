"""Notificaciones push: llave pública, alta y baja de suscripciones y envío de prueba."""

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import Sesion
from app.config import ajustes
from app.models import PushSubscription
from app.services import push
from app.services.seguridad import Usuario

router = APIRouter(prefix="/push", tags=["push"])


class Llaves(BaseModel):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class SolicitudSuscripcion(BaseModel):
    endpoint: str = Field(pattern=r"^https://", max_length=2000)
    keys: Llaves


class SolicitudBaja(BaseModel):
    endpoint: str = Field(max_length=2000)


def _requiere_configuracion() -> None:
    if not push.configurado():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Push no configurado")


@router.get("/llave-publica")
def llave_publica() -> dict[str, str]:
    _requiere_configuracion()
    return {"llave": ajustes().vapid_publica}


@router.post("/suscripciones", status_code=status.HTTP_201_CREATED)
def suscribir(cuerpo: SolicitudSuscripcion, s: Sesion, usuario: Usuario) -> dict[str, bool]:
    _requiere_configuracion()
    sub = s.scalar(select(PushSubscription).where(PushSubscription.endpoint == cuerpo.endpoint))
    if sub is None:
        sub = PushSubscription(endpoint=cuerpo.endpoint, user_id=usuario.id)
        s.add(sub)
    # El mismo navegador puede cambiar de cuenta: la suscripción queda con la última.
    sub.user_id = usuario.id
    sub.p256dh = cuerpo.keys.p256dh
    sub.auth = cuerpo.keys.auth
    s.commit()
    return {"suscrito": True}


@router.delete("/suscripciones", status_code=status.HTTP_204_NO_CONTENT)
def dar_de_baja(cuerpo: SolicitudBaja, s: Sesion, usuario: Usuario) -> Response:
    sub = s.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint == cuerpo.endpoint, PushSubscription.user_id == usuario.id
        )
    )
    if sub is not None:
        s.delete(sub)
        s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/prueba")
def prueba(s: Sesion, usuario: Usuario) -> dict[str, int]:
    _requiere_configuracion()
    enviados = push.enviar_a_usuario(
        s,
        usuario.id,
        "Puebla Viva 360",
        "Las notificaciones están activas en este dispositivo.",
        "/cuenta",
    )
    if enviados == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sin suscripciones activas")
    return {"enviados": enviados}

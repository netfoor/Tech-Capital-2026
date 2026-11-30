"""Moderación de reportes de barrera. Solo roles analista y admin."""

from typing import Literal

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import Sesion
from app.models import CommunityReport, ModerationCase
from app.schemas.cuenta import (
    AtributoActualizado,
    CasoModeracion,
    CasosModeracion,
    RespuestaDecision,
    RespuestaVerificacion,
    SolicitudDecision,
    SolicitudVerificacion,
    Verificacion,
    Verificaciones,
)
from app.services import moderacion, push, verificacion
from app.services.seguridad import Moderador

router = APIRouter(prefix="/moderation", tags=["moderación"])


@router.get("", response_model=CasosModeracion)
def casos(
    s: Sesion,
    _moderador: Moderador,
    estado: Literal["abierto", "aceptado", "rechazado"] = "abierto",
) -> CasosModeracion:
    filas = s.execute(
        select(ModerationCase, CommunityReport.descripcion)
        .outerjoin(CommunityReport, CommunityReport.id == ModerationCase.community_report_id)
        .where(ModerationCase.estado == estado)
        .order_by(ModerationCase.creado_en, ModerationCase.id)
    ).all()
    return CasosModeracion(
        items=[
            CasoModeracion(
                id=c.id,
                poi_id=c.poi_id,
                tipo=c.tipo,
                atributo=c.atributo,
                estado=c.estado,
                descripcion=descripcion,
                creado_en=c.creado_en,
            )
            for c, descripcion in filas
        ]
    )


@router.get("/verifications", response_model=Verificaciones)
def verificaciones(s: Sesion, _moderador: Moderador) -> Verificaciones:
    """Últimas observaciones de la verificación en campo ([F15])."""
    return Verificaciones(
        items=[
            Verificacion(
                poi_id=e.poi_id,
                nombre=nombre,
                atributo=e.atributo,
                valor=e.valor,
                fecha_visita=e.fecha,
                nota=e.descripcion,
                registrada_en=e.creado_en,
            )
            for e, nombre in verificacion.recientes(s)
        ]
    )


@router.post(
    "/verifications", response_model=RespuestaVerificacion, status_code=status.HTTP_201_CREATED
)
def verificar(
    cuerpo: SolicitudVerificacion, s: Sesion, moderador: Moderador
) -> RespuestaVerificacion:
    """El equipo registra lo que observó en el lugar. Los atributos pasan a «verificado»."""
    try:
        filas = verificacion.registrar_visita(
            s, cuerpo.poi_id, cuerpo.observaciones, cuerpo.fecha_visita, cuerpo.nota, moderador.id
        )
    except verificacion.LugarNoEncontrado as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lugar no encontrado") from error
    except verificacion.VerificacionInvalida as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from error
    return RespuestaVerificacion(
        poi_id=cuerpo.poi_id,
        atributos_actualizados=[
            AtributoActualizado(atributo=f.atributo, valor=f.valor, estado=f.estado) for f in filas
        ],
    )


@router.post("/{caso_id}/decision", response_model=RespuestaDecision)
def decidir(
    caso_id: int, cuerpo: SolicitudDecision, s: Sesion, moderador: Moderador
) -> RespuestaDecision:
    caso = s.get(ModerationCase, caso_id)
    if caso is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Caso no encontrado")
    try:
        atributo = moderacion.decidir(s, caso, cuerpo.decision, cuerpo.nota, moderador.id)
    except moderacion.YaDecidido as error:
        raise HTTPException(status.HTTP_409_CONFLICT, "El caso ya tiene una decisión") from error
    _avisar_autor(s, caso)
    return RespuestaDecision(
        id=caso.id,
        estado=caso.estado,
        atributo_actualizado=(
            AtributoActualizado(
                atributo=atributo.atributo, valor=atributo.valor, estado=atributo.estado
            )
            if atributo
            else None
        ),
    )


def _avisar_autor(s: Sesion, caso: ModerationCase) -> None:
    """Push al autor del reporte con la decisión. Si falla, la decisión ya quedó guardada."""
    if caso.community_report_id is None or not push.configurado():
        return
    reporte = s.get(CommunityReport, caso.community_report_id)
    if reporte is None:
        return
    texto = (
        "Tu reporte de barrera fue aceptado y ya aparece en la ficha del lugar."
        if caso.estado == "aceptado"
        else "Revisamos tu reporte de barrera y no pudimos confirmarlo."
    )
    try:
        push.enviar_a_usuario(
            s, reporte.user_id, "Tu reporte fue revisado", texto, f"/lugar/{caso.poi_id}"
        )
    except Exception:  # el aviso es opcional
        s.rollback()

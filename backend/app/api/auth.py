"""Registro e inicio de sesión con JWT.

El registro público crea el rol «visitante». El alta de la Secretaría crea «analista» solo
con el código de invitación (CODIGO_SECRETARIA).
"""

import secrets

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import Sesion
from app.config import ajustes
from app.models import User
from app.schemas.cuenta import (
    RespuestaToken,
    SolicitudLogin,
    SolicitudRegistro,
    SolicitudRegistroSecretaria,
    UsuarioPublico,
)
from app.services.auditoria import registrar
from app.services.seguridad import (
    Usuario,
    emitir_token,
    hash_contrasena,
    verificar_contrasena,
)

router = APIRouter(tags=["cuenta"])


def _respuesta(usuario: User) -> RespuestaToken:
    return RespuestaToken(
        access_token=emitir_token(usuario), usuario=UsuarioPublico.model_validate(usuario)
    )


def _crear_usuario(s: Sesion, cuerpo: SolicitudRegistro, rol: str, accion: str) -> User:
    correo = cuerpo.correo.lower()
    if s.scalar(select(User.id).where(User.correo == correo)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese correo")
    usuario = User(
        correo=correo,
        hash_contrasena=hash_contrasena(cuerpo.contrasena),
        rol=rol,
        nombre_visible=cuerpo.nombre_visible,
    )
    s.add(usuario)
    s.flush()
    registrar(s, usuario.id, accion, "user_account", usuario.id)
    s.commit()
    return usuario


@router.post("/auth/registro", response_model=RespuestaToken, status_code=status.HTTP_201_CREATED)
def registro(cuerpo: SolicitudRegistro, s: Sesion) -> RespuestaToken:
    return _respuesta(_crear_usuario(s, cuerpo, "visitante", "registro"))


@router.post(
    "/auth/registro-secretaria", response_model=RespuestaToken, status_code=status.HTTP_201_CREATED
)
def registro_secretaria(cuerpo: SolicitudRegistroSecretaria, s: Sesion) -> RespuestaToken:
    codigo = ajustes().codigo_secretaria
    if not codigo:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Alta de la Secretaría apagada")
    if not secrets.compare_digest(cuerpo.codigo.encode(), codigo.encode()):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El código de la Secretaría no es válido")
    return _respuesta(_crear_usuario(s, cuerpo, "analista", "registro_secretaria"))


@router.post("/auth/login", response_model=RespuestaToken)
def login(cuerpo: SolicitudLogin, s: Sesion) -> RespuestaToken:
    usuario = s.scalar(select(User).where(User.correo == cuerpo.correo.lower()))
    if usuario is None or not verificar_contrasena(usuario.hash_contrasena, cuerpo.contrasena):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Correo o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _respuesta(usuario)


@router.get("/me", response_model=UsuarioPublico)
def yo(usuario: Usuario) -> UsuarioPublico:
    return UsuarioPublico.model_validate(usuario)

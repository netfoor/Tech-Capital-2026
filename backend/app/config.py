"""Configuración leída del entorno. Las llaves nunca se escriben en el código."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

RAIZ_REPO = Path(__file__).resolve().parents[2]


class Ajustes(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://pueblaviva:pueblaviva@localhost:5433/pueblaviva"
    # En funciones sin servidor cada instancia abre y cierra su conexión; el pooler de la
    # base (por ejemplo, el de Neon) reparte las conexiones.
    db_sin_pool: bool = False
    k_minimo: int = 10
    origenes_permitidos: list[str] = ["http://localhost:5173"]

    # Sin JWT_SECRETO se usa un secreto aleatorio por proceso (los tokens no sobreviven
    # a un reinicio). En cualquier despliegue se fija en el entorno.
    jwt_secreto: str = ""
    jwt_minutos: int = 60 * 24

    directorio_datos: Path = RAIZ_REPO / "data"
    # Cuenta de analista para la demostración del tablero (spec 019). Sin valores en el repo.
    demo_analista_correo: str = ""
    demo_analista_contrasena: str = ""
    # Fichas semánticas de los indicadores del tablero (spec 019).
    # Vive dentro de backend/ para que viaje con la API al desplegarse.
    archivo_metricas: Path = Path(__file__).resolve().parents[1] / "metrics" / "definitions.yaml"
    # Fotos de reportes, sin EXIF. Vive bajo data/privado/, que no se versiona.
    directorio_media: Path = RAIZ_REPO / "data" / "privado" / "media"
    foto_max_bytes: int = 5 * 1024 * 1024

    # Código que pide el alta de cuentas de la Secretaría (rol analista). Sin código, el alta
    # está apagada (503). Usa una cadena larga y aleatoria.
    codigo_secretaria: str = ""

    # Web Push (VAPID). Sin llaves, la API responde 503 en /push y la app oculta la opción.
    vapid_publica: str = ""
    vapid_privada: str = ""
    vapid_contacto: str = "mailto:contacto@pueblaviva360.mx"

    @field_validator("database_url")
    @classmethod
    def _usar_psycopg(cls, url: str) -> str:
        # Los proveedores entregan postgres:// o postgresql://; SQLAlchemy necesita el driver.
        for prefijo in ("postgres://", "postgresql://"):
            if url.startswith(prefijo):
                return "postgresql+psycopg://" + url.removeprefix(prefijo)
        return url


@lru_cache
def ajustes() -> Ajustes:
    return Ajustes()

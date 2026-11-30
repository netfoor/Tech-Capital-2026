"""Verificación en campo: el equipo visita el lugar y registra lo que observó ([F15], §06.2).

Es la única vía por la que un atributo pasa a «verificado». Cada observación deja evidencia
con fecha y autor, y una entrada en la bitácora de auditoría.
"""

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AccessibilityEvidence, POIAccessibilityAttribute, PointOfInterest
from app.services.auditoria import registrar

ORIGEN_EQUIPO = "equipo_verificador"
# Observación directa con formulario estructurado: la fuente más confiable del catálogo.
CONFIANZA_EQUIPO = 0.9
# Una visita de hace más de un año ya no describe el lugar.
ANTIGUEDAD_MAXIMA = timedelta(days=365)

SI_NO_PARCIAL = ("si", "no", "parcial")
VALORES_PERMITIDOS: dict[str, tuple[str, ...]] = {
    "acceso_sin_escalones": SI_NO_PARCIAL,
    "rampa": SI_NO_PARCIAL,
    "banio_accesible": SI_NO_PARCIAL,
    "elevador": SI_NO_PARCIAL,
    "asientos": SI_NO_PARCIAL,
    "estacionamiento_reservado": SI_NO_PARCIAL,
    "superficie": ("lisa", "irregular", "empedrado"),
}
# Atributos numéricos: (mínimo, máximo).
RANGOS_NUMERICOS: dict[str, tuple[float, float]] = {
    "numero_escalones": (0, 200),
    "pendiente_pct": (0, 100),
}


class VerificacionInvalida(ValueError):
    pass


class LugarNoEncontrado(LookupError):
    pass


def normalizar(atributo: str, valor: str) -> str:
    """Devuelve el valor como se guarda, o lanza VerificacionInvalida."""
    texto = valor.strip().lower().replace("sí", "si")
    if atributo in VALORES_PERMITIDOS:
        if texto not in VALORES_PERMITIDOS[atributo]:
            opciones = ", ".join(VALORES_PERMITIDOS[atributo])
            raise VerificacionInvalida(f"«{atributo}» acepta: {opciones}")
        return texto
    if atributo in RANGOS_NUMERICOS:
        minimo, maximo = RANGOS_NUMERICOS[atributo]
        try:
            numero = float(texto.replace(",", "."))
        except ValueError as error:
            raise VerificacionInvalida(f"«{atributo}» debe ser un número") from error
        if not minimo <= numero <= maximo:
            raise VerificacionInvalida(f"«{atributo}» debe estar entre {minimo:g} y {maximo:g}")
        if atributo == "numero_escalones" and not numero.is_integer():
            raise VerificacionInvalida("«numero_escalones» debe ser un número entero")
        return f"{numero:g}"
    raise VerificacionInvalida(f"Atributo desconocido: «{atributo}»")


def registrar_visita(
    s: Session,
    poi_id: str,
    observaciones: dict[str, str],
    fecha_visita: date,
    nota: str | None,
    verificador_id: uuid.UUID,
) -> list[POIAccessibilityAttribute]:
    poi = s.get(PointOfInterest, poi_id)
    if poi is None:
        raise LugarNoEncontrado(poi_id)
    if not observaciones:
        raise VerificacionInvalida("Registra al menos una observación")
    hoy = date.today()
    if fecha_visita > hoy:
        raise VerificacionInvalida("La fecha de la visita no puede ser futura")
    if hoy - fecha_visita > ANTIGUEDAD_MAXIMA:
        raise VerificacionInvalida("La visita tiene más de un año: vuelve a verificar el lugar")
    valores = {atributo: normalizar(atributo, valor) for atributo, valor in observaciones.items()}

    ahora = datetime.now(UTC)
    actualizados = []
    for atributo, valor in sorted(valores.items()):
        fila = s.scalar(
            select(POIAccessibilityAttribute).where(
                POIAccessibilityAttribute.poi_id == poi_id,
                POIAccessibilityAttribute.atributo == atributo,
            )
        )
        if fila is None:
            fila = POIAccessibilityAttribute(poi_id=poi_id, atributo=atributo)
            s.add(fila)
        fila.valor = valor
        fila.estado = "verificado"
        fila.origen = ORIGEN_EQUIPO
        fila.fecha = fecha_visita
        fila.alcance = "poi"
        fila.confianza = CONFIANZA_EQUIPO
        fila.evidencia = "Verificación en campo del equipo"
        fila.actualizado_en = ahora
        fila.is_synthetic = poi.is_synthetic
        s.flush()
        s.add(
            AccessibilityEvidence(
                attribute_id=fila.id,
                poi_id=poi_id,
                atributo=atributo,
                valor=valor,
                origen=ORIGEN_EQUIPO,
                fecha=fecha_visita,
                confianza=CONFIANZA_EQUIPO,
                descripcion=nota,
                referencia="verificacion_campo",
                is_synthetic=poi.is_synthetic,
            )
        )
        actualizados.append(fila)

    registrar(
        s,
        verificador_id,
        "verificacion_campo",
        "point_of_interest",
        poi_id,
        {"atributos": valores, "fecha_visita": fecha_visita.isoformat()},
    )
    s.commit()
    return actualizados


def recientes(s: Session, limite: int = 50) -> list[tuple[AccessibilityEvidence, str]]:
    """Últimas observaciones del equipo, con el nombre del lugar. Nunca dice quién verificó."""
    return list(
        s.execute(
            select(AccessibilityEvidence, PointOfInterest.nombre)
            .join(PointOfInterest, PointOfInterest.poi_id == AccessibilityEvidence.poi_id)
            .where(AccessibilityEvidence.origen == ORIGEN_EQUIPO)
            .order_by(AccessibilityEvidence.creado_en.desc(), AccessibilityEvidence.id.desc())
            .limit(limite)
        ).all()
    )

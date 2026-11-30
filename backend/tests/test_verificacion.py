"""Verificación en campo ([F15]): la única vía por la que un atributo pasa a «verificado»."""

from datetime import date, timedelta

from sqlalchemy import select

from app.models import AccessibilityEvidence, AuditEvent
from app.services import semilla
from tests.utiles import DATOS_PRUEBA

HOY = date.today().isoformat()


def _verificar(cliente, cabecera, **extra):
    cuerpo = {
        "poi_id": "demo-cholula-mercado",
        "fecha_visita": HOY,
        "observaciones": {"acceso_sin_escalones": "sí", "banio_accesible": "no"},
        "nota": "Entrada por la puerta sur",
        **extra,
    }
    return cliente.post("/moderation/verifications", json=cuerpo, headers=cabecera)


def _sin_escalones_verificados(cliente) -> list[str]:
    params = {"sin_escalones": True, "solo_verificados": True}
    return [p["poi_id"] for p in cliente.get("/pois", params=params).json()["items"]]


def test_verificacion_cambia_la_ficha_y_el_filtro(cliente, catalogo, analista, sesion):
    _, cabecera = analista
    assert "demo-cholula-mercado" not in _sin_escalones_verificados(cliente)

    r = _verificar(cliente, cabecera)
    assert r.status_code == 201
    assert r.json() == {
        "poi_id": "demo-cholula-mercado",
        "atributos_actualizados": [
            {"atributo": "acceso_sin_escalones", "valor": "si", "estado": "verificado"},
            {"atributo": "banio_accesible", "valor": "no", "estado": "verificado"},
        ],
    }

    ficha = cliente.get("/pois/demo-cholula-mercado").json()
    acceso = ficha["accesibilidad"]["acceso_sin_escalones"]
    assert (acceso["valor"], acceso["estado"], acceso["origen"], acceso["fecha"]) == (
        "si",
        "verificado",
        "equipo_verificador",
        HOY,
    )
    assert ficha["accesibilidad"]["rampa"]["estado"] == "sin_verificar"
    assert "demo-cholula-mercado" in _sin_escalones_verificados(cliente)

    evidencias = sesion.scalars(select(AccessibilityEvidence)).all()
    assert {(e.atributo, e.origen, e.descripcion) for e in evidencias} == {
        ("acceso_sin_escalones", "equipo_verificador", "Entrada por la puerta sur"),
        ("banio_accesible", "equipo_verificador", "Entrada por la puerta sur"),
    }
    auditoria = sesion.scalars(select(AuditEvent).where(AuditEvent.accion == "verificacion_campo"))
    assert auditoria.one().entidad_id == "demo-cholula-mercado"

    recientes = cliente.get("/moderation/verifications", headers=cabecera).json()["items"]
    assert {v["atributo"] for v in recientes} == {"acceso_sin_escalones", "banio_accesible"}
    assert recientes[0]["nombre"] == "Mercado demo de Cholula"
    assert "user_id" not in recientes[0] and "actor_id" not in recientes[0]


def test_una_recarga_no_pisa_lo_verificado(cliente, catalogo, analista, sesion):
    _, cabecera = analista
    assert _verificar(cliente, cabecera).status_code == 201
    semilla.cargar(sesion, curado=DATOS_PRUEBA, indicadores=False)
    acceso = cliente.get("/pois/demo-cholula-mercado").json()["accesibilidad"]
    assert acceso["acceso_sin_escalones"]["origen"] == "equipo_verificador"


def test_numeros_y_valores(cliente, catalogo, analista):
    _, cabecera = analista
    r = _verificar(
        cliente,
        cabecera,
        observaciones={"numero_escalones": "3", "pendiente_pct": "7,5", "superficie": "Empedrado"},
    )
    assert r.status_code == 201
    valores = {a["atributo"]: a["valor"] for a in r.json()["atributos_actualizados"]}
    assert valores == {"numero_escalones": "3", "pendiente_pct": "7.5", "superficie": "empedrado"}


def test_validaciones(cliente, catalogo, analista):
    _, cabecera = analista
    futura = (date.today() + timedelta(days=1)).isoformat()
    vieja = (date.today() - timedelta(days=400)).isoformat()
    malas = [
        {"observaciones": {}},
        {"observaciones": {"acceso_sin_escalones": "tal vez"}},
        {"observaciones": {"wifi": "si"}},
        {"observaciones": {"numero_escalones": "2.5"}},
        {"observaciones": {"pendiente_pct": "150"}},
        {"observaciones": {"pendiente_pct": "mucha"}},
        {"fecha_visita": futura},
        {"fecha_visita": vieja},
    ]
    for mala in malas:
        assert _verificar(cliente, cabecera, **mala).status_code == 422, mala
    assert _verificar(cliente, cabecera, poi_id="no-existe").status_code == 404


def test_solo_analista_o_admin(cliente, catalogo, ana, sesion):
    _, de_ana = ana
    assert _verificar(cliente, {}).status_code == 401
    assert _verificar(cliente, de_ana).status_code == 403
    assert cliente.get("/moderation/verifications", headers=de_ana).status_code == 403
    from tests.utiles import crear_usuario

    _, viewer = crear_usuario(sesion, "viewer@ejemplo.mx", "viewer")
    assert _verificar(cliente, viewer).status_code == 403
    ficha = cliente.get("/pois/demo-cholula-mercado").json()
    assert ficha["accesibilidad"]["acceso_sin_escalones"]["estado"] == "sin_verificar"

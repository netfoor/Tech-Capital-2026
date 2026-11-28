import pytest

from app.config import ajustes
from app.services import push

SUB = {
    "endpoint": "https://push.ejemplo.mx/abc",
    "keys": {"p256dh": "llave-p256dh", "auth": "llave-auth"},
}


@pytest.fixture
def vapid(monkeypatch):
    monkeypatch.setattr(ajustes(), "vapid_publica", "llave-publica-prueba")
    monkeypatch.setattr(ajustes(), "vapid_privada", "llave-privada-prueba")
    enviados: list[str] = []
    monkeypatch.setattr(push, "_enviar_uno", lambda sub, carga: enviados.append(sub.endpoint))
    return enviados


def test_sin_llaves_responde_503(cliente, ana):
    _, cabecera = ana
    assert cliente.get("/push/llave-publica").status_code == 503
    assert cliente.post("/push/suscripciones", json=SUB, headers=cabecera).status_code == 503


def test_suscribir_probar_y_dar_de_baja(cliente, ana, vapid):
    _, cabecera = ana
    assert cliente.get("/push/llave-publica").json() == {"llave": "llave-publica-prueba"}
    assert cliente.post("/push/suscripciones", json=SUB).status_code == 401
    assert cliente.post("/push/suscripciones", json=SUB, headers=cabecera).status_code == 201
    # Repetir la suscripción no la duplica
    assert cliente.post("/push/suscripciones", json=SUB, headers=cabecera).status_code == 201
    r = cliente.post("/push/prueba", headers=cabecera)
    assert r.status_code == 200 and r.json() == {"enviados": 1}
    assert vapid == [SUB["endpoint"]]
    baja = cliente.request(
        "DELETE", "/push/suscripciones", json={"endpoint": SUB["endpoint"]}, headers=cabecera
    )
    assert baja.status_code == 204
    assert cliente.post("/push/prueba", headers=cabecera).status_code == 404


def test_endpoint_debe_ser_https(cliente, ana, vapid):
    _, cabecera = ana
    malo = {**SUB, "endpoint": "http://push.ejemplo.mx/abc"}
    assert cliente.post("/push/suscripciones", json=malo, headers=cabecera).status_code == 422

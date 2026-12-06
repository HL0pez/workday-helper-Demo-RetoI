import pytest

pytestmark = pytest.mark.stage(3)


def test_ac_3_1_health_returns_ok(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}

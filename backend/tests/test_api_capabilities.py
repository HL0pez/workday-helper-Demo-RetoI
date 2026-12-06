import pytest

from app import content

pytestmark = pytest.mark.stage(3)


def test_ac_3_2_capabilities_returns_200_with_exact_keys(client):
    response = client.get("/api/capabilities")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert set(response.json()) == {"capabilities", "limitations", "examples", "disclaimer"}


def test_ac_3_2_capabilities_field_types(client):
    body = client.get("/api/capabilities").json()
    for key in ("capabilities", "limitations", "examples"):
        assert isinstance(body[key], list) and body[key], key
        assert all(isinstance(item, str) for item in body[key]), key
    assert isinstance(body["disclaimer"], str) and body["disclaimer"]


def test_ac_3_2_capabilities_match_content_module(client):
    body = client.get("/api/capabilities").json()
    assert body == {
        "capabilities": content.CAPABILITIES,
        "limitations": content.LIMITATIONS,
        "examples": content.EXAMPLES,
        "disclaimer": content.DISCLAIMER,
    }

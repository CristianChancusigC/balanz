import importlib.util
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_vercel_api_entrypoint_exposes_fastapi_app() -> None:
    entrypoint = REPO_ROOT / "api" / "index.py"
    assert entrypoint.is_file()

    spec = importlib.util.spec_from_file_location("vercel_api_index", entrypoint)
    assert spec is not None and spec.loader is not None

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    assert hasattr(module, "app")
    assert isinstance(module.app, FastAPI)

    client = TestClient(module.app)
    response = client.get("/api/health")
    assert response.status_code in {200, 503}
    payload = response.json()
    assert payload["service"] == "balanz"
    assert payload["status"] in {"ok", "degraded"}

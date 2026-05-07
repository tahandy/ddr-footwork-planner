from pathlib import Path
import time

from fastapi.testclient import TestClient

from ddr_footwork.api import app, reset_jobs_for_tests, run_analysis, PlannerSettings


def minimal_sm_text() -> str:
    path = Path(__file__).resolve().parents[1] / "examples" / "minimal.sm"
    return path.read_text(encoding="utf-8")


def test_run_analysis_returns_event_aligned_annotations():
    result = run_analysis(minimal_sm_text(), 0, PlannerSettings())

    assert result.annotations
    assert result.annotations[0].event_index == 0
    assert result.annotations[0].row == "1000"
    assert result.annotations[0].panels[0].panel == "Left"
    assert result.annotations[0].panels[0].foot in {"L", "R"}


def test_presets_endpoint_returns_default_profiles():
    client = TestClient(app)
    response = client.get("/api/planner/presets")

    assert response.status_code == 200
    body = response.json()
    assert "standard" in body["profiles"]
    assert {preset["id"] for preset in body["presets"]} >= {"standard", "beginner", "technical"}


def test_analyze_job_completes_with_annotations():
    reset_jobs_for_tests()
    client = TestClient(app)

    create = client.post(
        "/api/planner/analyze",
        json={
            "smText": minimal_sm_text(),
            "singleChartIndex": 0,
            "settings": {
                "preset": "standard",
                "profile": "standard",
                "allowBrackets": True,
                "beamSize": 1000,
                "costMargin": 100,
            },
        },
    )

    assert create.status_code == 200
    job_id = create.json()["jobId"]
    final = None
    for _ in range(50):
        response = client.get(f"/api/planner/jobs/{job_id}")
        assert response.status_code == 200
        body = response.json()
        if body["status"] in {"done", "error"}:
            final = body
            break
        time.sleep(0.05)

    assert final is not None
    assert final["status"] == "done"
    assert len(final["result"]["annotations"]) == 6
    assert final["result"]["annotations"][0]["eventIndex"] == 0

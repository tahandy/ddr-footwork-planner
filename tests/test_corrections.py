from pathlib import Path

from ddr_footwork.corrections import compare_correction_export


def minimal_sm_text() -> str:
    path = Path(__file__).resolve().parents[1] / "examples" / "minimal.sm"
    return path.read_text(encoding="utf-8")


def correction_export(sm_text: str) -> dict:
    return {
        "schemaVersion": 1,
        "source": {
            "kind": "sm",
            "packageName": "minimal.sm",
            "fileName": "minimal.sm",
            "sha256": "",
            "text": sm_text,
        },
        "chart": {
            "singleChartIndex": 0,
            "difficulty": "Hard",
            "meter": "1",
            "title": "Minimal",
        },
        "planner": {
            "settingsUsed": {
                "preset": "standard",
                "profile": "standard",
                "allowBrackets": True,
                "beamSize": 1000,
                "costMargin": 100,
            },
            "annotations": [],
        },
        "corrections": [
            {
                "eventIndex": 0,
                "beat": 0,
                "row": "1000",
                "panel": "Left",
                "plannerFoot": "L",
                "correctedFoot": "R",
            }
        ],
    }


def test_compare_correction_export_uses_bundled_sm_text():
    report = compare_correction_export(correction_export(minimal_sm_text()))

    assert "Correction report: Minimal / Hard 1" in report
    assert "Corrections: 1 / planner events: 6" in report
    assert "By panel: Left=1" in report
    assert "event=   0" in report


def test_compare_correction_export_supports_sm_override_hash_warning():
    data = correction_export("#TITLE:Wrong;")
    data["source"]["sha256"] = "not-the-real-hash"

    report = compare_correction_export(data, sm_override=minimal_sm_text())

    assert "source hash mismatch" in report
    assert "Corrections: 1 / planner events: 6" in report

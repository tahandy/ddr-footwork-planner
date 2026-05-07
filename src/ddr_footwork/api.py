"""FastAPI driver for browser-based footwork analysis."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from enum import Enum
from threading import Lock
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .actions import ActionModel
from .costs import LinearCostModel, WEIGHT_PROFILES
from .encoding import DOWN, LEFT, RIGHT, UP
from .motion import MovementModel
from .simfile import parse_notes_block, parse_sm_text
from .solver import SolverConfig, solve_chart
from .timing import TimingMap


PANELS = (("Left", LEFT), ("Down", DOWN), ("Up", UP), ("Right", RIGHT))


class PlannerSettings(BaseModel):
    preset: str = "standard"
    profile: str = "standard"
    allow_brackets: bool = Field(default=True, alias="allowBrackets")
    beam_size: int = Field(default=5000, alias="beamSize", ge=1, le=50000)
    cost_margin: float = Field(default=75.0, alias="costMargin", ge=0.0, le=10000.0)


class AnalyzeRequest(BaseModel):
    sm_text: str = Field(alias="smText", min_length=1)
    single_chart_index: int = Field(default=0, alias="singleChartIndex", ge=0)
    settings: PlannerSettings = PlannerSettings()


class PanelAnnotation(BaseModel):
    panel: Literal["Left", "Down", "Up", "Right"]
    foot: Literal["L", "R"]


class StepAnnotation(BaseModel):
    event_index: int = Field(alias="eventIndex")
    beat: float
    row: str
    panels: list[PanelAnnotation]
    action_type: str = Field(alias="actionType")
    step_cost: float = Field(alias="stepCost")
    total_cost: float = Field(alias="totalCost")


class AnalysisResult(BaseModel):
    chart: dict[str, str]
    settings_used: PlannerSettings = Field(alias="settingsUsed")
    annotations: list[StepAnnotation]


class JobStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    DONE = "done"
    ERROR = "error"


class JobRecord(BaseModel):
    job_id: str = Field(alias="jobId")
    status: JobStatus
    message: str
    result: AnalysisResult | None = None
    error: str | None = None


PRESETS: dict[str, PlannerSettings] = {
    "standard": PlannerSettings(preset="standard", profile="standard", allowBrackets=True),
    "beginner": PlannerSettings(preset="beginner", profile="beginner", allowBrackets=True),
    "technical": PlannerSettings(preset="technical", profile="technical", allowBrackets=True),
    "no_brackets": PlannerSettings(preset="no_brackets", profile="no_bracket", allowBrackets=False),
}

app = FastAPI(title="DDR Footwork Planner API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_executor = ThreadPoolExecutor(max_workers=2)
_jobs: dict[str, JobRecord] = {}
_lock = Lock()


@app.get("/api/planner/presets")
def planner_presets() -> dict:
    return {
        "profiles": sorted(WEIGHT_PROFILES),
        "presets": [
            {
                "id": preset_id,
                "label": preset_id.replace("_", " ").title(),
                "settings": settings.model_dump(by_alias=True),
            }
            for preset_id, settings in PRESETS.items()
        ],
    }


@app.post("/api/planner/analyze")
def analyze(request: AnalyzeRequest) -> dict[str, str]:
    settings = _normalize_settings(request.settings)
    job_id = str(uuid4())
    record = JobRecord(jobId=job_id, status=JobStatus.QUEUED, message="Queued")
    with _lock:
        _jobs[job_id] = record
    _executor.submit(_run_job, job_id, request, settings)
    return {"jobId": job_id}


@app.get("/api/planner/jobs/{job_id}", response_model=JobRecord)
def get_job(job_id: str) -> JobRecord:
    with _lock:
        record = _jobs.get(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return record


def _normalize_settings(settings: PlannerSettings) -> PlannerSettings:
    preset = PRESETS.get(settings.preset)
    if preset is None:
        return settings
    return PlannerSettings(
        preset=settings.preset,
        profile=settings.profile or preset.profile,
        allowBrackets=settings.allow_brackets,
        beamSize=settings.beam_size,
        costMargin=settings.cost_margin,
    )


def _run_job(job_id: str, request: AnalyzeRequest, settings: PlannerSettings) -> None:
    _update_job(job_id, status=JobStatus.RUNNING, message="Planning foot assignments")
    try:
        result = run_analysis(request.sm_text, request.single_chart_index, settings)
    except Exception as exc:  # noqa: BLE001 - the API should preserve solver errors as job errors.
        _update_job(job_id, status=JobStatus.ERROR, message="Analysis failed", error=str(exc))
        return
    _update_job(job_id, status=JobStatus.DONE, message="Analysis complete", result=result)


def _update_job(
    job_id: str,
    *,
    status: JobStatus,
    message: str,
    result: AnalysisResult | None = None,
    error: str | None = None,
) -> None:
    with _lock:
        _jobs[job_id] = JobRecord(
            jobId=job_id,
            status=status,
            message=message,
            result=result,
            error=error,
        )


def run_analysis(sm_text: str, single_chart_index: int, settings: PlannerSettings) -> AnalysisResult:
    sm = parse_sm_text(sm_text)
    charts = [chart for chart in sm["NOTES_BLOCKS"] if "dance-single" in chart["step_type"].lower()]
    if single_chart_index >= len(charts):
        raise ValueError(f"No dance-single chart at index {single_chart_index}")

    chart = charts[single_chart_index]
    events = parse_notes_block(chart)
    movement = MovementModel(action_model=ActionModel(allow_brackets=settings.allow_brackets))
    cost_model = LinearCostModel(profile=settings.profile)
    solver_config = SolverConfig(beam_size=settings.beam_size, cost_margin=settings.cost_margin)
    plan = solve_chart(events, TimingMap.from_sm_tags(sm), movement, cost_model, config=solver_config)

    annotations: list[StepAnnotation] = []
    for event_index, step in enumerate(plan):
        panels: list[PanelAnnotation] = []
        for panel, bit in PANELS:
            if step.action.lf_hits & bit:
                panels.append(PanelAnnotation(panel=panel, foot="L"))
            if step.action.rf_hits & bit:
                panels.append(PanelAnnotation(panel=panel, foot="R"))
        annotations.append(
            StepAnnotation(
                eventIndex=event_index,
                beat=step.event.beat,
                row=step.event.row,
                panels=panels,
                actionType=step.action.action_type.value,
                stepCost=step.step_cost,
                totalCost=step.total_cost,
            )
        )

    return AnalysisResult(
        chart={k: str(v) for k, v in chart.items() if k != "note_data"},
        settingsUsed=settings,
        annotations=annotations,
    )


def reset_jobs_for_tests() -> None:
    with _lock:
        _jobs.clear()

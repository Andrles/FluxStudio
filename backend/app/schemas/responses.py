from typing import Any, Literal
from pydantic import BaseModel, ConfigDict

Status = Literal['QUEUED','CHECKING_MODEL','DOWNLOADING_MODEL','LOADING_MODEL','PREPARING','ENCODING_PROMPT','GENERATING','DECODING','SAVING','COMPLETED','FAILED','CANCELLED']
class JobDetail(BaseModel):
    model_config = ConfigDict(extra='allow')
    error: str | None = None
    step: int | None = None
    total: int | None = None
    started: float | None = None
    output: str | None = None
    thumbnail: str | None = None
    duration_s: float | None = None
    peak_memory_gb: float | None = None
    width: int | None = None
    height: int | None = None
    prompt: str | None = None
class JobResponse(BaseModel):
    id: str
    created: str
    updated: str
    status: Status
    payload: dict[str, Any]
    detail: JobDetail
    favorite: bool
class ModelResponse(BaseModel):
    id: Literal['6bit','8bit','pup4bit','pup8bit']
    name: str
    quantization: str
    repo: str
    expected_gb: float | None
    bytes: int
    path: str
    ready: bool
    status: Literal['ready','partial','missing']
    incomplete: bool
    missing: list[str]
    memory: str
    recommended: bool
    compatible: bool
    active: bool

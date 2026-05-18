from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class IncidentFingerprint:
    affected_pod: str
    namespace: str
    symptom_vector: dict[str, float | int | str]
    error_signature: str
    causal_dag_hash: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class Resolution:
    action_type: str
    change_made: str
    yaml_diff: str
    pr_url: str | None
    simulation_confidence: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class Outcome:
    verified: bool
    time_to_resolution_mins: int
    recurrence_in_24h: bool
    effectiveness_score: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class IncidentMemoryRecord:
    incident_id: str
    timestamp: datetime
    fingerprint: IncidentFingerprint
    resolution: Resolution
    outcome: Outcome
    nl_summary: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "incident_id": self.incident_id,
            "timestamp": self.timestamp.isoformat(),
            "fingerprint": self.fingerprint.to_dict(),
            "resolution": self.resolution.to_dict(),
            "outcome": self.outcome.to_dict(),
            "nl_summary": self.nl_summary,
        }


@dataclass(frozen=True)
class DiskPressureEvent:
    pod_name: str
    timestamp: str
    duration_seconds: int


@dataclass(frozen=True)
class PVCMetrics:
    pod_name: str
    namespace: str
    pvc_name: str
    read_iops: float
    write_iops: float
    read_bytes_per_sec: float
    write_bytes_per_sec: float
    capacity_used_pct: float
    read_iops_baseline: float
    write_iops_baseline: float


@dataclass(frozen=True)
class IOAnomaly:
    pod_name: str
    pvc_name: str
    metric: str
    current_value: float
    baseline_mean: float
    z_score: float
    severity: str


@dataclass(frozen=True)
class CausalCandidate:
    source_pod: str
    target_pod: str
    lag_seconds: int
    io_spike_ratio: float
    confidence: float


@dataclass(frozen=True)
class StorageAgentReport:
    pvcs: list[PVCMetrics]
    disk_pressure_events: list[DiskPressureEvent]
    io_anomalies: list[IOAnomaly]
    high_write_pods: list[PVCMetrics]
    causal_candidates: list[CausalCandidate]

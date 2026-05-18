from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any

import numpy as np

from causal.prometheus_client import PrometheusClient
from memory.schemas import CausalCandidate, DiskPressureEvent, IOAnomaly, PVCMetrics, StorageAgentReport

logger = logging.getLogger(__name__)

BYTES_PER_IO = 65536.0


class StorageAgent:
    """
    Specializes in PVC I/O analysis and disk pressure correlation.
    Runs as a sub-agent called by SupervisorAgent.
    """

    def __init__(self, prometheus_client: PrometheusClient) -> None:
        self.prom = prometheus_client

    async def analyze(self, namespace: str) -> StorageAgentReport:
        """
        Fetches PVC metrics and returns structured analysis.
        """
        pvcs = await self._fetch_pvc_metrics(namespace)
        disk_pressure = await self._fetch_disk_pressure_events(namespace)
        io_anomalies = self._detect_io_anomalies(pvcs)

        high_write_pods = [
            pvc
            for pvc in pvcs
            if pvc.write_iops_baseline > 0 and pvc.write_iops > pvc.write_iops_baseline * 2.5
        ]
        causal_candidates = await self._find_causal_candidates(pvcs, disk_pressure)

        return StorageAgentReport(
            pvcs=pvcs,
            disk_pressure_events=disk_pressure,
            io_anomalies=io_anomalies,
            high_write_pods=high_write_pods,
            causal_candidates=causal_candidates,
        )

    async def _fetch_pvc_metrics(self, namespace: str) -> list[PVCMetrics]:
        """
        Uses these exact PromQL queries:

        Read IOPS:
          rate(kubelet_volume_stats_inodes_used[2m])

        Write bytes rate (use container fs as proxy):
          rate(container_fs_writes_bytes_total{namespace=~".+",container!=""}[2m])

        Read bytes rate:
          rate(container_fs_reads_bytes_total{namespace=~".+",container!=""}[2m])

        PVC capacity used:
          kubelet_volume_stats_used_bytes / kubelet_volume_stats_capacity_bytes

        Disk pressure events:
          kube_node_status_condition{condition="DiskPressure",status="true"}
        """

        read_iops_query = "rate(kubelet_volume_stats_inodes_used[2m])"
        write_bytes_query = 'rate(container_fs_writes_bytes_total{namespace=~".+",container!=""}[2m])'
        read_bytes_query = 'rate(container_fs_reads_bytes_total{namespace=~".+",container!=""}[2m])'
        capacity_query = "kubelet_volume_stats_used_bytes / kubelet_volume_stats_capacity_bytes"

        pvc_map_query = self._pvc_map_query(namespace)

        read_iops_current = await self._query_current(read_iops_query)
        write_bytes_current = await self._query_current(write_bytes_query)
        read_bytes_current = await self._query_current(read_bytes_query)
        capacity_current = await self._query_current(capacity_query)

        read_iops_baseline = await self._query_baseline(read_iops_query)
        write_bytes_baseline = await self._query_baseline(write_bytes_query)
        read_bytes_baseline = await self._query_baseline(read_bytes_query)
        capacity_baseline = await self._query_baseline(capacity_query)

        pvc_map = await self._fetch_pvc_map(pvc_map_query)

        pvc_keys = set(read_iops_current) | set(capacity_current) | set(pvc_map)
        entries: list[PVCMetrics] = []

        for namespace_value, pvc_name in sorted(pvc_keys):
            mapped_pods = pvc_map.get((namespace_value, pvc_name), [])
            pod_name = mapped_pods[0] if mapped_pods else pvc_name

            read_iops = read_iops_current.get((namespace_value, pvc_name), 0.0)
            read_iops_mean = read_iops_baseline.get((namespace_value, pvc_name), read_iops)

            capacity_used_pct = capacity_current.get((namespace_value, pvc_name), 0.0)

            read_bytes_per_sec = sum(
                read_bytes_current.get((namespace_value, pod), 0.0) for pod in mapped_pods
            )
            write_bytes_per_sec = sum(
                write_bytes_current.get((namespace_value, pod), 0.0) for pod in mapped_pods
            )

            write_bytes_mean = sum(
                write_bytes_baseline.get((namespace_value, pod), 0.0) for pod in mapped_pods
            )

            read_iops_mean = read_iops_mean if read_iops_mean > 0 else read_iops
            write_iops = write_bytes_per_sec / BYTES_PER_IO if BYTES_PER_IO else 0.0
            write_iops_mean = write_bytes_mean / BYTES_PER_IO if BYTES_PER_IO else 0.0

            entries.append(
                PVCMetrics(
                    pod_name=pod_name,
                    namespace=namespace_value,
                    pvc_name=pvc_name,
                    read_iops=read_iops,
                    write_iops=write_iops,
                    read_bytes_per_sec=read_bytes_per_sec,
                    write_bytes_per_sec=write_bytes_per_sec,
                    capacity_used_pct=capacity_used_pct,
                    read_iops_baseline=read_iops_mean,
                    write_iops_baseline=write_iops_mean if write_iops_mean > 0 else write_iops,
                )
            )

        return entries

    async def _fetch_disk_pressure_events(self, namespace: str) -> list[DiskPressureEvent]:
        query = 'kube_node_status_condition{condition="DiskPressure",status="true"}'
        now = time.time()
        start = now - (30 * 60)

        try:
            results = await self.prom._query_range(query, start, now)
        except Exception as exc:
            logger.warning("StorageAgent disk pressure query failed: %s", exc)
            return []

        events: list[DiskPressureEvent] = []
        for item in results:
            metric = item.get("metric", {})
            node = metric.get("node") or metric.get("instance") or "node"
            values = item.get("values", [])
            in_event = False
            start_ts = 0.0

            for ts, raw_value in values:
                try:
                    value = float(raw_value)
                except (TypeError, ValueError):
                    continue

                if value > 0 and not in_event:
                    start_ts = float(ts)
                    in_event = True
                elif value <= 0 and in_event:
                    end_ts = float(ts)
                    duration = max(0, int(end_ts - start_ts))
                    events.append(
                        DiskPressureEvent(
                            pod_name=str(node),
                            timestamp=datetime.fromtimestamp(start_ts, tz=timezone.utc).isoformat(),
                            duration_seconds=duration,
                        )
                    )
                    in_event = False

            if in_event:
                end_ts = float(values[-1][0]) if values else start_ts
                duration = max(0, int(end_ts - start_ts))
                events.append(
                    DiskPressureEvent(
                        pod_name=str(node),
                        timestamp=datetime.fromtimestamp(start_ts, tz=timezone.utc).isoformat(),
                        duration_seconds=duration,
                    )
                )

        return events

    def _detect_io_anomalies(self, pvcs: list[PVCMetrics]) -> list[IOAnomaly]:
        anomalies: list[IOAnomaly] = []
        for pvc in pvcs:
            anomalies.extend(self._check_anomaly(pvc, "read_iops", pvc.read_iops, pvc.read_iops_baseline))
            anomalies.extend(self._check_anomaly(pvc, "write_iops", pvc.write_iops, pvc.write_iops_baseline))
            if pvc.capacity_used_pct >= 0.01:
                anomalies.extend(self._check_anomaly(pvc, "capacity", pvc.capacity_used_pct, 0.5))

        return anomalies

    async def _find_causal_candidates(
        self, pvcs: list[PVCMetrics], events: list[DiskPressureEvent]
    ) -> list[CausalCandidate]:
        if not pvcs:
            return []

        namespace = pvcs[0].namespace or "default"
        history = await self.prom.fetch_window(namespace, window_minutes=5)
        if history.empty:
            return []

        restart_candidates = self._recent_restart_targets(history)
        candidates: list[CausalCandidate] = []

        for pvc in pvcs:
            if pvc.write_iops_baseline <= 0:
                continue
            ratio = pvc.write_iops / pvc.write_iops_baseline
            if ratio <= 2.5:
                continue

            for target_pod, lag_seconds in restart_candidates.items():
                if lag_seconds > 120:
                    continue
                confidence = min(0.95, 0.55 + (ratio / 10.0))
                candidates.append(
                    CausalCandidate(
                        source_pod=pvc.pod_name,
                        target_pod=target_pod,
                        lag_seconds=int(lag_seconds),
                        io_spike_ratio=float(ratio),
                        confidence=float(confidence),
                    )
                )

        return candidates

    def _recent_restart_targets(self, history_frame: Any) -> dict[str, int]:
        restart_targets: dict[str, int] = {}
        if history_frame.empty:
            return restart_targets

        timestamps = list(history_frame.index)
        if not timestamps:
            return restart_targets

        last_idx = len(timestamps) - 1
        last_time = timestamps[last_idx]

        for column in history_frame.columns:
            if not column.endswith("__restart_count") and not column.endswith("__oom_events"):
                continue

            pod_name = column.rsplit("__", 1)[0]
            series = history_frame[column].astype(float)
            if series.empty:
                continue
            last_value = float(series.iloc[last_idx])
            change_index = None

            for idx in range(last_idx - 1, -1, -1):
                if float(series.iloc[idx]) != last_value:
                    change_index = idx
                    break

            if change_index is None:
                continue

            lag_seconds = int((last_time - timestamps[change_index]).total_seconds())
            restart_targets[pod_name] = min(lag_seconds, restart_targets.get(pod_name, lag_seconds))

        return restart_targets

    @staticmethod
    def _severity_from_zscore(z_score: float) -> str:
        abs_score = abs(z_score)
        if abs_score >= 6:
            return "critical"
        if abs_score >= 4:
            return "high"
        return "medium"

    def _check_anomaly(
        self,
        pvc: PVCMetrics,
        metric: str,
        current_value: float,
        baseline_mean: float,
    ) -> list[IOAnomaly]:
        if baseline_mean <= 0:
            return []
        std = max(baseline_mean * 0.15, 1e-6)
        z_score = (current_value - baseline_mean) / std
        if abs(z_score) < 3.0:
            return []
        return [
            IOAnomaly(
                pod_name=pvc.pod_name,
                pvc_name=pvc.pvc_name,
                metric=metric,
                current_value=float(current_value),
                baseline_mean=float(baseline_mean),
                z_score=float(z_score),
                severity=self._severity_from_zscore(z_score),
            )
        ]

    async def _query_current(self, query: str) -> dict[tuple[str, str], float]:
        data = await self.prom._query_instant(query)
        results: dict[tuple[str, str], float] = {}
        for item in data:
            metric = item.get("metric", {})
            key = self._metric_key(metric)
            value = item.get("value", [None, "0"])[1]
            try:
                results[key] = float(value)
            except (TypeError, ValueError):
                results[key] = 0.0
        return results

    async def _query_baseline(self, query: str) -> dict[tuple[str, str], float]:
        now = time.time()
        start = now - (30 * 60)
        data = await self.prom._query_range(query, start, now)
        results: dict[tuple[str, str], float] = {}
        for item in data:
            metric = item.get("metric", {})
            key = self._metric_key(metric)
            values = [
                float(value)
                for _, value in item.get("values", [])
                if value not in {None, "NaN", "+Inf", "-Inf"}
            ]
            if not values:
                continue
            results[key] = float(np.mean(values))
        return results

    async def _fetch_pvc_map(self, query: str | None) -> dict[tuple[str, str], list[str]]:
        if not query:
            return {}
        try:
            results = await self.prom._query_instant(query)
        except Exception as exc:
            logger.warning("StorageAgent PVC map query failed: %s", exc)
            return {}

        pvc_map: dict[tuple[str, str], list[str]] = {}
        for item in results:
            metric = item.get("metric", {})
            namespace = metric.get("namespace") or "default"
            pvc_name = metric.get("persistentvolumeclaim")
            pod_name = metric.get("pod")
            if not pvc_name or not pod_name:
                continue
            pvc_map.setdefault((namespace, pvc_name), []).append(pod_name)

        return pvc_map

    def _pvc_map_query(self, namespace: str | None) -> str | None:
        ns_match = self._namespace_matcher(namespace)
        return f'kube_pod_spec_volumes_persistentvolumeclaims_info{{{ns_match}}}'

    @staticmethod
    def _namespace_matcher(namespace: str | None) -> str:
        if namespace and namespace not in {"*", "all", ".+"}:
            escaped = namespace.replace("\\", "\\\\").replace('"', '\\"')
            return f'namespace="{escaped}"'
        return 'namespace=~".+"'

    @staticmethod
    def _metric_key(metric: dict[str, Any]) -> tuple[str, str]:
        namespace = metric.get("namespace") or "default"
        pvc_name = metric.get("persistentvolumeclaim") or metric.get("pvc")
        if pvc_name:
            return (namespace, str(pvc_name))
        pod_name = metric.get("pod") or "unknown"
        return (namespace, str(pod_name))

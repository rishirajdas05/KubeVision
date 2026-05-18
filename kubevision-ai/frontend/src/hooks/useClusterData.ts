import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useClusterStore } from "../store/clusterStore";
import type {
  AgentStatus,
  DagData,
  IncidentsResponse,
  IOAnomaly,
  MemoryStats,
  PodMetricsResponse,
  PVCMetrics,
  CausalCandidate,
  StorageAgentReport,
} from "../types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

function isDemoMode(): boolean {
  if (import.meta.env.VITE_DEMO_MODE === "true") {
    return true;
  }
  if (typeof window === "undefined") {
    return !import.meta.env.VITE_API_BASE_URL;
  }
  return new URLSearchParams(window.location.search).has("demo") || !import.meta.env.VITE_API_BASE_URL;
}

const IS_DEMO_MODE = isDemoMode();

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export function useClusterData() {
  const setDag = useClusterStore((state) => state.setDag);
  const updatePodMetrics = useClusterStore((state) => state.updatePodMetrics);
  const setIncidents = useClusterStore((state) => state.setIncidents);
  const setMemoryStats = useClusterStore((state) => state.setMemoryStats);
  const setStorageReport = useClusterStore((state) => state.setStorageReport);
  const setAgentStatuses = useClusterStore((state) => state.setAgentStatuses);
  const setPodHistory = useClusterStore((state) => state.setPodHistory);

  const dagQuery = useQuery({
    queryKey: ["dag"],
    queryFn: () => fetchJson<DagData>("/api/dag"),
    enabled: !IS_DEMO_MODE,
  });

  const metricsQuery = useQuery({
    queryKey: ["pod-metrics"],
    queryFn: () => fetchJson<PodMetricsResponse>("/api/metrics/pods"),
    enabled: !IS_DEMO_MODE,
  });

  const incidentsQuery = useQuery({
    queryKey: ["incidents"],
    queryFn: () => fetchJson<IncidentsResponse>("/api/incidents"),
    enabled: !IS_DEMO_MODE,
  });

  const memoryStatsQuery = useQuery({
    queryKey: ["memory-stats"],
    queryFn: () => fetchJson<MemoryStats>("/api/memory/stats"),
    enabled: !IS_DEMO_MODE,
  });

  const storagePvcsQuery = useQuery({
    queryKey: ["storage-pvcs"],
    queryFn: () => fetchJson<PVCMetrics[]>("/api/storage/pvcs"),
    enabled: !IS_DEMO_MODE,
  });

  const storageAnomaliesQuery = useQuery({
    queryKey: ["storage-anomalies"],
    queryFn: () => fetchJson<IOAnomaly[]>("/api/storage/anomalies"),
    enabled: !IS_DEMO_MODE,
  });

  const storageCandidatesQuery = useQuery({
    queryKey: ["storage-candidates"],
    queryFn: () => fetchJson<CausalCandidate[]>("/api/storage/causal-candidates"),
    enabled: !IS_DEMO_MODE,
  });

  const agentStatusQuery = useQuery({
    queryKey: ["agent-status"],
    queryFn: () => fetchJson<AgentStatus[]>("/api/agents/status"),
    enabled: !IS_DEMO_MODE,
  });

  useEffect(() => {
    if (dagQuery.data) {
      setDag(dagQuery.data);
    }
  }, [dagQuery.data, setDag]);

  useEffect(() => {
    if (metricsQuery.data) {
      updatePodMetrics(metricsQuery.data.pods);
      if (metricsQuery.data.history) {
        setPodHistory(metricsQuery.data.history);
      }
    }
  }, [metricsQuery.data, setPodHistory, updatePodMetrics]);

  useEffect(() => {
    if (incidentsQuery.data) {
      setIncidents(incidentsQuery.data.incidents);
    }
  }, [incidentsQuery.data, setIncidents]);

  useEffect(() => {
    if (memoryStatsQuery.data) {
      setMemoryStats(memoryStatsQuery.data);
    }
  }, [memoryStatsQuery.data, setMemoryStats]);

  useEffect(() => {
    if (storagePvcsQuery.data || storageAnomaliesQuery.data || storageCandidatesQuery.data) {
      const report: StorageAgentReport = {
        pvcs: storagePvcsQuery.data ?? [],
        disk_pressure_events: [],
        io_anomalies: storageAnomaliesQuery.data ?? [],
        high_write_pods: (storagePvcsQuery.data ?? []).filter(
          (pvc) => pvc.write_iops_baseline > 0 && pvc.write_iops > pvc.write_iops_baseline * 2.5,
        ),
        causal_candidates: storageCandidatesQuery.data ?? [],
      };
      setStorageReport(report);
    }
  }, [
    storageAnomaliesQuery.data,
    storageCandidatesQuery.data,
    storagePvcsQuery.data,
    setStorageReport,
  ]);

  useEffect(() => {
    if (agentStatusQuery.data) {
      setAgentStatuses(agentStatusQuery.data);
    }
  }, [agentStatusQuery.data, setAgentStatuses]);

  return {
    dagQuery,
    metricsQuery,
    incidentsQuery,
    memoryStatsQuery,
    storagePvcsQuery,
    storageAnomaliesQuery,
    storageCandidatesQuery,
    agentStatusQuery,
  };
}

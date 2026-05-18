import { create } from "zustand";
import type {
  AgentStatus,
  DagData,
  Incident,
  MemoryStats,
  PodHistoryPoint,
  PodMetrics,
  StorageAgentReport,
  TimeSeriesMetric,
  TimeSeriesPoint,
  Toast,
  ToastTone,
} from "../types";

interface ClusterState {
  dag: DagData;
  pods: Record<string, PodMetrics>;
  incidents: Incident[];
  memoryStats: MemoryStats;
  toasts: Toast[];
  storageReport: StorageAgentReport;
  agentStatuses: AgentStatus[];
  timeSeries: Record<string, Record<TimeSeriesMetric, TimeSeriesPoint[]>>;
  podHistory: Record<string, PodHistoryPoint[]>;
  selectedPod: string | null;
  setDag: (dag: DagData) => void;
  updatePodMetrics: (pods: Record<string, PodMetrics>) => void;
  addIncident: (incident: Incident) => void;
  setIncidents: (incidents: Incident[]) => void;
  setMemoryStats: (memoryStats: MemoryStats) => void;
  setStorageReport: (report: StorageAgentReport) => void;
  setAgentStatuses: (statuses: AgentStatus[]) => void;
  setTimeSeries: (podName: string, metrics: Record<TimeSeriesMetric, TimeSeriesPoint[]>) => void;
  setPodHistory: (history: Record<string, PodHistoryPoint[]>) => void;
  setSelectedPod: (podName: string | null) => void;
  pushToast: (message: string, tone?: ToastTone, ttlMs?: number) => void;
  removeToast: (id: string) => void;
}

const emptyMemoryStats: MemoryStats = {
  total_incidents: 0,
  fast_path_pct: 0,
  grounded_path_pct: 0,
  cold_path_pct: 0,
  top_patterns: [],
};

const emptyStorageReport: StorageAgentReport = {
  pvcs: [],
  disk_pressure_events: [],
  io_anomalies: [],
  high_write_pods: [],
  causal_candidates: [],
};

export const useClusterStore = create<ClusterState>((set) => ({
  dag: { timestamp: null, edges: [] },
  pods: {},
  incidents: [],
  memoryStats: emptyMemoryStats,
  toasts: [],
  storageReport: emptyStorageReport,
  agentStatuses: [],
  timeSeries: {},
  podHistory: {},
  selectedPod: null,
  setDag: (dag) => set({ dag }),
  updatePodMetrics: (pods) =>
    set((state) => ({
      pods: {
        ...state.pods,
        ...pods,
      },
    })),
  addIncident: (incident) =>
    set((state) => {
      const existing = state.incidents.filter((item) => item.id !== incident.id);
      return { incidents: [incident, ...existing] };
    }),
  setIncidents: (incidents) => set({ incidents }),
  setMemoryStats: (memoryStats) => set({ memoryStats }),
  setStorageReport: (report) => set({ storageReport: report }),
  setAgentStatuses: (statuses) => set({ agentStatuses: statuses }),
  setTimeSeries: (podName, metrics) =>
    set((state) => ({
      timeSeries: {
        ...state.timeSeries,
        [podName]: metrics,
      },
    })),
  setPodHistory: (history) => set({ podHistory: history }),
  setSelectedPod: (podName) => set({ selectedPod: podName }),
  pushToast: (message, tone = "info", ttlMs = 3500) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    set((state) => ({
      toasts: [...state.toasts, { id, message, tone }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((toast) => toast.id !== id),
      }));
    }, ttlMs);
  },
  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));

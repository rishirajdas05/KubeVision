import type {
  AgentStatus,
  CausalCandidate,
  DagData,
  IOAnomaly,
  Incident,
  MemoryStats,
  PVCMetrics,
  PodMetrics,
  TimeSeriesMetric,
  TimeSeriesPoint,
} from "../types";

const BYTES_IN_MIB = 1024 * 1024;
const DEFAULT_MEMORY_LIMIT = 536_870_912;
const POSTGRES_MEMORY_LIMIT = 2_147_483_648;

const mb = (value: number) => Math.round(value * BYTES_IN_MIB);
const mbps = (value: number) => value * BYTES_IN_MIB;

const basePod = (memoryWorkingSet: number, memoryLimit = DEFAULT_MEMORY_LIMIT): PodMetrics => ({
  cpu_usage: 0.12,
  cpu_limit: 1.0,
  cpu_throttled: 0,
  memory_working_set: memoryWorkingSet,
  memory_limit: memoryLimit,
  oom_events: 0,
  network_receive: 10_000,
  network_transmit: 18_000,
  fs_reads: 1_200,
  fs_writes: 980,
  restart_count: 0,
});

export const DEMO_PODS: Record<string, PodMetrics> = {
  frontend: basePod(mb(220)),
  checkoutservice: basePod(mb(260)),
  cartservice: basePod(mb(210)),
  productcatalogservice: basePod(mb(240)),
  paymentservice: basePod(mb(230)),
  emailservice: basePod(mb(190)),
  shippingservice: basePod(mb(200)),
  recommendationservice: basePod(mb(215)),
  "redis-cart": basePod(mb(280)),
  "postgres-primary": basePod(Math.round(POSTGRES_MEMORY_LIMIT * 0.45), POSTGRES_MEMORY_LIMIT),
};

export const DEMO_DAG_EMPTY: DagData = {
  timestamp: null,
  edges: [],
};

export const DEMO_DAG_BASELINE: DagData = {
  timestamp: null,
  edges: [
    {
      source: "postgres-primary",
      target: "checkoutservice",
      lag_seconds: 75,
      causal_strength: 0.14,
      causal_type: "memory_pressure",
    },
    {
      source: "checkoutservice",
      target: "paymentservice",
      lag_seconds: 45,
      causal_strength: 0.1,
      causal_type: "network_congestion",
    },
    {
      source: "frontend",
      target: "checkoutservice",
      lag_seconds: 30,
      causal_strength: 0.12,
      causal_type: "network_congestion",
    },
    {
      source: "frontend",
      target: "productcatalogservice",
      lag_seconds: 20,
      causal_strength: 0.08,
      causal_type: "network_congestion",
    },
    {
      source: "frontend",
      target: "recommendationservice",
      lag_seconds: 20,
      causal_strength: 0.07,
      causal_type: "network_congestion",
    },
    {
      source: "frontend",
      target: "cartservice",
      lag_seconds: 25,
      causal_strength: 0.09,
      causal_type: "network_congestion",
    },
    {
      source: "cartservice",
      target: "redis-cart",
      lag_seconds: 35,
      causal_strength: 0.11,
      causal_type: "io_saturation",
    },
    {
      source: "checkoutservice",
      target: "shippingservice",
      lag_seconds: 40,
      causal_strength: 0.09,
      causal_type: "network_congestion",
    },
    {
      source: "checkoutservice",
      target: "emailservice",
      lag_seconds: 35,
      causal_strength: 0.07,
      causal_type: "network_congestion",
    },
    {
      source: "checkoutservice",
      target: "productcatalogservice",
      lag_seconds: 30,
      causal_strength: 0.08,
      causal_type: "network_congestion",
    },
  ],
};

export const DEMO_DAG_CASCADE: DagData = {
  timestamp: null,
  edges: [
    {
      source: "postgres-primary",
      target: "checkoutservice",
      lag_seconds: 75,
      causal_strength: 0.89,
      causal_type: "memory_pressure",
      label: "postgres-primary (PVC write 13.9x baseline) → checkoutservice",
    },
    {
      source: "checkoutservice",
      target: "paymentservice",
      lag_seconds: 45,
      causal_strength: 0.71,
      causal_type: "network_congestion",
    },
  ],
};

export const DEMO_INCIDENT_COLD: Incident = {
  id: "demo-incident-1",
  created_at: "",
  status: "analyzing",
  severity: "high",
  affected_pod: "checkoutservice",
  namespace: "default",
  root_cause:
    "Memory leak in postgres-primary is exhausting connection pool, causing checkoutservice to OOMKill and cascade network timeouts to paymentservice.",
  causal_chain: [
    "postgres-primary memory_pressure at 94% → checkoutservice OOMKilled (75s lag)",
    "checkoutservice crash → paymentservice connection timeout (45s lag)",
  ],
  proposed_fix: { memory_limit: "2Gi" },
  confidence: 0.91,
  memory_path: "cold",
  memory_match_score: 0.12,
  memory_case_id: null,
  simulation_result: null,
  pr_url: null,
  pr_number: null,
};

export const DEMO_INCIDENT_FAST: Incident = {
  id: "demo-incident-2",
  created_at: "",
  status: "analyzing",
  severity: "high",
  affected_pod: "checkoutservice",
  namespace: "default",
  root_cause:
    "Memory leak in postgres-primary is exhausting connection pool, causing checkoutservice to OOMKill and cascade network timeouts to paymentservice.",
  causal_chain: [
    "postgres-primary memory_pressure at 94% → checkoutservice OOMKilled (75s lag)",
    "checkoutservice crash → paymentservice connection timeout (45s lag)",
  ],
  proposed_fix: { memory_limit: "2Gi" },
  confidence: 0.97,
  memory_path: "fast",
  memory_match_score: 0.97,
  memory_case_id: "1",
  simulation_result: null,
  pr_url: null,
  pr_number: null,
};

export const DEMO_MEMORY_STATS_INITIAL: MemoryStats = {
  total_incidents: 0,
  fast_path_pct: 0,
  grounded_path_pct: 0,
  cold_path_pct: 0,
  top_patterns: [],
};

export const DEMO_MEMORY_STATS_AFTER: MemoryStats = {
  total_incidents: 1,
  fast_path_pct: 50.0,
  grounded_path_pct: 0.0,
  cold_path_pct: 50.0,
  top_patterns: [{ pattern: "OOMKilled exit code 137", recall_count: 1 }],
};

export const DEMO_POSTGRES_MEMORY_LIMIT = POSTGRES_MEMORY_LIMIT;

export const DEMO_PVC_HEALTHY: PVCMetrics[] = [
  {
    pod_name: "postgres-primary",
    namespace: "default",
    pvc_name: "postgres-data",
    read_iops: 45.2,
    write_iops: 23.1,
    read_bytes_per_sec: mbps(2.1),
    write_bytes_per_sec: mbps(1.3),
    capacity_used_pct: 0.34,
    read_iops_baseline: 44.0,
    write_iops_baseline: 22.5,
  },
  {
    pod_name: "redis-cart",
    namespace: "default",
    pvc_name: "redis-data",
    read_iops: 120.4,
    write_iops: 89.2,
    read_bytes_per_sec: mbps(0.8),
    write_bytes_per_sec: mbps(0.6),
    capacity_used_pct: 0.21,
    read_iops_baseline: 118.0,
    write_iops_baseline: 87.0,
  },
  {
    pod_name: "checkoutservice",
    namespace: "default",
    pvc_name: "checkout-data",
    read_iops: 18.6,
    write_iops: 12.4,
    read_bytes_per_sec: mbps(0.4),
    write_bytes_per_sec: mbps(0.3),
    capacity_used_pct: 0.28,
    read_iops_baseline: 17.9,
    write_iops_baseline: 11.8,
  },
  {
    pod_name: "paymentservice",
    namespace: "default",
    pvc_name: "payment-data",
    read_iops: 15.2,
    write_iops: 9.8,
    read_bytes_per_sec: mbps(0.35),
    write_bytes_per_sec: mbps(0.22),
    capacity_used_pct: 0.19,
    read_iops_baseline: 14.6,
    write_iops_baseline: 9.1,
  },
  {
    pod_name: "shippingservice",
    namespace: "default",
    pvc_name: "shipping-data",
    read_iops: 10.1,
    write_iops: 6.4,
    read_bytes_per_sec: mbps(0.24),
    write_bytes_per_sec: mbps(0.18),
    capacity_used_pct: 0.16,
    read_iops_baseline: 9.6,
    write_iops_baseline: 6.1,
  },
];

export const DEMO_PVC_CRISIS: PVCMetrics[] = DEMO_PVC_HEALTHY.map((pvc) =>
  pvc.pod_name === "postgres-primary"
    ? {
        ...pvc,
        read_iops: 48.1,
        write_iops: 312.7,
        read_bytes_per_sec: mbps(2.3),
        write_bytes_per_sec: mbps(28.4),
        capacity_used_pct: 0.89,
      }
    : pvc,
);

export const DEMO_IO_ANOMALIES: IOAnomaly[] = [
  {
    pod_name: "postgres-primary",
    pvc_name: "postgres-data",
    metric: "write_iops",
    current_value: 312.7,
    baseline_mean: 22.5,
    z_score: 8.4,
    severity: "critical",
  },
];

// Runtime generators for disk pressure events and causal candidates
export const makeDemoDiskPressureEvents = (): any[] => {
  const now = Date.now();
  return [
    {
      id: "dpe_001",
      pod_name: "postgres-primary",
      node_name: "k3s-node-01",
      timestamp: new Date(now - 4 * 60 * 1000).toISOString(),
      duration_seconds: 187,
      capacity_used_pct: 0.89,
      trigger_metric: "kubelet_volume_stats_used_bytes",
      resolved: false,
      linked_causal_candidate_id: "cc_001",
    },
    {
      id: "dpe_002",
      pod_name: "postgres-primary",
      node_name: "k3s-node-01",
      timestamp: new Date(now - 22 * 60 * 1000).toISOString(),
      duration_seconds: 43,
      capacity_used_pct: 0.86,
      trigger_metric: "kubelet_volume_stats_used_bytes",
      resolved: true,
      linked_causal_candidate_id: null,
    },
  ];
};

export const makeDemoCausalCandidates = (): CausalCandidate[] => {
  const now = Date.now();
  return [
    {
      id: "cc_001",
      source_pod: "postgres-primary",
      target_pod: "checkoutservice",
      lag_seconds: 75,
      io_spike_ratio: 13.9,
      confidence: 0.87,
      source_metric: "write_iops",
      source_value: 312.7,
      source_baseline: 22.5,
      target_event: "OOMKilled (exit code 137)",
      timestamp: new Date(now - 3 * 60 * 1000).toISOString(),
    },
    {
      id: "cc_002",
      source_pod: "postgres-primary",
      target_pod: "cartservice",
      lag_seconds: 112,
      io_spike_ratio: 13.9,
      confidence: 0.61,
      source_metric: "capacity_used_pct",
      source_value: 0.89,
      source_baseline: 0.34,
      target_event: "Liveness probe failed (timeout)",
      timestamp: new Date(now - 2 * 60 * 1000).toISOString(),
    },
  ];
};

const buildAgent = (
  agent_id: string,
  display_name: string,
  state: string,
  pods_watched: number,
  last_run_seconds_ago: number,
  current_focus: string | null,
  summary: string,
): AgentStatus => ({
  agent_id,
  display_name,
  state,
  pods_watched,
  last_run_seconds_ago,
  current_focus,
  summary,
});

export const DEMO_AGENTS_IDLE: AgentStatus[] = [
  buildAgent("cpu_agent", "CPU Agent", "idle", 10, 2, null, "All pods within baseline · 10 watched"),
  buildAgent("memory_agent", "Memory Agent", "idle", 10, 1, null, "No memory pressure · 10 pods"),
  buildAgent("storage_agent", "Storage Agent", "idle", 5, 3, null, "No I/O anomalies · 5 PVCs watched"),
  buildAgent("log_agent", "Log/IO Agent", "idle", 10, 5, null, "No errors · 10 pods · last 30m"),
];

export const DEMO_AGENTS_PHASE1: AgentStatus[] = [
  buildAgent("cpu_agent", "CPU Agent", "idle", 10, 2, null, "All pods within baseline · 10 watched"),
  buildAgent("memory_agent", "Memory Agent", "analyzing", 10, 1, "postgres-primary", "Analyzing postgres-primary working set..."),
  buildAgent("storage_agent", "Storage Agent", "anomaly", 5, 3, "postgres-primary", "1 I/O spike · 5 PVCs"),
  buildAgent("log_agent", "Log/IO Agent", "idle", 10, 5, null, "No errors · 10 pods · last 30m"),
];

export const DEMO_AGENTS_PHASE2: AgentStatus[] = [
  buildAgent("cpu_agent", "CPU Agent", "idle", 10, 2, null, "All pods within baseline · 10 watched"),
  buildAgent("memory_agent", "Memory Agent", "critical", 10, 1, "postgres-primary", "postgres-primary OOMKill imminent · 94% of limit"),
  buildAgent("storage_agent", "Storage Agent", "critical", 5, 3, "postgres-primary", "postgres-data 13.9x baseline · 89% capacity"),
  buildAgent("log_agent", "Log/IO Agent", "analyzing", 10, 5, "checkoutservice", "Reviewing error logs"),
];

export const DEMO_AGENTS_PHASE3: AgentStatus[] = [
  buildAgent("cpu_agent", "CPU Agent", "anomaly", 10, 2, null, "2 anomalies correlated · 10 pods"),
  buildAgent("memory_agent", "Memory Agent", "critical", 10, 1, "postgres-primary", "postgres-primary OOMKill imminent · 94% of limit"),
  buildAgent("storage_agent", "Storage Agent", "critical", 5, 3, "postgres-primary", "postgres-data 13.9x baseline · 89% capacity"),
  buildAgent("log_agent", "Log/IO Agent", "anomaly", 10, 5, "checkoutservice", "OOMKill detected in checkoutservice logs"),
];

export const DEMO_AGENTS_PHASE4: AgentStatus[] = [
  buildAgent("cpu_agent", "CPU Agent", "idle", 10, 2, null, "All pods within baseline · 10 watched"),
  buildAgent("memory_agent", "Memory Agent", "idle", 10, 1, null, "No memory pressure · 10 pods"),
  buildAgent("storage_agent", "Storage Agent", "idle", 5, 3, null, "No I/O anomalies · 5 PVCs watched"),
  buildAgent("log_agent", "Log/IO Agent", "idle", 10, 5, null, "No errors · 10 pods · last 30m"),
];

export const generateTimeSeriesHistory = (
  podName: string,
  metric: TimeSeriesMetric,
  currentValue: number,
  baselineValue: number,
  anomalyAtMinute?: number,
): TimeSeriesPoint[] => {
  const points: TimeSeriesPoint[] = [];
  const totalPoints = 120;
  const stepMs = 15_000;
  const now = Date.now();
  const sigma = 2.5;

  for (let index = 0; index < totalPoints; index += 1) {
    const minutesAgo = (totalPoints - 1 - index) * 0.25;
    let value = baselineValue;
    const noise = baselineValue * (Math.random() * 0.08 - 0.04);

    if (anomalyAtMinute !== undefined) {
      if (anomalyAtMinute === 0 && minutesAgo <= 3) {
        value = currentValue;
      } else {
        const spike = Math.exp(-Math.pow(minutesAgo - anomalyAtMinute, 2) / (2 * sigma * sigma));
        value = baselineValue + spike * (currentValue - baselineValue);
      }
    }

    value = Math.max(0, value + noise);
    points.push({
      timestamp: new Date(now - (totalPoints - 1 - index) * stepMs).toISOString(),
      value,
    });
  }

  return points;
};

const pvcByPod = (podName: string) =>
  DEMO_PVC_HEALTHY.find((pvc) => pvc.pod_name === podName);

const buildSeriesForPod = (podName: string, pvcWriteValue: number, pvcWriteBaseline: number, anomalyAtMinute?: number) => {
  const metrics = DEMO_PODS[podName];
  const networkValue = metrics ? metrics.network_transmit + metrics.network_receive : 0;
  return {
    cpu: generateTimeSeriesHistory(podName, "cpu", metrics?.cpu_usage ?? 0.12, (metrics?.cpu_usage ?? 0.12) * 0.9, anomalyAtMinute),
    memory: generateTimeSeriesHistory(
      podName,
      "memory",
      metrics?.memory_working_set ?? mb(200),
      (metrics?.memory_working_set ?? mb(200)) * 0.92,
      anomalyAtMinute,
    ),
    pvc_write: generateTimeSeriesHistory(podName, "pvc_write", pvcWriteValue, pvcWriteBaseline, anomalyAtMinute),
    network: generateTimeSeriesHistory(podName, "network", networkValue, networkValue * 0.9, anomalyAtMinute),
  };
};

export const DEMO_TIMESERIES_HEALTHY: Record<string, Record<TimeSeriesMetric, TimeSeriesPoint[]>> = {
  "postgres-primary": buildSeriesForPod(
    "postgres-primary",
    pvcByPod("postgres-primary")?.write_bytes_per_sec ?? mbps(1.3),
    (pvcByPod("postgres-primary")?.write_bytes_per_sec ?? mbps(1.3)) * 0.95,
  ),
  checkoutservice: buildSeriesForPod(
    "checkoutservice",
    pvcByPod("checkoutservice")?.write_bytes_per_sec ?? mbps(0.3),
    (pvcByPod("checkoutservice")?.write_bytes_per_sec ?? mbps(0.3)) * 0.95,
  ),
  "redis-cart": buildSeriesForPod(
    "redis-cart",
    pvcByPod("redis-cart")?.write_bytes_per_sec ?? mbps(0.6),
    (pvcByPod("redis-cart")?.write_bytes_per_sec ?? mbps(0.6)) * 0.95,
  ),
};

export const DEMO_TIMESERIES_CRISIS: Record<string, Record<TimeSeriesMetric, TimeSeriesPoint[]>> = {
  ...DEMO_TIMESERIES_HEALTHY,
  "postgres-primary": buildSeriesForPod(
    "postgres-primary",
    mbps(28.4),
    mbps(1.3),
    0,
  ),
};

import type {
  AgentStatus,
  CausalCandidate,
  DagData,
  Incident,
  IOAnomaly,
  LiveMessage,
  PVCMetrics,
  PodMetrics,
  StorageAgentReport,
  TimeSeriesMetric,
  TimeSeriesPoint,
} from "../types";
import {
  DEMO_AGENTS_IDLE,
  DEMO_AGENTS_PHASE1,
  DEMO_AGENTS_PHASE2,
  DEMO_AGENTS_PHASE3,
  DEMO_AGENTS_PHASE4,
  makeDemoCausalCandidates,
  makeDemoDiskPressureEvents,
  DEMO_DAG_BASELINE,
  DEMO_DAG_CASCADE,
  DEMO_INCIDENT_COLD,
  DEMO_INCIDENT_FAST,
  DEMO_IO_ANOMALIES,
  DEMO_POSTGRES_MEMORY_LIMIT,
  DEMO_PVC_CRISIS,
  DEMO_PVC_HEALTHY,
  DEMO_PODS,
  DEMO_TIMESERIES_CRISIS,
  DEMO_TIMESERIES_HEALTHY,
} from "./mockData";

const LOOP_MS = 90_000;
const PHASE_TIMES = {
  phase0: 0,
  phase1: 8_000,
  phase2: 18_000,
  phase3: 28_000,
  phase4: 38_000,
  phase5: 48_000,
  phase6: 58_000,
  phase7: 68_000,
  phase8: 78_000,
  phase9: 88_000,
} as const;

const POSTGRES_POD = "postgres-primary";
const CHECKOUT_POD = "checkoutservice";
const PAYMENT_POD = "paymentservice";
const POSTGRES_PVC = "postgres-data";
const WRITE_IOPS_START = 23.1;
const WRITE_IOPS_TARGET = 312.7;
const WRITE_BYTES_START = 1.3 * 1024 * 1024;
const WRITE_BYTES_TARGET = 28.4 * 1024 * 1024;

const deepClonePods = (pods: Record<string, PodMetrics>) => {
  const clone: Record<string, PodMetrics> = {};
  for (const [key, value] of Object.entries(pods)) {
    clone[key] = { ...value };
  }
  return clone;
};

const cloneIncident = (incident: Incident, overrides: Partial<Incident> = {}): Incident => ({
  ...incident,
  ...overrides,
  created_at: new Date().toISOString(),
});

const clonePvcs = (pvcs: PVCMetrics[]) => pvcs.map((pvc) => ({ ...pvc }));

const buildStorageReport = (
  pvcs: PVCMetrics[],
  ioAnomalies: IOAnomaly[] = [],
  causalCandidates: CausalCandidate[] = [],
  diskEvents: any[] = [],
): StorageAgentReport => ({
  pvcs: clonePvcs(pvcs),
  disk_pressure_events: diskEvents,
  io_anomalies: ioAnomalies,
  high_write_pods: pvcs.filter(
    (pvc) => pvc.write_iops_baseline > 0 && pvc.write_iops > pvc.write_iops_baseline * 2.5,
  ),
  causal_candidates: causalCandidates,
});

export class DemoEngine {
  private phase = 0;
  private listeners: Array<(msg: LiveMessage) => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private timeouts: Array<ReturnType<typeof setTimeout>> = [];
  private intervals: Array<ReturnType<typeof setInterval>> = [];
  private pods: Record<string, PodMetrics> = deepClonePods(DEMO_PODS);
  private pvcs: PVCMetrics[] = clonePvcs(DEMO_PVC_HEALTHY);
  private demoDiskPressureEvents: any[] = [];
  private demoCausalCandidates: CausalCandidate[] = [];

  start(): void {
    this.stop();
    this.phase = 0;
    this.pods = deepClonePods(DEMO_PODS);
    this.pvcs = clonePvcs(DEMO_PVC_HEALTHY);
    // recompute demo event timestamps at loop start so times read as recent
    try {
      this.demoDiskPressureEvents = makeDemoDiskPressureEvents();
      this.demoCausalCandidates = makeDemoCausalCandidates();
    } catch (e) {
      this.demoDiskPressureEvents = [];
      this.demoCausalCandidates = [];
    }
    this.emitDag(DEMO_DAG_BASELINE);
    this.emitPods();
    this.emitStorageUpdate(buildStorageReport(this.pvcs, [], [], []));
    this.emitAgentStatusUpdate(DEMO_AGENTS_IDLE);

    this.schedule(PHASE_TIMES.phase1, () => this.runPhase1());
    this.schedule(PHASE_TIMES.phase2, () => this.runPhase2());
    this.schedule(PHASE_TIMES.phase3, () => this.runPhase3Cold());
    this.schedule(PHASE_TIMES.phase4, () => this.runPhase4Simulation());
    this.schedule(PHASE_TIMES.phase5, () => this.runPhase5Pr());
    this.schedule(PHASE_TIMES.phase6, () => this.runPhase6Heal());
    this.schedule(PHASE_TIMES.phase7, () => this.runPhase7Fast());
    this.schedule(PHASE_TIMES.phase8, () => this.runPhase8Memory());
    this.schedule(PHASE_TIMES.phase9, () => this.runPhase9Loop());
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const timeout of this.timeouts) {
      clearTimeout(timeout);
    }
    for (const interval of this.intervals) {
      clearInterval(interval);
    }
    this.timeouts = [];
    this.intervals = [];
  }

  subscribe(fn: (msg: LiveMessage) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((listener) => listener !== fn);
    };
  }

  private emit(msg: LiveMessage): void {
    for (const listener of this.listeners) {
      listener(msg);
    }
  }

  private schedule(delayMs: number, fn: () => void): void {
    const id = setTimeout(fn, delayMs);
    this.timeouts.push(id);
  }

  private emitPods(): void {
    this.emit({
      type: "metric_update",
      payload: {
        namespace: "default",
        pods: deepClonePods(this.pods),
        generated_at: new Date().toISOString(),
      },
    });
  }

  private emitDag(dag: DagData): void {
    this.emit({
      type: "dag_update",
      payload: {
        ...dag,
        timestamp: new Date().toISOString(),
      },
    });
  }

  private emitIncident(incident: Incident): void {
    this.emit({
      type: "new_incident",
      payload: incident,
    });
  }

  private emitStorageUpdate(report: StorageAgentReport): void {
    this.emit({
      type: "storage_update",
      payload: report,
    });
  }

  private emitAgentStatusUpdate(statuses: AgentStatus[]): void {
    this.emit({
      type: "agent_status_update",
      payload: statuses,
    });
  }

  private emitTimeSeriesUpdate(podName: string, metrics: Record<TimeSeriesMetric, TimeSeriesPoint[]>): void {
    this.emit({
      type: "timeseries_update",
      payload: {
        pod_name: podName,
        metrics,
      },
    });
  }

  private updatePod(podName: string, patch: Partial<PodMetrics>): void {
    this.pods[podName] = { ...this.pods[podName], ...patch };
    this.emitPods();
  }

  private updatePods(pods: Record<string, Partial<PodMetrics>>): void {
    for (const [name, patch] of Object.entries(pods)) {
      this.pods[name] = { ...this.pods[name], ...patch };
    }
    this.emitPods();
  }

  private runPhase1(): void {
    this.phase = 1;
    this.emitAgentStatusUpdate(DEMO_AGENTS_PHASE1);
    const startValue = this.pods[POSTGRES_POD].memory_working_set;
    const targetValue = Math.round(DEMO_POSTGRES_MEMORY_LIMIT * 0.91);
    this.interpolate(startValue, targetValue, 6, 500, (value) => {
      const oomEvents = value >= DEMO_POSTGRES_MEMORY_LIMIT * 0.9 ? 1 : 0;
      this.updatePod(POSTGRES_POD, {
        memory_working_set: value,
        oom_events: oomEvents,
      });
    });

    let step = 0;
    const writeInterval = setInterval(() => {
      const ratio = Math.min(1, step / 10);
      const writeIops = WRITE_IOPS_START + (WRITE_IOPS_TARGET - WRITE_IOPS_START) * ratio;
      const writeBytes = WRITE_BYTES_START + (WRITE_BYTES_TARGET - WRITE_BYTES_START) * ratio;
      this.pvcs = this.pvcs.map((pvc) =>
        pvc.pod_name === POSTGRES_POD && pvc.pvc_name === POSTGRES_PVC
          ? {
              ...pvc,
              write_iops: writeIops,
              write_bytes_per_sec: writeBytes,
            }
          : pvc,
      );
      // Phase1 shows a resolved historical disk pressure event first
      const resolvedEvent = this.demoDiskPressureEvents[1] ? [this.demoDiskPressureEvents[1]] : [];
      this.emitStorageUpdate(buildStorageReport(this.pvcs, [], [], resolvedEvent));
      step += 1;
      if (step > 10) {
        clearInterval(writeInterval);
      }
    }, 1000);
    this.intervals.push(writeInterval);
  }

  private runPhase2(): void {
    this.phase = 2;
    this.emitAgentStatusUpdate(DEMO_AGENTS_PHASE2);
    this.emitDag(DEMO_DAG_CASCADE);
    this.updatePod(CHECKOUT_POD, { restart_count: 1 });
    this.schedule(1_000, () => this.updatePod(CHECKOUT_POD, { restart_count: 2 }));

    this.pvcs = clonePvcs(DEMO_PVC_CRISIS);
    // emit with both disk events and then add anomalies and causal candidates
    this.emitStorageUpdate(buildStorageReport(this.pvcs, [], [], this.demoDiskPressureEvents));
    this.schedule(400, () => {
      this.emitStorageUpdate(buildStorageReport(this.pvcs, DEMO_IO_ANOMALIES, [], this.demoDiskPressureEvents));
    });
    this.schedule(800, () => {
      this.emitStorageUpdate(buildStorageReport(this.pvcs, DEMO_IO_ANOMALIES, this.demoCausalCandidates, this.demoDiskPressureEvents));
    });
  }

  private runPhase3Cold(): void {
    this.phase = 3;
    this.emitAgentStatusUpdate(DEMO_AGENTS_PHASE3);
    const baseIncident = cloneIncident(DEMO_INCIDENT_COLD, {
      status: "analyzing",
      root_cause: "Analyzing.",
      simulation_result: null,
      pr_url: null,
      pr_number: null,
    });

    const thinkingStates = ["Analyzing.", "Analyzing..", "Analyzing..."];
    thinkingStates.forEach((text, index) => {
      this.schedule(index * 1_000, () => {
        this.emitIncident({ ...baseIncident, root_cause: text });
      });
    });

    this.schedule(3_000, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_COLD, {
          status: "fix_ready",
        }),
      );
    });
  }

  private runPhase4Simulation(): void {
    this.phase = 4;
    this.emitAgentStatusUpdate(DEMO_AGENTS_PHASE4);
    const incident = cloneIncident(DEMO_INCIDENT_COLD, {
      status: "pr_open",
      confidence: 0.94,
      pr_number: 47,
      pr_url: null,
      simulation_result: {
        proposed_memory_limit: "2Gi",
        observed_peak_bytes: 1_932_735_283,
        headroom_pct: 11.0,
        fits_on_node: true,
        resolves_oom: true,
        confidence: 0.94,
        downtime_expected: false,
      },
    });
    this.emitIncident(incident);
  }

  private runPhase5Pr(): void {
    this.phase = 5;
    const withUrl = cloneIncident(DEMO_INCIDENT_COLD, {
      status: "pr_open",
      confidence: 0.94,
      pr_number: 47,
      pr_url: "https://github.com/Surfing-Ninja/KubeVision/pull/47",
      simulation_result: {
        proposed_memory_limit: "2Gi",
        observed_peak_bytes: 1_932_735_283,
        headroom_pct: 11.0,
        fits_on_node: true,
        resolves_oom: true,
        confidence: 0.94,
        downtime_expected: false,
      },
    });
    this.emitIncident(withUrl);

    this.schedule(800, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_COLD, {
          status: "pr_approved",
          confidence: 0.94,
          pr_number: 47,
          pr_url: "https://github.com/Surfing-Ninja/KubeVision/pull/47",
          simulation_result: withUrl.simulation_result,
        }),
      );
    });
  }

  private runPhase6Heal(): void {
    this.phase = 6;
    this.emitAgentStatusUpdate(DEMO_AGENTS_IDLE);
    this.updatePods({
      [POSTGRES_POD]: {
        memory_working_set: Math.round(DEMO_POSTGRES_MEMORY_LIMIT * 0.45),
        oom_events: 0,
      },
      [CHECKOUT_POD]: {
        restart_count: 0,
      },
      [PAYMENT_POD]: {
        restart_count: 0,
      },
    });

    const edgeStart = DEMO_DAG_CASCADE.edges.map((edge) => edge.causal_strength);
    const edgeBaseline = DEMO_DAG_BASELINE.edges.map((edge) => edge.causal_strength);
    this.interpolate(1, 0, 6, 500, (value, step) => {
      const fadedEdges = DEMO_DAG_CASCADE.edges.map((edge, index) => ({
        ...edge,
        causal_strength: Math.max(
          edgeBaseline[index],
          edgeBaseline[index] + (edgeStart[index] - edgeBaseline[index]) * value,
        ),
      }));
      this.emitDag({ timestamp: null, edges: fadedEdges });
      if (step === 5) {
        this.emitDag(DEMO_DAG_BASELINE);
      }
    });

    this.schedule(1_500, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_COLD, {
          status: "resolved",
          confidence: 0.94,
          pr_number: 47,
          pr_url: "https://github.com/Surfing-Ninja/KubeVision/pull/47",
          simulation_result: {
            proposed_memory_limit: "2Gi",
            observed_peak_bytes: 1_932_735_283,
            headroom_pct: 11.0,
            fits_on_node: true,
            resolves_oom: true,
            confidence: 0.94,
            downtime_expected: false,
          },
        }),
      );
    });

    this.pvcs = clonePvcs(DEMO_PVC_HEALTHY);
    this.emitStorageUpdate(buildStorageReport(this.pvcs, [], []));
  }

  private runPhase7Fast(): void {
    this.phase = 7;
    this.updatePods({
      [POSTGRES_POD]: {
        memory_working_set: Math.round(DEMO_POSTGRES_MEMORY_LIMIT * 0.91),
        oom_events: 1,
      },
      [CHECKOUT_POD]: {
        restart_count: 1,
      },
      [PAYMENT_POD]: {
        restart_count: 1,
      },
    });
    this.emitDag(DEMO_DAG_CASCADE);

    const baseIncident = cloneIncident(DEMO_INCIDENT_FAST, {
      status: "analyzing",
      root_cause: "Retrieving memory.",
      pr_number: null,
      pr_url: null,
      simulation_result: null,
    });

    this.emitIncident(baseIncident);

    this.schedule(800, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_FAST, {
          status: "fix_ready",
        }),
      );
    });

    this.schedule(3_000, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_FAST, {
          status: "pr_open",
          pr_number: 48,
          pr_url: null,
          simulation_result: {
            proposed_memory_limit: "2Gi",
            observed_peak_bytes: 1_932_735_283,
            headroom_pct: 11.0,
            fits_on_node: true,
            resolves_oom: true,
            confidence: 0.97,
            downtime_expected: false,
          },
        }),
      );
    });

    this.schedule(4_000, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_FAST, {
          status: "pr_open",
          pr_number: 48,
          pr_url: "https://github.com/Surfing-Ninja/KubeVision/pull/48",
          simulation_result: {
            proposed_memory_limit: "2Gi",
            observed_peak_bytes: 1_932_735_283,
            headroom_pct: 11.0,
            fits_on_node: true,
            resolves_oom: true,
            confidence: 0.97,
            downtime_expected: false,
          },
        }),
      );
    });

    this.schedule(4_800, () => {
      this.emitIncident(
        cloneIncident(DEMO_INCIDENT_FAST, {
          status: "pr_approved",
          pr_number: 48,
          pr_url: "https://github.com/Surfing-Ninja/KubeVision/pull/48",
          simulation_result: {
            proposed_memory_limit: "2Gi",
            observed_peak_bytes: 1_932_735_283,
            headroom_pct: 11.0,
            fits_on_node: true,
            resolves_oom: true,
            confidence: 0.97,
            downtime_expected: false,
          },
        }),
      );
    });
  }

  private runPhase8Memory(): void {
    this.phase = 8;
  }

  private runPhase9Loop(): void {
    this.phase = 9;
    this.schedule(2_000, () => {
      this.start();
    });
  }

  selectPod(podName: string | null): void {
    if (!podName) {
      return;
    }
    const isCrisis = this.phase >= 2 && this.phase < 6;
    const metrics = (isCrisis ? DEMO_TIMESERIES_CRISIS : DEMO_TIMESERIES_HEALTHY)[podName];
    if (!metrics) {
      return;
    }
    this.emitTimeSeriesUpdate(podName, metrics);
  }

  private interpolate(
    from: number,
    to: number,
    steps: number,
    intervalMs: number,
    onStep: (value: number, step: number) => void,
  ): void {
    if (steps <= 0) {
      onStep(to, 0);
      return;
    }
    const delta = (to - from) / steps;
    let current = from;
    let step = 0;
    const intervalId = setInterval(() => {
      current += delta;
      onStep(Math.round(current), step);
      step += 1;
      if (step >= steps) {
        clearInterval(intervalId);
      }
    }, intervalMs);
    this.intervals.push(intervalId);
  }
}

export const DEMO_LOOP_MS = LOOP_MS;
export const DEMO_PHASE_TIMES = PHASE_TIMES;

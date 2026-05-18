import { useMemo, useEffect, useState } from "react";
import { useClusterStore } from "../store/clusterStore";
import type { CausalCandidate, IOAnomaly, PVCMetrics } from "../types";

const BYTES_IN_MIB = 1024 * 1024;

const toMb = (bytes: number) => bytes / BYTES_IN_MIB;

const statusForPvc = (pvc: PVCMetrics) => {
  const writeRatio = pvc.write_iops_baseline > 0 ? pvc.write_iops / pvc.write_iops_baseline : 0;
  const readRatio = pvc.read_iops_baseline > 0 ? pvc.read_iops / pvc.read_iops_baseline : 0;
  const capacityHot = pvc.capacity_used_pct >= 0.85;
  const critical = capacityHot || writeRatio > 2.5 || readRatio > 2.5;
  const warning = writeRatio > 1.5 || readRatio > 1.5;

  if (critical) {
    return { label: "Critical", tone: "critical" } as const;
  }
  if (warning) {
    return { label: "Elevated", tone: "warning" } as const;
  }
  return { label: "Normal", tone: "good" } as const;
};

const hasAnomaly = (anomalies: IOAnomaly[], pvc: PVCMetrics) =>
  anomalies.some((item) => item.pod_name === pvc.pod_name && item.pvc_name === pvc.pvc_name);

const candidateForPod = (candidates: CausalCandidate[], podName: string) =>
  candidates.find((candidate) => candidate.source_pod === podName);

export default function StoragePanel() {
  const storageReport = useClusterStore((state) => state.storageReport);
  const setSelectedPod = useClusterStore((state) => state.setSelectedPod);

  const rows = useMemo(
    () => {
      const enriched = [...storageReport.pvcs].map((pvc) => ({ pvc, status: statusForPvc(pvc) }));
      const priority = (s: string) => (s === "critical" ? 2 : s === "warning" ? 1 : 0);
      enriched.sort((a, b) => {
        const pa = priority(a.status.tone);
        const pb = priority(b.status.tone);
        if (pa !== pb) return pb - pa;
        return b.pvc.write_bytes_per_sec - a.pvc.write_bytes_per_sec;
      });
      return enriched.map((e) => e.pvc);
    },
    [storageReport.pvcs],
  );

  const anomalies = storageReport.io_anomalies;
  const candidates = storageReport.causal_candidates;
  const diskEvents = storageReport.disk_pressure_events;
  const [secondsAgo, setSecondsAgo] = useState(0);

  // increment seconds counter to show 'last checked Xs ago'
  useEffect(() => {
    const id = setInterval(() => setSecondsAgo((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // reset counter when a real disk event arrives
  useEffect(() => {
    if (diskEvents && diskEvents.length > 0) {
      setSecondsAgo(0);
    }
  }, [diskEvents.length]);

  return (
    <section className="panel-surface panel-surface--glass p-5">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">Storage agent</p>
        <h2 className="text-lg font-display text-[color:var(--ink-strong)]">PVC I/O and disk pressure</h2>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr_1fr]">
        <div className="storage-panel__section">
          <div className="storage-panel__header">PVC I/O table</div>
          <div className="storage-table">
            <div className="storage-row storage-row--head">
              <span>Pod</span>
              <span>PVC</span>
              <span>Read MB/s</span>
              <span>Write MB/s</span>
              <span>Capacity</span>
              <span>Status</span>
            </div>
            {rows.map((pvc) => {
              const status = statusForPvc(pvc);
              const anomaly = hasAnomaly(anomalies, pvc);
              return (
                <div
                  key={`${pvc.pod_name}-${pvc.pvc_name}`}
                  className={`storage-row ${anomaly ? "storage-row--anomaly" : ""} ${
                    status.tone === "critical" ? "storage-row--critical" : status.tone === "warning" ? "storage-row--warning" : ""
                  }`}
                >
                  <span className="storage-cell__primary">{pvc.pod_name}</span>
                  <span>{pvc.pvc_name}</span>
                  <span>{toMb(pvc.read_bytes_per_sec).toFixed(1)}</span>
                  <span>{toMb(pvc.write_bytes_per_sec).toFixed(1)}</span>
                  <span>{Math.round(pvc.capacity_used_pct * 100)}%</span>
                  <span className={`status-chip status-chip--${status.tone}`}>{status.label}</span>
                </div>
              );
            })}
            {rows.length === 0 ? (
              <div className="storage-row storage-row--empty">No PVC metrics available.</div>
            ) : null}
          </div>
        </div>

        <div className="storage-panel__section">
          <div className="storage-panel__header">Disk pressure events</div>
          <div className="storage-events">
            {diskEvents.length === 0 ? (
              <div className="empty-state">
                <span className="status-dot green pulsing" />
                <span>No disk pressure events detected</span>
                <span className="meta">Last checked {secondsAgo}s ago · Threshold: 85% capacity</span>
              </div>
            ) : (
              diskEvents.map((event) => {
                const candidate = candidateForPod(candidates, event.pod_name);
                return (
                  <div key={`${event.pod_name}-${event.timestamp}`} className="storage-event">
                    <div className="storage-event__title">{event.pod_name}</div>
                    <div className="storage-event__meta">
                      <span>{new Date(event.timestamp).toLocaleTimeString()}</span>
                      <span>{event.duration_seconds}s duration</span>
                    </div>
                    {candidate ? (
                      <button
                        className="button button--ghost"
                        type="button"
                        onClick={() => setSelectedPod(candidate.target_pod)}
                      >
                        Link to incident
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="storage-panel__section">
          <div className="storage-panel__header">PVC causal candidates</div>
          <div className="storage-candidates">
            {candidates.length === 0 ? (
              <div className="empty-state">
                <span className="status-dot green" />
                <span>No storage causation detected</span>
                <span className="meta">Monitoring write IOPS, capacity, and restart correlation</span>
              </div>
            ) : (
              candidates.map((candidate) => (
                <div key={`${candidate.source_pod}-${candidate.target_pod}`} className="candidate-card">
                  <div className="candidate-card__title">Storage causation detected</div>
                  <div className="candidate-card__source">{candidate.source_pod}</div>
                  <div className="candidate-card__meta">
                    PVC write: {candidate.io_spike_ratio.toFixed(1)}x baseline
                  </div>
                  <div className="candidate-card__arrow">{candidate.lag_seconds}s lag</div>
                  <div className="candidate-card__target">{candidate.target_pod} restarted</div>
                  <div className="candidate-card__confidence">Confidence: {Math.round(candidate.confidence * 100)}%</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

import { useMemo } from "react";
import { useClusterStore } from "../store/clusterStore";
import type { AgentStatus } from "../types";
import { useMemo as useMemo2 } from "react";

const agentOrder = ["cpu_agent", "memory_agent", "storage_agent", "log_agent"] as const;

const fallbackAgents: AgentStatus[] = [
  {
    agent_id: "cpu_agent",
    display_name: "CPU Agent",
    state: "idle",
    pods_watched: 0,
    last_run_seconds_ago: 0,
    current_focus: null,
    summary: "Monitoring",
  },
  {
    agent_id: "memory_agent",
    display_name: "Memory Agent",
    state: "idle",
    pods_watched: 0,
    last_run_seconds_ago: 0,
    current_focus: null,
    summary: "Monitoring",
  },
  {
    agent_id: "storage_agent",
    display_name: "Storage Agent",
    state: "idle",
    pods_watched: 0,
    last_run_seconds_ago: 0,
    current_focus: null,
    summary: "Monitoring",
  },
  {
    agent_id: "log_agent",
    display_name: "Log/IO Agent",
    state: "idle",
    pods_watched: 0,
    last_run_seconds_ago: 0,
    current_focus: null,
    summary: "Monitoring",
  },
];

const stateLabel = (status: AgentStatus) => {
  if (status.state === "critical") {
    return `Critical - ${status.current_focus ?? "attention"}`;
  }
  if (status.state === "anomaly") {
    return status.summary;
  }
  if (status.state === "analyzing") {
    return "Analyzing...";
  }
  return "Monitoring";
};

export default function AgentStatusBar() {
  const agentStatuses = useClusterStore((state) => state.agentStatuses);
  const pods = useClusterStore((s) => s.pods);
  const storageReport = useClusterStore((s) => s.storageReport);
  const incidents = useClusterStore((s) => s.incidents);

  const podCount = Object.keys(pods).length;
  const pvcCount = storageReport.pvcs.length;
  const anomalyCount = storageReport.io_anomalies.length;
  const errorCount = incidents ? incidents.length : 0;

  const topCausal = storageReport.causal_candidates && storageReport.causal_candidates.length > 0 ? storageReport.causal_candidates[0] : null;
  const ioRatio = topCausal ? topCausal.io_spike_ratio : undefined;
  const criticalPvc = storageReport.pvcs && storageReport.pvcs.length > 0 ? storageReport.pvcs.reduce((acc, p) => (p.write_bytes_per_sec > (acc?.write_bytes_per_sec ?? 0) ? p : acc), storageReport.pvcs[0]) : null;

  const ordered = useMemo(() => {
    const map = new Map(agentStatuses.map((status) => [status.agent_id, status]));
    return agentOrder.map((key, index) => map.get(key) ?? fallbackAgents[index]);
  }, [agentStatuses]);

  return (
    <section className="agent-bar">
      {ordered.map((agent) => (
        <div key={agent.agent_id} className={`agent-card agent-card--${agent.state}`}>
          <div className="agent-card__title">{agent.display_name}</div>
          <div className="agent-card__state">
            <span className={`agent-dot agent-dot--${agent.state}`} />
            <span>{stateLabel(agent)}</span>
          </div>
          <div className="agent-card__meta">
            <div>{agent.pods_watched} pods watched</div>
            <div>
              {(() => {
                const focus = agent.current_focus ?? "";
                switch (agent.agent_id) {
                  case "cpu_agent":
                    if (agent.state === "idle") return `All pods within baseline · ${podCount} watched`;
                    if (agent.state === "analyzing") return `Checking ${focus} CPU spike...`;
                    if (agent.state === "anomaly") return `${anomalyCount} anomalies correlated · ${podCount} pods`;
                    if (agent.state === "critical") return `${focus} CPU ${ioRatio ?? ""}x baseline`;
                    return agent.summary;
                  case "memory_agent":
                    if (agent.state === "idle") return `No memory pressure · ${podCount} pods`;
                    if (agent.state === "analyzing") return `Analyzing ${focus} working set...`;
                    if (agent.state === "anomaly") return `${focus} at ${Math.round((criticalPvc?.capacity_used_pct ?? 0) * 100)}% of limit`;
                    if (agent.state === "critical") return `${focus} OOMKill imminent · ${Math.round((criticalPvc?.capacity_used_pct ?? 0) * 100)}% of limit`;
                    return agent.summary;
                  case "storage_agent":
                    if (agent.state === "idle") return `No I/O anomalies · ${pvcCount} PVCs watched`;
                    if (agent.state === "analyzing") return `Scanning write IOPS patterns...`;
                    if (agent.state === "anomaly") return `${anomalyCount} I/O spike · ${pvcCount} PVCs`;
                    if (agent.state === "critical") return `${criticalPvc?.pvc_name ?? ""} ${ioRatio ?? ""}x baseline · ${Math.round((criticalPvc?.capacity_used_pct ?? 0) * 100)}% capacity`;
                    return agent.summary;
                  case "log_agent":
                    if (agent.state === "idle") return `No errors · ${podCount} pods · last 30m`;
                    if (agent.state === "analyzing") return `Parsing crash logs for ${focus}...`;
                    if (agent.state === "anomaly") return `OOMKill detected in ${focus} logs`;
                    if (agent.state === "critical") return `${errorCount} errors · ${focus} CrashLoopBackOff`;
                    return agent.summary;
                  default:
                    return agent.summary;
                }
              })()}
            </div>
          </div>
          <div className="agent-card__footer">Last run: {agent.last_run_seconds_ago}s</div>
        </div>
      ))}
    </section>
  );
}

import { useMemo } from "react";
import { useClusterStore } from "../store/clusterStore";
import type { AgentStatus } from "../types";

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
            <div>{agent.summary}</div>
          </div>
          <div className="agent-card__footer">Last run: {agent.last_run_seconds_ago}s</div>
        </div>
      ))}
    </section>
  );
}

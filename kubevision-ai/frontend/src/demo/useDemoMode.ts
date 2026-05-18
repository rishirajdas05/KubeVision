import { useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import type { Incident, MemoryStats, PodMetrics } from "../types";
import { useClusterStore } from "../store/clusterStore";
import { DemoEngine } from "./DemoEngine";
import {
  DEMO_DAG_BASELINE,
  DEMO_MEMORY_STATS_AFTER,
  DEMO_MEMORY_STATS_INITIAL,
  DEMO_PODS,
} from "./mockData";

const baseMemoryStats: MemoryStats = DEMO_MEMORY_STATS_INITIAL;
const engine = new DemoEngine();

const clonePods = (pods: Record<string, PodMetrics>) => {
  const clone: Record<string, PodMetrics> = {};
  for (const [key, value] of Object.entries(pods)) {
    clone[key] = { ...value };
  }
  return clone;
};

export const useDemoMode = (isEnabled: boolean) => {
  const [ready, setReady] = useState(false);
  const setDag = useClusterStore((state) => state.setDag);
  const updatePodMetrics = useClusterStore((state) => state.updatePodMetrics);
  const addIncident = useClusterStore((state) => state.addIncident);
  const setMemoryStats = useClusterStore((state) => state.setMemoryStats);
  const setStorageReport = useClusterStore((state) => state.setStorageReport);
  const setAgentStatuses = useClusterStore((state) => state.setAgentStatuses);
  const setTimeSeries = useClusterStore((state) => state.setTimeSeries);
  const selectedPod = useClusterStore((state) => state.selectedPod);

  const bootPods = useMemo(() => clonePods(DEMO_PODS), []);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    updatePodMetrics(bootPods);
    setDag({ ...DEMO_DAG_BASELINE, timestamp: new Date().toISOString() });
    setMemoryStats(baseMemoryStats);
    setReady(true);

    const unsubscribe = engine.subscribe((message) => {
      if (message.type === "metric_update") {
        updatePodMetrics(message.payload.pods);
      }
      if (message.type === "dag_update") {
        setDag(message.payload);
      }
      if (message.type === "new_incident") {
        const incident = message.payload as Incident;
        addIncident(incident);

        if (incident.status === "fix_ready") {
          toast.success("Fix ready: proposed patch verified");
        }
        if (incident.status === "pr_open") {
          toast.success("PR opened in GitHub");
        }
        if (incident.status === "pr_approved") {
          toast.success("PR approved — ready to apply");
        }
        if (incident.status === "resolved") {
          toast.success("Incident healed");
          setMemoryStats(DEMO_MEMORY_STATS_AFTER);
        }
      }
      if (message.type === "storage_update") {
        setStorageReport(message.payload);
      }
      if (message.type === "agent_status_update") {
        setAgentStatuses(message.payload);
      }
      if (message.type === "timeseries_update") {
        setTimeSeries(message.payload.pod_name, message.payload.metrics);
      }
    });

    engine.start();

    return () => {
      unsubscribe();
      engine.stop();
    };
  }, [
    addIncident,
    bootPods,
    isEnabled,
    setAgentStatuses,
    setDag,
    setMemoryStats,
    setStorageReport,
    setTimeSeries,
    updatePodMetrics,
  ]);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    engine.selectPod(selectedPod);
  }, [isEnabled, selectedPod]);

  return { ready };
};

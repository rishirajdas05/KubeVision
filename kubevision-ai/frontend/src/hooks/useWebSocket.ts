import { useEffect } from "react";
import { useDemoMode } from "../demo/useDemoMode";
import { useClusterStore } from "../store/clusterStore";
import type { LiveMessage } from "../types";

const DEFAULT_WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:8000/ws/live";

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

export function useWebSocket(url = DEFAULT_WS_URL): void {
  useDemoMode(IS_DEMO_MODE);

  const setDag = useClusterStore((state) => state.setDag);
  const updatePodMetrics = useClusterStore((state) => state.updatePodMetrics);
  const addIncident = useClusterStore((state) => state.addIncident);
  const setStorageReport = useClusterStore((state) => state.setStorageReport);
  const setAgentStatuses = useClusterStore((state) => state.setAgentStatuses);
  const setTimeSeries = useClusterStore((state) => state.setTimeSeries);

  useEffect(() => {
    if (IS_DEMO_MODE) {
      return;
    }

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByEffect = false;
    let reconnectAttempt = 0;

    const connect = () => {
      socket = new WebSocket(url);

      socket.onopen = () => {
        reconnectAttempt = 0;
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as LiveMessage;
        if (message.type === "dag_update") {
          setDag(message.payload);
        }
        if (message.type === "metric_update") {
          updatePodMetrics(message.payload.pods);
        }
        if (message.type === "new_incident") {
          addIncident(message.payload);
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
      };

      socket.onclose = () => {
        if (closedByEffect) {
          return;
        }
        const delay = Math.min(30000, 1000 * 2 ** reconnectAttempt);
        reconnectAttempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, [addIncident, setAgentStatuses, setDag, setStorageReport, setTimeSeries, updatePodMetrics, url]);
}

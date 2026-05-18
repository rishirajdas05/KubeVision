import { useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useClusterStore } from "../store/clusterStore";
import type { PodHistoryPoint, TimeSeriesMetric, TimeSeriesPoint } from "../types";

const BYTES_IN_MIB = 1024 * 1024;

const metricTabs: Array<{ key: TimeSeriesMetric; label: string }> = [
  { key: "cpu", label: "CPU" },
  { key: "memory", label: "Memory" },
  { key: "pvc_write", label: "PVC Write" },
  { key: "network", label: "Network" },
];

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KiB", "MiB", "GiB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const formatMetricValue = (metric: TimeSeriesMetric, value: number) => {
  if (metric === "memory") {
    return formatBytes(value);
  }
  if (metric === "pvc_write" || metric === "network") {
    return `${(value / BYTES_IN_MIB).toFixed(1)} MB/s`;
  }
  return `${value.toFixed(2)}c`;
};

const buildSeriesFromHistory = (
  history: PodHistoryPoint[],
): Record<TimeSeriesMetric, TimeSeriesPoint[]> => {
  const bucket: Record<string, { cpu?: number; memory?: number; pvc?: number; netRx?: number; netTx?: number }> = {};

  history.forEach((point) => {
    const entry = bucket[point.timestamp] ?? {};
    if (point.metric === "cpu_usage") {
      entry.cpu = point.value;
    }
    if (point.metric === "memory_working_set") {
      entry.memory = point.value;
    }
    if (point.metric === "fs_writes") {
      entry.pvc = point.value;
    }
    if (point.metric === "network_receive") {
      entry.netRx = point.value;
    }
    if (point.metric === "network_transmit") {
      entry.netTx = point.value;
    }
    bucket[point.timestamp] = entry;
  });

  const timestamps = Object.keys(bucket).sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  const cpu: TimeSeriesPoint[] = [];
  const memory: TimeSeriesPoint[] = [];
  const pvc_write: TimeSeriesPoint[] = [];
  const network: TimeSeriesPoint[] = [];

  timestamps.forEach((timestamp) => {
    const entry = bucket[timestamp];
    cpu.push({ timestamp, value: entry.cpu ?? 0 });
    memory.push({ timestamp, value: entry.memory ?? 0 });
    pvc_write.push({ timestamp, value: entry.pvc ?? 0 });
    network.push({
      timestamp,
      value: (entry.netRx ?? 0) + (entry.netTx ?? 0),
    });
  });

  return { cpu, memory, pvc_write, network };
};

const calcStats = (series: TimeSeriesPoint[]) => {
  if (!series.length) {
    return { current: 0, baseline: 0, peak: 0, status: "Normal" } as const;
  }
  const values = series.map((point) => point.value);
  const baseline = values.reduce((sum, value) => sum + value, 0) / values.length;
  const peak = Math.max(...values);
  const current = values[values.length - 1];
  const threshold = baseline * 3;
  if (current >= threshold && threshold > 0) {
    return { current, baseline, peak, status: "Anomalous" } as const;
  }
  if (current >= baseline * 1.5 && baseline > 0) {
    return { current, baseline, peak, status: "Elevated" } as const;
  }
  return { current, baseline, peak, status: "Normal" } as const;
};

export default function TimeSeriesPanel({ podName }: { podName: string }) {
  const timeSeries = useClusterStore((state) => state.timeSeries);
  const podHistory = useClusterStore((state) => state.podHistory);
  const [activeMetric, setActiveMetric] = useState<TimeSeriesMetric>("cpu");

  const seriesByMetric = useMemo(() => {
    const stored = timeSeries[podName];
    if (stored) {
      return stored;
    }
    const history = podHistory[podName];
    if (history) {
      return buildSeriesFromHistory(history);
    }
    return null;
  }, [podHistory, podName, timeSeries]);

  if (!seriesByMetric) {
    return (
      <div className="rounded-lg border border-[color:var(--border-soft)] bg-white/80 p-4 text-sm text-[color:var(--ink-soft)]">
        No time-series data available for this pod yet.
      </div>
    );
  }

  const series = seriesByMetric[activeMetric];
  const stats = calcStats(series);
  const threshold = stats.baseline * 3;
  const colorMap: Record<TimeSeriesMetric, string> = {
    cpu: "var(--accent-teal)",
    memory: "var(--accent-amber)",
    pvc_write: "var(--accent-rose)",
    network: "#2563eb",
  };
  const statusTone =
    stats.status === "Anomalous" ? "critical" : stats.status === "Elevated" ? "warning" : "good";

  return (
    <div className="timeseries-panel">
      <div className="timeseries-tabs">
        {metricTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`timeseries-tab ${activeMetric === tab.key ? "timeseries-tab--active" : ""}`}
            onClick={() => setActiveMetric(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="timeseries-chart">
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={series} margin={{ top: 6, right: 8, left: 0, bottom: 6 }}>
            <XAxis
              dataKey="timestamp"
              tickFormatter={(value: string) => new Date(value).toLocaleTimeString()}
              tick={{ fontSize: 10, fill: "#6b7280" }}
              interval={Math.floor(series.length / 6) || 0}
            />
            <YAxis tick={{ fontSize: 10, fill: "#6b7280" }} width={40} />
            <Tooltip
              formatter={(value: number) => formatMetricValue(activeMetric, value)}
              labelFormatter={(label: string) => new Date(label).toLocaleTimeString()}
            />
            {stats.baseline > 0 ? (
              <ReferenceLine y={stats.baseline} stroke="#9ca3af" strokeDasharray="4 4" />
            ) : null}
            {stats.baseline > 0 ? (
              <ReferenceArea y1={threshold} y2={Math.max(threshold, stats.peak)} fill="rgba(224, 90, 79, 0.12)" />
            ) : null}
            <Line
              type="monotone"
              dataKey="value"
              stroke={stats.status === "Anomalous" ? "#dc2626" : colorMap[activeMetric]}
              strokeWidth={2}
              dot={false}
              className={stats.status === "Anomalous" ? "timeseries-line--pulse" : ""}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="timeseries-footer">
        <div>
          <span className="timeseries-label">Current</span>
          <span className="timeseries-value">{formatMetricValue(activeMetric, stats.current)}</span>
        </div>
        <div>
          <span className="timeseries-label">Baseline</span>
          <span className="timeseries-value">{formatMetricValue(activeMetric, stats.baseline)}</span>
        </div>
        <div>
          <span className="timeseries-label">Peak (30m)</span>
          <span className="timeseries-value">{formatMetricValue(activeMetric, stats.peak)}</span>
        </div>
        <span className={`status-chip status-chip--${statusTone}`}>{stats.status}</span>
      </div>
    </div>
  );
}

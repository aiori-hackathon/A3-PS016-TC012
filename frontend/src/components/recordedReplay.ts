import { useEffect, useMemo, useState } from "react";

export type HandoverEvent = {
  time_s: number;
  cell_id: number;
  event: string;
  target_cell_id: number | null;
  decision_time_s?: number;
};

export type TwinRun = {
  archive?: "international";
  window_start_s?: number;
  window_end_s?: number;
  id: string;
  controller: string;
  speed_kmh: number;
  rng_run: number;
  events: HandoverEvent[];
};

export type TopologyNode = "ue" | "host" | "epc" | number;
export type FlowMode = "both" | "dl" | "ul" | "off";

export const controllerName: Record<string, string> = {
  xgboost: "XGBoost", logistic: "Logistic Regression",
  a3: "Native A3-RSRP", ml: "Random Forest", rule: "Custom rule-based",
};

export function eventLabel(event: HandoverEvent) {
  switch (event.event) {
    case "CONNECTION_ESTABLISHED": return "Connection established";
    case "HO_START": return "Handover started";
    case "HO_SUCCESS": return "Handover completed";
    case "HO_FAILURE": return "Handover failed";
    default: return event.event.replaceAll("_", " ").toLowerCase();
  }
}

export function useRecordedReplay(run: TwinRun, visible: boolean, startTime = 0) {
  const events = useMemo(
    () => [...run.events].sort((a, b) => a.time_s - b.time_s),
    [run.events],
  );
  // Same straight-line travel and tail as the ns-3 scenario.
  const duration = 450 / (run.speed_kmh / 3.6) + 2;
  const [time, setTime] = useState(Math.min(duration, Math.max(0, startTime)));
  const [wantsPlayback, setWantsPlayback] = useState(false);
  const [rate, setRate] = useState(1);
  const playing = wantsPlayback && time < duration;

  useEffect(() => {
    if (!visible || !playing) return;
    let previous = performance.now();
    let frame = 0;
    function advance(now: number) {
      const step = Math.min(100, Math.max(0, now - previous)) * rate / 1000;
      previous = now;
      setTime(current => Math.min(duration, current + step));
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [visible, playing, rate, duration]);

  const reached = events.filter(e => e.time_s <= time);
  const association = reached.filter(
    e => e.event === "CONNECTION_ESTABLISHED" || e.event === "HO_SUCCESS",
  ).at(-1);
  const serving = association?.cell_id ?? null;

  function seek(next: number) {
    setWantsPlayback(false);
    setTime(Math.max(0, Math.min(duration, next)));
  }

  function togglePlayback() {
    if (time >= duration) setTime(0);
    setWantsPlayback(!playing);
  }

  return { time, rate, setRate, playing, togglePlayback, seek, events, reached, serving, duration };
}

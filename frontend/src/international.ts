import raw from "./international.json?raw";
import type { Benchmark } from "./benchmark";
import type { Decision } from "./components/DecisionLedger";

type Series = {
  radio: [number,number,number,number][];
  motion: [number,number][];
  // Elapsed nanoseconds, sequence increment and repetition count.
  flows: Record<string,[number,number,number][]>;
};

export const international: {
  benchmark: Benchmark;
  decisions: Record<string,Decision[]>;
  traces: Record<string,Series>;
} = JSON.parse(raw);

export const internationalSpeeds = [...new Set(international.benchmark.runs.map(r => r.speed_kmh))].sort((a,b)=>a-b);

import { international } from "./international";
import type { BenchmarkRun } from "./benchmark";

const files = import.meta.glob<string>(
  "../../data/historical_benchmarks/final_benchmark_v1/*/{radio_measurements,packets,mobility,handover_events}.csv",
  { query: "?raw", import: "default" },
);

export type Arrival = { t: number; seq: number; excess: number | null };
type Signal = { powers:Map<number,number>; t: number; serving?: number; candidate?: number };
export type Trace = {
  radio: Signal[];
  motion: {t:number; speed:number}[];
  flows: Map<string, Arrival[]>;
  gaps: Arrival[];
  end: number;
};

function rows(csv: string) {
  return csv.trim().split(/\r?\n/).slice(1).map(line => line.split(","));
}

export async function readTrace(run: BenchmarkRun, interval: number): Promise<Trace | null> {
  if (run.archive === "international") {
    const series = international.traces[run.id];
    if (!series) return null;
    const points = new Map<number,Signal>();
    for (const [t,cell,power,serving] of series.radio) {
      const point:Signal = points.get(t) ?? {t,powers:new Map()};
      point.powers.set(cell,power);
      if (serving) point.serving=power;
      else point.candidate=Math.max(point.candidate ?? -Infinity,power);
      points.set(t,point);
    }
    const flows = new Map<string,Arrival[]>();
    const gaps:Arrival[]=[];
    let end=0;
    for(const [name,blocks] of Object.entries(series.flows)){
      let ns=0,seq=0;
      const arrivals:Arrival[]=[];
      for(const [dt,ds,count] of blocks) for(let i=0;i<count;i++){
        ns+=dt;
        seq+=ds;
        const t=ns/1e9;
        const previous=arrivals.at(-1);
        const excess=previous && ds>0 ? Math.max(0,Math.round(dt/1000)/1000-interval*ds) : null;
        const packet={t,seq,excess};
        arrivals.push(packet);
        if(excess && previous && previous.t>=run.window_start_s! && t<run.window_end_s!) gaps.push(packet);
      }
      flows.set(name,arrivals);
      end=Math.max(end,ns/1e9);
    }
    const motion=series.motion.map(([t,speed])=>({t,speed}));
    return {motion,radio:[...points.values()],flows,gaps,end:Math.max(end,series.radio.at(-1)![0])};
  }
  const path = "../../data/historical_benchmarks/final_benchmark_v1/" + run.id + "/";
  const loaders = ["radio_measurements", "packets", "handover_events", "mobility"].map(name => files[path + name + ".csv"]);
  if (loaders.some(load => !load)) return null;
  const [rsrp, packets, events, mobility] = await Promise.all(loaders.map(load => load()));
  const logged = rows(events);
  if (interval !== 10 || logged.length !== run.events.length || logged.some(([t,,cell,event,target], i) => {
    const e = run.events[i];
    return +t !== e.time_s || +cell !== e.cell_id || event !== e.event || (target ? +target : null) !== e.target_cell_id;
  })) throw Error("Archive events or packet interval differ from this run. Traces withheld.");

  const samples = new Map<number, Signal>();
  for (const [time,,,cell,power,,serving] of rows(rsrp)) {
    const point: Signal = samples.get(+time) ?? { t: +time, powers:new Map() };
    point.powers.set(+cell,+power);
    if (serving === "1") point.serving = +power;
    else point.candidate = Math.max(point.candidate ?? -Infinity, +power);
    samples.set(+time, point);
  }
  const flows = new Map<string, Arrival[]>();
  const gaps: Arrival[] = [];
  let end = 0;
  for (const [time,,flow,,sequence] of rows(packets)) {
    const list = flows.get(flow) ?? [];
    const prev = list.at(-1);
    const t = +time, seq = +sequence;
    // Work in integer microseconds so an exact 5 ms excess stays on the boundary.
    const excess = prev && seq > prev.seq
      ? Math.max(0, Math.round((t - prev.t) * 1e6) / 1000 - interval * (seq - prev.seq)) : null;
    const arrival = { t, seq, excess };
    list.push(arrival);
    if (excess) gaps.push(arrival);
    flows.set(flow, list);
    end = Math.max(end, t);
  }
  const radio = [...samples.values()];
  if (!radio.length || !flows.size) throw Error("The saved trace is incomplete.");
  const motion=rows(mobility).map(([t,,,,,speed])=>({t:+t,speed:+speed}));
  return { motion,radio, flows, gaps, end: Math.max(end, radio.at(-1)!.t) };
}

export function switches(run: BenchmarkRun) {
  return run.events.flatMap((finish, i) => {
    if (finish.event !== "HO_SUCCESS") return [];
    const start = run.events[i - 1];
    const paired = start?.event === "HO_START" && start.target_cell_id === finish.cell_id;
    return [{ t: finish.time_s, from: paired ? start.cell_id : "?", to: finish.cell_id,
      start: paired ? start.time_s : null, decision:finish.decision_time_s }];
  });
}

export type Switch = ReturnType<typeof switches>[number];

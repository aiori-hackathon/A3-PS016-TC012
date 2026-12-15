import { ArrowUpRight, ChartNoAxesColumn, Download } from "lucide-react";
import { policyColors, policyLabels, type BenchmarkRun as Run } from "../benchmark";
import { internationalSpeeds } from "../international";
import { SwitchBoard } from "./Evidence";
import type { PageId } from "../pages";
import { switches } from "../traces";
import SignalTimeline from "./SignalTimeline";

type Props = {
  exportRuns: () => void;
  runs: Run[]; speed: number; legacy: boolean; legacySpeeds: number[]; legacyError:string; rng: number; numbers: number[];
  policy: string; page: PageId; interval: number;
  selectArchive: (legacy:boolean, value: number) => void; setRng: (value: number) => void;
  setPolicy: (value: string) => void; navigate: (page: PageId) => void;
  onReplay: (id: string, time: number) => void;
};

const order = ["a3", "rule", "ml", "xgboost", "logistic"];
const valid = (r: Run) => r.id === r.controller + "_speed" + r.speed_kmh + "_run" + r.rng_run;
const num = (value: number, digits = 0) => Number.isFinite(value) ? value.toFixed(digits) : "—";
function delta(value: number, reference: number) {
  if (!Number.isFinite(value) || !Number.isFinite(reference) || reference <= 0) return "—";
  const pct = 100 * (value / reference - 1);
  return (pct > 0 ? "+" : "") + pct.toFixed(2) + "%";
}

function Comparison({ runs, base, inspect }: {
  runs: Run[]; base?: Run; inspect: (id: string) => void;
}) {
  const max = Math.max(1, ...runs.map(r => r.gaps_over_5ms).filter(Number.isFinite));
  const published = runs.some(r=>r.archive==="international");
  const models = runs.filter(r => ["ml", "xgboost", "logistic"].includes(r.controller));
  const improved = new Set(models.map(r => r.controller)).size === models.length && base && models.length > 0 && models.every(m => valid(m) &&
    m.gaps_over_5ms < base.gaps_over_5ms && m.throughput_mbps > base.throughput_mbps &&
    m.throughput_mbps < base.throughput_mbps * 1.05);
  return <><SwitchBoard runs={runs} inspect={inspect}/><section className="matrix">
    <h2>{improved ? "ML controllers recorded fewer long gaps and a small throughput gain" : "Controller results"}</h2>
    <p>Matched by archived LTE scenario, speed and RNG run. Switch times mark completion. Select a controller to inspect its events.</p>
    <div className="mrow mhead"><span>Controller</span><span>Excess gaps &gt;5 ms</span><span>Worst excess</span><span>Throughput</span><span>Cell switches</span></div>
    {order.map(id => {
      const matches = runs.filter(r => r.controller === id);
      const r = matches[0];
      if (!r || matches.length !== 1) return <p key={id}>{policyLabels[id]} · {r ? "Ambiguous match" : "No matching run"}</p>;
      const compare = base && valid(r) && id !== "a3";
      const color = policyColors[id];
      return <div className="mrow" key={id}>
        <button style={{color}} onClick={() => inspect(id)}>{policyLabels[id]} <ArrowUpRight size={15}/></button>
        <div><small>Excess gaps &gt;5 ms</small><strong>{num(r.gaps_over_5ms)}</strong> {compare && <em>{delta(r.gaps_over_5ms, base.gaps_over_5ms)}</em>}
          <div className="meter"><div style={{width: (100 * r.gaps_over_5ms / max) + "%", background: color}}/></div></div>
        <div><small>Worst excess</small>{num(r.max_excess_gap_ms, 2)} ms</div>
        <div><small>Throughput</small>{num(r.throughput_mbps, 4)} Mbps<br/><em>{compare ? delta(r.throughput_mbps, base.throughput_mbps) : r === base ? "A3 reference" : "No A3 match"}</em></div>
        <div><small>Cell switches</small>{switches(r).map(s => <div key={s.t}>{s.from} → {s.to} · {s.t.toFixed(3)} s</div>)}{!switches(r).length && "None completed"}{r.ho_failures>0 && <div className="failed-count">{r.ho_failures} failed</div>}</div>
      </div>;
    })}
    <p>Percent changes use native A3-RSRP as the reference. {published ? "One bearer per UE. Raw gaps above 100 ms and timing windows are in the run diagnostics." : "Legacy A3 counts include some gaps exactly at the 5 ms boundary due to floating-point precision."}</p>
  </section></>;
}

export default function Monitor(p: Props) {
  const { runs, policy, speed, rng, page } = p;
  const one = (id: string) => {
    const group = runs.filter(r => r.controller === id);
    return group.length === 1 ? group[0] : undefined;
  };
  const run = one(policy);
  const a3 = one("a3");
  const base = a3 && valid(a3) ? a3 : undefined;
  const matched = run && valid(run) && base;
  const comparison = page === "comparison";
  const metrics = [
    { key: "gaps_over_5ms", title: "Excess gaps >5 ms", unit: "", digits: 0 },
    { key: "max_excess_gap_ms", title: "Worst excess gap", unit: "ms", digits: 2 },
    { key: "throughput_mbps", title: "Throughput", unit: "Mbps", digits: 4 },
  ] as const;
  const overview = page === "overview";
  return <div className={overview ? "monitor overview" : "monitor"}>
    <div className="controls">
      {overview && <header><h2>Run selection</h2>
        <button className="export-button" aria-label="Export CSV" title="Export CSV" disabled={!runs.length} onClick={p.exportRuns}><Download size={17}/></button>
      </header>}
      <label>Scenario<select aria-label="Scenario and UE speed" value={p.legacy ? "legacy-"+speed : speed}
        onChange={e=>p.selectArchive(e.target.value.startsWith("legacy-"),Number(e.target.value.split("-").at(-1)))}>
        <optgroup label="International · LTE · 1 bearer">
          {internationalSpeeds.map(s=><option value={s} key={s}>1 bearer · {s} km/h</option>)}
        </optgroup>
        {p.legacySpeeds.length>0 && <optgroup label="Legacy LTE archive">
          {p.legacySpeeds.map(s=><option key={s} value={"legacy-"+s}>Legacy · {s} km/h</option>)}
        </optgroup>}
      </select></label>
      {p.legacyError && <small role="status">Legacy archive unavailable</small>}
      <label>RNG run<select value={rng} onChange={e => p.setRng(+e.target.value)}>
        {p.numbers.map(n => <option value={n} key={n}>Run {n}</option>)}</select></label>
      {!comparison && <label>
        <span><i className="policy-dot" style={{background: policyColors[policy]}}/>Controller</span>
        <select value={policy} onChange={e => p.setPolicy(e.target.value)}>
        {order.map(id => <option key={id} value={id}>{policyLabels[id]}</option>)}</select></label>}
      {page==="events" && <button className="jump decision-jump" onClick={()=>document.getElementById("decision-view")?.scrollIntoView({block:"start"})}>Inspect ML decisions</button>}
      {!overview && <button className="jump" onClick={() => p.navigate(comparison ? "events" : "comparison")}><ChartNoAxesColumn size={17}/>{comparison ? "Handover timeline" : "Compare controllers"}</button>}
    </div>
    {comparison ? <Comparison runs={runs} base={base} inspect={id => { p.setPolicy(id); p.navigate("events"); }}/> :
      !run ? <p className="notice missing-run" role="status">No unique archived run for this selection. Choose another controller or scenario.</p> : <>
        {page === "overview" && <section className="readings" aria-label="Run metrics">
          <header><h2>Performance</h2><button className="compare-link" onClick={()=>p.navigate("comparison")}>Compare <ArrowUpRight size={15}/></button></header>
          {metrics.map(({key,title,unit,digits}) => <div key={key}>
            <span>{title}</span>
            <strong>{num(run[key], digits)} <small>{unit}</small></strong>
            {matched && run !== base && <span className={matched[key] > 0 && Number.isFinite(run[key]) && run[key] !== matched[key]
              ? ((run[key] > matched[key]) === (key === "throughput_mbps") ? "improved" : "regressed")
              : undefined}>{delta(run[key], matched[key])}</span>}
          </div>)}
          <p>{!matched ? "No matched A3 run" : run === base ? "Native A3-RSRP reference" : "Change vs native A3-RSRP"}</p>
        </section>}
        <SignalTimeline key={(run.archive??"legacy")+run.id} overview={page==="overview"} run={run} interval={p.interval} onReplay={p.onReplay}/>
      </>}
    <p className="definition">{!p.legacy && runs[0] && <>International ns-3 benchmark · 1 UE, 3 LTE cells, 1 bearer. Run metrics use {runs[0].window_start_s} s up to {runs[0].window_end_s} s, excluding the end. </>}Excess gap = time between arrivals in one flow minus expected spacing ({p.interval} ms per sequence step). Radio duration runs from handover start to completion.</p>
  </div>;
}

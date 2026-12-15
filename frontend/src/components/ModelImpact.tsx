import { useState, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { policyColors, policyLabels, type BenchmarkRun } from "../benchmark";
import { international, internationalSpeeds } from "../international";
import "./modelImpact.css";

const models = ["ml", "xgboost", "logistic"];
const archive = international.benchmark.runs;
const seeds = [...new Set(archive.map(r => r.rng_run))].sort((a,b)=>a-b);

function summarize(rows: BenchmarkRun[]) {
  const gaps = rows.reduce((sum,r)=>sum+r.gaps_over_5ms,0);
  const mbps = rows.reduce((sum,r)=>sum+r.throughput_mbps,0)/rows.length;
  return { gaps, meanGaps:gaps/rows.length, mbps };
}

// Require identical speed, RNG run, scenario and measurement window in each pair.
function pairedResults(model:string, runs:number[]) {
  const baseline:BenchmarkRun[] = [], selected:BenchmarkRun[] = [];
  const points = [];
  for (const speed of internationalSpeeds) {
    const batch = archive.filter(r=>r.speed_kmh===speed && r.archive==="international");
    for (const rng of runs) {
      const find=(id:string)=>batch.filter(r=>r.rng_run===rng && r.controller===id);
      const a=find("a3"), b=find(model);
      if(a.length!==1 || b.length!==1 || a[0].window_start_s!==b[0].window_start_s ||
         a[0].window_end_s!==b[0].window_end_s || ![a[0],b[0]].every(r=>
           Number.isFinite(r.window_start_s) && Number.isFinite(r.window_end_s) &&
           Number.isFinite(r.gaps_over_5ms) && Number.isFinite(r.throughput_mbps))) return null;
      baseline.push(a[0]);
      selected.push(b[0]);
    }
    points.push({speed,a3:summarize(baseline.slice(-runs.length)),ml:summarize(selected.slice(-runs.length))});
  }
  if(!baseline.length) return null;
  return {points, count:baseline.length, a3:summarize(baseline), ml:summarize(selected)};
}

function change(base:number, result:number) {
  if (base<=0) return "Unavailable";
  const pct=(result/base-1)*100;
  return (pct>0?"+":"")+pct.toFixed(2)+"%";
}

type Point = NonNullable<ReturnType<typeof pairedResults>>["points"][number];
type ChartProps = {
  points:Point[]; metric:"meanGaps"|"mbps"; model:string;
  speed:number; select:(speed:number)=>void;
};

function SpeedChart({points,metric,model,speed,select}:ChartProps) {
  const gaps=metric==="meanGaps";
  const values=points.flatMap(p=>[p.a3[metric],p.ml[metric]]);
  const min=gaps?0:Math.floor(Math.min(...values)/0.04)*0.04;
  const step=gaps ? Math.max(1,Math.ceil(Math.max(...values)/25)*5)
    : Math.max(0.01,Math.ceil((Math.max(...values)-min)/0.05)*0.01);
  const height=(value:number)=>(value-min)/(5*step)*100;
  const format=(value:number)=>gaps?String(value):value.toFixed(4);
  const name=gaps?"Mean excess gaps over 5 ms per run":"Mean throughput in Mbps";
  return <div className="impact-graph" role="group" aria-label={name}>
    {Array.from({length:6},(_,i)=><div key={i} className="impact-grid" aria-hidden="true" style={{bottom:i*20+"%"}}>
      <span>{(min+i*step).toFixed(gaps?0:2)}</span>
    </div>)}
    {!gaps && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {(["a3","ml"] as const).map(key=><polyline key={key} fill="none" stroke={key==="a3"?policyColors.a3:policyColors[model]}
        vectorEffect="non-scaling-stroke" strokeWidth="2.5" strokeDasharray={key==="a3"?"6 4":undefined}
        points={points.map((p,i)=>[(i+0.5)/points.length*100,100-height(p[key][metric])].join(",")).join(" ")}/>)}
    </svg>}
    {points.map(p=><button key={p.speed} type="button" aria-pressed={speed===p.speed}
      aria-label={p.speed+" km/h, "+name+", native A3 "+format(p.a3[metric])+", "+policyLabels[model]+" "+format(p.ml[metric])}
      onClick={()=>select(p.speed)} onFocus={()=>select(p.speed)}>
      {(["a3","ml"] as const).map(key=>gaps?
        <i key={key} className={"impact-bar "+key} style={{height:height(p[key][metric])+"%"}}/>:
        <i key={key} className={"impact-point "+key} style={{bottom:height(p[key][metric])+"%"}}/>)}
      <span>{p.speed}</span>
    </button>)}
  </div>;
}

type Props = {
  initialSpeed:number; initialPolicy:string;
  inspect:(model:string,speed:number,rng:number)=>void;
};

export default function ModelImpact({initialSpeed,initialPolicy,inspect}:Props) {
  const [model,setModel]=useState(models.includes(initialPolicy)?initialPolicy:"ml");
  const [speed,setSpeed]=useState(initialSpeed);
  const [rng,setRng]=useState("all");
  const runs=rng==="all"?seeds:[Number(rng)];
  const data=pairedResults(model,runs);
  const name=policyLabels[model];
  const point=data?.points.find(p=>p.speed===speed)??data?.points[0];
  return <section className="impact" aria-label="ML performance against native A3"
    style={{"--ml":policyColors[model],"--a3":policyColors.a3} as CSSProperties}>
    <div className="impact-controls">
      <div role="group" aria-label="ML controller">{models.map(id=>
        <button key={id} aria-pressed={id===model} onClick={()=>setModel(id)}>
          <i style={{background:policyColors[id]}}/>{policyLabels[id]}
        </button>)}</div>
      <label>RNG run <select value={rng} onChange={e=>setRng(e.target.value)}>
        <option value="all">All runs</option>
        {seeds.map(n=><option key={n} value={n}>Run {n}</option>)}
      </select></label>
    </div>
    {!data || !point ? <p role="status">A complete set of matching A3 runs is unavailable for this selection.</p> : <>
      <div className="impact-key">
        <span><i style={{background:policyColors.a3}}/>Native A3-RSRP</span>
        <span><i style={{background:policyColors[model]}}/>{name}</span>
        <small>{data.count} matched pairs across {data.points.length} speeds</small>
      </div>
      <div className="impact-panels">
        <article>
          <h2>Excess reception gaps &gt;5 ms</h2>
          <div className="impact-summary"><strong>{change(data.a3.gaps,data.ml.gaps)}</strong>
            <span>{data.a3.gaps} → {data.ml.gaps} total gaps</span></div>
          <p>Mean count per run</p>
          <SpeedChart points={data.points} model={model} metric="meanGaps" speed={point.speed} select={setSpeed}/>
          <footer>UE speed (km/h)</footer>
        </article>
        <article>
          <h2>Mean throughput</h2>
          <div className="impact-summary"><strong>{change(data.a3.mbps,data.ml.mbps)}</strong>
            <span>{data.a3.mbps.toFixed(4)} → {data.ml.mbps.toFixed(4)} Mbps</span></div>
          <p>Mbps · expanded vertical scale</p>
          <SpeedChart points={data.points} model={model} metric="mbps" speed={point.speed} select={setSpeed}/>
          <footer>UE speed (km/h)</footer>
        </article>
      </div>
      <div className="impact-focus" aria-live="polite">
        <div><span>Selected speed</span><b>{point.speed} km/h</b></div>
        <div><span>Excess gaps per run</span><b>{point.a3.meanGaps} → {point.ml.meanGaps}</b></div>
        <div><span>Throughput (Mbps)</span><b>{point.a3.mbps.toFixed(4)} → {point.ml.mbps.toFixed(4)}</b></div>
        <div><span>Inspect timeline</span><div>{runs.map(n=>
          <button key={n} onClick={()=>inspect(model,point.speed,n)}>Run {n} <ArrowUpRight size={14}/></button>
        )}</div></div>
      </div>
      <p className="impact-note">Select a speed on either graph to inspect the same point on both. Each pair uses the same speed, RNG run and time window. Windows vary by speed. Throughput gives each run equal weight.</p>
    </>}
  </section>;
}

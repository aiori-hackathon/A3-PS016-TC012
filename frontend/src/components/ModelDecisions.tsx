import { useEffect, useState } from "react";
import { BrainCircuit } from "lucide-react";
import { type BenchmarkRun, policyColors, policyLabels } from "../benchmark";
import { international } from "../international";
import { loadRecordedData } from "../recordedData";
import { scorePrototypes, type PrototypeBundle } from "../modelPrototype";
import { readTrace, type Trace } from "../traces";
import type { TwinRun } from "./recordedReplay";

import { DecisionLedger, type Decision } from "./DecisionLedger";
import RecordedModels from "./RecordedModels";

type Context = { rows:Decision[]; bundle:PrototypeBundle; trace:Trace|null };
function reconstruct(trace:Trace|null,d:Decision) {
  if(!trace)return null;
  const i=trace.radio.findLastIndex(s=>s.t<=d.time_s);
  const now=trace.radio[i], prev=trace.radio[i-1];
  const motion=trace.motion.findLast(m=>m.t<=d.time_s);
  if(!now || !prev || !motion || d.time_s-now.t>.2 || d.time_s-motion.t>.2)return null;
  const a=now.powers.get(d.serving_cell), b=now.powers.get(d.candidate_cell);
  const pa=prev.powers.get(d.serving_cell), pb=prev.powers.get(d.candidate_cell);
  if(a==null||b==null||pa==null||pb==null||Math.abs(b-a-d.rsrp_delta_db)>.00001)return null;
  const slope=((b-a)-(pb-pa))/(now.t-prev.t);
  return [a,b,b-a,slope,1,motion.speed,d.time_s-motion.t];
}

function MatchedInputs({run,time,seek}:{run:TwinRun;time:number;seek:(sec:number)=>void}){
  const [data,setData]=useState<Context>();
  const [error,setError]=useState("");
  const id="ml_speed"+run.speed_kmh+"_run"+run.rng_run;
  useEffect(()=>{
    const ac=new AbortController();
    Promise.all([
      run.archive ? Promise.resolve({data:international.decisions}) : loadRecordedData<Record<string,Decision[]>>("rf-decisions",ac.signal),
      loadRecordedData<PrototypeBundle>("handover-prototypes",ac.signal),
      run.archive ? Promise.resolve({data:international.benchmark}) : loadRecordedData<{runs:BenchmarkRun[]}>("benchmark",ac.signal),
    ]).then(async ([logs,models,benchmark])=>{
      const source=benchmark.data.runs.find(r=>r.id===id);
      const trace=source ? await readTrace(source,10).catch(()=>null) : null;
      if(!ac.signal.aborted)setData({rows:logs.data[id]??[],bundle:models.data,trace});
    }).catch(()=>{if(!ac.signal.aborted)setError("Decision archive unavailable. Reload to retry.")});
    return ()=>ac.abort();
  },[id,run.archive]);
  if(!data)return <p role="status">{error||"Loading model decisions…"}</p>;
  if(!data.rows.length)return <p>No matched decision log.</p>;
  const current=data.rows.findLast(d=>d.time_s<=time);
  const inputs=current && reconstruct(data.trace,current);
  const scores=inputs && scorePrototypes(data.bundle,inputs);
  const threshold=data.bundle.threshold;
  return <>
    <p>Random Forest logged these decisions at {run.speed_kmh} km/h in run {run.rng_run}. XGBoost and Logistic Regression scores use the same reconstructed inputs. These are hypothetical recommendations on RF inputs.</p>
    <div className="decision-steps">{data.rows.map(d=><button key={d.time_s} aria-pressed={current===d} onClick={()=>seek(d.time_s)}>
      {d.time_s.toFixed(3)} s · {d.serving_cell} → {d.candidate_cell}</button>)}</div>
    {!current ? <p>Choose a decision or play to {data.rows[0].time_s.toFixed(3)} s.</p> : <>
      <div className="decision-input"><strong>Cell {current.serving_cell} → {current.candidate_cell}</strong>
        <span>Margin <b>{current.rsrp_delta_db.toFixed(3)} dB</b></span>
        {inputs && <><span>Serving <b>{inputs[0].toFixed(2)} dBm</b></span><span>Candidate <b>{inputs[1].toFixed(2)} dBm</b></span>
        <span>Trend <b>{inputs[3].toFixed(2)} dB/s</b></span><span>Input age <b>{Math.round(inputs[6]*1000)} ms</b></span></>}
      </div>
      {["ml","xgboost","logistic"].map((key,i)=>{
        const score=i===0?current.handover_score:scores?.[i-1].score;
        const action=i===0?current.action:scores?.[i-1].action;
        return <div key={key} className="scoreline">
          <div><b>{policyLabels[key]}</b><small>{i?"Recalculated":"Recorded"}</small></div>
          <div className="scoretrack"><div style={{width:(score??0)*100+"%",background:policyColors[key]}}/><i style={{left:threshold*100+"%"}}/></div>
          <output>{score?.toFixed(4)??"—"}</output><strong style={{color:policyColors[key]}}>{action??"Unavailable"}</strong>
        </div>;
      })}
      <p>{current.ho_completed_at_s!=null?"Recorded RF completion at "+current.ho_completed_at_s.toFixed(6)+" s. ":""}Scores are prototype outputs. A recommendation alone does not confirm a cell switch.</p>
    </>}
    <details><summary>Recorded Random Forest log · {data.rows.length} decisions</summary>
      <DecisionLedger rows={data.rows} seek={seek} time={current?.time_s}/></details>
  </>;
}

export default function ModelDecisions(props:{run:TwinRun;time:number;seek:(sec:number)=>void}){
  const [recorded,setRecorded]=useState(true);
  return <section className="models">
    <header><h2><BrainCircuit size={19}/>Model decisions</h2><span>Handover threshold ≥ 0.60</span></header>
    <div className="modes">
      <button aria-pressed={recorded} onClick={()=>setRecorded(true)}>Recorded decisions</button>
      <button aria-pressed={!recorded} onClick={()=>setRecorded(false)}>Score the same inputs</button>
    </div>
    {recorded?<RecordedModels {...props}/>:<MatchedInputs {...props}/>}
  </section>;
}

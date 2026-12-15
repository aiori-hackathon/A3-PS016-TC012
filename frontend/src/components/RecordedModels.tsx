import { international } from "../international";
import { useState } from "react";
import archive from "../decisionArchive.json";
import { policyColors, policyLabels } from "../benchmark";
import { DecisionLedger, type Decision } from "./DecisionLedger";
import type { TwinRun } from "./recordedReplay";

export default function RecordedModels({run,time:clock,seek}:{run:TwinRun;time:number;seek:(s:number)=>void}){
  const [index,setIndex]=useState(0);
  const logs:Record<string,{rows:Decision[]}>=archive.runs;
  const groups=["ml","xgboost","logistic"].map(id=>({
    id, rows:run.archive ? international.decisions[id+"_speed"+run.speed_kmh+"_run"+run.rng_run]??[] : logs[id+"_speed"+run.speed_kmh+"_run"+run.rng_run]?.rows??[]
  }));
  const times=[...new Set(groups.flatMap(g=>g.rows.map(d=>d.time_s)))].sort((a,b)=>a-b);
  const choose=(t:number)=>run.archive ? seek(t) : setIndex(times.indexOf(t));
  const time=run.archive ? times.findLast(t=>t<=clock) : times[index];
  const current=groups.flatMap(g=>g.rows).find(d=>d.time_s===time);
  if(!times.length)return <p>No one-bearer log for this speed and RNG run.</p>;
  return <>
    <p>{run.archive ? "International ns-3 benchmark · 1 bearer per UE" : "Separate one-bearer experiment with an independent replay clock"} · {run.speed_kmh} km/h · RNG run {run.rng_run}</p>
    <div className="decision-steps">{times.map(t=><button key={t} aria-pressed={t===time} onClick={()=>choose(t)}>{t.toFixed(3)} s</button>)}</div>
    {!current ? <p>Select a decision time to inspect the recorded model scores.</p> : <>
    <div className="decision-input"><strong>Cell {current.serving_cell} → {current.candidate_cell}</strong>
      <span>Candidate advantage <b>{current.rsrp_delta_db.toFixed(4)} dB</b></span>
      <span>Recorded at <b>{time.toFixed(3)} s</b></span></div>
    {groups.map(({id,rows})=>{
      const d=rows.find(r=>r.time_s===time);
      const last=rows.findLast(r=>r.time_s<time && r.ho_completed_at_s!=null && r.candidate_cell===current.candidate_cell);
      return <div className="scoreline" key={id}>
        <div><b>{policyLabels[id]}</b><small>{d?.ho_completed_at_s!=null?"Completed "+d.ho_completed_at_s.toFixed(6)+" s":d?"Recorded":"No entry at this time"}</small></div>
        {d ? <><div className="scoretrack"><div style={{width:(d.handover_score??0)*100+"%",background:policyColors[id]}}/><i style={{left:"60%"}}/></div>
          <output>{d.handover_score?.toFixed(6)??"—"}</output><strong style={{color:policyColors[id]}}>{d.action}</strong></> :
          <span className="no-score">{last?.ho_completed_at_s!=null?"Already switched at "+last.ho_completed_at_s.toFixed(6)+" s":"No logged recommendation"}</span>}
      </div>;
    })}
    </>}
    <p>Each score comes from the controller’s simulation log. The vertical line marks the 0.60 threshold. <a href={run.archive?international.benchmark.metadata.source:archive.source} target="_blank" rel="noreferrer">Source runs ↗</a></p>
    {groups.map(({rows,id})=><details key={id}><summary>{policyLabels[id]} · {rows.length} recorded decisions</summary>
      <DecisionLedger rows={rows} time={time} seek={choose}/></details>)}
  </>;
}

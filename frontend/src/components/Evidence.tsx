import type { BenchmarkRun } from "../benchmark";
import { policyColors, policyLabels } from "../benchmark";
import { switches, type Trace } from "../traces";
import { ArrowRight } from "lucide-react";

export function PacketWindow({trace,event}:{trace:Trace;event:{t:number;failed?:boolean}}){
  return <div className="packet-window">
    <h3>Packet arrivals <span>±100 ms from {event.failed?"failure":"completion"}</span></h3>
    {[...trace.flows].map(([key,list])=>{
      const nearby=list.filter(p=>Math.abs(p.t-event.t)<=.1);
      return <div className="packet-row" key={key}><b>{key.slice(4).replace("_"," ").toUpperCase()}</b>
        <div>{nearby.map(p=><i key={p.seq} title={p.t.toFixed(6)+" s · sequence "+p.seq}
          className={(p.excess??0)>5?"late-packet":undefined} style={{left:50+(p.t-event.t)*500+"%"}}/>)}</div></div>;
    })}
    <div className="packet-axis"><span>-100 ms</span><span>{event.failed?"Failure":"Switch"}</span><span>+100 ms</span></div>
    <p>Ticks mark arrivals. Diamonds mark the first packet after an excess gap over 5 ms.</p>
  </div>;
}

export function SwitchBoard({runs,inspect}:{runs:BenchmarkRun[];inspect:(id:string)=>void}){
  const items=["a3","rule","ml","xgboost","logistic"].flatMap(id=>runs.filter(r=>r.controller===id));
  const last=Math.max(1,...items.flatMap(r=>r.events.map(e=>e.time_s)));
  const end=Math.ceil(last*1.08);
  return <section className="switch-board">
    <h2>When did each controller switch?</h2>
    <p>Completion and failure times share one simulation clock. Select a row for packet evidence.</p>
    {items.map(r=><button key={r.id} onClick={()=>inspect(r.controller)}>
      <b style={{color:policyColors[r.controller]}}>{policyLabels[r.controller]}</b>
      <span className="race-track">
        {r.events.filter(e=>e.event==="HO_FAILURE").map(e=><span key={e.time_s} className="failed-count" style={{left:e.time_s/end*100+"%"}}>Failed · {e.time_s.toFixed(3)}s</span>)}
        {switches(r).map(s=><span key={s.t} style={{left:s.t/end*100+"%",color:policyColors[r.controller]}}>
        <i/>{s.from}→{s.to} · {s.t.toFixed(3)}s</span>)}</span>
      <ArrowRight size={15}/>
    </button>)}
    <div className="race-axis">{[0,.25,.5,.75,1].map(f=><span key={f}>{f*end}s</span>)}</div>
  </section>;
}

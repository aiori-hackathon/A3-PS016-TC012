import { useEffect, useRef, useState } from "react";
import ModelDecisions from "./ModelDecisions";
import Corridor from "./Corridor";
import { PacketWindow } from "./Evidence";
import { useRecordedReplay } from "./recordedReplay";
import { Activity, ArrowUpRight, Play } from "lucide-react";
import { policyColors, policyLabels, type BenchmarkRun } from "../benchmark";
import { readTrace, switches, type Trace, type Switch } from "../traces";

type Attempt = (Switch & {failed?:false}) | {
  t:number; failed:true; reconnect?:number;
};

function label(event:Attempt, short=false) {
  if (event.failed === true) return short ? "Failed" : "Handover failed";
  return (short ? "" : "Cell ") + event.from + " → " + event.to;
}

function Arrivals({ trace, event }: { trace: Trace; event: Attempt }) {
  return <div className="arrivals">
    <h3>Packet arrivals around {event.failed ? "failure" : "completion"} <span>Simulation time in seconds</span></h3>
    <div className="flow header-row"><span>Flow</span><span>Last before</span><span>First after</span><span>Spacing</span><span>Excess</span></div>
    {[...trace.flows].map(([name, list]) => {
      const i = list.findIndex(a => a.t >= event.t);
      const left = i<0 ? list.at(-1) : list[i - 1], right = list[i];
      return <div className="flow" key={name}>
        <b>{name.replace("ue1_", "").replace("_", " ").toUpperCase()}</b>
        <span><small>Before</small>{left?.t.toFixed(6) ?? "—"}</span>
        <span><small>After</small>{right?.t.toFixed(6) ?? "—"}</span>
        <span><small>Spacing</small>{left && right ? ((right.t - left.t) * 1000).toFixed(3) + " ms" : "—"}</span>
        <span className={(right?.excess ?? 0) > 5 ? "long" : ""}><small>Excess</small>{right?.excess == null ? "—" : right.excess.toFixed(3) + " ms"}</span>
      </div>;
    })}
  </div>;
}

// Missing sequence numbers can hide a reception pause in the adjusted metric.
function rawSpacing(trace: Trace, event: Attempt) {
  const durations = [...trace.flows.values()].flatMap(list => {
    const i = list.findIndex(a => a.t >= event.t);
    return i > 0 ? [(list[i].t - list[i-1].t) * 1000] : [];
  });
  return durations.length ? Number(Math.max(...durations).toFixed(3)) + " ms" : "Unavailable";
}

// The arrival interval spanning completion can differ from the worst gap in the run.
function spanningGap(trace: Trace, event: Attempt) {
  const values = [...trace.flows.values()].map(list => list.find(a => a.t >= event.t)?.excess)
    .filter((n): n is number => n != null);
  const gap = values.length ? Math.max(...values) : null;
  if (gap === null) return "—";
  return <span className={gap > 5 ? "long-gap" : undefined}>{Number(gap.toFixed(3))} ms</span>;
}

function Plot({ trace, events, current, select, color, time, seek, duration }: {
  time:number; duration:number; seek:(t:number)=>void;
  trace: Trace | null; events: Attempt[]; current: number; select: (i: number) => void; color: string;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const { radio, gaps, end } = trace ?? { radio: [], gaps: [], end: duration };
  const limit = Math.ceil(end);
  const x = (t: number) => t / limit * 100;
  const peak = Math.max(20, ...gaps.map(a => a.excess!));
  const line = (key: "candidate" | "serving") => radio.map((s,i) =>
    s[key] == null ? "" : (i && radio[i-1][key] != null ? "L" : "M") + x(s.t) + " " + (-30 - s[key]) * 2.5
  ).join(" ");
  const nearest = cursor == null ? null : radio.reduce((a,b) => Math.abs(a.t-cursor) < Math.abs(b.t-cursor) ? a : b);
  const nearby = cursor == null ? [] : gaps.filter(g => Math.abs(g.t-cursor) <= 0.1);
  return <>
    {trace && <div className="legend">
      <b>RSRP · dBm</b><span>Serving</span><span>Strongest candidate</span><span>Excess gap · ms</span><small>Labels show peak excess across flows at each event.</small>
    </div>}
    <div className={trace ? "plot" : "plot events-only"} onClick={e=>{
      if((e.target as Element).closest("button"))return;
      const rect=e.currentTarget.getBoundingClientRect();
      seek((e.clientX-rect.left)/rect.width*limit);
    }} onPointerLeave={() => setCursor(null)} onPointerMove={e => {
      const rect = e.currentTarget.getBoundingClientRect();
      setCursor(Math.max(0, Math.min(limit, (e.clientX - rect.left) / rect.width * limit)));
    }}>
      {[0,1,2,3,4].map(i => <div className="tick" key={i} style={{left: i * 25 + "%"}}><span>{limit*i/4}s</span></div>)}
      {trace && <>
      {[-30,-50,-70,-90].map(v => <div className="gridline" key={v} style={{top: (-30-v)*2.5}}><span>{v}</span></div>)}
      {[0,peak].map(v => <div className="gridline" key={v} style={{top: 246 - 62*v/peak}}><span>{v}</span></div>)}
      <svg viewBox="0 0 100 246" preserveAspectRatio="none" role="img" aria-label="Serving and strongest neighbour RSRP above packet excess gaps at reception time">
        <path d={line("candidate")} stroke="var(--signal-candidate)" strokeDasharray="6 4"/>
        <path d={line("serving")} stroke="var(--signal-serving)"/>
        <path d={gaps.map(g => "M" + x(g.t) + " 246v-" + 62*g.excess!/peak).join(" ")} stroke="var(--excess-gap)"/>
      </svg>
      <div className="threshold" style={{bottom: 62*5/peak}}><span>5 ms</span></div>
      </>}
      <div className="playhead" style={{left:x(time)+"%"}}/>
      {events.map((e,i) => <div key={e.t} className="switch-line" data-selected={i===current} style={{left: x(e.t)+"%", color: e.failed ? "var(--excess-gap)" : i === current ? color : "#d3d3d3"}}>
        <button aria-label={"Inspect " + label(e) + " at " + e.t.toFixed(3) + " s"} aria-pressed={i===current}
          onClick={() => { select(i); setCursor(null); }}>{label(e,true)} <b>{e.t.toFixed(3)}s</b></button>
        {trace && <span className="gap-number" title="Largest excess across flows spanning this event">{spanningGap(trace, e)}</span>}
      </div>)}
      {nearest && cursor != null && <div className="probe" style={{left:x(cursor)+"%"}}>
        <div style={cursor > limit/2 ? {right:5} : {left:5}}>
          <b>RSRP at {nearest.t.toFixed(2)} s</b><br/>
          Serving {nearest.serving?.toFixed(1) ?? "—"} dBm<br/>Candidate {nearest.candidate?.toFixed(1) ?? "—"} dBm<br/>
          Peak ±100 ms around {cursor.toFixed(3)} s<br/>{nearby.length ? Math.max(...nearby.map(g => g.excess!)).toFixed(3) + " ms excess" : "No positive excess"}
        </div></div>}
    </div>
  </>;
}

export default function SignalTimeline({ run, interval, onReplay,overview }: {
  overview:boolean;
  run: BenchmarkRun; interval: number; onReplay: (id: string, time: number) => void;
}) {
  const packetPanel = useRef<HTMLDetailsElement>(null);
  const [trace, setTrace] = useState<Trace | null>();
  const [error, setError] = useState("");
  const completed = switches(run);
  const failures = run.events.flatMap((e,i)=>{
    if(e.event!=="HO_FAILURE")return [];
    const next = run.events[i+1];
    return [{failed:true as const,t:e.time_s,reconnect:next?.event==="CONNECTION_ESTABLISHED"?next.time_s:undefined}];
  });
  const events:Attempt[] = [...completed,...failures].sort((a,b)=>a.t-b.t);
  const player = useRecordedReplay(run,true,events[0]?.t??0);
  const index = Math.max(0,events.findLastIndex(e=>e.t<=player.time));
  const event = events[index];
  useEffect(() => {
    let active = true;
    readTrace(run, interval).then(data => { if (active) setTrace(data); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [run, interval]);
  function inspect(i: number) {
    player.seek(events[i].t);
    if(!overview) document.querySelector(".inspection")?.scrollIntoView({block:"nearest"});
    else if(window.matchMedia("(max-width: 900px)").matches)
      document.querySelector(".snapshot")?.scrollIntoView({block:"nearest"});
  }
  const color = policyColors[run.controller];
  const packetDetails = <>
    <div className="choice">{events.map((e,i) => <button key={e.t} aria-pressed={index===i} onClick={() => inspect(i)}>
      {label(e)} · {e.t.toFixed(6)} s</button>)}
      {event && <button className="replay-link" onClick={() => onReplay(run.id, event.t)}><Play size={14}/>Replay topology</button>}
    </div>
    {event ? <div className="inspection" aria-live="polite">
      {event.failed === true ? <div className="radio-time">
        <strong className="failed-count">Handover failed</strong>
        <span>Failure <b>{event.t.toFixed(6)} s</b></span>
        <span>Reconnected <b>{event.reconnect==null?"Not logged":event.reconnect.toFixed(6)+" s"}</b></span>
      </div> : <div className="radio-time"><strong>{label(event)}</strong>
        {run.archive && <span>Decision <b>{event.decision==null?"Not logged":event.decision.toFixed(3)+" s"}</b></span>}
        <span>Start <b>{event.start == null ? "—" : event.start.toFixed(6) + " s"}</b></span>
        <span>Completed <b>{event.t.toFixed(6)} s</b></span>
        <span>Radio duration <b>{event.start == null ? "—" : ((event.t-event.start)*1000).toFixed(3) + " ms"}</b></span>
      </div>}
      {!overview && trace && <PacketWindow trace={trace} event={event}/>}
      {trace && <Arrivals trace={trace} event={event}/>}
    </div> : <p className="notice">No completed handovers logged.</p>}
  </>;
  const strict = trace?.gaps.filter(g => g.excess! > 5).length;
  return <>
    {overview && <>
      <Corridor run={run} player={player}/>
      <aside className="snapshot">
        <header><h2>{event?.failed ? "Failure inspection" : "Switch inspection"}</h2>
          {event && <button className="packet-link" onClick={() => {
            const detail = packetPanel.current;
            if (detail) {
              detail.open = true;
              detail.scrollIntoView({block:"nearest"});
              detail.querySelector("summary")?.focus({preventScroll:true});
            }
          }}>Details <ArrowUpRight size={15}/></button>}
        </header>
        <div className="switch-tabs">{events.map((e,i)=><button key={e.t} aria-pressed={i===index} onClick={()=>inspect(i)}>
          {label(e)}<b>{e.t.toFixed(3)} s</b></button>)}</div>
        {event && <div className="snapshot-values">
          {event.failed === true ? <span>Reconnected<b>{event.reconnect==null?"Not logged":event.reconnect.toFixed(3)+" s"}</b></span> :
            <span>Radio duration<b>{event.start==null?"-":((event.t-event.start)*1000).toFixed(3)+" ms"}</b></span>}
          {trace && event.failed ? <span>Max raw spacing<b>{rawSpacing(trace,event)}</b></span> :
            trace ? <span>Max excess at switch<b>{spanningGap(trace,event)}</b></span> :
            <span>{event.failed?"Failed":"Completed"}<b>{event.t.toFixed(6)} s</b></span>}
        </div>}
        {trace && event?.failed && <p>Peak excess at failure was {spanningGap(trace,event)} after adjusting for packet sequence numbers.</p>}
        {trace && event && <PacketWindow event={event} trace={trace}/>}
        {!completed.length && <p className="failed-count">No completed handovers logged.</p>}
      </aside>
    </>}
    <section className="instrument">
    <div className="instrument-head"><h2><Activity size={18}/>Handover timeline</h2>
      {overview ? <button className="decision-jump" onClick={()=>{
        const decisions=document.getElementById("decision-view");
        decisions?.scrollIntoView({block:"start"});
        decisions?.focus({preventScroll:true});
      }}>ML decisions <ArrowUpRight size={15}/></button> :
        <strong style={{color}}>{policyLabels[run.controller]} · {completed.length} completed{failures.length>0 && " · "+failures.length+" failed"}</strong>}
    </div>
    {trace !== undefined && <Plot time={player.time} duration={player.duration} seek={player.seek} trace={trace} events={events} current={index} select={inspect} color={color}/>}
    {!trace && <p className="notice" role={error ? "alert" : "status"}>{error || (trace === null ?
        "Switch times are recorded. This archive has no RSRP or packet arrival samples for this run." :
        "Loading archived radio and packet traces…")}</p>}
    {trace && strict !== run.gaps_over_5ms && <p className="notice">The archive reports {run.gaps_over_5ms} gaps above 5 ms. At microsecond precision, {strict} exceed 5 ms and {trace.gaps.filter(g => g.excess === 5).length} equal 5 ms. Comparisons use archive counts.</p>}
    {!overview && packetDetails}
  </section>
  {overview && <details className="packet-detail" ref={packetPanel}>
    <summary>{trace ? "Packet timing and radio duration" : "Radio timing and topology"}</summary>
    {packetDetails}
  </details>}
  <div id="decision-view" tabIndex={-1}><ModelDecisions run={run} time={player.time} seek={player.seek}/></div>
  </>;
}

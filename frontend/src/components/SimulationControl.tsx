import FleetReplay from "./FleetReplay";
import { useEffect, useState } from "react";
import { Activity, AlertTriangle, ArrowLeftRight, ArrowUpRight, Check, ChevronDown, Clock3, LoaderCircle, Play, RadioTower, Server, Settings2, Terminal, Unplug } from "lucide-react";
import { internationalSpeeds } from "../international";
import { controllerName } from "./recordedReplay";
import "./inspection.css";
import { DecisionLedger, type Decision } from "./DecisionLedger";

type Controller = "a3" | "rule" | "ml" | "xgboost" | "logistic";
type JobStatus = "queued" | "running" | "completed" | "failed";
type Scenario = "normal" | "pingpong" | "scalability";
type Timing = {
  timed_handovers:number;
  matched_decisions:number;
  mean_execution_ms:number|null;
  mean_decision_to_completion_ms:number|null;
  mean_dl_gap_ms:number|null;
  mean_ul_gap_ms:number|null;
  pingpong:{pingpong_count:number;mean_return_ms:number|null};
};
type Scale = {cells:number;ues:number;rrc_mode:string;dl_rb:number;ul_rb:number;
  per_ue:{imsi:string;cells:string[];dl_rx:number;ul_rx:number;ho_success:number;ho_failure:number;connections:number}[]};
type JobResult = {
  replay_tracks?: Record<string,number[][]>;
  scalability?:Scale;
  scenario?:Scenario;
  live_timing?:Timing;
  controller: Controller;
  speed_kmh: number;
  rng_run: number;
  ho_starts: number;
  ho_successes: number;
  logged_ho_failures: number;
  received_packets_logged: number;
  model_decisions?: Decision[];
  handover_events: { time_s: string; imsi: string; cell_id: string; event: string; target_cell_id: string }[];
};
type Job = {
  job_id: string;
  status: JobStatus;
  error: string | null;
  result: JobResult | null;
};

const API = import.meta.env.VITE_API_BASE_URL as string | undefined;
const jobTitles: Record<JobStatus, string> = {
  queued: "Job queued", running: "Simulation running", completed: "Simulation completed", failed: "Simulation failed",
};

function TimingResults({timing:t}:{timing:Timing}) {
  const ms=(value:number|null)=>value==null?"Unavailable":value.toFixed(3)+" ms";
  return <section className="models">
    <h3>Handover timing</h3>
    <p>{t.timed_handovers} timed handovers · {t.matched_decisions} matched decision timestamps</p>
    <div className="table-scroll"><table><thead><tr>
      <th>Mean radio duration</th><th>Decision to completion</th><th>Mean DL gap</th><th>Mean UL gap</th>
    </tr></thead><tbody><tr>
      <td>{ms(t.mean_execution_ms)}</td><td>{ms(t.mean_decision_to_completion_ms)}</td>
      <td>{ms(t.mean_dl_gap_ms)}</td><td>{ms(t.mean_ul_gap_ms)}</td>
    </tr></tbody></table></div>
    <p>DL and UL use the maximum raw packet spacing around each handover, averaged by direction.</p>
    <p>Returns within 4 s · {t.pingpong.pingpong_count}
      {t.pingpong.mean_return_ms!=null && " · Mean return time "+ms(t.pingpong.mean_return_ms)}</p>
  </section>;
}

function JobOutput({ result }: { result: JobResult }) {
  const metrics = [
    ["Handover starts", result.ho_starts], ["Completed handovers", result.ho_successes],
    ["Logged HO failures", result.logged_ho_failures], ["Received packet records", result.received_packets_logged],
  ] as const;
  return <section className="inspect-card sim-output">
    <div className="inspect-head"><h2><ArrowLeftRight size={17}/>UI-launched ns-3 results</h2>
      <span className="inspect-aside">{result.controller === "xgboost" ? "XGBoost" : result.controller === "logistic" ? "Logistic Regression" : controllerName[result.controller]} · {result.speed_kmh} km/h · Run {result.rng_run} · {result.scenario==="pingpong"?"Reversal":result.scenario==="scalability"?"Scalability":"Normal"}</span>
    </div>
    <div className="sim-metrics">
      {metrics.map(([name, value]) => <div key={name}><span>{name}</span><strong>{value.toLocaleString()}</strong></div>)}
    </div>
    {result.scalability && <Paths data={result.scalability}/> }
    {result.live_timing && <TimingResults timing={result.live_timing}/>}
    {["ml","xgboost","logistic"].includes(result.controller) && <section className="models">
      <h3>Logged model decisions</h3>
      {result.model_decisions?.length ? <DecisionLedger rows={result.model_decisions}/> :
        <p>The server returned no individual model scores for this job. See the event log for outcomes.</p>}
    </section>}
    <details className="inspect-details">
      <summary>Recorded events <span>{result.handover_events.length} entries <ChevronDown size={14}/></span></summary>
      {result.handover_events.length ? <div className="inspect-table-wrap" role="region" aria-label="Live job handover events" tabIndex={0}><table>
        <thead><tr><th>Time (s)</th><th>Event</th><th>UE (IMSI)</th><th>Cell</th><th>Target</th></tr></thead>
        <tbody>{result.handover_events.map((event, i) =>
          <tr key={i}><td>{Number(event.time_s).toFixed(4)}</td><td>{event.event}</td><td>{event.imsi}</td>
            <td>{event.cell_id}</td><td>{event.target_cell_id || "—"}</td></tr>)}</tbody>
      </table></div> : <p className="inspect-empty">No events were logged for this job.</p>}
    </details>
  </section>;
}

export default function SimulationControl() {
  const [controller, setController] = useState<Controller>("a3");
  const [speed, setSpeed] = useState(30);
  const [scenario,setScenario]=useState<Scenario>("normal");
  const [legacyServer,setLegacyServer]=useState(false);
  const [runs,setRuns]=useState<number[]>([11,12]);
  const [capable,setCapable]=useState(false);
  const [cells,setCells]=useState(5);
  const [ues,setUes]=useState(10);
  const [ul,setUl]=useState(100);
  const [rrc,setRrc]=useState("ideal");
  const scaled=scenario==="scalability";
  const blocked=scaled && controller==="a3" && ues===10 && rrc==="real";
  // /api/scenarios describes the legacy archive even on the newer server.
  // The job schema is authoritative for launching experiments.
  useEffect(()=>{
    if(!API)return;
    const ac=new AbortController();
    fetch(API+"/openapi.json",{signal:ac.signal}).then(r=>r.ok?r.json():null).then(schema=>{
      const fields=schema?.components?.schemas?.SimulationRequest?.properties;
      if(!ac.signal.aborted && fields){
        if(Array.isArray(fields.rng_run?.enum)) setRuns(fields.rng_run.enum);
        setCapable(Boolean(fields.scenario?.enum?.includes("scalability") && fields.ul_rb));
      }
      if(!ac.signal.aborted && fields && !fields.scenario){
        setLegacyServer(true);
        setScenario("normal");
        setSpeed(previous=>previous===120?120:30);
      }
    }).catch(()=>{ /* Some installations disable schema discovery. */ });
    return ()=>ac.abort();
  },[]);
  const [rngRun, setRngRun] = useState(11);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [missingJob, setMissingJob] = useState(false);
  const activeJob = !missingJob && (job?.status === "queued" || job?.status === "running");
  const busy = submitting || activeJob;

  useEffect(() => {
    if (!API || !job?.job_id || !activeJob) return;
    const jobId = job.job_id;
    const abort = new AbortController();
    let timeout: number | undefined;
    async function poll() {
      try {
        const response = await fetch(`${API}/api/jobs/${jobId}`, { signal: abort.signal });
        if (!response.ok) {
          if (response.status === 404) {
            setMissingJob(true);
            setError("The server no longer has a record of this job.");
            return;
          }
          throw new Error(`Job status returned HTTP ${response.status}.`);
        }
        const latest: Job = await response.json();
        if (abort.signal.aborted) return;
        setJob(latest);
        setError("");
        if (latest.status === "completed" || latest.status === "failed") return;
      } catch (err) {
        if (abort.signal.aborted) return;
        setError(`Status check interrupted. Retrying. ${err instanceof Error ? err.message : String(err)}`);
      }
      timeout = window.setTimeout(poll, 1500);
    }
    void poll();
    return () => { abort.abort(); window.clearTimeout(timeout); };
  }, [job?.job_id, activeJob]);

  async function startSimulation() {
    if (!API || busy || blocked) return;
    setSubmitting(true);
    setError("");
    setJob(null);
    setMissingJob(false);
    try {
      const response = await fetch(`${API}/api/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ controller, speed_kmh: speed, rng_run: rngRun, ...(legacyServer?{}:{scenario}), ...(scaled?{cells,ues,ul_rb:ul,rrc_mode:rrc}:{}) }),
      });
      if (!response.ok) {
        const message = await response.text();
        throw new Error(`Simulation request failed (HTTP ${response.status}). ${message}`);
      }
      const data: Pick<Job, "job_id" | "status"> = await response.json();
      setJob({ ...data, error: null, result: null });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const status = missingJob ? "unavailable" : job?.status ?? (submitting ? "submitting" : "idle");
  const StatusIcon = busy ? LoaderCircle : status === "completed" ? Check :
    status === "failed" || status === "unavailable" ? AlertTriangle : API ? Terminal : Unplug;
  const title = missingJob ? "Job record unavailable" : job ? jobTitles[job.status] :
    submitting ? "Submitting request" : API ? "Awaiting a job" : "Simulation server required";
  const busyTitle = submitting ? "Submitting…" : job?.status === "queued" ? "Queued…" : "Running…";

  return <div className="inspection-pages sim-control">
    <div className="sim-workbench">
      <form className="inspect-card" onSubmit={e => { e.preventDefault(); void startSimulation(); }}>
        <div className="inspect-head"><h2><Settings2 size={17}/>Experiment configuration</h2></div>
        <fieldset className="sim-inputs" disabled={busy}>
          <legend className="inspect-visually-hidden">Simulation parameters</legend>
          <label className="sim-controller">Handover controller
            <select value={controller} onChange={e => setController(e.target.value as Controller)}>
              <option value="a3">A3-RSRP</option><option value="rule">Rule-based</option><option value="ml">Random Forest</option>
              <option value="xgboost">XGBoost</option>
              <option value="logistic">Logistic Regression</option>
            </select>
          </label>
          <label className="sim-controller">Scenario
            <select value={scenario} onChange={e=>setScenario(e.target.value as Scenario)}>
              {capable && <option value="scalability">Scalability</option>}<option value="normal">Normal · straight route</option>
              {!legacyServer && <option value="pingpong">Ping-pong · route reversal</option>}
            </select>
          </label>
          <label>UE speed<select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
            {(legacyServer?[30,120]:internationalSpeeds).map(s=><option key={s} value={s}>{s} km/h</option>)}
          </select></label>
          <label>RNG run<select value={rngRun} onChange={e => setRngRun(Number(e.target.value))}>
            {runs.map(n=><option key={n} value={n}>Run {n}</option>)}
          </select></label>
        {scaled && <>
            <label>LTE cells<select value={cells} onChange={e=>setCells(+e.target.value)}>{[3,5].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>UEs<select value={ues} onChange={e=>setUes(+e.target.value)}>{[1,5,10].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>RRC<select value={rrc} onChange={e=>setRrc(e.target.value)}><option value="ideal">Ideal</option><option value="real">Realistic</option></select></label>
            <label>Uplink RB<select value={ul} onChange={e=>setUl(+e.target.value)}><option>25</option><option>100</option></select></label>
          </>}
        </fieldset>
        {blocked && <p role="alert">A3 with 10 UEs requires Ideal RRC due to simulator instability.</p>}
        {legacyServer && <p className="inspect-empty">This server supports only 30 and 120 km/h. Use the international backend for all seven speeds and route reversal.</p>}
        {scenario==="pingpong" && <p className="inspect-empty">The UE reverses direction. A return to the previous cell within 4 s counts as a ping-pong event.</p>}
        <div className="sim-form-foot">
          <span><RadioTower size={15}/>{scaled ? cells+" cells · "+ues+" UE(s) · DL 100 RB" : "3 LTE cells · 1 UE"}</span>
          <button type="submit" className="sim-run" disabled={!API || busy || blocked}>
            {busy ? <LoaderCircle size={16} className="inspect-spin"/> : <Play size={15}/>}
            {busy ? busyTitle : "Run simulation"}
          </button>
        </div>
      </form>
      <section className="inspect-card sim-monitor" aria-label="Job monitor">
        <div className="inspect-head"><h2><Activity size={17}/>Job monitor</h2>
          <span className="inspect-aside"><Server size={13}/>{API ? "API configured" : "Recorded mode"}</span>
        </div>
        <div className={`sim-job-status ${status}`}>
          <div className="sim-state-icon"><StatusIcon size={22} className={busy ? "inspect-spin" : ""}/></div>
          <strong role="status" aria-live="polite">{title}</strong>
          {job && <small className="sim-id">Job <code>{job.job_id}</code></small>}
          {!job && !busy && (API ? <p>Submit an experiment to follow its execution here.</p> :
            <><p>Connect the ns-3 backend to run new experiments.</p><a className="inspect-link" href="#topology">Explore a recorded replay <ArrowUpRight size={13}/></a></>)}
          {activeJob && <span className="sim-poll"><Clock3 size={13}/>Checking server status</span>}
        </div>
        {(error || job?.status === "failed") && <p className="sim-error" role="alert"><AlertTriangle size={16}/>
          {error || job?.error || "The simulation failed."}</p>}
      </section>
    </div>
    {job?.status === "completed" && job.result && <JobOutput result={job.result}/>}
    <FleetReplay key={job?.result ? job.job_id : "saved"} live={job?.result?.scalability && job.result.replay_tracks && Object.keys(job.result.replay_tracks).length ? {
      controller:job.result.controller,speed_kmh:job.result.speed_kmh,rng_run:job.result.rng_run,
      cells:job.result.scalability.cells,rrc:job.result.scalability.rrc_mode,ul:job.result.scalability.ul_rb,
      tracks:job.result.replay_tracks,events:job.result.handover_events
    }:undefined}/>
    {API && capable && <Campaign api={API}/>}
  </div>;
}


function Paths({data:d}:{data:Scale}){
  const [selected,select]=useState("1");
  const user=d.per_ue.find(u=>u.imsi===selected)??d.per_ue[0];
  return <section className="models"><h3>Serving cells by UE</h3>
    <p>{d.cells} cells · {d.ues} UEs · {d.rrc_mode} RRC · DL/UL {d.dl_rb}/{d.ul_rb} RB</p>
    {user && <p aria-live="polite">UE {user.imsi} · Recorded cell sequence {user.cells.join(" → ")}</p>}
    <div className="table-scroll"><table><thead><tr><th>IMSI</th><th>DL packets</th><th>UL packets</th><th>HO success</th><th>Failures</th><th>Connections</th></tr></thead>
    <tbody>{d.per_ue.map(u=><tr key={u.imsi}><td><button type="button" aria-pressed={u===user} onClick={()=>select(u.imsi)}>UE {u.imsi}</button></td>
      <td>{u.dl_rx}</td><td>{u.ul_rx}</td><td>{u.ho_success}</td><td>{u.ho_failure}</td><td>{u.connections}</td></tr>)}</tbody></table></div></section>
}
type Report={metadata:{snapshot:string;passed:number;total:number;complete_speeds:number[]};
  rows:{model:string;direction:string;speed:number;metric:string;n:number;mean:number;ci95_low:number;ci95_high:number}[]};
function Campaign({api}:{api:string}){
  const [report,setReport]=useState<Report|null>(null);
  const [speed,setSpeed]=useState(120);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const ac=new AbortController();
    fetch(api+"/api/benchmark/statistics",{signal:ac.signal}).then(r=>{
      if(!r.ok)throw Error();return r.json();
    }).then((data:Report)=>{if(!ac.signal.aborted){
      setSpeed(data.metadata.complete_speeds.includes(120)?120:data.metadata.complete_speeds[0]??0);
      setReport(data);
    }}).catch(()=>{if(!ac.signal.aborted)setFailed(true)});
    return ()=>ac.abort();
  },[api]);
  if(!report)return <p>{failed?"Saved benchmark unavailable":"Loading saved benchmark…"}</p>;
  const {metadata:m,rows}=report;
  return <section className="inspect-card"><h3>Saved LTE benchmark · {m.passed}/{m.total} passed</h3>
    <p>5 cells · 10 UEs · Ideal RRC · 100/100 RB · {m.snapshot}</p>
    {!speed?<p>No fully sampled speeds yet.</p>:<>
    <label>Completed speed <select value={speed} onChange={e=>setSpeed(+e.target.value)}>{m.complete_speeds.map(v=><option key={v} value={v}>{v} km/h</option>)}</select></label>
    <div className="table-scroll"><table><thead><tr><th>Controller</th><th>Link</th><th>Mean gap (ms)</th><th>95% CI (ms)</th><th>Runs</th></tr></thead>
    <tbody>{rows.filter(r=>r.speed===speed&&r.metric==="mean_gap_ms").map(r=><tr key={r.model+r.direction}>
      <td>{r.model==="ml"?"Random Forest":r.model.toUpperCase()}</td><td>{r.direction}</td><td>{r.mean.toFixed(2)}</td>
      <td>{r.ci95_low.toFixed(2)} – {r.ci95_high.toFixed(2)}</td><td>{r.n}</td></tr>)}</tbody></table></div></>}
  </section>
}

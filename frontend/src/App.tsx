import FleetBrowser from "./components/FleetBrowser";
import { useEffect, useRef, useState } from "react";
import { Download, Radio, RotateCcw } from "lucide-react";
import { type Benchmark, exportComparison, summarizeControllers } from "./benchmark";
import { pageFromHash, type PageId } from "./pages";
import { loadRecordedData } from "./recordedData";
import { international } from "./international";
import WorkspaceNav from "./components/WorkspaceNav";
import NetworkOverview from "./components/NetworkOverview";
import NetworkTwin from "./components/NetworkTwin";
import BenchmarkInsights from "./components/BenchmarkInsights";
import ModelEvaluation from "./components/ModelEvaluation";
import ModelImpact from "./components/ModelImpact";
import SimulationControl from "./components/SimulationControl";
import { Events, Methodology } from "./components/BenchmarkPages";
import "./App.css";
import "./workspace.css";
import "./monitor.css";
import Monitor from "./components/Monitor";
import "./studio.css";
import "./overview.css";

export default function App() {
  const [legacyData, setData] = useState<Benchmark | null>(null);
  const [legacy, setLegacy] = useState(false);
  const data = legacy ? legacyData : international.benchmark;
  const [apiConnected, setApiConnected] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [speed, setSpeed] = useState(120);
  const [rng, setRng] = useState(11);
  const [allRuns, setAllRuns] = useState(false);
  const [policy, setPolicy] = useState("ml");
  const [fleet,setFleet]=useState(Boolean(import.meta.env.VITE_API_BASE_URL));
  const [page, setPage] = useState(pageFromHash);
  const [replay, setReplay] = useState({ id: "", time: 0, revision: 0 });
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    loadRecordedData<Benchmark>("benchmark", abort.signal)
      .then(({ data: benchmark, source }) => {
        if (!benchmark.runs?.length) throw new Error("No archived runs available.");
        setData(benchmark);
        setApiConnected(source === "api");
      })
      .catch((err: Error) => { if (!abort.signal.aborted) setError(err.message); });
    return () => abort.abort();
  }, [reload]);

  useEffect(() => {
    const onLocation = () => {
      setPage(pageFromHash());
      window.scrollTo({ top: 0, behavior: "instant" });
      mainRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("hashchange", onLocation);
    return () => window.removeEventListener("hashchange", onLocation);
  }, []);

  useEffect(() => { document.title = `${page.title} · MOBI-HO Lab`; }, [page.title]);

  function navigate(id: PageId) {
    if (window.location.hash.slice(1) !== id) window.location.hash = id;
    else window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openReplay(id: string, time = 0) {
    setFleet(false);
    setReplay(previous => ({ id, time, revision: previous.revision + 1 }));
    navigate("topology");
  }

  if (!data) {
    return <main className="loading" role={error ? "alert" : "status"}>
      <Radio className="loading-radio" size={38}/><h1>{error ? "Legacy benchmark unavailable" : "Opening the workspace"}</h1>
      <p>{error || "Loading recorded benchmark data…"}</p>
      <button className="primary-action" onClick={()=>setLegacy(false)}>Open international benchmark</button>
        {error && <button className="primary-action" onClick={() => { setError(""); setReload(n => n + 1); }}><RotateCcw size={15}/>Try again</button>}
    </main>;
  }

  const legacySpeeds = [...new Set(legacyData?.runs.map(r=>r.speed_kmh) ?? [])].sort((a,b)=>a-b);
  const availableRng = [...new Set(data.runs.filter(r => r.speed_kmh === speed).map(r => r.rng_run))].sort((a, b) => a - b);
  const runNumber = availableRng.includes(rng) ? rng : availableRng[0];
  const filtered = data.runs.filter(r => r.speed_kmh === speed && r.rng_run === runNumber);
  const diagnostics = allRuns ? data.runs : data.runs.filter(r => r.rng_run === runNumber);
  const summaries = summarizeControllers(filtered);
  const fleetPage=page.id==="overview" || page.id==="topology";
  const hasFilters = ["overview", "comparison", "events"].includes(page.id);

  const exportRuns = () => exportComparison(summaries, speed, String(runNumber));
  return <div className="shell">
    <WorkspaceNav page={page} navigate={navigate} apiConnected={apiConnected} runCount={data.runs.length}/>
    <main className="main" id="workspace-content" ref={mainRef} tabIndex={-1}>
      <div className="content">
        {page.id === "overview" ? <h1 className="sr-only">{page.title}</h1> : <div className="page-heading" key={page.id}>
          <div><h1>{page.title}</h1>{hasFilters ? <p>Archived ns-3 simulations · {legacy ? "Legacy LTE" : "International LTE · 1 bearer"}</p> : <p>{fleetPage && fleet?"Recorded multi-user LTE mobility":page.description}</p>}</div>
          {page.id === "comparison" &&
            <button className="primary-action export-button" disabled={!filtered.length} onClick={exportRuns}>
              <Download size={15}/>Export CSV
            </button>}
        </div>}
        {fleetPage && <div className="fleetbar">
          <button aria-pressed={fleet} onClick={()=>setFleet(true)}>5 cells · 10 UEs</button>
          <button aria-pressed={!fleet} onClick={()=>setFleet(false)}>Original archive · 3 cells · 1 UE</button>
          <strong>{fleet?"Scalability replay":"Single-UE replay"}</strong>
        </div>}
        {fleetPage && fleet ? <FleetBrowser/> : <>
        {hasFilters && <Monitor exportRuns={exportRuns} runs={filtered} speed={speed} legacy={legacy} legacySpeeds={legacySpeeds}
          legacyError={error} rng={runNumber} numbers={availableRng}
          policy={policy} setPolicy={setPolicy} selectArchive={(isLegacy,value)=>{
            setLegacy(isLegacy); setSpeed(value);
            setReplay(prev=>({id:"",time:0,revision:prev.revision+1}));
          }} setRng={setRng} page={page.id}
          interval={data.metadata.nominal_packet_interval_ms} navigate={navigate} onReplay={openReplay}/>}
        {page.id === "overview" && <details className="more"><summary>Selected controller diagnostics and topology</summary>
          <NetworkOverview runs={filtered.filter(r => r.controller === policy)} summaries={summaries} pingpongWindow={data.metadata.pingpong_window_s}
            onReplay={openReplay} onCompare={() => navigate("comparison")}/></details>}
        {page.id === "topology" && <div>
          <NetworkTwin key={replay.revision} runs={data.runs} initialRunId={replay.id || filtered.find(r=>r.controller===policy)?.id || ""} initialTime={replay.time} visible={page.id === "topology"}/>
        </div>}
        </>}
        {page.id === "comparison" && <details className="more"><summary>Throughput by speed and controller diagnostics</summary><label className="aggregate"><input type="checkbox" checked={allRuns} onChange={e => setAllRuns(e.target.checked)}/>Include all RNG runs in diagnostics</label>
          <BenchmarkInsights runs={diagnostics} speed={speed} summaries={summarizeControllers(diagnostics.filter(r => r.speed_kmh === speed))}/></details>}
        {page.id === "events" && <Events policy={policy} setPolicy={setPolicy} runs={filtered} onReplay={openReplay}/>}
        {page.id === "methodology" && <Methodology benchmark={data}/>}
        {page.id === "model-evaluation" && <>
          <ModelImpact initialSpeed={speed} initialPolicy={policy} inspect={(controller,kmh,number)=>{
            setLegacy(false);
            setPolicy(controller);
            setSpeed(kmh);
            setRng(number);
            setReplay(prev=>({id:"",time:0,revision:prev.revision+1}));
            navigate("events");
          }}/>
          <details className="more"><summary>Random Forest training metrics and model details</summary>
            <ModelEvaluation/>
          </details>
        </>}
        <div hidden={page.id !== "simulation-control"}><SimulationControl/></div>
        <footer className="workspace-footer"><span><Radio size={13}/>MOBI-HO Lab</span><span>AIORI-3 <i/> PS-016</span></footer>
      </div>
    </main>
  </div>;
}

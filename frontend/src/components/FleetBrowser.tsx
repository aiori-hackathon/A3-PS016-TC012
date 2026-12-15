import {useEffect,useState} from "react";
import FleetReplay,{type Trace} from "./FleetReplay";
type Drive=Trace & {success:number; failures:number;dl:number|null;ulGap:number|null};
const api=import.meta.env.VITE_API_BASE_URL;
const labels=["Native A3","Rule-based","Random Forest","XGBoost","Logistic Regression"];
export default function FleetBrowser(){
  const [model,setModel]=useState("ml"),[km,setKm]=useState(120),[run,setRun]=useState(11);
  const [available,setAvailable]=useState<number[]>([]);
  const [data,setData]=useState<Drive|null>(null);
  const [message,setMessage]=useState("Loading archive…");
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    const ac=new AbortController();
    const query="model="+model+"&speed="+km;
    async function read(path:string){
      const response=await fetch(api+"/api/fleet/"+path,{signal:ac.signal});
      if(!response.ok)throw Error();
      return response.json();
    }
    async function load(){
      setData(null);setAvailable([]);setMessage("Loading recorded drive…");
      const ids:number[]=await read("runs?"+query);
      if(ac.signal.aborted)return;
      setAvailable(ids);
      if(!ids.length){setMessage("No saved runs for this configuration.");return}
      if(!ids.includes(run)){setRun(ids[0]);return}
      const drive=await read("trace?"+query+"&run="+run);
      if(!ac.signal.aborted){setData(drive);setMessage("")}
    }
    load().catch(()=>{if(!ac.signal.aborted)setMessage("Trace unavailable. Check the jury API and campaign folders.")});
    return ()=>ac.abort();
  },[km,model,run,revision]);
  return <>
    <div className="fleetbar">
      <label>Controller <select value={model} onChange={e=>setModel(e.target.value)}>{["a3","rule","ml","xgboost","logistic"].map((v,i)=><option key={v} value={v}>{labels[i]}</option>)}</select></label>
      <label>Speed <select value={km} onChange={e=>setKm(+e.target.value)}>{[30,60,90,120,150,180,210].map(v=><option key={v} value={v}>{v} km/h</option>)}</select></label>
      <label>RNG run <select value={run} onChange={e=>setRun(+e.target.value)}>{Array.from({length:10},(_,i)=>i+11).map(v=><option key={v} disabled={!available.includes(v)} value={v}>Run {v}{available.includes(v)?"":" · unavailable"}</option>)}</select></label>
      <button onClick={()=>refresh(n=>n+1)}>Refresh runs</button>
      <span>{available.length}/10 recorded</span>
    </div>
    {message && <p role="status">{message}</p>}
    {data && <><div className="fleetbar">Successful HO {data.success} · Failures {data.failures} · Mean DL gap {data.dl?.toFixed(2)??"—"} ms · Mean UL gap {data.ulGap?.toFixed(2)??"—"} ms</div>
      <FleetReplay key={[data.controller,data.speed_kmh,data.rng_run,revision].join("-")} live={data} recorded/></>}
  </>;
}

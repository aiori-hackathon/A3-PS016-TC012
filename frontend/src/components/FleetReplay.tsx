import FleetScene from "./FleetScene";
import {useEffect,useState,useMemo} from "react";
import raw from "./fleet.json?raw";
import "./fleet.css";

type EventRow={time_s:string;imsi:string;cell_id:string;event:string;target_cell_id:string};
export type Trace={controller:string;speed_kmh:number;rng_run:number;cells:number;
  tracks:Record<string,number[][]>;events:EventRow[];rrc:string;ul:number};
const saved:Trace=JSON.parse(raw);
const colors=["#5dd2ff","#ffb961","#77dfb4","#ba9aff","#ff8095"];
function interpolate(points:number[][],t:number){
  if(!points.length||t<points[0][0]||t>points[points.length-1][0])return null;
  let a=0,b=points.length-1;
  while(b-a>1){const k=(a+b)>>1;if(points[k][0]<=t)a=k;else b=k}
  const [start,x]=points[a], [end,y]=points[b];
  return end===start?x:x+(y-x)*(t-start)/(end-start);
}
export default function FleetReplay({live,recorded=false}:{live?:Trace;recorded?:boolean}){
  const [archive,setArchive]=useState(false);
  const data:Trace=live&&!archive?live:saved;
  const ids=Object.keys(data.tracks);
  const [id,choose]=useState("1");
  const focus=ids.includes(id)?id:ids[0];
  const users=useMemo(()=>Object.entries(data.tracks).map(([key,points])=>({key,points,
    events:data.events.filter(e=>e.imsi===key).sort((a,b)=>+a.time_s- +b.time_s)})),[data]);
  const end=Math.max(...users.map(u=>u.points[u.points.length-1]?.[0]??0),...data.events.map(e=>+e.time_s));
  const [time,seek]=useState(0),[play,toggle]=useState(false),[rate,speed]=useState(1);
  const t=Math.min(time,end);
  useEffect(()=>{
    if(!play)return;
    let frame=0,last=performance.now();
    const step=(now:number)=>{const dt=(now-last)/1000;last=now;
      seek(v=>Math.min(end,v+dt*rate));frame=requestAnimationFrame(step)};
    frame=requestAnimationFrame(step);return ()=>cancelAnimationFrame(frame);
  },[play,end,rate]);
  useEffect(()=>{if(t>=end&&play)toggle(false)},[t,end,play]);
  const move=(v:number)=>{toggle(false);seek(v)};
  const span=(data.cells-1)*200;
  const x=(m:number)=>69+819*(m+50)/(span+170);
  const state=users.map(u=>{
    let cell=0,target=0;
    for(const e of u.events){
      if(+e.time_s>t)break;
      if(e.event==="HO_START")target=+e.target_cell_id;
      if(e.event==="HO_FAILURE")target=0;
      if(["CONNECTION_ESTABLISHED","HO_SUCCESS"].includes(e.event)){cell=+e.cell_id;target=0}
    }
    return {...u,cell,target,pos:interpolate(u.points,t)};
  });
  const user=state.find(u=>u.key===focus);
  const changes=user?.events.filter(e=>e.event.startsWith("HO_"))??[];
  const height=176+users.length*31;
  return <section className="inspect-card fleet">
    <div className="fleetbar"><h3>{!recorded&&data===live?"Completed job":"Saved drive"} · LTE mobility replay</h3>
    {live&&!recorded&&<button onClick={()=>{move(0);setArchive(!archive)}}>{archive?"Show completed job":"Show saved drive"}</button>}</div>
    <p>{data.controller==="ml"?"Random Forest":data.controller.toUpperCase()} · {data.speed_kmh} km/h · Run {data.rng_run} · {data.cells} cells · {ids.length} UEs · {data.rrc} RRC · DL/UL 100/{data.ul} RB</p>
    <FleetScene cars={state} focus={focus} count={data.cells}/>
    <details><summary>Serving links and vehicle selection</summary><div className="fleetroad"><svg viewBox={'0 0 960 '+height} role="img" aria-label="LTE base stations with recorded vehicle positions and serving links">
      <rect width="960" height={height} fill="#0c1118"/>
      {colors.slice(0,data.cells).map((c,i)=><g key={i} transform={'translate('+x(200*i)+' 0)'}>
        <path d={'M0 112V'+(height-14)} stroke={c} strokeDasharray="3 6" opacity=".32"/>
        <g stroke={c} fill="none" strokeWidth="2"><path d="M-15 94L0 37L15 94M-12 83L7 65H-7L12 83ZM-15 94H15M0 37V29"/>
        <path d="M-10 22Q-19 31 -10 40M10 22Q19 31 10 40M-17 16Q-32 31 -17 46M17 16Q32 31 17 46"/></g>
        <circle cy="31" r="4" fill={c}/><text y="114" fill={c} textAnchor="middle">Cell {i+1} · {200*i} m</text>
      </g>)}
      {state.map((u,i)=><g key={u.key}><rect x="4" y={130+i*31} width="952" height="29" fill={u.key===focus?"#263645":"#141e29"}/>
        <text x="12" y={150+i*31} fill="#cbd5e1">UE {u.key}</text></g>)}
      {state.map((u,i)=>u.cell&&u.pos!==null?<line key={u.key} x1={x((u.cell-1)*200)} y1="31" x2={x(u.pos)} y2={144+i*31} stroke={colors[u.cell-1]} opacity={u.key===focus?1:.18} strokeWidth={u.key===focus?2:1}/>:null)}
      {state.map((u,i)=>u.pos===null?null:<g key={u.key} transform={'translate('+x(u.pos)+' '+(144+i*31)+')'} onClick={()=>choose(u.key)} style={{cursor:"pointer"}}>
        <path d="M-20 6V-2L-12 -4L-7 -10H7L13 -4L20 -2V6Z" fill={colors[u.cell-1]??"#999"} stroke={u.key===focus?"white":"none"}/>
        <path d="M-9 -4L-5 -8H5L10 -4Z" fill="#152333"/>
        {[-12,12].map(n=><circle key={n} cx={n} cy="6" r="4" fill="#05070b" stroke="#94a3b8"/>)}</g>)}
    </svg></div></details>
    <div className="fleetbar"><button onClick={()=>{if(t>=end)seek(0);toggle(!play)}}>{play?"Pause":t>=end?"Replay":"Play"}</button>
      <button onClick={()=>move(0)}>Reset</button>
      <input aria-label="Drive time" type="range" min="0" max={end} step="0.001" value={t} onChange={e=>move(+e.target.value)}/>
      <output>{t.toFixed(3)} / {end.toFixed(1)} s</output>
      <select aria-label="Replay rate" value={rate} onChange={e=>speed(+e.target.value)}>{[.1,.5,1,2,5,10].map(v=><option key={v} value={v}>{v}×</option>)}</select></div>
    <div className="fleetbar"><select aria-label="Inspect UE" value={focus} onChange={e=>choose(e.target.value)}>{ids.map(v=><option key={v} value={v}>UE {v}</option>)}</select>
      <span>{user?.pos==null?"Outside recorded window":user.pos.toFixed(1)+" m"} · {user?.cell?"Cell "+user.cell:"Awaiting connection"}{user?.target?" → Cell "+user.target:""}</span></div>
    <div className="fleetbar">{changes.map((e,i)=><button key={i} onClick={()=>move(+e.time_s)}>{e.event.slice(3)} · {e.time_s}s</button>)}</div>
    <p>Horizontal position interpolates recorded samples. Rows separate devices for readability. Lines show the last confirmed serving cell.</p>
  </section>
}

import { useEffect, useRef, useState } from "react";
import { cellColor } from "../cellColors";
import { Moon, Pause, Play, RotateCcw, Sun, View } from "lucide-react";
import { useRecordedReplay, type TwinRun } from "./recordedReplay";

type Point = [number,number,number];
type Player = ReturnType<typeof useRecordedReplay>;

// Oblique orthographic projection. The road runs along X, height is Z.
// Tower widths, scenery and vehicle dimensions are exaggerated for legibility.
function draw(canvas: HTMLCanvasElement, metres: number, cell: number | null, angle: number, day: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
    canvas.width = Math.round(w*ratio); canvas.height = Math.round(h*ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.fillStyle=day?"#e9e9df":"#0d1415";ctx.fillRect(0,0,w,h);
  // Keep labels clear of the camera controls in all three projections.
  const compact=w<650;
  const sx=w/640, sy=compact?(h-106)/237:h/316, cos=Math.cos(angle), sin=Math.sin(angle);
  const offset=compact?51:0;
  const project=([x,y,z]:Point):[number,number]=>[
    w/2+sx*((x-240)*cos-y*sin), offset+sy*(190+((x-240)*sin+y*cos)*.46-z*.93)
  ];
  function path(points:Point[], color:string, width=0) {
    if (!ctx) return;
    ctx.beginPath();
    points.forEach((v,i)=>i?ctx.lineTo(...project(v)):ctx.moveTo(...project(v)));
    if(width) {ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
    else {ctx.closePath();ctx.fillStyle=color;ctx.fill();}
  }
  function slab(x:number,y:number,z:number,l:number,d:number,color:string) {
    path([[x,y,z],[x+l,y,z],[x+l,y+d,z],[x,y+d,z]],color);
  }
  function box(x:number,y:number,z:number,l:number,d:number,b:number,colors:string[]) {
    const edge=sin>0?x+l:x;
    path([[edge,y,z],[edge,y+d,z],[edge,y+d,z+b],[edge,y,z+b]],colors[1]);
    path([[x,y+d,z],[x+l,y+d,z],[x+l,y+d,z+b],[x,y+d,z+b]],colors[2]);
    slab(x,y,z+b,l,d,colors[0]);
  }
  function dot(p:Point,r:number,color:string) {
    if(!ctx)return;
    ctx.beginPath();ctx.arc(...project(p),r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  const steel=["#e0e3e8","#556473","#94a3ab"];
  const dark=["#566168","#192326","#343e42"];
  if(day){
    // Schematic blocks and side streets are visual context, not measured geography.
    for(let i=-3;i<8;i++){
      const x=i*120-18;
      slab(x,-450,0,11,475,"#fffef7");
      slab(x+25,88,0,10,360,"#fffef7");
      for(let j=0;j<5;j++){
        const y=102+j*56;
        slab(x,y-7,0,120,7,"#fffef7");
        slab(x+39,y,0,72,42,(i+j)%3===0?"#c6dac4":"#dedfd4");
        slab(x+47,y+6,0,22,26,"#d6d6cd");
        slab(x+76,y+6,0,28,12,"#d6d6cd");
      }
    }
    for(let j=-7;j<0;j++)slab(-300,j*44-33,0,1200,7,"#fffef7");
    slab(-200,-60,0,920,78,"#d7e3cb");
    slab(-200,20,0,920,76,"#faf9f1");
  } else for(let i=-480;i<=960;i+=24){
    path([[i,-590,0],[i,510,0]],"#253032",.65);
    path([[-500,i,0],[950,i,0]],"#253032",.65);
  }
  // Low-rise blocks give the replay depth without encoding RF coverage.
  for(let j=-6;j<=-2;j++)for(let i=-5;i<21;i++){
    const x=i*39,y=j*44-22,k=Math.abs(i*37+j*13);
    if(k%5===0 || (j===-2 && k%3))continue;
    const height=8+k%38;
    if(day){
      slab(x+6,y+4,0,30,29,"#b7b9ac77");
      box(x,y,0,28,28,height,["#faf9f2","#bbbeb4","#d0d1c8"]);
      box(x+4,y+7,height,11,10,3,["#eeeee6","#c2c5ba","#d8dbd2"]);
      for(let n=6;n<height-2;n+=6) path([[x+3,y+28,n],[x+23,y+28,n]],"#b5bbb2",1);
      continue;
    }
    box(x,y,0,28,28,height,["#364146","#172126","#242e33"]);
    box(x+4,y+7,height,11,10,3,["#475257","#182327","#293336"]);
    for(let n=6;n<height-2;n+=6){
      path([[x+3,y+28,n],[x+23,y+28,n]],"#414d50",1);
      if((k+n)%7<2){
        const left=x+3+(k+n)%15;
        path([[left,y+28,n],[left+5,y+28,n]],"#ba965b",1.4);
      }
    }
  }
  const ink=(id:number)=>day ? ["#c57b0b","#008b60","#7751bf"][id-1] : cellColor(id);
  for(const x of [0,200,400]){
    const active=cell===x/200+1, color=ink(x/200+1);
    for(const r of [42,68,94]){
      const pts=Array.from({length:81},(_,i):Point=>[x+r*Math.cos(i*Math.PI/40),-20+r*Math.sin(i*Math.PI/40),0]);
      path(pts,color+(active?"1d":"08"));
      path(pts,color+(active?"b0":"60"),active?1.4:1);
    }
  }
  slab(-200,30,0,920,56,"#596264");
  slab(-200,32,0,920,52,day?"#64696b":"#2a3035");
  for(const y of [36,80])path([[-200,y,0],[720,y,0]],"#bdc3bd",1.25);
  for(let i=-170;i<710;i+=21)slab(i,57,0,11,1.8,"#e2b762");
  for(let i=-95;i<650;i+=21){
    if(Math.abs(i%200)<24)continue;
    const y=7+Math.sin(i)*6;
    const size=5+Math.abs(i%7);
    box(i,y,0,1.5,1.5,5,dark);
    for(const side of [-1,1])path([[i-6,y,3],[i+side*2,y+6,1],[i+6,y,3],[i,y,9+size]],day?(side>0?"#528866":"#8db07a"):(side>0?"#205443":"#43775b"));
  }
  for(const x of [0,200,400]){
    const id=x/200+1, active=cell===id, tint=cellColor(id);
    const y=-20;
    path([[x-13,y-10,0],[x+14,y-10,0],[x+55,y+14,0],[x+46,y+16,0]],day?"#565f5944":"#00000099");
    box(x-18,y-15,0,36,31,3,dark);
    box(x+19,y-6,0,13,12,12,steel);
    const corner=(a:number,b:number,n:number):Point=>[x+a*(12-n*1.65),y+b*(12-n*1.65),3+n*13];
    for(const b of [-1,1])for(const a of [-1,1]){
      const front=b===1;
      path([corner(a,b,0),corner(a,b,5)],day?(front?"#354148":"#59666b"):(front?"#e7edf0":"#72838a"),Math.max(1,sx*1.45));
      for(let n=0;n<5;n++){
        path([corner(a,b,n),corner(-a,b,n+1)],day?"#53636a":(front?"#b9c9cf":"#556975"),1);
        path([corner(a,b,n),corner(a,-b,n+1)],"#83959d",.9);
        path([corner(a,b,n),corner(-a,b,n)],"#83959d",1);
      }
    }
    box(x-10,y-9,67,20,18,2,steel);
    box(x-1,y-1,69,2,2,27,steel);
    for(const z of [73,83])box(x-13,y-1,z,26,2,1,steel);
    for(const a of [-12,0,12])box(x+a-2,y+2,72,4,4,17,[tint,"#46535b",ink(id)]);
    dot([x,y,97],active?3.5:2.5,tint);
    const [tx,ty]=project([x,y,97]);
    ctx.font="bold 12px Segoe UI";ctx.textAlign="center";
    ctx.fillStyle=active?tint:"#0b0d0f";
    ctx.beginPath();ctx.roundRect(tx-25,ty-24,50,19,5);ctx.fill();
    ctx.fillStyle=active?"#090b0c":tint;ctx.fillText("Cell "+id,tx,ty-10);
  }
  const x=metres, y=65;
  if(cell){
    const p:Point=[(cell-1)*200,-20,84], q:Point=[x,y,24];
    const link=ink(cell);
    path([p,q],link+"33",7);
    ctx.setLineDash([6,4]);path([p,q],link,2.5);ctx.setLineDash([]);
  }
  // A faceted vehicle body with sloped glass, split doors and turning wheels.
  const paint=["#ffcb73","#ba5324","#ff913d"];
  slab(x-30,y-8,0,63,25,"#050505aa");
  box(x-27,y-10,4,54,20,9,paint);
  box(x-26,y-10,3,52,20,2,dark);
  const roof:Point[]=[[x-21,y+9,13],[x-14,y+8,22],[x+7,y+8,22],[x+17,y+9,13]];
  path(roof,"#1b2d33");
  path([roof[2],[x+7,y-8,22],[x+17,y-9,13],roof[3]],"#708891");
  slab(x-14,y-8,22,21,16,paint[0]);
  path([roof[0],roof[1],roof[2],roof[3]],paint[0],1.5);
  path([[x-4,y+9,13],[x-4,y+8,22]],paint[2],2);
  for(const a of [-17,17]){
    const wheel:Point=[x+a,y+11,5], r=Math.max(3,Math.min(sx,sy)*6.5);
    dot(wheel,r,"#050505");dot(wheel,r*.62,"#d3d3d3");dot(wheel,r*.32,"#2b2b2b");
    path([wheel,[x+a+4*Math.cos(x/6),y+11,5+4*Math.sin(x/6)]],"#f7f7f7",1);
  }
  box(x-27,y+8,9,4,3,3,["#ff7965","#bd2a24","#ff473c"]);
  box(x+22,y+8,9,5,3,3,["#fff9de","#fff4c0","#fffae7"]);
  const [px,py]=project([x,y,0]);
  ctx.fillStyle=day?"#212823":"#f7f7f7";ctx.font="bold 12px Segoe UI";ctx.fillText("UE 01",px,py+27);
}

export default function Corridor({run,player}:{run:TwinRun;player:Player}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [day,setDay]=useState(()=>{
    try { return localStorage.getItem("mobi-replay-theme")!=="night"; } catch { return true; }
  });
  const [angle,setAngle]=useState(-.18);
  const metres=player.time*run.speed_kmh/3.6;
  useEffect(()=>{
    const canvas=ref.current!;
    const paint=()=>draw(canvas,metres,player.serving,angle,day);
    paint();
    const observer=new ResizeObserver(paint);
    observer.observe(canvas);
    return ()=>observer.disconnect();
  },[metres,player.serving,angle,day]);
  return <section className="corridor" data-day={day}>
    <header><h2 className="sr-only">Mobility replay</h2><span>{player.serving ? <b style={{color:cellColor(player.serving)}}>Cell {player.serving} serving</b> : "Connecting"} · {metres.toFixed(1)} m</span>
      <button title={day?"Night map":"Day map"} aria-label={day?"Night map":"Day map"} onClick={()=>{
        setDay(!day);
        try { localStorage.setItem("mobi-replay-theme",day?"night":"day"); } catch { /* Storage may be disabled for offline files. */ }
      }}>{day?<Moon size={16}/>:<Sun size={16}/>}</button>
      <button title="Change camera angle" aria-label="Change camera angle" onClick={()=>setAngle(angle<0?0:angle===0?.18:-.18)}><View size={16}/></button></header>
    <canvas ref={ref} role="img" aria-label="Three-dimensional schematic of three LTE towers and a vehicle moving along the simulated route"/>
    <div className="transport">
      <button aria-label={player.playing?"Pause journey":"Play journey"} onClick={player.togglePlayback}>{player.playing?<Pause size={16}/>:<Play size={16}/>}</button>
      <button aria-label="Restart journey" onClick={()=>player.seek(0)}><RotateCcw size={15}/></button>
      <input type="range" min={0} max={player.duration} step={.001} value={player.time} aria-label="Journey time" onChange={e=>player.seek(+e.target.value)}/>
      <output>{player.time.toFixed(3)} s</output>
      <select aria-label="Journey rate" value={player.rate} onChange={e=>player.setRate(+e.target.value)}>{[.25,.5,1,2,5,10].map(r=><option key={r} value={r}>{r}×</option>)}</select>
    </div>
    <p title="Vehicle position is calculated from the configured speed.">ns-3 simulation · 3D schematic · 200 m between sites</p>
  </section>;
}

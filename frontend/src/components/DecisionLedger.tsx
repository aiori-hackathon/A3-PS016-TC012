export type Decision = {
  time_s:number; serving_cell:number; candidate_cell:number; rsrp_delta_db:number;
  handover_score:number|null; action:string; ho_completed_at_s?:number|null;
};

export function DecisionLedger({rows,seek,time}:{rows:Decision[];seek?:(s:number)=>void;time?:number}){
  if(!rows.length)return <p>No inference entries were returned for this job.</p>;
  return <div className="table-scroll"><table><thead><tr>
    <th>Decision time</th><th>Cell pair</th><th>RSRP margin</th><th>Score</th><th>Recommendation</th>{seek && <th>Completion</th>}
  </tr></thead><tbody>{rows.map((d,i)=><tr key={i} className={time===d.time_s?"active-decision":""}>
    <td>{seek?<button onClick={()=>seek(d.time_s)}>{d.time_s.toFixed(3)} s</button>:d.time_s.toFixed(3)+" s"}</td>
    <td>{d.serving_cell} → {d.candidate_cell}</td><td>{d.rsrp_delta_db.toFixed(4)} dB</td>
    <td>{d.handover_score?.toFixed(6)??"—"}</td><td>{d.action}</td>
    {seek && <td>{d.ho_completed_at_s==null?"—":d.ho_completed_at_s.toFixed(6)+" s"}</td>}
  </tr>)}</tbody></table></div>;
}


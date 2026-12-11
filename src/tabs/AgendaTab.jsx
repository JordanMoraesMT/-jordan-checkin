// TeamCheck — aba AgendaTab
import { useState, useEffect, useMemo, useRef } from "react";
import { Check } from "lucide-react";
import { DASH, toLocalDate, todayLocal, TYPES, USERS, S, fT, fD, crmFire, gcalUrl, gcalAuto, gcalSync } from "../lib";
import { RefreshCw } from "lucide-react";
import { LB, SegTabs, Chip, DateField, MonthCalendar, TarefaModal } from "../components";

function AgendaTab({visible,token,user,allOrgs,onCrmChange,bump}){
  const loadedRef=useRef(false);
  const[tasks,setTasks]=useState([]);const[lo,setLo]=useState(false);const[err,setErr]=useState("");const isAdmin=user?.id===743088;
  const[view,setView]=useState("lista");// lista | calendario
  const[calDay,setCalDay]=useState(todayLocal());// dia selecionado no calendário
  const[filter,setFilter]=useState("pending");// pending | done
  const[period,setPeriod]=useState("all");// all | week | today | custom
  const[customFrom,setCustomFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-30);return toLocalDate(d);});
  const[customTo,setCustomTo]=useState(todayLocal);
  const[userFilter,setUserFilter]=useState(()=>user?.id?String(user.id):"all");// v43: já abre no usuário logado
  const[showAdd,setShowAdd]=useState(false);
  const[showPart,setShowPart]=useState(false);const[pTxt,setPTxt]=useState("");const[pData,setPData]=useState(todayLocal());const[pHora,setPHora]=useState("09:00");const[pLo,setPLo]=useState(false);
  const criarParticular=async()=>{if(!pTxt.trim()||!pData)return;setPLo(true);
    try{
      await fetch(`${DASH}/api/crm/atividades`,{method:"POST",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify({tipo:"NOTA",texto:pTxt.trim(),origem:"particular",org_nome:"(Particular)",due_em:`${pData}T${pHora}:00-04:00`,user_id:user?.id,user_nome:user?.name})});
      if(gcalAuto())gcalSync(token);// v149: Google Agenda conectado → vai sozinho
      else{const u=gcalUrl({titulo:`🔒 ${pTxt.trim().slice(0,60)}`,detalhes:pTxt.trim(),inicio:`${pData}T${pHora}:00-04:00`});if(u)window.open(u,"_blank","noopener");}
      setPTxt("");setShowPart(false);load();
    }catch(e){alert("Erro: "+e.message);}
    setPLo(false);};
  const load=async()=>{setLo(true);setErr("");try{
    // Fonte única = D1 (tarefas com prazo).
    let mapped=[];
    try{
      const desde=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
      const r=await fetch(`${DASH}/api/crm/tarefas?desde=${desde}&limit=2000`,{headers:{"X-Session":token},cache:"no-store"});
      if(r.ok){const d=await r.json();if(d&&d.ok&&Array.isArray(d.tarefas))mapped=d.tarefas;}
    }catch(e){console.warn("tarefas D1:",e);}
    setTasks(mapped);setErr(`${mapped.length} tarefas · atualizado ${fT(new Date())}`);
  }catch(e){console.warn("agenda:",e);setErr("Erro: "+e.message);}setLo(false);};
  useEffect(()=>{if(!visible)return;load();const iv=setInterval(()=>{load();},300000);return()=>clearInterval(iv);},[visible,bump]);// recarrega ao abrir e a cada mudança do CRM; auto-refresh 5min enquanto visível
  const[adiando,setAdiando]=useState(null); // {key, date, time} — adiar tarefa
  const adiarTarefa=async(t,date,time)=>{
    const corpo=t.d1_id?{id:t.d1_id}:{agendor_id:t.id};
    try{
      const r=await fetch(`${DASH}/api/crm/tarefa-adiar`,{method:"PUT",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify({...corpo,due_em:`${date}T${time}:00-04:00`})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok||!d.ok)throw new Error(d.erro||r.status);
      setAdiando(null);setErr("Tarefa adiada!");gcalSync(token);await load();onCrmChange&&onCrmChange();
    }catch(e){alert("Erro ao adiar: "+e.message);}
  };
  const markDone=async(t)=>{if(!confirm(`Finalizar "${t.text.slice(0,50)}..."?`))return;try{
    // v24: conclui só no D1 (fonte de verdade). Usa d1_id se houver, senao o id (agendor_id legado).
    const corpo=t.d1_id?{id:t.d1_id}:{agendor_id:t.id};
    try{await fetch(`${DASH}/api/crm/tarefa-concluir`,{method:"PUT",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify(corpo)});}catch(e){console.warn("concluir D1:",e);}
    setTasks(prev=>prev.map(x=>x.id===t.id?{...x,done:true,finished:new Date().toISOString()}:x));setErr("Finalizada!");gcalSync(token);onCrmChange&&onCrmChange();
  }catch(e){console.warn("markDone:",e);alert("Erro: "+e.message);}};
  // Filters
  const today=todayLocal();const dow=new Date().getDay();const weekStart=toLocalDate(new Date(Date.now()-dow*86400000));const weekEnd=toLocalDate(new Date(Date.now()+(6-dow)*86400000));
  // Casa a tarefa ao usuário selecionado (id do catálogo). Prioriza userName (o que o selo mostra); usa userId como reserva.
  const norm=s=>(s||"").toLowerCase().trim();
  const userMatch=(t,uid)=>{if(uid==="all"||uid==null)return true;const U=USERS.find(u=>String(u.id)===String(uid));const tn=norm(t.userName);if(tn&&U){const full=norm(U.n),first=norm(U.n.split(" ")[0]);return tn===full||tn.includes(first);}return t.userId!=null&&String(t.userId)===String(uid);};
  const meWho=String(user.id);
  const filtered=useMemo(()=>{const doneCutoff=toLocalDate(new Date(Date.now()-30*86400000));let list=tasks.filter(t=>filter==="pending"?!t.done:(t.done&&((t.finished||t.created||"").slice(0,10)>=doneCutoff)));
    if(!isAdmin)list=list.filter(t=>userMatch(t,meWho));else if(userFilter!=="all")list=list.filter(t=>userMatch(t,userFilter));
    if(period==="today")list=list.filter(t=>(t.due&&t.due.slice(0,10)===today)||(t.created&&toLocalDate(t.created)===today));
    if(period==="week")list=list.filter(t=>{const d=t.due?t.due.slice(0,10):toLocalDate(t.created);return d>=weekStart&&d<=weekEnd;});
    if(period==="custom")list=list.filter(t=>{const d=t.due?t.due.slice(0,10):toLocalDate(t.created);return d>=customFrom&&d<=customTo;});
    return list.sort((a,b)=>(a.due||a.created||"9").localeCompare(b.due||b.created||"9"));
  },[tasks,filter,period,today,weekStart,weekEnd,customFrom,customTo,userFilter,isAdmin,user.id]);
  const overdue=filtered.filter(t=>!t.done&&t.due&&t.due.slice(0,10)<today);
  const todayT=filtered.filter(t=>t.due&&t.due.slice(0,10)===today);
  const futureT=filtered.filter(t=>!t.done&&t.due&&t.due.slice(0,10)>today);
  const noDueT=filtered.filter(t=>!t.due);
  const doneT=filtered.filter(t=>t.done);
  // v135: cada bloco da lista desenha 40 por vez ("Ver mais") — 90 dias de tarefas passam de 400 linhas
  const[vcA,setVcA]=useState({});useEffect(()=>{setVcA({});},[filter,period,userFilter,customFrom,customTo]);
  const lote=(k,arr)=>{const n=vcA[k]||40;return<>{arr.slice(0,n).map(renderTask)}{arr.length>n&&<button onClick={()=>setVcA(p=>({...p,[k]:n+40}))} style={{width:"100%",margin:"4px 0 12px",padding:12,fontSize:13,background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-ctl)",color:S.pl,cursor:"pointer"}}>Ver mais {Math.min(40,arr.length-n)} de {arr.length-n}</button>}</>;};
  // Calendário: quem contar para os pontinhos/lista respeita o filtro de equipe
  const calWho=!isAdmin?meWho:userFilter;
  const marks=useMemo(()=>{const m={};tasks.forEach(t=>{if(t.due&&!t.done&&userMatch(t,calWho)){const d=t.due.slice(0,10);if(m[d]!==S.dng)m[d]=t.due.slice(0,10)<today?S.dng:S.gold;}});return m;},[tasks,today,calWho]);
  const dayTasks=useMemo(()=>tasks.filter(t=>{const d=t.due?t.due.slice(0,10):null;if(d!==calDay)return false;return userMatch(t,calWho);}).sort((a,b)=>(a.due||"").localeCompare(b.due||"")),[tasks,calDay,calWho]);
  // Add task: search orgs
  const renderTask=(t)=><div key={t.id} style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"14px 16px",marginBottom:14,display:"flex",gap:16,alignItems:"center", boxShadow: "var(--card-shadow)"}}>
    <div style={{flex:1,minWidth:0}}>
      <div style={{display:"flex",gap:9,alignItems:"center",flexWrap:"wrap",marginBottom:5}}>
        <span style={{fontSize:11,letterSpacing:".05em",textTransform:"uppercase",fontWeight:700,color:"#fff",background:t.origem==="particular"?S.gold:t.type==="Visita"?"var(--chrome)":t.type==="WhatsApp"?S.ok:t.type==="Ligação"||t.type==="LIGACAO"?S.cyan:S.purple,padding:"3px 8px",borderRadius:"var(--r-tag)"}}>{t.origem==="particular"?"Particular":t.type}</span>
        <span style={{fontSize:14,fontWeight:700,color:S.txt,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.org}</span>
        {isAdmin&&<span style={{fontSize:11,color:S.acc,background:S.acc+"18",border:`1px solid ${S.acc}44`,padding:"2px 7px",borderRadius:"var(--r-tag)",fontWeight:600}}>{t.userName?.split(" ")[0]}</span>}
      </div>
      <p style={{fontSize:12.5,color:S.ts,margin:0,lineHeight:1.5,wordBreak:"break-word"}}>{t.text}</p>
      <div style={{display:"flex",alignItems:"center",gap:10,marginTop:7,flexWrap:"wrap"}}>
        <span className="mono" style={{fontSize:11.5,fontWeight:600,color:t.done?S.td:t.due&&t.due.slice(0,10)<today?S.dng:S.td,textDecoration:t.done?"line-through":"none"}}>{t.due?`Prazo ${fD(t.due)} ${fT(t.due)}`:`Criada ${fD(t.created)}`}</span>
        {t.done&&t.finished&&<><span style={{width:3,height:3,borderRadius:"50%",background:S.td}}/><span className="mono" style={{fontSize:11.5,color:S.ok}}>Finalizada {fD(t.finished)}</span></>}
        {!t.done&&t.due&&!gcalAuto()&&<a href={gcalUrl({titulo:`${t.type||"Tarefa"} — ${t.org||""}`,detalhes:t.text||"",inicio:t.due,local:t.org||""})||"#"} target="_blank" rel="noopener" title="Adicionar ao Google Agenda" className="jc-alvo" style={{fontSize:11,fontWeight:600,color:S.pl,textDecoration:"none",border:`1px solid ${S.brd}`,borderRadius:"var(--r-tag)",padding:"2px 8px"}}>Google Agenda</a>}
        {!t.done&&<button onClick={()=>{const base=t.due?new Date(new Date(t.due).getTime()+86400000):new Date(Date.now()+86400000);const d=toLocalDate(base);const hr=t.due?(t.due.slice(11,16)||"09:00"):"09:00";setAdiando(adiando&&adiando.key===t.id?null:{key:t.id,date:d,time:hr});}} title="Adiar esta tarefa" style={{fontSize:11,fontWeight:600,color:S.gold,background:"transparent",border:`1px solid ${S.gold}66`,borderRadius:"var(--r-ctl)",padding:"2px 8px",cursor:"pointer"}}>Adiar</button>}
      </div>
      {adiando&&adiando.key===t.id&&<div style={{display:"flex",gap:8,alignItems:"center",marginTop:8,flexWrap:"wrap"}}>
        <DateField value={adiando.date} onChange={d=>d&&setAdiando(a=>({...a,date:d}))} today={today} placeholder="Nova data" style={{minWidth:170}}/>
        <input type="time" value={adiando.time} onChange={e=>setAdiando(a=>({...a,time:e.target.value}))} style={{background:S.inp,border:`1px solid ${S.inpBdr}`,borderRadius:"var(--r-ctl)",padding:"7px 9px",fontSize:12.5,color:S.txt,fontFamily:"inherit"}}/>
        <button onClick={()=>adiarTarefa(t,adiando.date,adiando.time)} style={{background:S.sol.gold,border:"none",borderRadius:"var(--r-ctl)",padding:"8px 14px",fontSize:12.5,fontWeight:700,color:"#fff",cursor:"pointer"}}>Adiar para esta data</button>
        <button onClick={()=>setAdiando(null)} style={{background:"transparent",border:`1px solid ${S.brd}`,borderRadius:"var(--r-ctl)",padding:"8px 10px",fontSize:12.5,color:S.ts,cursor:"pointer"}}>Cancelar</button>
      </div>}
      <div style={{display:"none"}}>
      </div>
    </div>
    {/* Caixa de seleção: marca a tarefa como finalizada (padrão Dashboard) */}
    <button onClick={()=>!t.done&&markDone(t)} title={t.done?"Tarefa finalizada":"Marcar como finalizada"} style={{display:"flex",alignItems:"center",gap:8,flexShrink:0,background:t.done?S.ok+"18":S.inp,border:`1px solid ${t.done?S.ok:S.inpBdr}`,borderRadius:"var(--r-ctl)",padding:"8px 12px",cursor:t.done?"default":"pointer"}}>
      <span style={{width:19,height:19,borderRadius:"var(--r-check)",flexShrink:0,border:`1.6px solid ${t.done?S.ok:S.td}`,background:t.done?S.ok:"transparent",display:"flex",alignItems:"center",justifyContent:"center"}}>{t.done&&<Check size={13} color="#fff" strokeWidth={3}/>}</span>
      <span style={{fontSize:12.5,fontWeight:600,color:t.done?S.ok:S.ts}}>{t.done?"Finalizada":"Finalizar"}</span>
    </button>
  </div>;
  return(<div style={{display:visible?"block":"none"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,marginBottom:16,flexWrap:"wrap"}}>
      <div>
        <div style={{fontSize:13,color:S.ts}}>{err||`${filtered.length} tarefa(s)${filter==="pending"?" pendentes":" finalizadas"}`}</div>
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",maxWidth:"100%"}}>
        <div style={{minWidth:210}}><SegTabs items={[["lista","Lista"],["calendario","Calendário"]]} value={view} onChange={setView} size={12.5}/></div>
        <button onClick={load} disabled={lo} style={{width:38,height:38,borderRadius:"var(--r-ctl)",border:`1px solid ${S.inpBdr}`,background:S.inp,fontSize:14,padding:0,display:"flex",alignItems:"center",justifyContent:"center"}} aria-label="Recarregar a agenda" title="Recarregar"><RefreshCw size={16} strokeWidth={1.8} className={lo?"spin":""}/></button>
        <button onClick={()=>setShowAdd(true)} style={{display:"flex",alignItems:"center",gap:6,background:"var(--chrome)",color:"#fff",border:"none",borderRadius:"var(--r-ctl)",padding:"9px 13px",fontSize:13,fontWeight:500,cursor:"pointer",whiteSpace:"nowrap"}}>+ Nova tarefa</button>
        {isAdmin&&<button onClick={()=>setShowPart(true)} title="Compromisso particular — só você vê; vai para o Google Agenda" style={{display:"flex",alignItems:"center",gap:6,background:S.sol.gold,color:"#fff",border:"none",borderRadius:"var(--r-ctl)",padding:"9px 13px",fontSize:13,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>Particular</button>}
      </div>
    </div>
    {/* Barra de filtros (card padrão mockup) — v137: some quando não há filtro a mostrar (vendedor no calendário) */}
    {(view==="lista"||isAdmin)&&<div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"12px 14px",marginBottom:16,display:"flex",flexWrap:"wrap",gap:10,alignItems:"center", boxShadow: "var(--card-shadow)"}}>
      {view==="lista"&&<>
        <div style={{minWidth:200}}><SegTabs items={[["pending","Pendentes"],["done","Finalizadas"]]} value={filter} onChange={setFilter} size={12.5}/></div>
        <div style={{width:1,height:22,background:S.brd}}/>
        {[["all","Todas"],["week","Semana"],["today","Hoje"],["custom","Definir"]].map(([k,l])=><Chip key={k} on={period===k} color="var(--chrome)" onClick={()=>setPeriod(k)}>{l}</Chip>)}
      </>}
      {isAdmin&&<><div style={{width:1,height:22,background:S.brd}}/>
      {[["all","Todos"],...USERS.map(u=>[String(u.id),u.n.split(" ")[0]])].map(([k,l])=><Chip key={k} on={String(userFilter)===k} color={S.acc} onClick={()=>setUserFilter(k)}>{l}</Chip>)}</>}
      {view==="lista"&&period==="custom"&&<div style={{display:"flex",gap:6,alignItems:"center",flexBasis:"100%"}}><DateField value={customFrom} onChange={setCustomFrom} today={today} placeholder="De" style={{flex:1}}/><span style={{color:S.td,fontSize:11}}>a</span><DateField value={customTo} onChange={setCustomTo} today={today} placeholder="Até" style={{flex:1}}/></div>}
    </div>}
    {/* ── VISÃO CALENDÁRIO ── */}
    {view==="calendario"&&<div className="jc-2col" style={{display:"grid",gridTemplateColumns:"minmax(0,340px) 1fr",gap:16,alignItems:"start"}}>
      <div className="jc-cal-sangria" style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"16px 16px 14px", boxShadow: "var(--card-shadow)"}}>
        <MonthCalendar value={calDay} today={today} marks={marks} onSelect={setCalDay}/>
        <div style={{display:"flex",gap:12,marginTop:12,paddingTop:10,borderTop:`1px solid ${S.cl}`,fontSize:11,color:S.ts}}>
          <span style={{display:"flex",alignItems:"center",gap:5}}><span style={{width:7,height:7,borderRadius:"50%",background:S.sol.gold}}/>Pendente</span>
          <span style={{display:"flex",alignItems:"center",gap:5}}><span style={{width:7,height:7,borderRadius:"50%",background:S.sol.dng}}/>Atrasada</span>
        </div>
      </div>
      <div>
        <div style={{fontSize:14,fontWeight:700,color:S.txt,margin:"2px 4px 12px"}}>{fD(calDay+"T12:00")} · {dayTasks.length} tarefa(s)</div>
        {dayTasks.length?dayTasks.map(renderTask):<div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"2rem",textAlign:"center",color:S.ts,fontSize:13, boxShadow: "var(--card-shadow)"}}>Nenhuma tarefa neste dia.</div>}
      </div>
    </div>}
    {view==="lista"&&<>
    {lo&&<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Carregando...</p>}
    {!lo&&filter==="pending"&&<>{overdue.length>0&&<><div style={{display:"flex",alignItems:"center",gap:9,margin:"0 4px 12px"}}><span style={{fontSize:13,fontWeight:700,color:S.dng}}>Atrasadas ({overdue.length})</span></div>{lote("atr",overdue)}</>}
      {todayT.filter(t=>!t.done).length>0&&<><div style={{display:"flex",alignItems:"center",gap:9,margin:"14px 4px 12px"}}><span style={{fontSize:13,fontWeight:700,color:S.gold}}>Hoje ({todayT.filter(t=>!t.done).length})</span></div>{lote("hoje",todayT.filter(t=>!t.done))}</>}
      {futureT.length>0&&<><div style={{display:"flex",alignItems:"center",gap:9,margin:"14px 4px 12px"}}><span style={{fontSize:13,fontWeight:700,color:S.pl}}>Próximas ({futureT.length})</span></div>{lote("prox",futureT)}</>}</>}
    {!lo&&filter==="done"&&<>{doneT.length?lote("feitas",doneT):<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Nenhuma finalizada no período</p>}</>}
    {!lo&&!filtered.length&&filter==="pending"&&<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Nenhuma tarefa pendente</p>}
    </>}
    {/* Add Task Modal */}
    <TarefaModal open={showAdd} onClose={()=>setShowAdd(false)} token={token} user={user} allOrgs={allOrgs} onCreated={()=>{load();onCrmChange&&onCrmChange();}}/>
    {showPart&&<div className="jc-ov" style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",zIndex:70,display:"flex",alignItems:"center",justifyContent:"center",padding:16}} onClick={()=>setShowPart(false)}>
      <div className="jc-sheet" onClick={e=>e.stopPropagation()} style={{background:"var(--card-solid)",border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"1.3rem",width:"100%",maxWidth:420}}>
        <p style={{fontWeight:700,fontSize:15,margin:"0 0 4px"}}>Compromisso particular</p>
        <p style={{fontSize:11.5,color:S.ts,margin:"0 0 12px"}}>Só você vê. Ao criar, abre automaticamente no Google Agenda para confirmar.</p>
        <textarea rows={3} autoFocus placeholder="Ex.: Dentista, banco, reunião da escola..." value={pTxt} onChange={e=>setPTxt(e.target.value)} style={{width:"100%",boxSizing:"border-box",marginBottom:8}}/>
        <div style={{display:"flex",gap:8,marginBottom:12}}>
          <DateField value={pData} onChange={d=>setPData(d||todayLocal())} today={todayLocal()} style={{flex:1}}/>
          <input type="time" value={pHora} onChange={e=>setPHora(e.target.value)} style={{width:110}}/>
        </div>
        <div style={{display:"flex",gap:8}}>
          <button onClick={()=>setShowPart(false)} style={{flex:1}}>Cancelar</button>
          <button onClick={criarParticular} disabled={pLo||!pTxt.trim()} style={{flex:2,background:S.sol.gold,border:"none",fontWeight:700,color:"#fff"}}>{pLo?"...":"Criar + Google Agenda"}</button>
        </div>
      </div>
    </div>}
  </div>);}

export { AgendaTab };

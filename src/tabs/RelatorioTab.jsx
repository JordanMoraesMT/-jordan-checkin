// TeamCheck — aba RelatorioTab
import { useState, useMemo, useEffect } from "react";
import { Pencil } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { toLocalDate, todayLocal, USERS, S, PC, fT, fD, fDS, mins, hrsMin, hav, csv, getBase, getEnd, getVCoord, getVEndCoord, temCoord, checkoutEsquecido, saidaEfetiva, dedupVisitas, jornadaDia } from "../lib";
import { BaseEditInline, Kpi, SegTabs, DateField } from "../components";
import { EscritorioResumo } from "./EscritorioResumo";
import { JornadaIdealCard, hm, dif } from "./JornadaIdealCard";
import { idealDia, idealPeriodo, inicioDoMes, fimDoMes, segundaDa } from "../jornadaIdeal";
import { apurarPeriodo } from "../shared/pontoApuracao.js";
import { pontoDados, feriadoDe } from "../ponto.js";

function RelatorioTab({visits,dayBases,user,token,plocs,onEditBase}){
  const[sd,setSd]=useState(todayLocal);// v41: inicial e final abrem no dia presente
  const[ed,setEd]=useState(todayLocal());
  const[selUser,setSelUser]=useState(()=>String(user.id));// id do usuário (default: eu)
  const[editDay,setEditDay]=useState(null);
  const isMe=String(selUser)===String(user.id);
  const repUserId=isMe?user.id:selUser;
  const repUserName=isMe?user.name:(USERS.find(u=>String(u.id)===String(selUser))?.n||"");
  const nrm=s=>(s||"").toLowerCase().trim();
  // DEFINITIVE: Use SAME visits array for both modes (KV-synced, single source of truth)
  // Filtra por userName (o selo/registro). Visitas sem userName entram só em "Meus dados".
  // v138: visitas do usuário em TODAS as datas (semana e mês inteiros do quadro "Jornada × ideal"); o período filtra depois
  const pvUser=useMemo(()=>{
    const filtered=visits.filter(v=>{
      if(!v.checkoutTime)return false;
      if(v.taskType&&v.taskType!=="VISITA")return false;
      if(isMe){if(v.userName&&nrm(v.userName)!==nrm(user.name))return false;}
      else{if(nrm(v.userName)!==nrm(repUserName))return false;}
      return true;
    });
    // v90: dedup por sobreposição de horário (lib.dedupVisitas) — a 2ª visita real ao mesmo cliente no dia conta
    return dedupVisitas(filtered);
  },[visits,selUser,user.name,user.id,repUserName]);
  // v152: PONTO — quando o dia tem as marcações completas, a jornada vem do ponto (entrada → saída − intervalo).
  // Os indicadores de visitas seguem como estão. Sem ponto (ou ainda não liberado), tudo continua pelas visitas.
  const[ponto,setPonto]=useState(null);
  useEffect(()=>{let vivo=true;const de0=sd<=ed?sd:ed,ate0=sd<=ed?ed:sd;const hoje=todayLocal();const de=[inicioDoMes(de0),segundaDa(de0)].sort()[0];const ate=[fimDoMes(ate0),hoje].sort()[0];
    if(ate<de){setPonto(null);return;}
    pontoDados(repUserId,de,ate).then(d=>{if(!vivo)return;const ap=apurarPeriodo({userId:repUserId,de,ate,marcacoes:d.marcacoes,ajustes:d.ajustes,abonos:d.abonos,escalas:d.escalas,escalaMes:d.escala_mes,feriadoDe,hoje});
      const m={};ap.dias.forEach(x=>{if(!x.pendente&&!x.em_andamento&&x.trabalhado_min>0)m[x.data]=x.trabalhado_min;});setPonto(m);}).catch(()=>{if(vivo)setPonto(null);});
    return()=>{vivo=false;};},[repUserId,sd,ed]);
  const pvAll=useMemo(()=>pvUser.filter(v=>{const d=toLocalDate(v.checkinTime);return d>=sd&&d<=ed;}),[pvUser,sd,ed]);
  // v90: TODAS as visitas contam (contagem, km, jornada). O selo ⚠️ (GPS longe do cadastro) é só para conferir o cadastro.
  const pv=pvAll;
  // bdAll = grouped by day including divergent (for visual display with ⚠️ flag)
  const bdAll=useMemo(()=>{const m={};pvAll.forEach(v=>{const k=toLocalDate(v.checkinTime);if(!m[k])m[k]=[];m[k].push(v);});return Object.entries(m).sort(([a],[b])=>b.localeCompare(a));},[pvAll]);
  const bd=useMemo(()=>{const m={};pv.forEach(v=>{const k=toLocalDate(v.checkinTime);if(!m[k])m[k]=[];m[k].push(v);});return Object.entries(m).sort(([a],[b])=>b.localeCompare(a));},[pv]);
  // base do dia: para outro usuário usa chave "userId_date"; para mim, resolução padrão
  // v90: base só com coordenada (lib.getBase/getEnd); chave antiga sem usuário só vale para os meus dados
  const getRepBase=(dt)=>getBase(dayBases,dt,repUserId,isMe);
  const getRepEnd=(dt)=>getEnd(dayBases,dt,repUserId,isMe);
  // FIX: use repUserId (correct user) for base resolution
  const calcDayKm=(dvs,dt)=>{if(!dvs?.length)return 0;let km=0;const s=[...dvs].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));
    const b2=getRepBase(dt);const eb=getRepEnd(dt);
    const fc=getVCoord(s[0],plocs);
    if(temCoord(b2)&&fc)km+=hav(b2.lat,b2.lng,fc.lat,fc.lng)*1.3;
    for(let i=1;i<s.length;i++){if(s[i].orgId===s[i-1].orgId)continue;const ca=getVEndCoord(s[i-1],plocs);const cb=getVCoord(s[i],plocs);if(ca&&cb)km+=hav(ca.lat,ca.lng,cb.lat,cb.lng)*1.3;}
    const l=s[s.length-1];const endB=eb||b2;const lc=getVEndCoord(l,plocs);
    if(temCoord(endB)&&lc)km+=hav(lc.lat,lc.lng,endB.lat,endB.lng)*1.3;
    return km;};
  // FIX: calculate km segments for detailed export
  const calcSegKm=(dvs,dt)=>{if(!dvs?.length)return[];const s=[...dvs].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));
    const b2=getRepBase(dt);const eb=getRepEnd(dt);
    const segs=[];const fc=getVCoord(s[0],plocs);
    segs.push(temCoord(b2)&&fc?hav(b2.lat,b2.lng,fc.lat,fc.lng)*1.3:0);// first: base→pdv
    for(let i=1;i<s.length;i++){if(s[i].orgId===s[i-1].orgId){segs.push(0);continue;}
      const ca=getVEndCoord(s[i-1],plocs);const cb=getVCoord(s[i],plocs);
      segs.push(ca&&cb?hav(ca.lat,ca.lng,cb.lat,cb.lng)*1.3:0);}
    return segs;};
  const totKm=useMemo(()=>bd.reduce((acc,[dt,dvs])=>acc+calcDayKm(dvs,dt),0),[bd,dayBases,plocs,repUserId]);
  const jDia=(dt,sr)=>ponto&&ponto[dt]!=null?ponto[dt]:jornadaDia(sr).liquida;// v152: ponto completo manda
  const workH=(()=>{let t=bd.reduce((s,[dt,d])=>{if(!d||!d.length)return s;const sr=[...d].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));if(!sr[0]?.checkinTime||!sr[sr.length-1]?.checkoutTime)return s;return s+jDia(dt,sr);/* v112: − intervalo real (antes −1h fixa) */},0);
    if(ponto){const comVisita=new Set(bd.map(([dt])=>dt));const de0=sd<=ed?sd:ed,ate0=sd<=ed?ed:sd;for(const[dt,m]of Object.entries(ponto))if(dt>=de0&&dt<=ate0&&!comVisita.has(dt))t+=m;}return t;})();
  const mx=Math.max(1,...bd.map(([,v])=>v.length));
  // v138: ideal do período (lei do fim da escala 6×1), só até hoje — dia futuro ainda não conta
  const idealH=useMemo(()=>idealPeriodo(sd<=ed?sd:ed,sd<=ed?ed:sd,todayLocal()),[sd,ed]);
    const firstCheckin=pv.length&&pv[0]?.checkinTime?fT(pv[0].checkinTime):"-";
    const lastCheckout=pv.length&&pv[pv.length-1]?.checkoutTime?fT(saidaEfetiva(pv[pv.length-1])):"-";
    return(<div>
    {user?.id===743088&&<div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
      <button onClick={()=>setSelUser(String(user.id))} style={{flex:"1 1 140px",textAlign:"center",padding:11,borderRadius:"var(--r-ctl)",fontSize:13.5,fontWeight:isMe?600:500,background:S.card,border:isMe?`1.5px solid var(--chrome)`:`1px solid ${S.brd}`,color:isMe?S.pl:S.ts,cursor:"pointer"}}>Meus dados</button>
      {USERS.filter(u=>String(u.id)!==String(user.id)).map(u=>{const on=String(selUser)===String(u.id);return <button key={u.id} onClick={()=>setSelUser(String(u.id))} style={{flex:"1 1 140px",textAlign:"center",padding:11,borderRadius:"var(--r-ctl)",fontSize:13.5,fontWeight:on?600:500,background:S.card,border:on?`1.5px solid ${S.acc}`:`1px solid ${S.brd}`,color:on?S.acc:S.ts,cursor:"pointer"}}>{u.n}</button>;})}
    </div>}
    <div style={{display:"flex",gap:10,marginBottom:16,alignItems:"center",flexWrap:"wrap"}}>
      <DateField value={sd} onChange={setSd} today={todayLocal()} placeholder="Início" style={{flex:"1 1 130px"}}/>
      <span style={{color:S.ts,fontSize:13}}>até</span>
      <DateField value={ed} onChange={setEd} today={todayLocal()} placeholder="Fim" style={{flex:"1 1 130px"}}/>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(150px,100%),1fr))",gap:14,marginBottom:16}}>
      <Kpi k="Visitas" v={pv.length}/>
      <Kpi k="Dias" v={bd.length}/>
      <Kpi k="Jornada" v={hrsMin(workH)}/>
      <Kpi k="Ideal até hoje" v={hm(idealH)}/>
      <Kpi k="Diferença" v={dif(workH-idealH)}/>
      <Kpi k="Km" v={totKm.toFixed(0)} u="km"/>
      <Kpi k="1º Check-in" v={firstCheckin}/>
      <Kpi k="Último check-out" v={lastCheckout}/>
    </div>
    {/* Gráfico "Visitas por dia" — recharts, mesmo padrão do Overview do Dashboard */}
    {bd.length>0&&(()=>{const chartData=[...bd].reverse().map(([dt,dvs])=>({d:fDS(dt+"T12:00"),v:dvs.length}));return(
      <div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"16px 18px 8px",marginBottom:16, boxShadow: "var(--card-shadow)"}}>
        <div style={{fontSize:14,fontWeight:600,color:S.txt,marginBottom:10}}>Visitas por dia</div>
        <div style={{width:"100%",height:Math.max(180,Math.min(280,chartData.length*14+80))}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{top:4,right:8,bottom:4,left:-22}}>
              <CartesianGrid stroke={"rgba(var(--t3-rgb),.15)"} vertical={false}/>
              <XAxis dataKey="d" tick={{fontSize:11,fill:"var(--t3)",fontFamily:"'IBM Plex Mono',monospace"}} axisLine={false} tickLine={false}/>
              <YAxis allowDecimals={false} tick={{fontSize:11,fill:"var(--t3)",fontFamily:"'IBM Plex Mono',monospace"}} axisLine={false} tickLine={false}/>
              <Tooltip cursor={{fill:"rgba(var(--t3-rgb),.08)"}} contentStyle={{background:"var(--card-solid)",border:`1px solid var(--bdr)`,borderRadius:"var(--r-ctl)",fontSize:12,color:"var(--t1)"}} labelStyle={{color:"var(--t1)",fontWeight:600}} formatter={(v)=>[v,"Visitas"]}/>
              <Bar dataKey="v" fill={PC[0]} radius={[4,4,0,0]} maxBarSize={34}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>);})()}
    <JornadaIdealCard visitasUsuario={pvUser} sd={sd} ed={ed} pontoMin={ponto}/>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(340px,100%),1fr))",gap:16,alignItems:"start"}}>
    <div>
{bd.length>0&&(isMe||user?.id===743088)&&<div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"10px 14px",marginBottom:14, boxShadow: "var(--card-shadow)"}}>
      <div style={{fontSize:14,fontWeight:600,color:S.txt,marginBottom:10}}>Origem / Destino {!isMe?`(${repUserName})`:""} por dia <span style={{fontSize:11,fontWeight:400,color:S.td}}>· toque para corrigir</span></div>
      {bd.map(([dt])=>{const sb=getRepBase(dt);const eb=getRepEnd(dt);return(
        <div key={dt} className="hr" onClick={()=>setEditDay(editDay===dt?null:dt)} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"9px 8px",borderRadius:"var(--r-card)",cursor:"pointer"}}>
          <span className="mono" style={{fontSize:12.5,fontWeight:600,color:S.t2}}>{fDS(dt+"T12:00")}</span>
          <span style={{fontSize:12.5,color:S.pl,flex:1,textAlign:"center",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sb?.label||"Casa"} → {eb?.label||"Casa"}{eb&&!temCoord(eb)?" sem GPS":""}</span>
          <span style={{width:28,height:28,borderRadius:"var(--r-ctl)",border:`1px solid ${S.inpBdr}`,background:S.inp,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,flexShrink:0}}><Pencil size={13} strokeWidth={1.8}/></span>
        </div>);})}
    </div>}
    {editDay&&<BaseEditInline day={editDay} dayBases={dayBases} userId={repUserId} dayKey={!isMe?repUserId+"_"+editDay:editDay} plocs={plocs} lastVisitCoord={bd.find(([d])=>d===editDay)?getVEndCoord([...bd.find(([d])=>d===editDay)[1]].sort((a,b)=>new Date(b.checkinTime)-new Date(a.checkinTime))[0],plocs):null} onSave={(d,start,end)=>{onEditBase(d,start,end,!isMe?repUserId:null);setEditDay(null);}} onCancel={()=>setEditDay(null)}/>}
    <div style={{display:"flex",gap:6,marginBottom:12}}>
      {/* FIX: Export with correct user name and bases */}
      <button onClick={()=>{const rows=[["Data","Vendedor","Origem","Destino","Visitas","Km","Jornada líquida","Jornada bruta","Intervalo","Ideal","Diferença","Clientes"]];bd.forEach(([dt,dvs])=>{const sr=[...dvs].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));if(!sr.length)return;const b2=getRepBase(dt);const eb=getRepEnd(dt);const dk=calcDayKm(dvs,dt);rows.push([fD(dt+"T12:00"),repUserName,b2?.label||"Casa",eb?.label||"Casa",dvs.length,dk.toFixed(1),hrsMin(jDia(dt,sr))+(ponto&&ponto[dt]!=null?" (ponto)":""),(()=>{const j=jornadaDia(sr);return hrsMin(j.bruto);})(),(()=>{const j=jornadaDia(sr);return j.intervalo?hrsMin(j.intervalo)+(j.medido?"":" (padrão)"):"—";})(),hm(idealDia(dt).min),dif(jDia(dt,sr)-idealDia(dt).min),dvs.map(v=>v.orgName).join(", ")]);});rows.push([],["TOTAL","","","",pv.length,totKm.toFixed(1),hrsMin(workH),"","",hm(idealH)+" (até hoje)",dif(workH-idealH),""]);csv(rows,`km-${repUserName}-${sd}-${ed}.csv`);}} style={{flex:1,textAlign:"center",padding:9,borderRadius:"var(--r-ctl)",fontSize:12.5,fontWeight:500,border:`1px solid ${S.inpBdr}`,color:S.t2,background:"transparent"}}>Exportar resumo</button>
      {/* FIX: Detailed export with Km column */}
      <button onClick={()=>{const rows=[["Data","In","Out","Min","Cliente","Cidade","Km Trecho","Tipo","Obs","Venda","Conferir"]];
        bd.forEach(([dt,dvs])=>{const sr=[...dvs].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));const segs=calcSegKm(sr,dt);const b2=getRepBase(dt);const eb=getRepEnd(dt);
          sr.forEach((v,i)=>{const segKm=segs[i]||0;
            const esq=checkoutEsquecido(v);const conf=[v.divergent?`GPS a ${v.divDist||"?"}m do cadastro`:"",esq?`Check-out esquecido (fechado em ${fDS(v.checkoutTime)} ${fT(v.checkoutTime)})`:""].filter(Boolean).join(" · ");
            rows.push([fD(v.checkinTime),fT(v.checkinTime),esq?`${fDS(v.checkoutTime)} ${fT(v.checkoutTime)}`:fT(v.checkoutTime),mins(v.checkinTime,saidaEfetiva(v)),v.orgName,v.city||"",segKm>0?segKm.toFixed(1):"0",v.taskType||"VISITA",v.note||"",v.sale?`${v.sale.brand} R$${v.sale.value}`:"",conf])});
          const last=sr[sr.length-1];const lc=getVEndCoord(last,plocs);const endB=eb||b2;
          if(temCoord(endB)&&lc){const retKm=hav(lc.lat,lc.lng,endB.lat,endB.lng)*1.3;rows.push([fD(dt+"T12:00"),"","","","→ "+(endB?.label||"Casa"),"",retKm.toFixed(1),"RETORNO","","",""]);}
          else if(endB)rows.push([fD(dt+"T12:00"),"","","","→ "+(endB.label||"Destino"),"","0","RETORNO","","","Destino sem GPS — roteiro não foi fechado; corrija em Origem / Destino"]);
        });
        csv(rows,`visitas-${repUserName}-${sd}-${ed}.csv`);}} style={{flex:1,textAlign:"center",padding:9,borderRadius:"var(--r-ctl)",fontSize:12.5,fontWeight:500,background:"var(--chrome)",color:"#fff",border:"none"}}>Exportar detalhado</button>
    </div>
    </div>
{bd.length>0&&<div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"12px 14px",marginBottom:14, boxShadow: "var(--card-shadow)"}}>
      <div style={{fontSize:14,fontWeight:600,color:S.txt,marginBottom:12}}>Rotas por dia</div>
      {bd.map(([dt,dvs])=>{
        const sr=[...dvs].sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));
        const sb=getRepBase(dt);const eb=getRepEnd(dt);
        // Build waypoints from GPS
        const waypoints=sr.map(v=>getVCoord(v,plocs)).filter(Boolean);
        const uniqueWP=[];const seenOrg=new Set();
        sr.forEach(v=>{const c=getVCoord(v,plocs);if(c&&!seenOrg.has(v.orgId)){uniqueWP.push(c);seenOrg.add(v.orgId);}});
        const hasRoute=uniqueWP.length>0&&temCoord(sb);
        const mapsUrl=hasRoute?`https://www.google.com/maps/dir/${sb.lat},${sb.lng}/${uniqueWP.map(w=>`${w.lat},${w.lng}`).join("/")}${temCoord(eb)?`/${eb.lat},${eb.lng}`:""}`:"";
        const dayKm=calcDayKm(dvs,dt);
        return(<div key={dt} style={{marginBottom:10,paddingBottom:8,borderBottom:`1px solid ${S.brd}`}}>
          <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
            <span className="mono" style={{fontSize:12,fontWeight:600,color:S.t2,width:46,textAlign:"right",flexShrink:0}}>{fDS(dt+"T12:00")}</span>
            <div style={{flex:1,height:9,background:"var(--track)",borderRadius:"var(--r-pill)",overflow:"hidden"}}><div style={{height:"100%",width:`${(dvs.length/mx)*100}%`,background:S.pri,borderRadius:"var(--r-card)",minWidth:4}}/></div>
            <span style={{fontSize:12.5,fontWeight:700,color:S.txt,width:18,textAlign:"right",flexShrink:0}}>{dvs.length}</span>
          </div>
          <div style={{display:"flex",gap:4,marginLeft:48}}>
            <span className="mono" style={{fontSize:11,color:S.acc,fontWeight:500}}>{sr[0]?fT(sr[0].checkinTime):"-"}</span>
            <span style={{fontSize:11,color:S.ts}}>{dayKm>0?`· ${dayKm.toFixed(0)}km`:""} · {sr.length>=1?hrsMin(mins(sr[0].checkinTime,saidaEfetiva(sr[sr.length-1]))):"-"}</span>
            {hasRoute&&<a href={mapsUrl} target="_blank" rel="noopener" className="jc-alvo" style={{fontSize:11,color:S.acc,textDecoration:"none",fontWeight:600,marginLeft:"auto"}}>Ver Rota</a>}
          </div>
          {/* Rota detalhada do dia */}
          <div style={{marginLeft:48,marginTop:4}}>
            {sb&&<span style={{fontSize:11,color:S.td,display:"block"}}>{sb.label||"Casa"} →</span>}
            {sr.map((v,i)=>{const c=getVCoord(v,plocs);const samePrev=i>0&&v.orgId===sr[i-1].orgId;
              return !samePrev&&<span key={i} style={{fontSize:11,color:c?S.pl:S.td,display:"inline"}}>{i>0?" → ":""}{v.orgName}{!c?" sem GPS":""}{v.divergent?" GPS":""}{checkoutEsquecido(v)?" check-out esquecido":""}</span>;
            })}
            {eb&&<span style={{fontSize:11,color:S.td}}> → {eb.label||"Casa"}</span>}
          </div>
        </div>);
      })}
    </div>}
  </div>
  <EscritorioResumo token={token} uid={repUserId} nome={repUserName} de={sd} ate={ed}/>
  </div>);}

export { RelatorioTab };

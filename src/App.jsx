// TeamCheck — App (orquestração principal)
import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { Store, Map as MapIcon, MapPin, BarChart3, Calendar, Users, Settings, Plus, RefreshCw, ChevronUp, BookUser, Building2, Contact, Menu, Sun, Moon, ChevronRight, Gauge, KeyRound, Sparkles, Settings2, ClipboardCheck, Clock } from "lucide-react";
import { aplicarTema, chaveMarca, HOMES, API, USERS, PEND_PREFIXO, pendenciasDe, fD1, toLocalDate, todayLocal, S, fT, fD, mins, hrsMin, hav, sL, sS, gps, fixMojibake, isRealVisit, loadCatalogos, gcalSync, syncFetch, reenviarSyncPendente, temSyncPendente, unificarCidades, temCoord } from "./lib";
import { useSugestaoVisita, CartaoSugestao, sugCheckinLigado } from "./proximidade";
import { Login, Banner, NoteModal, PendenciasAlerta, NewClientModal, PeopleModal, EditModal, JourneyModal, DayEndModal, DivergentModal, SearchOrAddModal, JordanLogo } from "./components";
import { RotasTab } from "./tabs/RotasTab";
const AnaliseTab=lazy(()=>import("./tabs/AnaliseTab").then(m=>({default:m.AnaliseTab})));// v75/76: análise de visitas (vendedor vê sem valores)
import { sugerirProxima, analisar, rotuloArea, chaveArea } from "./analiseVisitas.js";
import { carregarBase, carregarPremissas } from "./analiseDados.js";
const AvaliacaoTab=lazy(()=>import("./tabs/AvaliacaoTab").then(m=>({default:m.AvaliacaoTab})));// v139: avaliação de rota (coaching), só admin
const PontoTab=lazy(()=>import("./tabs/PontoTab").then(m=>({default:m.PontoTab})));// v152: ponto do vendedor (4 marcações) e espelho
import { PontoAtalho } from "./tabs/PontoAtalho";
const RelatorioTab=lazy(()=>import("./tabs/RelatorioTab").then(m=>({default:m.RelatorioTab})));// recharts só carrega ao abrir o Relatório
import { EquipeTab } from "./tabs/EquipeTab";
import { AgendaTab } from "./tabs/AgendaTab";
import { ConfigTab } from "./tabs/ConfigTab";
import { PdvsTab } from "./tabs/PdvsTab";
const MapaTab=lazy(()=>import("./tabs/MapaTab").then(m=>({default:m.MapaTab})));// leaflet só carrega ao abrir o Mapa
import { CrmTab } from "./tabs/CrmTab";
import { TopBar, BarraCelular, PainelMenu, CSS_TOPO } from "./TopBar";
import { cnpjLimpo, cnpjChave } from "./cnpj.js";
import { GravacaoAtendimento } from "./GravacaoAtendimento.jsx";

// ─── CRM próprio (D1 via Worker do Dashboard) — registro em segundo plano ───
const DASH_CRM = "https://dashboard.jordanmt.com";

// v129: telas embutidas por iframe em *.jordanmt.com — "Senhas" e "Funções" (Juvina). (v134: a Íris saiu daqui e abre na página própria.)
// As páginas leem o cookie "ses" (.jordanmt.com) e só abrem em iframe a partir de *.jordanmt.com (frame-ancestors).
// Tema claro/escuro: vai no endereço ao abrir (?tema=claro|escuro) e, a cada troca e a cada carga do iframe, por
// postMessage {tipo:"tema",tema} SÓ para a origem da própria tela (nunca "*").
// Nada do conteúdo do iframe é lido nem guardado pelo TeamCheck.
const JUVINA_ORIGEM="https://juvina.jordanmt.com";
const IRIS_ORIGEM="https://iris.jordanmt.com";
function TelaEmbutida({origem,tema,caminho,query="",titulo,allow,idFrame,emoji,nome}){
  const nomeTema=t=>t==="light"?"claro":"escuro";
  const[src]=useState(()=>`${origem}${caminho}?${query?query+"&":""}tema=${nomeTema(tema)}`);
  const ref=useRef(null);const carregou=useRef(false);
  const manda=msg=>{try{ref.current?.contentWindow?.postMessage(msg,origem);}catch{}};
  const avisaTema=()=>manda({tipo:"tema",tema:nomeTema(tema)});
  useEffect(()=>{if(carregou.current)avisaTema();},[tema]);// eslint-disable-line
  const noDominio=typeof location!=="undefined"&&/(^|\.)jordanmt\.com$/.test(location.hostname);
  if(!noDominio)return(
    <div style={{padding:"22px 12px",maxWidth:560,margin:"0 auto"}}>
      <div style={{background:S.card,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"1rem 1.1rem", boxShadow: "var(--card-shadow)"}}>
        <p style={{margin:"0 0 6px",fontSize:15,fontWeight:700,color:S.txt}}>{nome}</p>
        <p style={{margin:"0 0 14px",fontSize:13,color:S.ts,lineHeight:1.5}}>Esta tela só abre dentro do TeamCheck pelo endereço <b>teamcheck.jordanmt.com</b> (é ele que leva o seu login até ela). Este aparelho está em <b>{location.hostname}</b>.</p>
        <a href="https://teamcheck.jordanmt.com/" className="jc-alvo" style={{display:"inline-flex",alignItems:"center",maxWidth:"100%",overflowWrap:"anywhere",padding:"10px 16px",borderRadius:"var(--r-ctl)",background:S.sol.pri,color:"#fff",fontSize:13,fontWeight:700,textDecoration:"none"}}>Abrir em teamcheck.jordanmt.com</a>
      </div>
    </div>);
  return <iframe ref={ref} id={idFrame} src={src} title={titulo} allow={allow} onLoad={()=>{carregou.current=true;avisaTema();}} style={{flex:1,width:"100%",height:"100%",minHeight:0,border:0,display:"block",background:S.bg}}/>;
}

export default function App(){
  // Tema (espelho do Dashboard): escuro por padrão; troca na aba Config, persistida
  useEffect(()=>{document.documentElement.dataset.theme=sL("jc:theme","dark");let m=document.querySelector("meta[name=theme-color]");if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m);}m.content=sL("jc:theme","dark")==="light"?"#0578A6":"#045B82";},[]);
  const[instEvt,setInstEvt]=useState(null);const[mapaLigado,setMapaLigado]=useState(false);
  // v149: volta do login do Google (agendor-proxy v18 → ?google=ok|recusado|expirado|falhou): avisa, limpa o endereço e abre a Configuração
  useEffect(()=>{try{const u=new URL(window.location.href);const g=u.searchParams.get("google");if(!g)return;const motivo=u.searchParams.get("motivo")||"";u.searchParams.delete("google");u.searchParams.delete("motivo");window.history.replaceState(null,"",u.pathname+(u.search||"")+u.hash);
    if(g==="ok"){try{localStorage.setItem("jc:gcal","1");}catch{}}
    const M={ok:"Google Agenda conectado. As tarefas com prazo vão aparecer na agenda \"TeamCheck\" em até 5 minutos.",recusado:"Conexão com o Google Agenda cancelada.",expirado:"O pedido de conexão venceu (10 minutos). Toque em Conectar de novo.",falhou:"Não deu para conectar o Google Agenda. Tente de novo em instantes."};
    setTimeout(()=>alert((M[g]||M.falhou)+(motivo&&g!=="ok"?`\nMotivo: ${motivo}.`:"")),400);}catch{}},[]);
  useEffect(()=>{const h=(e)=>{e.preventDefault();setInstEvt(e);};window.addEventListener("beforeinstallprompt",h);return()=>window.removeEventListener("beforeinstallprompt",h);},[]);
  // v137: sem zoom no body — o celular tem layout próprio (≤ 640 px)
  useEffect(()=>{document.body.style.zoom="";},[]);
  // v137: teclado do celular — a folha (janela) acompanha a área visível e o campo em foco vai para o meio da tela
  useEffect(()=>{const vv=window.visualViewport;const de=document.documentElement;
    const f=()=>{if(!vv)return;de.style.setProperty("--vvh",vv.height+"px");de.style.setProperty("--vvt",vv.offsetTop+"px");};
    const foco=e=>{const t=e.target;if(!t||!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||window.innerWidth>1024)return;setTimeout(()=>{try{t.scrollIntoView({block:"center",behavior:"smooth"});}catch{}},320);};
    f();if(vv){vv.addEventListener("resize",f);vv.addEventListener("scroll",f);}document.addEventListener("focusin",foco);
    return()=>{if(vv){vv.removeEventListener("resize",f);vv.removeEventListener("scroll",f);}document.removeEventListener("focusin",foco);};},[]);
  const setSSOCookie=(t)=>{try{const base="ses="+encodeURIComponent(t)+"; path=/; max-age=2592000; samesite=lax";document.cookie=base+"; domain=.jordanmt.com; secure";document.cookie=base;}catch{}};
  // v131: apaga as DUAS cópias do cookie "ses" (a deste endereço e a de .jordanmt.com, que o Dashboard e a Íris usam)
  const clearSSOCookie=()=>{try{const z="ses=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; samesite=lax";document.cookie=z+"; domain=.jordanmt.com; secure";document.cookie=z+"; domain=.jordanmt.com";document.cookie=z+"; secure";document.cookie=z;}catch{}};
  const readCookie=(n)=>{try{const m=document.cookie.match(new RegExp("(?:^|; )"+n+"=([^;]+)"));return m?decodeURIComponent(m[1]):"";}catch{return "";}};
  const[token,setToken]=useState(()=>sL("jc:session",""));const[user,setUser]=useState(()=>sL("jc:user",null));const[orgs,setOrgs]=useState([]);const[allOrgs,setAllOrgs]=useState([]);const[exclOrgs,setExclOrgs]=useState([]);
  // v124: regrava o cookie "ses" sempre que o app abre logado (o Safari/iPhone apaga cookie de script em até 7 dias,
  // e a Juvina/Dashboard dependem dele para reconhecer o login)
  useEffect(()=>{if(token)setSSOCookie(token);},[token]);// eslint-disable-line
  const[visits,setVisits]=useState(()=>{const raw=sL("jc:visits",[]);const cutoff=new Date();cutoff.setDate(cutoff.getDate()-90);const cut=cutoff.toISOString();let purged=raw.filter(v=>!v.checkinTime||v.checkinTime>=cut);if(purged.length<raw.length)console.log(`Purged ${raw.length-purged.length} visits >90d`);
    // visitas reconstruídas em versões antigas ficaram com UTC cru ("YYYY-MM-DD HH:MM:SS") — corrigir formato
    purged=purged.map(v=>(v.checkinTime&&v.checkinTime.includes(" ")&&!v.checkinTime.includes("T"))?{...v,d1:true,checkinTime:v.checkinTime.replace(" ","T")+"Z",checkoutTime:v.checkoutTime&&v.checkoutTime.includes(" ")?v.checkoutTime.replace(" ","T")+"Z":v.checkoutTime}:v);
    return purged;});const[active,setActive]=useState(()=>sL("jc:active",null));
  const[tab,setTab]=useState(()=>{try{const sp=new URL(window.location.href).searchParams;if(sp.get("cliente"))return"crm_empresas";if(sp.get("pessoa"))return"crm_pessoas";if(sp.get("google"))return"config";}catch{}return"pdvs";});const[focusReq,setFocusReq]=useState(null);
  const[pessoaQ0]=useState(()=>{try{return new URL(window.location.href).searchParams.get("pessoa")||"";}catch{return"";}});
  const[crmBump,setCrmBump]=useState(0);// sinaliza mudanças no CRM (Agenda→feed Início)
  const[crmFocus,setCrmFocus]=useState(null);// abre a ficha de um cliente na aba Empresas
  // ─── Moldura padrão Dashboard: sidebar recolhível + tema no header ───
  const[mob,setMob]=useState(()=>typeof window!=="undefined"&&window.innerWidth<=640);
  const[navOpen,setNavOpen]=useState(()=>typeof window!=="undefined"&&window.innerWidth>=900);
  const[tema,setTema]=useState(()=>sL("jc:theme","dark"));
  const[menuMob,setMenuMob]=useState(null);
  // v137: "voltar ao topo" só aparece depois de rolar a tela (assim não fica por cima de botões no começo da lista)
  const[mostraTopo,setMostraTopo]=useState(false);
  useEffect(()=>{const el=document.querySelector(".jc-main");if(!el)return;const f=()=>setMostraTopo(el.scrollTop>600);el.addEventListener("scroll",f,{passive:true});return()=>el.removeEventListener("scroll",f);});// v137: painel do Menu no celular ("topo" | "baixo")
  useEffect(()=>{const fn=()=>{const m=window.innerWidth<=640;setMob(m);setNavOpen(o=>m?false:true);};window.addEventListener("resize",fn);return()=>window.removeEventListener("resize",fn);},[]);
  // v137: trocar o tema NÃO recarrega (igual ao Dashboard v378) — regrava os destaques e remonta o conteúdo;
  // a tela atual, o cliente aberto e o que fica guardado no aparelho continuam
  const trocarTema=()=>{const t=tema==="dark"?"light":"dark";aplicarTema(t);sS("jc:theme",t);setTema(t);};
  // (estado de filtros/proximidade de PDV movido para PdvsTab)
  const[syncing,setSyncing]=useState(false);const[syncMsg,setSyncMsg]=useState("");const[ldId,setLdId]=useState(null);const[geoErr,setGeoErr]=useState("");
  const[coTarget,setCoTarget]=useState(null);const[personTarget,setPersonTarget]=useState(null);const[newClient,setNewClient]=useState(false);const[searchAdd,setSearchAdd]=useState(false);const[divTarget,setDivTarget]=useState(null);const[editTarget,setEditTarget]=useState(null);
  const[plocs,setPlocs]=useState(()=>sL("jc:pdvLocs",{}));const[dayBases,setDayBases]=useState(()=>sL("jc:dayBases",{}));
  const[showDB,setShowDB]=useState(false);const[showEndDay,setShowEndDay]=useState(false);const[equipeSel,setEquipeSel]=useState(todayLocal());const[rotasSel,setRotasSel]=useState(todayLocal());

  useEffect(()=>{sS("jc:visits",visits);},[visits]);useEffect(()=>{sS("jc:active",active);},[active]);useEffect(()=>{sS("jc:pdvLocs",plocs);},[plocs]);useEffect(()=>{sS("jc:dayBases",dayBases);syncDayBasesSave(dayBases);},[dayBases]);
  // SSO: sem sessão local mas com cookie "ses" (ex.: logou no Dashboard) → entra sozinho
  useEffect(()=>{if(token&&user)return;const c=readCookie("ses");if(!c)return;(async()=>{try{const r=await fetch(`${API}/me`,{headers:{"X-Session":c}});const d=await r.json().catch(()=>({}));if(r.ok&&d&&d.ok){setToken(c);const u={id:d.userId,name:d.name,role:d.role,email:d.email};setUser(u);sS("jc:session",c);sS("jc:user",u);}}catch{}})();},[]);
  // Auto-clear cache once after v13.5 upgrade to remove old corrupted cached responses
  useEffect(()=>{if(!localStorage.getItem("jc:cleaned_v153")){(async()=>{try{if("caches" in window){const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));}if("serviceWorker" in navigator){const regs=await navigator.serviceWorker.getRegistrations();for(const r of regs)await r.unregister();}}catch{}localStorage.setItem("jc:cleaned_v153","1");if(token&&user)setTimeout(()=>doSync(),500);})();}},[]);
  // Auto-atualização v19: PWAs antigos seguram o service worker velho e mostram o app desatualizado.
  // Uma única vez por aparelho: limpa caches, desregistra o SW e recarrega — o servidor já serve a v19.
  useEffect(()=>{if(!localStorage.getItem("jc:cleaned_v19")){(async()=>{localStorage.setItem("jc:cleaned_v19","1");try{if("caches" in window){const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));}if("serviceWorker" in navigator){const regs=await navigator.serviceWorker.getRegistrations();for(const r of regs)await r.unregister();}location.reload();}catch{}})();}},[]);
  useEffect(()=>{if(token&&user&&!orgs.length&&!syncing)doSync();},[token,user]);

  const syncPush=async(data)=>{try{await syncFetch(`${user.id}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:data})});}catch(e){console.warn("syncPush:",e);}};
  const syncClear=async()=>{try{await syncFetch(`${user.id}`,{method:"DELETE"});}catch(e){console.warn("syncClear:",e);}};
  const syncVisitSave=async(visit)=>{try{const r=await syncFetch(`visits_${user.id}`);const d=await r.json();const all=[visit,...(d.active||[])].slice(0,200);await syncFetch(`visits_${user.id}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:all})});}catch(e){console.warn("syncVisitSave:",e);}};
  const syncVisitLoad=async()=>{try{const ids=user.id===743088?[743088,743347]:[user.id];let remote=[];for(const uid of ids){const r=await syncFetch(`visits_${uid}`,{cache:"no-store"});const buf=await r.arrayBuffer();const txt=new TextDecoder("utf-8",{fatal:false}).decode(buf);const d=JSON.parse(txt);if(d.active)remote.push(...d.active.map(v=>({...v,orgName:fixMojibake(v.orgName||""),city:fixMojibake(v.city||""),note:fixMojibake(v.note||"")})));}if(remote.length){setVisits(prev=>{const chave=(v,t)=>v.orgId+"|"+(v.userName||"")+"|"+toLocalDate(t);
      // v90: identidade da visita = cliente + usuário + HORA do check-in. Antes era cliente+dia: a 2ª visita ao mesmo
      // cliente no dia nunca chegava aos outros aparelhos (ex.: América Santa Helena 08/10 09:18).
      const exata=v=>v.orgId+"|"+(v.userName||"")+"|"+v.checkinTime;
      // visita REAL (KV, com horários de verdade) expulsa a reconstruída do D1 do dia do check-in OU do check-out
      // (check-out esquecido e fechado no dia seguinte gerava uma visita fantasma no outro dia)
      const remoteKeys=new Set();remote.forEach(v=>{remoteKeys.add(chave(v,v.checkinTime));if(v.checkoutTime)remoteKeys.add(chave(v,v.checkoutTime));});
      const base=prev.filter(v=>!(v.d1&&remoteKeys.has(chave(v,v.checkinTime))));
      const existing=new Set(base.map(exata));
      const newOnes=remote.filter(r=>!existing.has(exata(r)));
      if(newOnes.length||base.length!==prev.length)return[...base,...newOnes];return prev;});}}catch(e){console.warn("syncVisitLoad:",e);}};
  const syncPlocs=async(locs)=>{try{await syncFetch(`plocs`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:locs})});}catch(e){console.warn("syncPlocs:",e);}};
  const syncDayBasesSave=async(bases)=>{if(!bases||!Object.keys(bases).length)return;try{await syncFetch(`dayBases`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:bases})});}catch(e){console.warn("syncBases:",e);}};
  const syncDayBasesLoad=async()=>{try{const r=await syncFetch(`dayBases`);const d=await r.json();if(d.active&&Object.keys(d.active).length){setDayBases(prev=>{const merged={...prev};for(const k in d.active){merged[k]={...(d.active[k]||{}),...(prev[k]||{})};}sS("jc:dayBases",merged);return merged;});}}catch(e){console.warn("syncBasesLoad:",e);}};
  const[teamActive,setTeamActive]=useState(null);
  // v73: aba aberta há muito tempo roda versão antiga — detecta deploy novo e oferece atualizar
  const[novaVersao,setNovaVersao]=useState(false);
  useEffect(()=>{const atual=(document.querySelector('script[src*="/assets/index-"]')?.getAttribute("src")||"").replace(/^.*\/assets\//,"");if(!atual)return;
    const checa=async()=>{try{const h=await(await fetch("/?v="+Date.now(),{cache:"no-store"})).text();const m=h.match(/\/assets\/(index-[^"']+\.js)/);if(m&&m[1]!==atual)setNovaVersao(true);}catch(e){}};
    const vis=()=>{if(document.visibilityState==="visible")checa();};
    checa();const iv=setInterval(checa,5*60*1000);document.addEventListener("visibilitychange",vis);window.addEventListener("focus",checa);
    return()=>{clearInterval(iv);document.removeEventListener("visibilitychange",vis);window.removeEventListener("focus",checa);};},[]);
  const atualizarApp=async()=>{try{if("serviceWorker" in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.update().catch(()=>{})));}if("caches" in window){const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)));}}catch(e){}location.reload();};
  // ─── Matriz RFV (D1, consolidada por CNPJ) — badges e ordenação da lista de visitas ───
  const[rfvMap,setRfvMap]=useState(null);
  const loadRfv=async()=>{try{const r=await fetch(`${DASH_CRM}/api/crm/rfv`,{headers:{"X-Session":token}});const d=await r.json();if(d&&d.ok&&d.clientes){const byOrg={};for(const k in d.clientes){const x=d.clientes[k];if(x.org_id)byOrg[x.org_id]=x;}setRfvMap({byCnpj:d.clientes,byOrg,ref:d.ref,centrais:d.centrais||{}});}}catch(e){console.warn("rfv:",e);}};
  useEffect(()=>{if(token&&user)loadRfv();},[token,user]);
  // ─── v93: PROSPECÇÃO por marca (D1 crm_prospeccao, Dashboard v337). Fila local se a gravação falhar. ───
  const[prospMap,setProspMap]=useState({});
  const k14p=x=>cnpjChave(x);
  const chaveProsp=o=>{const c=cnpjLimpo(o?.cnpj||"");return c?k14p(c):"org:"+o?.id;};
  const prospDe=useMemo(()=>o=>{if(!o)return [];const c=cnpjLimpo(o?.cnpj||"");const a=prospMap[c?c.padStart(14,"0"):"org:"+o?.id]||[];if(!a.length)return a;const compra=new Set(String(rfvMap?.byCnpj?.[c.padStart(14,"0")]?.inds||"").split(",").map(chaveMarca).filter(Boolean));return a.filter(x=>!compra.has(chaveMarca(x.industria)));},[prospMap,rfvMap]);
  const marcasCompraDe=o=>String((o&&rfvMap?.byCnpj?.[k14p(o.cnpj)]?.inds)||"").split(",").map(x=>x.trim()).filter(Boolean);
  const loadProsp=async()=>{try{
      const fila=sL("jc:prospFila",[]);if(fila.length){const resto=[];for(const b of fila){try{const r=await fetch(`${DASH_CRM}/api/crm/prospeccoes`,{method:"POST",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify(b)});if(!r.ok)resto.push(b);}catch{resto.push(b);}}sS("jc:prospFila",resto);}
      const r=await fetch(`${DASH_CRM}/api/crm/prospeccoes`,{headers:{"X-Session":token},cache:"no-store"});if(!r.ok)return;const d=await r.json();if(!d||!d.ok)return;
      const m={};(d.prospeccoes||[]).forEach(x=>{(m[x.chave]=m[x.chave]||[]).push(x);});setProspMap(m);}catch(e){console.warn("prospecção:",e);}};
  useEffect(()=>{if(token&&user)loadProsp();},[token,user]);
  const gravaProsp=(o,marcas)=>{if(!o||!marcas||!marcas.length)return;const cn=cnpjLimpo(o.cnpj||"")||null;
    const body={org_id:o.id||null,cnpj:cn,industrias:marcas,user_id:user?.id||null,user_nome:user?.name||null};
    const k=chaveProsp(o);const agora=new Date().toISOString().replace("T"," ").slice(0,19);
    setProspMap(p=>{const a=(p[k]||[]).filter(x=>!marcas.includes(x.industria));return{...p,[k]:[...marcas.map(m=>({chave:k,industria:m,user_nome:user?.name||"",atualizado_em:agora})),...a]};});
    fetch(`${DASH_CRM}/api/crm/prospeccoes`,{method:"POST",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify(body)})
      .then(r=>{if(!r.ok)throw new Error(r.status);loadProsp();/* v104: traz o id (o Encerrar da ficha precisa dele) */}).catch(()=>{sS("jc:prospFila",[...sL("jc:prospFila",[]),body]);});};
  // v104: prospecção manual pela tela Empresas (uma empresa ou várias). lista = [{o, add:[marcas], rem:[marcas]}]
  const salvarProsp=async(lista)=>{let ok=0,falha=0;const H={"X-Session":token,"Content-Type":"application/json"};
    let atuais=[];if(lista.some(x=>x.rem&&x.rem.length)){try{const r=await fetch(`${DASH_CRM}/api/crm/prospeccoes`,{headers:{"X-Session":token},cache:"no-store"});const d=await r.json();atuais=(d&&d.prospeccoes)||[];}catch{falha++;}}
    for(const {o,add=[],rem=[]} of lista){let ok1=true;const k=chaveProsp(o);
      if(add.length){try{const r=await fetch(`${DASH_CRM}/api/crm/prospeccoes`,{method:"POST",headers:H,body:JSON.stringify({org_id:o.id||null,cnpj:cnpjLimpo(o.cnpj||"")||null,industrias:add,user_id:user?.id||null,user_nome:user?.name||null})});if(!r.ok)throw new Error(r.status);}catch{ok1=false;}}
      for(const m of rem){const it=atuais.find(x=>x.chave===k&&chaveMarca(x.industria)===chaveMarca(m));if(!it)continue;try{const r=await fetch(`${DASH_CRM}/api/crm/prospeccoes?id=${it.id}`,{method:"DELETE",headers:{"X-Session":token}});if(!r.ok)throw new Error(r.status);}catch{ok1=false;}}
      ok1?ok++:falha++;}
    await loadProsp();return{ok,falha};};
  const[syncStatus,setSyncStatus]=useState("");
  const syncPull=async()=>{try{
    const r=await syncFetch(`${user.id}`);const d=await r.json();
    setActive(prev=>{if(d.active&&(!prev||prev.fromSync))return{...d.active,fromSync:true};if(!d.active&&prev?.fromSync)return null;return prev;});
    // v135: só o admin busca a visita em andamento do outro (o vendedor não recebe dado que não vê)
    let d2={};if(user.id===743088){const r2=await syncFetch(`743347`);d2=await r2.json().catch(()=>({}));setTeamActive(d2.active||null);}else setTeamActive(null);
    const r3=await syncFetch(`plocs`);const d3=await r3.json();
    // v44: GPS durável do D1 (crm_gps) entra no merge — sobrevive a qualquer perda do KV
    let d1gps={};try{const rg=await fetch(`${DASH_CRM}/api/crm/gps`,{headers:{"X-Session":token}});const dg=await rg.json();(dg.gps||[]).forEach(g=>{if(g.org_id)d1gps[g.org_id]={lat:g.lat,lng:g.lng,...(g.geo?{geo:1}:{})};});}catch(e){}
    if(d3.active||Object.keys(d1gps).length){const deleted=sL("jc:deletedGPS",[]);setPlocs(prev=>{const cloud={...d1gps,...(d3.active||{})};deleted.forEach(id=>{delete cloud[id];});const m={...cloud,...prev};sS("jc:pdvLocs",m);return m;});}
    setSyncStatus(`OK ${fT(new Date())} | eu:${d.active?"ativo":"--"}${user?.id===743088?` | equipe:${d2.active?d2.active.orgName:"--"}`:""}`);
  }catch(e){setSyncStatus("Erro: "+e.message);}};
  useEffect(()=>{if(!token||!user)return;syncPull();syncVisitLoad();syncDayBasesLoad();const iv=setInterval(()=>{syncPull();syncDayBasesLoad();},15000);return()=>clearInterval(iv);},[token,user]);
  // v120: sessão vencida (401 no sync/CNPJ) → tela de login SEM apagar nada do aparelho (visitas, GPS, rascunhos);
  // depois do login, reenvia o que não chegou à nuvem (lib.reenviarSyncPendente).
  const[sesExp,setSesExp]=useState(false);const[saindo,setSaindo]=useState(false);
  useEffect(()=>{const f=()=>{setSesExp(true);setToken("");sS("jc:session","");clearSSOCookie();};window.addEventListener("jc:sessao-expirada",f);return()=>window.removeEventListener("jc:sessao-expirada",f);},[]);// eslint-disable-line
  useEffect(()=>{if(!token||!user||!temSyncPendente())return;let vivo=true;(async()=>{const r=await reenviarSyncPendente();if(vivo&&r.ok)setSyncStatus(`Reenviado após o login: ${r.ok} item(ns)${r.falha?` · ${r.falha} com erro`:""}`);})();return()=>{vivo=false;};},[token,user]);

  const[mAlert,setMAlert]=useState(false);
  useEffect(()=>{if(!token||!user)return;const ck=()=>{const h=new Date().getHours();const td=new Date().toDateString();const has=visits.some(v=>new Date(v.checkinTime).toDateString()===td)||active;setMAlert(h>=8&&h<12&&!has);};ck();const iv=setInterval(ck,300000);return()=>clearInterval(iv);},[token,user,visits,active]);
  const[longVisit,setLongVisit]=useState(false);
  useEffect(()=>{if(!active){setLongVisit(false);return;}const ck=()=>{if(mins(active.checkinTime,new Date())>=120)setLongVisit(true);};ck();const iv=setInterval(ck,60000);return()=>clearInterval(iv);},[active]);
  const[prevDay,setPrevDay]=useState(null);
  useEffect(()=>{if(!token||!user||!active)return setPrevDay(null);if(new Date(active.checkinTime).toDateString()!==new Date().toDateString())setPrevDay(active);else setPrevDay(null);},[token,user,active]);

  // ─── PWA Notifications ───
  const notifiedRef=useState(()=>new Set())[0];
  useEffect(()=>{if(!token||!user)return;
    // Request permission on mount
    if("Notification"in window&&Notification.permission==="default")Notification.requestPermission();
    // Check pending tasks every 5 min
    const checkTasks=async()=>{if(!("Notification"in window)||Notification.permission!=="granted")return;
      try{const since=new Date();since.setDate(since.getDate()-30);
        // v24: notificações lidas do D1 (fonte de verdade). Sem Agendor.
        const r=await fetch(`${DASH_CRM}/api/crm/tarefas?desde=${since.toISOString().slice(0,10)}&limit=1000`,{headers:{"X-Session":token},cache:"no-store"});
        if(!r.ok)return;const j=await r.json();const lista=(j&&j.tarefas)||[];
        const now=new Date();const soon=new Date(now.getTime()+15*60000);// 15 min ahead
        lista.filter(t=>!t.done&&t.userId===user.id&&t.due).forEach(t=>{
          const due=new Date(t.due);const key=t.id+"|"+t.due;
          if(due>=now&&due<=soon&&!notifiedRef.has(key)){notifiedRef.add(key);
            new Notification("TeamCheck",{body:`${t.type||"Tarefa"}: ${t.org||"?"}\n${t.text?.slice(0,60)||""}`,icon:"/logo.png",tag:key,requireInteraction:true});}
          // Morning alert: tasks due today
          const h=now.getHours();if(h>=7&&h<8&&toLocalDate(due)===todayLocal()&&!notifiedRef.has("morning_"+key)){notifiedRef.add("morning_"+key);
            new Notification("TeamCheck",{body:`${t.type}: ${t.org}\n${fT(t.due)}`,icon:"/logo.png",tag:"morning_"+key});}
        });
      }catch(e){console.warn("notif:",e);}};
    checkTasks();const iv=setInterval(checkTasks,300000);// 5 min
    return()=>clearInterval(iv);
  },[token,user]);

  // Check if day has visits but no active visit (can close route)
  const today=todayLocal();
  // v123: visitas de HOJE do PRÓPRIO usuário (o "fechar o roteiro" é pessoal). Antes contava a equipe inteira
  // (visits traz visits_{Jordan}, visits_{Alisson} e o D1) e a mesma visita vinda do app e do D1 contava 2 vezes.
  const todayVisits=useMemo(()=>{const eu=(user?.name||"").trim().toLowerCase();const vistos=new Set();const out=[];
    const lista=[...visits.filter(v=>!v.d1),...visits.filter(v=>v.d1)];// a cópia do app (horários reais) tem prioridade
    for(const v of lista){if(toLocalDate(v.checkinTime)!==today||!isRealVisit(v))continue;
      const dono=(v.userName||"").trim().toLowerCase();if(dono&&eu&&dono!==eu)continue;
      const k=String(v.orgId)+"|"+today;if(vistos.has(k))continue;vistos.add(k);out.push(v);}
    return out;},[visits,today,user?.name]);
  // v90: destino sem GPS ("Hotel (GPS ao fechar)") não conta como roteiro fechado — o aviso de fechar aparece e pede o local
  const hasEndBase=temCoord(dayBases[user?.id+"_"+today]?.end)||temCoord(dayBases[today]?.end);
  const canCloseRoute=todayVisits.length>0&&!active&&!hasEndBase;
  // v121: check-in / check-out sugerido por proximidade (só sugere; o vendedor confirma)
  const[sugLigado,setSugLigado]=useState(()=>sugCheckinLigado(sL("jc:user",null)));
  useEffect(()=>{setSugLigado(sugCheckinLigado(user));},[user?.id]);// eslint-disable-line
  const sugVisita=useSugestaoVisita({ligado:sugLigado,user,orgs:allOrgs,plocs,active,visits});
  // v134: a Íris abre na PÁGINA PRÓPRIA (iris.jordanmt.com), sempre na mesma aba nomeada "iris" — o 2º clique reaproveita a aba
  // e troca o cliente. Sem noopener para o nome da aba funcionar (endereço nosso). Login: cookie "ses" em .jordanmt.com.
  const urlIris=(cn)=>`${IRIS_ORIGEM}/?${cn?"cliente="+cn+"&":""}tema=${tema==="light"?"claro":"escuro"}`;
  const abrirIris=useCallback(o=>{const cn=cnpjLimpo(o?.cnpj||"");if(!cn)return;window.open(urlIris(cn),"iris");},[tema]);// eslint-disable-line
  const abrirIrisMenu=()=>{window.open(urlIris(""),"iris");};
  useEffect(()=>{if(tab==="juvina"||tab==="iris")setTab("pdvs");},[tab]);// a aba embutida da Íris (e a Juvina /voz) saíram

  const doSync=async(t)=>{setSyncing(true);setSyncMsg("Conectando...");try{
    const tk=t||token;
    // v135: a lista de clientes já sai junto com os catálogos (antes esperava o /api/config voltar — 1 ida e volta a mais
    // na rede do celular). O processamento continua DEPOIS dos catálogos, na mesma ordem de antes.
    const pCli=fetch(`${DASH_CRM}/api/crm/clientes?limit=5000`,{headers:{"X-Session":tk},cache:"no-store"});pCli.catch(()=>{});
    await loadCatalogos(tk).catch(()=>{}); // catálogos (status/segmento/usuario/industria) do D1
    let all=[],exc=[],fonteD1=false;
    // Fonte única = D1 (dashboard.jordanmt.com). Chave de vinculo = CNPJ.
    try{
      setSyncMsg("Carregando clientes...");
      const r=await pCli;
      if(r.ok){const d=await r.json();
        if(d&&d.ok&&Array.isArray(d.clientes)){
          for(const o of d.clientes){(o.excluido?exc:all).push(o);}
          fonteD1=true;
        }
      }
    }catch(e){console.warn("clientes D1:",e);}
    if(!fonteD1){setSyncMsg("Erro ao carregar clientes. Tente novamente.");setSyncing(false);return;}
    unificarCidades([...all,...exc]);setAllOrgs(all);setOrgs(all);setExclOrgs(exc);setSyncMsg(`${all.length} clientes (D1)`);
    await loadHistoryInner(tk);
  }catch(e){setSyncMsg("Erro");}setSyncing(false);};

  const loadHistoryInner=async(tk)=>{setSyncMsg("Carregando historico...");
    let raw=[];
    try{const desde=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
      for(const tp of ["Visita","VISITA"]){
        const r=await fetch(`${DASH_CRM}/api/crm/atividades?tipo=${tp}&desde=${desde}&limit=2000`,{headers:{"X-Session":tk||token},cache:"no-store"});
        if(r.ok){const d=await r.json();if(d&&d.ok&&Array.isArray(d.atividades))raw.push(...d.atividades);}
      }
    }catch(e){console.warn("historico D1:",e);}
    // visita REGISTRADA = tipo Visita sem prazo (com prazo = visita agendada).
    // v74: tarefas nunca são visitas — a pendência "📌 Próxima visita" é VISITA sem prazo e entrava como visita.
    const apiVisits=raw.filter(t=>!t.due_em&&t.origem!=="tarefa");
    const seen=new Set();const deduped=[];
    for(const t of apiVisits){const key=(t.org_id||"")+"|"+(t.user_id||"")+"|"+toLocalDate((t.criado_em||"").replace(" ","T")+"Z");if(seen.has(key))continue;seen.add(key);deduped.push(t);}
    // criado_em do D1 é UTC "YYYY-MM-DD HH:MM:SS" SEM fuso — anexar Z para o fT/toLocalDate converterem certo (fix 13:11→09:11)
    const isoZ=(x)=>{const v=String(x||"");return v.includes("T")?v:(v.replace(" ","T")+"Z");};
    // v90: com checkin_em (v89) a cópia nasce no dia do CHECK-IN — check-out esquecido não cria visita no dia seguinte
    const remote=deduped.map(t=>({orgId:t.org_id,orgName:t.org_nome||"?",city:"",checkinTime:isoZ(t.checkin_em||t.criado_em),checkoutTime:isoZ(t.criado_em),note:t.texto||"",taskType:"VISITA",synced:true,d1:true,userName:t.user_nome||""}));
    // Merge: KV/local visits take priority (have real timestamps) — valem o dia do check-in e o do check-out
    const existing=new Set();visits.forEach(v=>{const k=v.orgId+"|"+(v.userName||"")+"|";existing.add(k+toLocalDate(v.checkinTime));if(v.checkoutTime&&!v.d1)existing.add(k+toLocalDate(v.checkoutTime));});
    const newOnes=remote.filter(r=>!existing.has(r.orgId+"|"+(r.userName||"")+"|"+toLocalDate(r.checkinTime)));
    if(newOnes.length){setVisits(prev=>[...prev,...newOnes]);setSyncMsg(`+${newOnes.length} visitas`);}else setSyncMsg("Atualizado");};
  const loadHistory=async()=>{try{await loadHistoryInner();}catch(e){setSyncMsg("Erro: "+e.message);}};

  const ensureBase=()=>{const t=todayLocal();const k=user.id+"_"+t;if(!dayBases[k]||(!dayBases[k].start&&!dayBases[k].lat))setShowDB(true);};
  // (derivados de filtro de PDV movidos para PdvsTab)
  // Responsáveis = cadastro de Usuários (config_catalogo). Antes vinha de o.ownerId dos clientes,
  // que o Worker devolve sempre nulo — a lista nascia vazia e o dropdown ficava sem nomes.
  const usersList=useMemo(()=>{
    const m={};
    (USERS||[]).forEach(u=>{if(u.id&&u.n)m[u.id]=u.n;});
    orgs.forEach(o=>{if(o.ownerId&&o.owner)m[o.ownerId]=o.owner;}); // reserva
    return Object.entries(m).map(([id,n])=>({id:parseInt(id),n})).sort((a,b)=>a.n.localeCompare(b.n));
  },[orgs,syncing]);

  // (lastVisits/visitsByOrg/fo/proximidade/toggleCat movidos para PdvsTab)
  // Grava atividade no CRM próprio (D1) em segundo plano — nunca bloqueia o fluxo.
  // ─── v69: PENDÊNCIAS do cliente na visita ativa ───
  const[pendAtivas,setPendAtivas]=useState([]);const[pendAlerta,setPendAlerta]=useState(null);const pendAvisadas=useRef(new Set());
  useEffect(()=>{
    if(!active?.orgId||!token){setPendAtivas([]);return;}
    let vivo=true;const o=(allOrgs||[]).find(x=>x.id===active.orgId);
    pendenciasDe(token,active.orgId,o?.cnpj).then(l=>{if(!vivo)return;setPendAtivas(l);
      // alerta só uma vez por visita, e só se o check-in acabou de acontecer (não a cada recarga)
      const k=active.checkinTime;const recente=Date.now()-new Date(k).getTime()<10*60*1000;
      if(l.length&&recente&&!pendAvisadas.current.has(k)){pendAvisadas.current.add(k);setPendAlerta({org:active.orgName,itens:l});}});
    return()=>{vivo=false;};
  },[active?.orgId,active?.checkinTime,token]);// eslint-disable-line
  const crmLog=(payload)=>{try{fetch(`${DASH_CRM}/api/crm/atividades`,{method:"POST",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify(payload)}).then(()=>{if(payload&&payload.due_em)gcalSync(token);}).catch(()=>{});}catch{}};
  const crmGps=(orgId,cnpj,g)=>{try{fetch(`${DASH_CRM}/api/crm/gps`,{method:"PUT",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify({org_id:orgId,cnpj:cnpj||null,lat:g.lat,lng:g.lng,precisao:g.acc})}).catch(()=>{});}catch{}};
  // v74: atendimento a distância (sem check-in) — mesma janela do check-out, conferindo as pendências do cliente.
  // Grava como atividade do app (origem "teamcheck") com o tipo do contato; a Equipe conta como produtividade de escritório.
  const[remTarget,setRemTarget]=useState(null);
  const[sugestao,setSugestao]=useState(null);
  // v79: pendências abertas por cliente (selo nos PDVs e no Planejar)
  const[pendMapa,setPendMapa]=useState({});
  const carregaPend=async()=>{if(!token)return;try{const d0=new Date(Date.now()-180*86400000).toISOString().slice(0,10);
    const r=await fetch(`${DASH_CRM}/api/crm/atividades?tipo=VISITA&desde=${d0}&limit=2000`,{headers:{"X-Session":token},cache:"no-store"});const d=await r.json();
    const m={};((d&&d.atividades)||[]).forEach(a=>{const t=String(a.texto||"");if(a.origem==="tarefa"&&!a.concluida&&t.startsWith(PEND_PREFIXO)&&a.org_id){(m[a.org_id]=m[a.org_id]||[]).push(t.slice(PEND_PREFIXO.length));}});setPendMapa(m);}catch(e){console.warn("pendências:",e);}};
  useEffect(()=>{if(token&&user)carregaPend();},[token,user,crmBump]);// eslint-disable-line
  // v79: veredito da análise para o usuário (balão "perto daqui" e cartão da semana) — carrega em segundo plano
  const[vereditos,setVereditos]=useState(null);const[semana,setSemana]=useState(null);const[atrasados,setAtrasados]=useState(null);
  // v96: o cartão da semana mostra a CIDADE onde o vendedor está (Cuiabá+VG juntas): cidade do último check-out de hoje
  // (inclui o escritório); sem check-out hoje, a cidade do cliente mais próximo da casa do vendedor. Botão para ver todas.
  const[todasCid,setTodasCid]=useState(false);
  const cidadeAtual=useMemo(()=>{try{const hoje=todayLocal();const meus=(visits||[]).filter(v=>v.checkoutTime&&toLocalDate(v.checkoutTime)===hoje&&(!v.userName||v.userName===user?.name)).sort((a,b)=>String(b.checkoutTime).localeCompare(String(a.checkoutTime)));
    const o=meus.length?(allOrgs||[]).find(x=>x.id===meus[0].orgId):null;const c=o?.addr?.city_name||o?.addr?.city;if(c)return c;
    const h=HOMES[user?.id];if(!h)return null;let best=null,bd=1e9;for(const x of allOrgs||[]){const g=plocs[x.id];if(!g||g.lat==null||g.geo)continue;const d=hav(h.lat,h.lng,+g.lat,+g.lng);if(d<bd){bd=d;best=x;}}return best?.addr?.city_name||best?.addr?.city||null;}catch{return null;}},[visits,allOrgs,plocs,user?.id,user?.name]);
  const areaK=cidadeAtual?chaveArea(cidadeAtual):null;
  const naArea=l=>!areaK||chaveArea(l.cidade)===areaK;
  const atrasadosV=(atrasados||[]).filter(l=>todasCid||naArea(l));const semanaV=(semana||[]).filter(l=>todasCid||naArea(l));
  const foraArea=areaK&&!todasCid?((atrasados||[]).length+(semana||[]).length)-(atrasadosV.length+semanaV.length):0;
  const semanaChave=(()=>{const d=new Date();const dia=(d.getDay()+6)%7;d.setDate(d.getDate()-dia);return d.toISOString().slice(0,10);})();
  const[semanaFechada,setSemanaFechada]=useState(()=>sL("jc:semanaFechada","")===semanaChave);
  useEffect(()=>{if(!token||!user||!allOrgs.length||!rfvMap)return;let vivo=true;const t=setTimeout(async()=>{try{
      const P=await carregarPremissas();const hoje=todayLocal();const b=await carregarBase(token,P.inicio,hoje,user?.id===743088?null:[user?.id]);if(!vivo)return;
      const nrm=x=>String(x||"").toLowerCase().trim();const meus=allOrgs.filter(o=>!o.excluido&&nrm(o.owner)===nrm(user.name));if(!meus.length)return;
      const vis=b.visitas.filter(v=>String(v.user_id||"")===String(user.id)||nrm(v.user_nome)===nrm(user.name));
      const ue={};b.visitas.forEach(v=>{const d=new Date(Date.parse(String(v.criado_em).replace(" ","T")+"Z")-4*3600000).toISOString().slice(0,10);if(v.org_id&&(!ue[v.org_id]||d>ue[v.org_id]))ue[v.org_id]=d;});
      let dv="";Object.values(rfvMap.byCnpj||{}).forEach(r=>{if(r.ultima&&r.ultima>dv)dv=r.ultima;});
      const A=analisar({visitas:vis,carteira:meus,ultimaEquipe:ue,rfv:rfvMap,vendInd:b.vendInd,fat12Ind:b.fat12Ind,prem:P,hoje,dataVendas:dv||null});
      const m={};A.linhas.forEach(l=>{m[l.id]=l.veredito;});setVereditos(m);
      const ordC={A:0,B:1,C:2,"Sem compra":3};
      const sem=A.linhas.filter(l=>l.veredito==="Rentável visitar").sort((a,b)=>(ordC[a.classe]-ordC[b.classe])||((b.diasSem??9999)-(a.diasSem??9999)));setSemana(sem);
      // v85: clientes FORTES (classe A/B) acima do intervalo máximo sem visita de ninguém da equipe
      const dEq=l=>{const u=ue[l.id];return u?Math.round((Date.parse(hoje+"T12:00:00Z")-Date.parse(u+"T12:00:00Z"))/86400000):null;};
      const atr=A.linhas.filter(l=>(l.classe==="A"||l.classe==="B")&&l.veredito!=="Atender a distância").map(l=>({...l,dEq:dEq(l)})).filter(l=>l.dEq==null||l.dEq>l.max).sort((a,b)=>(ordC[a.classe]-ordC[b.classe])||((b.dEq??9999)-(a.dEq??9999)));setAtrasados(atr);
      const idsAtr=new Set(atr.map(l=>l.id));
      const itensEmail=[...atr.map(l=>({nome:""+l.nome,local:["importante e atrasado",l.bairro,l.cidade].filter(Boolean).join(" · "),dias:l.dEq})),...sem.filter(l=>!idsAtr.has(l.id)).map(l=>({nome:l.nome,local:[l.bairro,l.cidade].filter(Boolean).join(" · "),dias:l.diasSem}))];
      // guarda a lista (só nomes, local e dias — nada de valores) para o e-mail de segunda-feira (worker v7)
      try{syncFetch(`semana_${user.id}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:{gerado:hoje,total:itensEmail.length,atrasados:atr.length,itens:itensEmail.slice(0,15)}})}).catch(()=>{});}catch{}
    }catch(e){console.warn("análise em segundo plano:",e);}},6000);return()=>{vivo=false;clearTimeout(t);};},[token,user,allOrgs.length,!!rfvMap]);// eslint-disable-line
  const quickAction=(org)=>{if(!org)return;const cn=cnpjLimpo(org.cnpj||"");setRemTarget({org,pend:[],lo:true});
    pendenciasDe(token,org.id,cn).then(pl=>setRemTarget(t=>t&&t.org.id===org.id?{...t,pend:pl,lo:false}:t)).catch(()=>setRemTarget(t=>t?{...t,lo:false}:t));};
  const remoteSave=(note,type,next,sale,extra)=>{const t=remTarget;if(!t)return;const o=t.org;const cn=cnpjLimpo(o.cnpj||"")||null;const nome=o.nickname||o.name;
    const resolv=(extra?.resolvidas)||[],novas=(extra?.novas)||[],prosp=(extra?.prosp)||[];const quem={user_id:user?.id||null,user_nome:user?.name||null};
    if(prosp.length)gravaProsp(o,prosp);
    crmLog({org_id:o.id,cnpj:cn,org_nome:nome,tipo:type,texto:note+(sale?.brand&&sale?.value?`\n[Venda ${sale.brand} R$ ${sale.value}]`:"")+resolv.map(x=>`\n✓ Pendência resolvida: ${x.txt}`).join("")+(prosp.length?`\n🎯 Prospecção: ${prosp.join(", ")}`:""),origem:"teamcheck",...quem});
    novas.forEach(tx=>crmLog({org_id:o.id,cnpj:cn,org_nome:nome,tipo:"VISITA",texto:PEND_PREFIXO+tx,origem:"tarefa",...quem}));
    resolv.forEach(x=>{try{fetch(`${DASH_CRM}/api/crm/tarefa-concluir`,{method:"PUT",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify({id:x.id})}).catch(()=>{});}catch{}});
    if(next?.nextDate&&next?.nextDesc){const nt=(next.nextType||"LIGACAO").toUpperCase();crmLog({org_id:o.id,cnpj:cn,org_nome:nome,tipo:nt,texto:next.nextDesc,origem:"tarefa",due_em:`${next.nextDate}T${next.nextTime||"09:00"}:00-04:00`,...quem});}
    setRemTarget(null);setTimeout(()=>setCrmBump(b=>b+1),800);
    const m=["Atendimento registrado."];if(resolv.length)m.push(`${resolv.length} pendência(s) resolvida(s).`);if(novas.length)m.push(`${novas.length} pendência(s) nova(s) para o próximo atendimento.`);if(next?.nextDate)m.push("Próximo contato agendado.");setTimeout(()=>alert(m.join("\n")),100);};

  const checkin=async(org)=>{ensureBase();if(org.cat==="Online - B2B"&&!confirm(`${org.name} e Online/B2B.\nRegistrar visita?`))return;if(org.cat==="Inativo"&&!confirm(`${org.name} esta Inativo.\nContinuar?`))return;if(org.cat==="Excluido"&&!confirm(`${org.name} esta Excluido.\nContinuar?`))return;setLdId(org.id);setGeoErr("");try{const g=await gps();if(plocs[org.id]&&!plocs[org.id].geo){const d=hav(plocs[org.id].lat,plocs[org.id].lng,g.lat,g.lng)*1000;if(d>800&&(g.acc==null||g.acc<=120)){setDivTarget({org,dist:Math.round(d),geo:g});setLdId(null);return;}else if(d>800){/* GPS impreciso: não bloqueia, mas corrige a posição salva */const np={...plocs,[org.id]:{lat:g.lat,lng:g.lng}};setPlocs(np);syncPlocs(np);crmGps(org.id,cnpjLimpo(org.cnpj||""),g);}}else{/* sem GPS OU só geocodificado por endereço: o check-in real assume a localização */const np={...plocs,[org.id]:{lat:g.lat,lng:g.lng}};setPlocs(np);syncPlocs(np);crmGps(org.id,cnpjLimpo(org.cnpj||""),g);}const v={orgId:org.id,orgName:org.name||org.nickname,city:org.addr?.city_name||"",checkinTime:new Date().toISOString(),lat:g.lat,lng:g.lng,accuracy:g.acc,checkoutTime:null,note:"",taskType:"VISITA",synced:true,userName:user?.name||""};setActive(v);syncPush(v);}catch{setGeoErr("GPS indisponivel.");}setLdId(null);};
  const handleDivAction=(action,type)=>{if(!divTarget)return;const{org,geo}=divTarget;if(action==="checkin"){const v={orgId:org.id,orgName:org.name,city:org.addr?.city_name||"",checkinTime:new Date().toISOString(),lat:geo.lat,lng:geo.lng,accuracy:geo.acc,checkoutTime:null,note:"",taskType:"VISITA",synced:true,userName:user?.name||""};setActive(v);syncPush(v);}else if(action==="remote"&&type)setCoTarget({...org,remoteType:type});setDivTarget(null);};
  const checkout=async(note,type="VISITA",next=null,sale=null,extra=null)=>{if(!active||ldId)return;setLdId(active.orgId);let g=null;try{g=await gps();}catch{}
    // Checkout: só sinaliza divergência se a referência for GPS REAL (não geocodificada por endereço)
    // e ainda assim GRAVA a visita (a flag é só informativa) — a régua de endereço não é confiável p/ bloquear.
    let divergent=false,divDist=0;
    if(g){
      const ref=plocs[active.orgId];
      if(ref&&!ref.geo&&ref.lat&&ref.lng){divDist=Math.round(hav(ref.lat,ref.lng,g.lat,g.lng)*1000);if(divDist>800&&(g.acc==null||g.acc<=120))divergent=true;}
    }
    const done={...active,checkoutTime:new Date().toISOString(),checkoutLat:g?.lat,checkoutLng:g?.lng,note,taskType:type,sale,divergent,divDist};
    // SEMPRE grava (D1 + KV). A visita conta no relatório; "divergent" é só um selo de conferência.
    done.synced=true;
    const oRef=(allOrgs||[]).find(o=>o.id===active.orgId);const cnpjRef=oRef?cnpjLimpo(oRef.cnpj||""):null;
    const resolv=(extra?.resolvidas)||[],novas=(extra?.novas)||[],prosp=(extra?.prosp)||[];
    if(prosp.length)gravaProsp(oRef||{id:active.orgId,cnpj:cnpjRef},prosp);
    crmLog({org_id:active.orgId,cnpj:cnpjRef,org_nome:done.orgName,tipo:type,texto:note+(sale?.brand&&sale?.value?`\n[Venda ${sale.brand} R$ ${sale.value}]`:"")+resolv.map(x=>`\n✓ Pendência resolvida: ${x.txt}`).join("")+(prosp.length?`\n🎯 Prospecção: ${prosp.join(", ")}`:""),lat:g?.lat,lng:g?.lng,origem:"checkout",checkin_em:active.checkinTime||null});
    novas.forEach(t=>crmLog({org_id:active.orgId,cnpj:cnpjRef,org_nome:done.orgName,tipo:"VISITA",texto:PEND_PREFIXO+t,origem:"tarefa"}));
    resolv.forEach(x=>{try{fetch(`${DASH_CRM}/api/crm/tarefa-concluir`,{method:"PUT",headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify({id:x.id})}).catch(()=>{});}catch{}});
    if(next?.nextDate&&next?.nextDesc){const nt=(next.nextType||"VISITA").toUpperCase();const tipoOk=["VISITA","LIGACAO","EMAIL","REUNIAO","WHATSAPP","PROPOSTA","NOTA"].includes(nt)?nt:"VISITA";crmLog({org_id:active.orgId,cnpj:cnpjRef,org_nome:done.orgName,tipo:tipoOk,texto:next.nextDesc,origem:"tarefa",due_em:`${next.nextDate}T${next.nextTime||"09:00"}:00-04:00`});}
    syncVisitSave(done);
    setVisits(p=>[done,...p]);setActive(null);syncClear();setCoTarget(null);setLdId(null);
    // v91: balão da próxima visita — mesma CIDADE do cliente recém-visitado (onde o vendedor está), ordem da Matriz RFV
    // e, dentro da mesma classe, o mais próximo (até 17h, dispensável no dia). Check-out no escritório não sugere.
    try{const oVis=(allOrgs||[]).find(o=>o.id===active.orgId);const escrit=/^44185799000103$/.test(cnpjLimpo(oVis?.cnpj||""))||/JORDAN REPRESENTA/i.test(done.orgName||"");
      if(!escrit&&new Date().getHours()<17&&sL("jc:semSugestao","")!==todayLocal()){const ref=g&&g.lat!=null?{lat:g.lat,lng:g.lng}:plocs[active.orgId];
      const cidade=oVis?.addr?.city_name||oVis?.addr?.city||null;
      const meus=(allOrgs||[]).filter(o=>(o.owner||"")===user?.name);
      const sug=sugerirProxima({origem:ref,orgs:meus.length?meus:allOrgs,plocs,visits:[done,...visits],rfv:rfvMap,excluirId:active.orgId,cidade,hoje:todayLocal(),vereditos});
      if(sug.length)setTimeout(()=>setSugestao({de:done.orgName,cidade,itens:sug,i:0}),divergent?400:250);}}catch(e){console.warn("sugestão:",e);}
    if(divergent)setTimeout(()=>alert(`ℹ️ Visita registrada.\nO GPS ficou a ${divDist}m do ponto salvo do cliente — a visita foi gravada normalmente e conta no relatório; fica só um selo para você conferir o cadastro depois.`),100);
    else{const m=[];if(next?.nextDate&&next?.nextDesc)m.push("✓ Próximo passo agendado.");if(novas.length)m.push(`${novas.length} pendência(s) para a próxima visita — vão aparecer no próximo check-in.`);if(resolv.length)m.push(`✓ ${resolv.length} pendência(s) marcada(s) como resolvida(s).`);if(m.length)setTimeout(()=>alert(m.join("\n")),100);}
    setPendAtivas([]);setTimeout(()=>setCrmBump(b=>b+1),800);
  };

  // ─── Deep-link: teamcheck.jordanmt.com/?cliente={CNPJ} abre a ficha da empresa ───
  const dlRef=useRef(false);
  useEffect(()=>{
    if(dlRef.current||!token||!user||!(allOrgs||[]).length)return;
    dlRef.current=true;
    let q="",pq="";try{const sp=new URL(window.location.href).searchParams;q=cnpjLimpo(sp.get("cliente")||"");pq=sp.get("pessoa")||"";}catch{}
    if(!q&&!pq)return;
    try{const u=new URL(window.location.href);u.searchParams.delete("cliente");u.searchParams.delete("pessoa");window.history.replaceState({},"",u.pathname+(u.search||""));}catch{}
    if(!q)return; // ?pessoa: a aba Pessoas já abre com a busca preenchida (pessoaQ0)
    const org=(allOrgs||[]).find(x=>cnpjLimpo(x.cnpj||"")===q);
    if(!org)return;
    setCrmFocus({org,t:Date.now()});setTab("crm_empresas");
  },[allOrgs,token,user]);

  if(!token||!user)return <Login onLogin={(t,u)=>{setSesExp(false);setToken(t);setUser(u);sS("jc:session",t);sS("jc:user",u);setSSOCookie(t);}}/>;

  // ─── Navegação: grupos iguais ao Dashboard (sidebar) + lista plana (bottom nav mobile) ───
  const isAdmin=user?.id===743088;
  const NAVG=[
    {grp:"CAMPO",itens:[{id:"ponto",I:Clock,l:"Ponto"},{id:"pdvs",I:Store,l:"PDVs"},{id:"mapa",I:MapPin,l:"Mapa"},{id:"rotas",I:MapIcon,l:"Rotas"},{id:"agenda",I:Calendar,l:"Agenda"}]},
    {grp:"CRM",itens:[{id:"crm_inicio",I:BookUser,l:"Início"},{id:"crm_empresas",I:Building2,l:"Empresas"},{id:"crm_pessoas",I:Contact,l:"Pessoas"}]},
    {grp:"GESTÃO",itens:[...(isAdmin?[{id:"equipe",I:Users,l:"Equipe",admin:true},{id:"avaliacao",I:ClipboardCheck,l:"Avaliação de rota",admin:true}]:[]),{id:"iris",I:Sparkles,l:"Íris",externo:true},...(isAdmin?[{id:"funcoes",I:Settings2,l:"Funções",admin:true}]:[]),{id:"senhas",I:KeyRound,l:"Senhas"},{id:"analise",I:Gauge,l:"Análise de visitas"},{id:"relatorio",I:BarChart3,l:"Relatório"}]},
    {grp:"SISTEMA",itens:[{id:"config",I:Settings,l:"Configurações"}]},
  ];
  const embutida=tab==="senhas"||tab==="funcoes";// telas embutidas ocupam a área toda, sem rolagem própria
  const TITULOS={pdvs:["PDVs","Pontos de venda"],crm_inicio:["CRM","Feed de atividades"],crm_empresas:["Empresas","Carteira de clientes"],crm_pessoas:["Pessoas","Contatos"],mapa:["Mapa","Clientes no mapa"],rotas:["Rotas","Roteiro do dia"],relatorio:["Relatório","Período, jornada e km"],ponto:["Ponto","Marcações, espelho do mês e ajustes"],equipe:["Equipe","Produtividade"],avaliacao:["Avaliação de rota","Acompanhamento de campo e desenvolvimento da equipe"],analise:["Análise de visitas","Carteira, jornada e saúde"],agenda:["Agenda","Tarefas e retornos"],iris:["Íris","Assistente"],funcoes:["Funções","Juvina"],senhas:["Senhas","Sistemas das indústrias"],config:["Configurações","Sistema"]};
  // Bottom nav (mobile): CRM entra como atalho único (→ Início); Empresas/Pessoas ficam na gaveta lateral
  const baseTabs=[{id:"pdvs",I:Store,l:"PDVs"},{id:"mapa",I:MapPin,l:"Mapa"},{id:"crm_inicio",I:BookUser,l:"CRM"},{id:"rotas",I:MapIcon,l:"Rotas"},{id:"relatorio",I:BarChart3,l:"Relatório"},{id:"agenda",I:Calendar,l:"Agenda"},{id:"config",I:Settings,l:"Config"}];
  // v129: na barra do celular, a Íris ocupa o lugar do Relatório (que continua no menu ☰) — para todos
  const comIris=l=>l.map(t=>t.id==="relatorio"?{id:"iris",I:Sparkles,l:"Íris",externo:true}:t);
  const tabs=isAdmin?[...baseTabs.slice(0,4),{id:"equipe",I:Users,l:"Equipe"},...comIris(baseTabs.slice(4))]:comIris(baseTabs);
  const navAtivo=(id)=>id.startsWith("crm")?tab.startsWith("crm"):tab===id;
  const irPara=(id)=>{if(id==="iris"){abrirIrisMenu();if(mob)setNavOpen(false);return;}if(id==="mapa")setMapaLigado(true);setTab(id);if(mob)setNavOpen(false);};
  // v131: Sair de verdade — avisa o servidor de sessão (/logout, keepalive, espera no máx. 2,5 s), apaga as duas cópias do
  // cookie e volta para a tela de entrada. Como a sessão é compartilhada, encerra também o Dashboard e a Íris neste navegador.
  const sair=async()=>{if(saindo)return;setSaindo(true);const ses=token||readCookie("ses");
    if(ses){try{await Promise.race([fetch(`${API}/logout`,{method:"POST",headers:{"X-Session":ses},keepalive:true}).catch(()=>{}),new Promise(r=>setTimeout(r,2500))]);}catch{}}
    clearSSOCookie();try{localStorage.removeItem("jc:homes");}catch{}setToken("");setUser(null);setOrgs([]);sS("jc:session","");sS("jc:user",null);setSaindo(false);};
  const dataHoje=fD(new Date());

  // v137: barra do topo igual à do Dashboard; no celular, barra de atalhos embaixo (PDVs · Mapa · CRM · Rotas · Agenda · Menu)
  const GRUPOS=NAVG.map(g=>({grp:g.grp==="CRM"?"CRM":g.grp.charAt(0)+g.grp.slice(1).toLowerCase(),recentes:g.grp!=="SISTEMA",itens:g.itens}));
  const ATALHOS=[{id:"pdvs",I:Store,l:"PDVs"},{id:"mapa",I:MapPin,l:"Mapa"},{id:"crm_inicio",I:BookUser,l:"CRM"},{id:"rotas",I:MapIcon,l:"Rotas"},{id:"agenda",I:Calendar,l:"Agenda"}];
  const syncErro=!!syncStatus&&String(syncStatus).startsWith("Erro");
  const syncTitulo=`Sincronizar — ${syncing?syncMsg:(syncStatus?String(syncStatus).split("|")[0].trim():"sem sincronização ainda")} · ${orgs.length} clientes · ${visits.length} visitas · ${Object.keys(plocs).length} GPS`;
  const rodapeMenu=<div className="tb-painel-rodape">
    <div style={{display:"flex",alignItems:"center",gap:8,fontSize:14}}><span style={{fontWeight:600,flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{user?.name}</span><span style={{fontSize:11,fontWeight:600,letterSpacing:".04em",textTransform:"uppercase",padding:"2px 6px",borderRadius:"var(--r-tag)",background:"var(--bg-surface-subtle)",border:"1px solid var(--border-strong)",color:"var(--text-secondary)"}}>{isAdmin?"Admin":"Vendedor"}</span></div>
    <div style={{fontSize:12,color:"var(--text-muted)",display:"flex",alignItems:"center",gap:6}}><span style={{width:7,height:7,borderRadius:"50%",background:syncErro?S.sol.dng:S.sol.ok,flexShrink:0}}/>{syncing?syncMsg:(syncStatus?String(syncStatus).split("|")[0].trim():"Sync —")} · {dataHoje}</div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" onClick={()=>{setMenuMob(null);trocarTema();}} style={{flex:"1 1 120px",display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6}}>{tema==="dark"?<Sun size={16} strokeWidth={1.9}/>:<Moon size={16} strokeWidth={1.9}/>}{tema==="dark"?"Tema claro":"Tema escuro"}</button>
      <button type="button" onClick={sair} disabled={saindo} style={{flex:"1 1 100px"}}>{saindo?"Saindo…":"Sair"}</button>
    </div>
  </div>;

  return(<div className="jc-app">
    <style>{CSS_TOPO}</style>
    <TopBar grupos={GRUPOS} tab={tab} onIr={it=>irPara(it.id)} isAdmin={isAdmin} nome={user?.name} tema={tema} trocarTema={trocarTema} sair={sair} saindo={saindo}
      onNovo={()=>setSearchAdd(true)} onSync={async()=>{await doSync();await loadHistory();syncVisitLoad();}} syncing={syncing} syncTitulo={syncTitulo} syncErro={syncErro}
      onIris={abrirIrisMenu} menuMob={menuMob} setMenuMob={setMenuMob} rodapeMenu={rodapeMenu}/>
      {/* CONTEÚDO — v74: superfície lisa, largura máx. nas telas de lista */}
      <div key={"tema-"+tema} className="jc-main" data-embutida={embutida?"":undefined} style={embutida?{flex:1,minHeight:0,overflow:"hidden",display:"flex",flexDirection:"column"}:{flex:1,minHeight:0,overflowY:"auto",overflowX:"hidden",padding:"16px 20px 76px"}}><div style={embutida?{flex:1,minHeight:0,display:"flex",flexDirection:"column"}:{maxWidth:tab==="pdvs"||(tab.startsWith("crm")&&tab!=="crm_empresas"&&tab!=="crm_pessoas")?980:"none",margin:"0 auto"}}>
      {!embutida&&<div className="jc-titulo"><h1>{(TITULOS[tab]||["TeamCheck"])[0]}</h1><i>{(TITULOS[tab]||[])[1]||""}</i></div>}
      {novaVersao&&<button onClick={atualizarApp} style={{width:"100%",display:"flex",alignItems:"center",gap:10,textAlign:"left",background:S.card,border:`1px solid ${S.pri}`,borderRadius:"var(--r-ctl)",padding:"10px 12px",marginBottom:10,minHeight:44}}><RefreshCw size={16} strokeWidth={1.9} color={S.pl}/><span style={{fontSize:14,color:S.txt,flex:1}}>Saiu uma versão nova do app.</span><span style={{fontSize:13,color:S.pl,fontWeight:600,whiteSpace:"nowrap"}}>Atualizar</span></button>}
      {/* v74: um bloco só para quem está em atendimento agora (você, pendências do cliente e a equipe) */}
      {<CartaoSugestao sug={sugVisita.sug} ldId={ldId} onDispensar={sugVisita.dispensar}
        onCheckin={o2=>{sugVisita.limpar();checkin(o2);}}
        onCheckout={o2=>{sugVisita.limpar();setCoTarget((allOrgs||[]).find(x=>String(x.id)===String(o2.id))||o2);}}/>}
      <GravacaoAtendimento token={token} active={active} allOrgs={allOrgs}/>
      {tab!=="config"&&(active||(teamActive&&isAdmin))&&<section aria-label="Em atendimento agora" style={{border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",overflow:"hidden",marginBottom:14,background:S.card, boxShadow: "var(--card-shadow)"}}>
        {active&&<button onClick={()=>{setTab("pdvs");setFocusReq({id:active.orgId,name:active.orgName,t:Date.now()});}} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"10px 12px",minHeight:48,border:"none",borderRadius:0,background:"transparent",textAlign:"left"}}>
          <span style={{width:8,height:8,borderRadius:4,background:S.sol.ok,flexShrink:0}}/>
          <span style={{display:"flex",flexDirection:"column",flex:1,minWidth:0}}>
            <span style={{fontSize:14.5,fontWeight:600,color:S.txt,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>Você · {(orgs.find(x=>x.id===active.orgId)?.name)||active.orgName}</span>
            <span className="num" style={{fontSize:11.5,color:S.ts}}>check-in {fT(active.checkinTime)} · {hrsMin(mins(active.checkinTime,new Date()))}</span>
          </span>
          <span style={{fontSize:13,fontWeight:600,color:S.pl,whiteSpace:"nowrap"}}>Ir ao cliente</span>
        </button>}
        {active&&pendAtivas.length>0&&<button onClick={()=>setPendAlerta({org:active.orgName,itens:pendAtivas})} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"9px 12px",minHeight:44,border:"none",borderTop:`1px solid ${S.brd}`,borderRadius:0,background:S.gold+"14",textAlign:"left"}}>
          <span style={{fontSize:12.5,fontWeight:600,color:S.gold,whiteSpace:"nowrap"}}>{pendAtivas.length===1?"1 pendência":`${pendAtivas.length} pendências`}</span>
          <span style={{fontSize:13,color:S.txt,flex:1,minWidth:0,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{pendAtivas.slice(0,3).map(x=>x.txt).join(" · ")}</span>
          <ChevronRight size={15} color="var(--t3)"/>
        </button>}
        {teamActive&&isAdmin&&<button onClick={()=>{setTab("pdvs");setFocusReq({id:teamActive.orgId,name:teamActive.orgName,t:Date.now()});}} title="Ir ao cliente" style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"10px 12px",minHeight:48,border:"none",borderTop:active?`1px solid ${S.brd}`:"none",borderRadius:0,background:"transparent",textAlign:"left"}}>
          <span style={{width:8,height:8,borderRadius:4,background:S.sol.gold,flexShrink:0}}/>
          <span style={{display:"flex",flexDirection:"column",flex:1,minWidth:0}}>
            <span style={{fontSize:14.5,fontWeight:500,color:S.txt,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>Alisson · {teamActive.orgName}</span>
            <span className="num" style={{fontSize:11.5,color:S.ts}}>desde {fT(teamActive.checkinTime)} · {hrsMin(mins(teamActive.checkinTime,new Date()))}</span>
          </span>
          <span style={{fontSize:13,fontWeight:600,color:S.gold,whiteSpace:"nowrap"}}>Ir ao cliente</span>
        </button>}
      </section>}
      {tab==="pdvs"&&!semanaFechada&&((semana&&semana.length>0)||(atrasados&&atrasados.length>0))&&<section aria-label="Valem visita esta semana" style={{border:`1px solid ${atrasadosV.length?S.gold+"88":S.brd}`,borderRadius:"var(--r-card)",background:S.card,padding:"12px 14px",marginBottom:14, boxShadow: "var(--card-shadow)"}}>
        <div style={{display:"flex",alignItems:"flex-start",gap:10}}>
          <div style={{flex:1,minWidth:0}}>
            {areaK&&<p style={{margin:"0 0 6px",fontSize:12,color:S.ts}}>{todasCid?"Todas as cidades":`Em ${rotuloArea(cidadeAtual)} — onde você está agora`}</p>}
            {atrasadosV.length===0&&semanaV.length===0&&<p style={{margin:0,fontSize:14,color:S.t2}}>Nada pendente em {rotuloArea(cidadeAtual)} esta semana.</p>}
            {atrasadosV.length>0&&<div style={{marginBottom:semanaV.length?10:0}}>
              <p style={{margin:0,fontSize:15,fontWeight:700,color:S.gold}}>Clientes importantes sem visita: {atrasadosV.length}</p>
              <p style={{margin:"3px 0 0",fontSize:13,color:S.t2,lineHeight:1.45}}>{atrasadosV.slice(0,5).map(l=>`${l.nome} (${l.dEq==null?"nunca visitado":l.dEq+"d"})${todasCid?` · ${l.cidade}`:""}`).join(" · ")}{atrasadosV.length>5?` e mais ${atrasadosV.length-5}`:""}</p>
              <p style={{margin:"3px 0 0",fontSize:11.5,color:S.ts}}>Classe A ou B acima do intervalo máximo ({[...new Map(atrasadosV.map(l=>[l.classe,l.max])).entries()].sort().map(([c,m])=>`${c}: ${m} dias`).join(" · ")}), contando visitas de toda a equipe.</p>
            </div>}
            {semanaV.length>0&&<><p style={{margin:0,fontSize:15,fontWeight:700,color:S.txt}}>Valem visita esta semana: {semanaV.length}</p>
            <p style={{margin:"3px 0 0",fontSize:13,color:S.t2,lineHeight:1.45}}>{semanaV.slice(0,5).map(l=>todasCid?`${l.nome} · ${l.cidade}`:l.nome).join(" · ")}{semanaV.length>5?` e mais ${semanaV.length-5}`:""}</p></>}
          </div>
          <button onClick={()=>{sS("jc:semanaFechada",semanaChave);setSemanaFechada(true);}} aria-label="Dispensar esta semana" style={{width:36,height:36,border:"none",background:"transparent",color:S.ts,fontSize:18,flexShrink:0}}>×</button>
        </div>
        <div style={{display:"flex",gap:6,marginTop:10,flexWrap:"wrap"}}>
          <button onClick={()=>{const K=`jc:rotaPlan:${user?.id||"x"}`;const p=sL(K,{});const ids=[...new Set([...atrasadosV,...semanaV].filter(l=>plocs[l.id]).map(l=>l.id))].slice(0,30);sS(K,{...p,owner:[user.name],sel:ids,plano:null});try{localStorage.setItem("jc:rotasModo","planejar");}catch{}setTab("rotas");}} style={{height:40,padding:"0 14px",fontSize:13.5,fontWeight:600,background:S.sol.pri,border:"none",color:"#fff"}}>Planejar rota com eles</button>
          {areaK&&(foraArea>0||todasCid)&&<button onClick={()=>setTodasCid(v=>!v)} style={{height:40,padding:"0 14px",fontSize:13.5}}>{todasCid?`Só ${rotuloArea(cidadeAtual)}`:`Outras cidades (${foraArea})`}</button>}
          <button onClick={()=>setTab("analise")} style={{height:40,padding:"0 14px",fontSize:13.5}}>Ver a lista</button>
        </div>
      </section>}
      {mAlert&&!active&&<div style={{background:S.gold+"18",border:`1px solid ${S.gold}44`,borderRadius:"var(--r-card)",padding:"10px 14px",marginBottom:10}}><p style={{fontSize:13.5,color:S.gold,margin:0}}>Bom dia — nenhuma atividade iniciada ainda.</p></div>}
      {prevDay&&<div style={{background:S.dng+"18",border:`1px solid ${S.dng}44`,borderRadius:"var(--r-card)",padding:"10px 14px",marginBottom:10}}><p style={{fontSize:13,color:S.dng,margin:"0 0 8px"}}>Visita aberta de {fD(prevDay.checkinTime)} — {prevDay.orgName}</p><div style={{display:"flex",gap:8}}><button onClick={()=>{const c=new Date(prevDay.checkinTime);c.setHours(18);setVisits(p=>[{...prevDay,checkoutTime:c.toISOString(),note:"Auto 18h",taskType:"VISITA",synced:false},...p]);setActive(null);setPrevDay(null);}} style={{flex:1,fontSize:12,background:S.sol.dng,border:"none",color:"#fff"}}>Fechar 18h</button><button onClick={()=>setCoTarget({id:prevDay.orgId,name:prevDay.orgName})} style={{flex:1,fontSize:12}}>Com obs.</button></div></div>}
      {longVisit&&!prevDay&&<div style={{background:S.gold+"18",border:`1px solid ${S.gold}44`,borderRadius:"var(--r-card)",padding:"10px 14px",marginBottom:10}}><p style={{fontSize:13,color:S.gold,margin:"0 0 6px"}}>Visita aberta há mais de 2h — {active?.orgName}</p><button onClick={()=>setCoTarget({id:active.orgId,name:active.orgName})} style={{width:"100%",fontSize:12,borderColor:S.gold,color:S.gold}}>Fazer check-out</button></div>}

      {canCloseRoute&&tab!=="config"&&<div style={{background:S.acc+"18",border:`1px solid ${S.acc}44`,borderRadius:"var(--r-card)",padding:"10px 14px",marginBottom:10}}><p style={{fontSize:13,color:S.acc,margin:"0 0 8px"}}>{todayVisits.length} visita(s) hoje — fechar o roteiro?</p><button onClick={()=>setShowEndDay(true)} style={{width:"100%",padding:10,fontSize:13,background:S.sol.acc,border:"none",fontWeight:600,borderRadius:"var(--r-ctl)",color:"#fff"}}>Fechar roteiro do dia</button></div>}

      {tab==="pdvs"&&!isAdmin&&user?.role!=="admin"&&<PontoAtalho user={user} onAbrir={()=>setTab("ponto")}/>}
      <PdvsTab onIris={abrirIris} visible={tab==="pdvs"} orgs={orgs} allOrgs={allOrgs} setOrgs={setOrgs} visits={visits} plocs={plocs} active={active} ldId={ldId} geoErr={geoErr} user={user} token={token} syncing={syncing} syncMsg={syncMsg} onSync={doSync} onCheckin={checkin} onCheckout={o2=>setCoTarget(o2)} onEdit={o2=>setEditTarget(o2)} onPerson={o2=>setPersonTarget(o2)} onQuick={quickAction} onOpenFicha={o2=>{setCrmFocus({org:o2,t:Date.now()});setTab("crm_empresas");if(mob)setNavOpen(false);}} focusReq={focusReq} rfv={rfvMap} excl={exclOrgs} pendMapa={pendMapa} prospDe={prospDe}/>
      <CrmTab onIris={abrirIris} visible={tab.startsWith("crm")} prospDe={prospDe} onProspSalvar={salvarProsp} onIrRotas={()=>{try{localStorage.setItem("jc:rotasModo","planejar");}catch{}setTab("rotas");}} onProspFim={x=>{fetch(`${DASH_CRM}/api/crm/prospeccoes?id=${x.id}`,{method:"DELETE",headers:{"X-Session":token}}).catch(()=>{});setProspMap(p=>{const n={...p};n[x.chave]=(n[x.chave]||[]).filter(y=>y.id!==x.id);return n;});}} secao={tab.startsWith("crm")?tab.replace("crm_",""):"inicio"} bump={crmBump} focus={crmFocus} onCrmChange={()=>setCrmBump(b=>b+1)} token={token} user={user} allOrgs={allOrgs} visits={visits} plocs={plocs} onEdit={o2=>setEditTarget(o2)} onPerson={o2=>setPersonTarget(o2)} rfv={rfvMap} onNovaEmpresa={()=>setSearchAdd(true)} excl={exclOrgs} pessoasQ={pessoaQ0} onRemoto={quickAction}/>
      <Suspense fallback={null}>{mapaLigado&&<MapaTab onIris={abrirIris} visible={tab==="mapa"} orgs={orgs} plocs={plocs} user={user} rfv={rfvMap} excl={exclOrgs} onOpenFicha={o2=>{setCrmFocus({org:o2,t:Date.now()});setTab("crm_empresas");if(mob)setNavOpen(false);}}/>}</Suspense>
      {tab==="rotas"&&<RotasTab onIris={abrirIris} excl={exclOrgs} onEdit={o2=>setEditTarget(o2)} onNovaEmpresa={()=>setSearchAdd(true)} onProspSalvar={salvarProsp} onCrmChange={()=>setCrmBump(b=>b+1)} sel={rotasSel} setSel={setRotasSel} visits={visits} dayBases={dayBases} user={user} plocs={plocs} orgs={orgs} rfv={rfvMap} token={token} pendMapa={pendMapa} prospDe={prospDe} onOpenFicha={o2=>{setCrmFocus({org:o2,t:Date.now()});setTab("crm_empresas");if(mob)setNavOpen(false);}}/>}
      {tab==="analise"&&<Suspense fallback={<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Carregando análise…</p>}><AnaliseTab token={token} allOrgs={allOrgs} rfv={rfvMap} user={user} isAdmin={isAdmin} onOpenFicha={o2=>{setCrmFocus({org:o2,t:Date.now()});setTab("crm_empresas");if(mob)setNavOpen(false);}}/></Suspense>}
      {tab==="ponto"&&<Suspense fallback={<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Carregando ponto…</p>}><PontoTab token={token} user={user} isAdmin={isAdmin}/></Suspense>}
      {tab==="relatorio"&&<Suspense fallback={<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Carregando relatório…</p>}><RelatorioTab visits={visits} dayBases={dayBases} user={user} token={token} plocs={plocs} onEditBase={(d,start,end,uid)=>{const key=uid?uid+"_"+d:d;setDayBases(p=>{const n={...p,[key]:{...p[key],start,end}};sS("jc:dayBases",n);return n;});}}/></Suspense>}
          {tab==="funcoes"&&isAdmin&&<TelaEmbutida origem={JUVINA_ORIGEM} tema={tema} caminho="/voz/funcoes" query="embutido=1" titulo="Funções da Juvina" idFrame="juvina-funcoes" allow="clipboard-write" emoji="" nome="Funções"/>}
      {tab==="senhas"&&<TelaEmbutida origem={JUVINA_ORIGEM} tema={tema} caminho="/voz/cofre" query="embutido=1" titulo="Senhas dos sistemas" idFrame="juvina-senhas" allow="clipboard-write" emoji="" nome="Senhas"/>}
      {tab==="avaliacao"&&isAdmin&&<Suspense fallback={<p style={{color:S.ts,textAlign:"center",padding:"2rem 0"}}>Carregando avaliação…</p>}><AvaliacaoTab token={token} user={user} visits={visits} allOrgs={allOrgs}/></Suspense>}
      {tab==="equipe"&&isAdmin&&<EquipeTab sel={equipeSel} setSel={setEquipeSel} plocs={plocs} dayBases={dayBases} user={user} visits={visits} token={token} bump={crmBump}/>}
      <AgendaTab visible={tab==="agenda"} token={token} user={user} allOrgs={allOrgs} bump={crmBump} onCrmChange={()=>setCrmBump(b=>b+1)}/>

      {tab==="config"&&<ConfigTab instEvt={instEvt} sugLigado={sugLigado} setSugLigado={setSugLigado} user={user} orgs={orgs} allOrgs={allOrgs} token={token} doSync={doSync} visits={visits} plocs={plocs} dayBases={dayBases} today={today} syncStatus={syncStatus} syncing={syncing} syncMsg={syncMsg}
        onSync={doSync} onLoadHistory={loadHistory} onSyncPull={()=>{syncPull();setSyncStatus("Forçando sync...");}}
        onShareGPS={async()=>{if(!Object.keys(plocs).length){alert("Nenhum GPS salvo");return;}setSyncStatus("Enviando GPS...");try{const r=await syncFetch(`plocs`);const d=await r.json();const merged={...(d.active||{}),...plocs};await syncFetch(`plocs`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:merged})});setSyncStatus(`${Object.keys(merged).length} GPS enviados!`);}catch(e){setSyncStatus("Erro: "+e.message);}}}
        onShowDB={()=>setShowDB(true)} onShowEnd={()=>setShowEndDay(true)}
        onDeleteGPS={(orgId)=>{setPlocs(p=>{const n={...p};delete n[orgId];sS("jc:pdvLocs",n);
          const del=sL("jc:deletedGPS",[]);if(!del.includes(orgId)){del.push(orgId);sS("jc:deletedGPS",del);}
          syncFetch(`plocs`).then(r=>r.json()).then(d=>{const cloud={...d.active||{}};delete cloud[orgId];syncFetch(`plocs`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:cloud})});}).catch(()=>{});
          return n;});}}
        onSaveGPS={(orgId,lat,lng)=>{setPlocs(p=>{const n={...p,[orgId]:{lat,lng}};sS("jc:pdvLocs",n);
          const del=sL("jc:deletedGPS",[]).filter(id=>id!==orgId);sS("jc:deletedGPS",del);
          syncPlocs(n);return n;});}}
        onClearVisits={(target)=>setVisits(prev=>prev.filter(v=>!v.checkinTime?.startsWith(target)))}
        onClearAllGPS={()=>{setPlocs({});sS("jc:pdvLocs",{});}}
        onLogout={sair}
      />}
      </div></div>

    <BarraCelular itens={ATALHOS} ativo={navAtivo} onIr={t=>{setMenuMob(null);if(navAtivo(t.id)){const el=document.querySelector(".jc-main");if(el)el.scrollTo({top:0,behavior:"smooth"});return;}irPara(t.id);}} menuAberto={menuMob==="baixo"} onMenu={()=>setMenuMob(m=>m==="baixo"?null:"baixo")}
      painel={menuMob==="baixo"&&<PainelMenu grupos={GRUPOS} tab={tab} baixo onIr={it=>{setMenuMob(null);irPara(it.id);}} rodape={rodapeMenu} onFechar={()=>setMenuMob(null)}/>}/>

    {/* Voltar ao topo */}
    {!embutida&&mostraTopo&&<button onClick={()=>{const el=document.querySelector(".jc-main");if(el)el.scrollTo({top:0,behavior:"smooth"});}} className="jc-topo" aria-label="Voltar ao topo" style={{position:"fixed",right:16,width:44,height:44,borderRadius:"var(--r-ctl)",background:S.sol.pri,border:"none",display:"flex",alignItems:"center",justifyContent:"center",zIndex:30,cursor:"pointer",padding:0}}><ChevronUp size={22} strokeWidth={2.5} color="#fff"/></button>}


    {coTarget&&<NoteModal token={token} marcasCompra={marcasCompraDe((allOrgs||[]).find(o=>o.id===coTarget.id)||coTarget)} marcasProsp={prospDe((allOrgs||[]).find(o=>o.id===coTarget.id)||coTarget).map(x=>x.industria)} org={coTarget} pendencias={active&&coTarget.id===active.orgId?pendAtivas:[]} onSave={checkout} onCancel={()=>setCoTarget(null)}/>}
    {sugestao&&sugestao.itens[sugestao.i]&&(()=>{const x=sugestao.itens[sugestao.i];const o=x.org;const g=plocs[o.id];return(<div role="status" aria-live="polite" className="jc-flutua" style={{position:"fixed",left:12,right:12,zIndex:55,display:"flex",justifyContent:"center",pointerEvents:"none"}}>
      <div style={{pointerEvents:"auto",width:"100%",maxWidth:460,background:S.cardSolid,border:`1px solid ${S.brd}`,borderRadius:"var(--r-card)",padding:"12px 14px",boxShadow:"var(--shadow-dropdown)"}}>
        <div style={{display:"flex",alignItems:"flex-start",gap:10}}>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:0,fontSize:12.5,color:S.t2}}>Próxima visita{sugestao.cidade?` em ${rotuloArea(sugestao.cidade)}`:""}{x.rfv?` · ${x.rfv}`:""}{sugestao.itens.length>1?` · ${sugestao.i+1} de ${sugestao.itens.length}`:""}</p>
            <p style={{margin:"2px 0 0",fontSize:15.5,fontWeight:700,color:S.txt,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{o.nickname||o.name}</p>
            <p className="num" style={{margin:"3px 0 0",fontSize:12,color:S.ts}}>{x.km<1?`${Math.round(x.km*1000)} m`:`${x.km.toFixed(1).replace(".",",")} km`} · {x.dSem==null?"nunca visitado":`última visita ${x.dSem}d`}{x.recompra==="Atrasado"?" · recompra atrasada":x.recompra==="Momento de Recompra"?" · momento de recompra":""}</p>
          </div>
          <button onClick={()=>setSugestao(null)} aria-label="Fechar sugestão" style={{width:36,height:36,border:"none",background:"transparent",color:S.ts,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:18}}>×</button>
        </div>
        <div style={{display:"flex",gap:6,marginTop:10,flexWrap:"wrap"}}>
          <button onClick={()=>{window.open(`https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lng}&travelmode=driving`,"_blank","noopener");setSugestao(null);}} style={{flex:"1 1 110px",height:40,fontSize:13.5,fontWeight:600,background:S.sol.pri,border:"none",color:"#fff"}}>Traçar rota</button>
          <button onClick={()=>{setTab("pdvs");setFocusReq({id:o.id,name:o.nickname||o.name,t:Date.now()});setSugestao(null);}} style={{flex:"1 1 90px",height:40,fontSize:13.5}}>Ver cliente</button>
          {sugestao.itens.length>1&&<button onClick={()=>setSugestao(s=>({...s,i:(s.i+1)%s.itens.length}))} style={{flex:"1 1 80px",height:40,fontSize:13.5}}>Outro</button>}
          <button onClick={()=>{sS("jc:semSugestao",todayLocal());setSugestao(null);}} style={{flex:"1 1 100px",height:40,fontSize:12.5,border:"none",color:S.ts}}>Não sugerir hoje</button>
        </div>
      </div></div>);})()}
    {remTarget&&<NoteModal remoto token={token} marcasCompra={marcasCompraDe(remTarget.org)} marcasProsp={prospDe(remTarget.org).map(x=>x.industria)} org={remTarget.org} pendencias={remTarget.pend} carregandoPend={remTarget.lo} onSave={remoteSave} onCancel={()=>setRemTarget(null)}/>}
    {pendAlerta&&<PendenciasAlerta dados={pendAlerta} onClose={()=>setPendAlerta(null)}/>}
    {showDB&&<JourneyModal user={user} onSave={j=>{const t=todayLocal();const k=user.id+"_"+t;setDayBases(p=>{const n={...p,[k]:{start:j.start,end:j.end}};sS("jc:dayBases",n);return n;});setShowDB(false);}} onCancel={()=>setShowDB(false)}/>}
    {showEndDay&&<DayEndModal user={user} onSave={b=>{const t=todayLocal();const k=user.id+"_"+t;setDayBases(p=>{const cur=p[k]||{};const n={...p,[k]:{...cur,end:b}};sS("jc:dayBases",n);return n;});setShowEndDay(false);}} onCancel={()=>setShowEndDay(false)}/>}
    {searchAdd&&<SearchOrAddModal token={token} allOrgs={allOrgs}
      onFound={(org)=>{setTab("pdvs");setFocusReq({id:org.id||null,name:org.name||org.nickname,t:Date.now()});}}
      onNewClient={(cnpj,rfData)=>{sS("jc:prefill",{cnpj,rfData});setNewClient(true);}}
      onCancel={()=>setSearchAdd(false)}/>}
    {newClient&&<NewClientModal token={token} user={user} users={usersList} allOrgs={allOrgs} onSave={org=>{setOrgs(p=>[org,...p]);setAllOrgs(p=>[org,...p]);setNewClient(false);}} onCancel={()=>setNewClient(false)}/>}
    {personTarget&&<PeopleModal org={personTarget} token={token} onClose={()=>setPersonTarget(null)}/>}
    {editTarget&&<EditModal org={editTarget} token={token} users={usersList} allOrgs={allOrgs} onSave={u=>{/* v106: atualiza também os EXCLUÍDOS e move o cliente de lista quando a categoria muda (Excluido ↔ demais) */const ex=!!u.excluido;const poe=(p,dentro)=>{const tem=p.some(o=>o.id===u.id);if(!dentro)return tem?p.filter(o=>o.id!==u.id):p;return tem?p.map(o=>o.id===u.id?u:o):[...p,u];};setOrgs(p=>poe(p,!ex));setAllOrgs(p=>poe(p,!ex));setExclOrgs(p=>poe(p,ex));setEditTarget(null);}} onClose={()=>setEditTarget(null)}/>}
    {divTarget&&<DivergentModal org={divTarget.org} dist={divTarget.dist} onAction={handleDivAction} onCancel={()=>setDivTarget(null)}/>}
  </div>);}

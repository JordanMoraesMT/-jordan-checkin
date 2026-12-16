import { definirJornadaIdeal } from "./jornadaIdeal.js";
import { cnpjLimpo, cnpjFormatoOk, cnpjValido } from "./cnpj.js";
// TeamCheck — biblioteca: constantes e utilitários
const API="https://agendor-proxy.administrativo-fc3.workers.dev";
const OSRM="https://router.project-osrm.org/route/v1/driving";
// v135: endereço de casa NÃO fica no código (o JavaScript do site é público). Vem do cadastro de usuários (/api/config, com sessão)
// e fica guardado só neste aparelho (jc:homes) para funcionar sem rede.
let HOMES=(()=>{try{return JSON.parse(localStorage.getItem("jc:homes"))||{};}catch{return {};}})();
const LUNCH_START=12,LUNCH_END=13,PG=20;
// ─── Timezone: Cuiabá (UTC-4, sem horário de verão) ───
const TZ="America/Cuiaba";
// v135: formatador criado UMA vez (toLocaleDateString com fuso criava um novo a cada chamada — ~27× mais lento; era o
// gargalo ao abrir Empresas no celular). Mesmo resultado, inclusive "Invalid Date" para data inválida.
const _fmtDiaCba=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"});
const toLocalDate=(d)=>{const dt=new Date(d);return isNaN(dt)?"Invalid Date":_fmtDiaCba.format(dt);};// YYYY-MM-DD
const todayLocal=()=>toLocalDate(new Date());
const TYPES=[{id:"VISITA",l:"Visita"},{id:"LIGACAO",l:"Ligação"},{id:"EMAIL",l:"E-mail"},{id:"REUNIAO",l:"Reunião"},{id:"WHATSAPP",l:"WhatsApp"},{id:"PROPOSTA",l:"Proposta"}];
// Backend próprio: D1 via Worker do Dashboard (fonte de verdade)
const DASH="https://dashboard.jordanmt.com";
const crmFire=(token,path,body,method="POST")=>{try{fetch(DASH+path,{method,headers:{"X-Session":token,"Content-Type":"application/json"},body:JSON.stringify(body)}).catch(()=>{});}catch{}};
let CATS=["Ativo","Prospecção","Perdido","Prospectar","Somente Visita","Inativo","Online - B2B"];
let CARGOS=["Comprador","Conferente","Financeiro","Fiscal","Gerente de Vendas","Marketing","Proprietário","Recebimento","Repositor","Vendedor"]; // sobrescrito por loadCatalogos (catálogo "Cargos") // v28: default; sobrescrito por loadCatalogos(). Excluído fica fora do PDV
let BRANDS=["TRAMONTINA","PADO","HIPER TEXTIL","PLASTILIT","FESTCOLOR","ZAGONEL","RUVOLO","SANTANA"];
// v97: marcas para PROSPECÇÃO/filtros = cadastro de Indústrias (Configurações). As 8 com vendas mantêm o nome das vendas
// (itens) para casar com "quem já compra"; marcas novas (ex.: TINTAS DACAR) entram com o nome do cadastro.
const MARCAS_VENDAS=["TRAMONTINA","PADO","Zagonel","Plastilit","Ruvolo","Santana","Festcolor","Hiper Têxtil"];
const chaveMarca=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/\s+/g," ").trim();
// v127: marcas que a Jordan NÃO representa mais (20/11/2026) — saem da prospecção e dos filtros de marca.
// O histórico de vendas (itens) não muda. O cadastro de Indústrias manda: item inativo sai; reativado volta.
const EX_REPRESENTADAS=["Ruvolo","WD-40","Ventimais","Vasap"];
let MARCAS_FORA=new Set(EX_REPRESENTADAS.map(chaveMarca));
// v128: a marca saiu da representação? (mesma regra da prospecção) — usado na estimativa de comissão da Análise de visitas
const marcaFora=n=>MARCAS_FORA.has(chaveMarca(n));
function marcasCadastro(){const out=[],seen=new Set();const add=v=>{const k=chaveMarca(v);if(k&&!seen.has(k)&&!MARCAS_FORA.has(k)){seen.add(k);out.push(v);}};
  (BRANDS||[]).forEach(b=>add(MARCAS_VENDAS.find(m=>chaveMarca(m)===chaveMarca(b))||b));MARCAS_VENDAS.forEach(add);return out;}
let SECTORS=[{id:4512997,n:"Açougues"},{id:4513651,n:"Agropecuarias"},{id:4513000,n:"Atacados"},{id:4512998,n:"Decoração"},{id:4513649,n:"Eletromoveis"},{id:4724740,n:"Embalagens"},{id:4513001,n:"Garden"},{id:4512999,n:"Mat. Construção"},{id:4513019,n:"Outros"},{id:4513020,n:"Papelaria"},{id:4513650,n:"Presenteiros"},{id:4512995,n:"Supermercados"},{id:4512996,n:"Variedades"}];
let CARGOS_IND=["Coordenador","Promotor","Representante Comercial"]; // catálogo "cargo_industria"
const SEG_INDUSTRIA="Indústria"; // empresas com este segmento usam CARGOS_IND, não CARGOS
// Lista de cargos certa para a empresa: indústria tem os seus, PDV tem os de loja.
const cargosDe = seg => (String(seg||"").trim()===SEG_INDUSTRIA ? CARGOS_IND : CARGOS);
let CANAIS=["Presencial","Online - B2B"]; // sobrescrito por loadCatalogos (catálogo "canal")
let CAT_IDS=[{id:3186598,n:"Ativo"},{id:3186011,n:"Prospecção"},{id:4165331,n:"Perdido"},{id:3186012,n:"Prospectar"},{id:3186601,n:"Somente Visita"},{id:3186600,n:"Inativo"},{id:4136717,n:"Online - B2B"},{id:3187967,n:"Excluido"}];
let ORIGINS=[{id:1981672,n:"Carteira"},{id:1979723,n:"Indicação"},{id:1980476,n:"Prospecção"},{id:1979725,n:"Site"},{id:1980477,n:"Instagram"},{id:1980478,n:"Leads"}];
let USERS=[{id:743088,n:"Jordan Moraes"},{id:743347,n:"Alisson Henrique"}];
let CC={Ativo:"#10B981",Inativo:"#F59E0B","Online - B2B":"#0578A6","Somente Visita":"#EC4899",Prospecção:"#8B5CF6",Perdido:"#78716C",Prospectar:"#5B8DEF",Excluido:"#DC2626"};
const CITY_GEO={"Cuiabá":[-15.5989,-56.0949],"Cuiaba":[-15.5989,-56.0949],"Várzea Grande":[-15.6460,-56.1322],"Varzea Grande":[-15.6460,-56.1322],"Tangará da Serra":[-14.6229,-57.4947],"Tangara da Serra":[-14.6229,-57.4947],"Cáceres":[-16.0725,-57.6770],"Caceres":[-16.0725,-57.6770],"Pontes e Lacerda":[-15.2264,-59.3411],"Campo Novo do Parecis":[-13.6629,-57.8914],"Campo Novo dos Parecis":[-13.6629,-57.8914],"Campo Verde":[-15.5444,-55.1628],"Rondonópolis":[-16.4673,-54.6372],"Rondonopolis":[-16.4673,-54.6372],"Mirassol d Oeste":[-15.6779,-58.0948],"Mirassol d'Oeste":[-15.6779,-58.0948],"Primavera do Leste":[-15.5615,-54.2817],"Sapezal":[-12.9878,-58.7652],"Araputanga":[-15.4723,-58.3438],"São José dos Quatro Marcos":[-15.6270,-58.1755],"Sorriso":[-12.5428,-55.7112],"Sinop":[-11.8642,-55.5095],"Lucas do Rio Verde":[-13.0490,-55.9048],"Nova Mutum":[-13.8321,-56.0813],"Barra do Garças":[-15.8867,-52.2566],"Diamantino":[-14.4080,-56.4437],"Poconé":[-16.2558,-56.6232],"Jaciara":[-15.9620,-54.9696]};
const BRG={"ubirajara":"O","ribeirao do lipa":"O","colorado":"O","mariana":"O","santa marta":"O","despraiado":"O","quilombo":"O","duque de caxias":"O","ribeirao da ponte":"O","santa rosa":"O","barra do pari":"O","santa isabel":"O","cidade verde":"O","cidade alta":"O","jardim cuiaba":"O","goiabeira":"O","popular":"O","centro-norte":"O","centro norte":"O","centro-sul":"O","centro sul":"O","porto":"O","coophamil":"O","novo terceiro":"O","araes":"O","alvorada":"O","florianopolis":"N","vitoria":"N","paraiso":"N","nova conquista":"N","primeiro de marco":"N","tres barras":"N","morada da serra":"N","morada do ouro":"N","centro politico":"N","paiaguas":"N","cpa":"N","novo tempo":"N","fabio leite":"N","novo horizonte":"L","planalto":"L","itamarati":"L","novo mato grosso":"L","sol nascente":"L","eldorado":"L","sao carlos":"L","sao roque":"L","santa ines":"L","carumbe":"L","bela vista":"L","dom bosco":"L","terra nova":"L","aclimacao":"L","canjica":"L","bosque da saude":"L","bau":"L","lixeira":"L","bandeirantes":"L","areao":"L","leblon":"L","pedregal":"L","italia":"L","morada dos nobres":"L","santa cruz":"L","recanto dos passaros":"L","imperial":"L","universitario":"L","cachoeira das garcas":"L","boa esperanca":"L","ufmt":"L","americas":"L","pico do amor":"L","pocao":"L","dom aquino":"L","terceiro":"L","paulista":"L","europa":"L","campo velho":"L","tropical":"L","petropolis":"L","california":"L","shangri":"L","praeiro":"L","ana pupina":"L","osmar cabral":"S","sao joao del rei":"S","fortaleza":"S","santa laura":"S","sao sebastiao":"S","pascoal ramos":"S","pedra 90":"S","pedra noventa":"S","nova esperanca":"S","industriario":"S","passaredo":"S","sao francisco":"S","lagoa azul":"S","tijucal":"S","altos do coxipo":"S","presidente":"S","coxipo":"S","sao jose":"S","ohara":"S","palmeiras":"S","jordao":"S","vista alegre":"S","gramado":"S","coophema":"S","sao goncalo":"S","georgia":"S","aparecida":"S","comodoro":"S","mossoro":"S","atalaia":"S","parque cuiaba":"S","distrito industrial":"S","capao do pequi":"VN","canelas":"VN","cristo rei":"VN","gloria":"VC","ikaray":"VS","aeroporto":"VL","jardim dos estados":"VC","marajoara":"VS","mapim":"VO","novo mundo":"VN","parque del rey":"VL","parque do lago":"VS","primavera":"VN","sao matheus":"VS","vitoria regia":"VL","ponte nova":"VC","planalto ipiranga":"VN","costa verde":"VL"};
const RGC={O:[-15.601,-56.115],N:[-15.565,-56.080],L:[-15.610,-56.060],S:[-15.650,-56.065],C:[-15.601,-56.097],VC:[-15.646,-56.132],VN:[-15.630,-56.125],VS:[-15.665,-56.140],VL:[-15.645,-56.110],VO:[-15.650,-56.155]};
function geoEstimate(o){const b=(o.addr?.district||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g,"");for(const[k,r]of Object.entries(BRG)){if(b.includes(k))return RGC[r];}const c=o.addr?.city_name||o.addr?.city||"";return CITY_GEO[c]||_cityGeoN()[_bk(c)]||null;}
let _cgN=null;const _cityGeoN=()=>{if(!_cgN){_cgN={};for(const[k,v]of Object.entries(CITY_GEO))_cgN[_bk(k)]=v;}return _cgN;};
// v137 — design enterprise (igual ao theme.js do Dashboard v377). Superfícies e textos por variável CSS (trocam com o tema);
// destaques em HEX por tema (as telas concatenam transparência, ex.: S.gold+"18"). Trocar o tema NÃO recarrega:
// aplicarTema() regrava os destaques nos mesmos objetos (S, PC) e o App remonta o conteúdo (igual ao Dashboard v378).
// Fundo cheio com texto branco usa S.sol.* (igual nos dois temas).
const TEMA_ESCURO=(()=>{try{return JSON.parse(localStorage.getItem("jc:theme")||'"dark"')!=="light";}catch{return true;}})();
try{document.documentElement.dataset.theme=TEMA_ESCURO?"dark":"light";}catch{}
const ACENTOS={dark:{pri:"#38BDF8",acc:"#34D399",gold:"#FBBF24",dng:"#FB8A8A",purple:"#A5B4FC",cyan:"#2DD4BF"},
  light:{pri:"#0578A6",acc:"#1F8275",gold:"#96661A",dng:"#C2371F",purple:"#3B5B92",cyan:"#007A7A"}};
const _A=ACENTOS[TEMA_ESCURO?"dark":"light"];
const FONTE='"Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const S={bg:"var(--bg)",card:"var(--card)",cardSolid:"var(--card-solid)",cl:"var(--alt)",pri:_A.pri,pl:"var(--link)",acc:_A.acc,gold:_A.gold,dng:_A.dng,purple:_A.purple,cyan:_A.cyan,txt:"var(--t1)",t2:"var(--t2)",ts:"var(--t3)",td:"var(--t4)",brd:"var(--bdr)",inp:"var(--inp)",inpBdr:"var(--inp-bdr)",ok:_A.acc,
  chrome:"var(--chrome)",chromeTop:"var(--chrome-top)",chromeFg:"var(--chrome-fg)",chromeFg2:"var(--nav-fg)",chromeBdr:"var(--chrome-bdr)",
  nav:"var(--nav-fg)",navGrp:"var(--nav-grp)",navActive:"var(--nav-active-bg)",navActiveFg:"var(--nav-active-fg)",navFg:"var(--nav-fg)",navHover:"var(--nav-hover)",
  shadow:"var(--card-shadow)",track:"var(--track)",seam:"var(--seam-shadow)",contentShadow:"var(--content-shadow)",mono:FONTE,
  hover:"var(--bg-surface-hover)",bdrForte:"var(--border-strong)",
  sol:{pri:"#0578A6",acc:"#1F8275",gold:"#96661A",dng:"#C2371F",ok:"#1F8275",purple:"#3B5B92",cyan:"#007A7A"},
  tema:TEMA_ESCURO?"dark":"light"};
// cor sólida (texto branco por cima) equivalente a um destaque do tema
const solidoDe=c=>{for(const k of ["pri","acc","gold","dng","ok","purple","cyan"])if(S[k]===c)return S.sol[k];return c;};
// paleta de gráficos — a mesma do Dashboard (Indústria 1…9 + 3 auxiliares, ordem fixa)
const PCS={dark:["#38BDF8","#34D399","#FBBF24","#FB7185","#818CF8","#A3E635","#E879F9","#2DD4BF","#F472B6","#94A3B8","#D6A26C","#60A5FA"],
  light:["#0578A6","#2A9D8F","#C8964E","#D95D39","#3B5B92","#5C8001","#8C4A7E","#008080","#B56576","#5A6B7C","#8C6239","#24477A"]};
const PC=[...PCS[TEMA_ESCURO?"dark":"light"]];
// troca de tema sem recarregar: regrava destaques e paleta nos MESMOS objetos que as telas importam
function aplicarTema(t){const k=t==="light"?"light":"dark";const a=ACENTOS[k];
  Object.assign(S,{pri:a.pri,acc:a.acc,gold:a.gold,dng:a.dng,purple:a.purple,cyan:a.cyan,ok:a.acc,tema:k});
  PC.splice(0,PC.length,...PCS[k]);
  try{document.documentElement.dataset.theme=k;const m=document.querySelector("meta[name=theme-color]");if(m)m.content=k==="light"?"#0578A6":"#045B82";}catch{}}
// cor viva: para listas de cor montadas fora dos componentes (devolve sempre a cor do tema atual)
const parCor=(rotulo,chave)=>{const a=[rotulo,null];Object.defineProperty(a,1,{get:()=>S[chave],enumerable:true,configurable:true});return a;};
const ORDEM_IND=["tramontina","pado","zagonel","plastilit","santana","festcolor","ruvolo","hiper textil","dacar"];
const _chInd=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/^tintas\s+/,"").replace(/\s+tubos$/,"").trim();
// cor FIXA por indústria — igual à do Dashboard (função corIndustria do theme.js)
function corIndustria(nome){const k=_chInd(nome);let i=ORDEM_IND.indexOf(k);if(i<0)i=ORDEM_IND.findIndex(x=>k.startsWith(x)||x.startsWith(k));
  if(i<0){let h=0;for(const ch of k)h=(h*31+ch.charCodeAt(0))>>>0;i=9+(h%3);}return PC[i];}
const _F=o=>new Intl.DateTimeFormat("pt-BR",{...o,timeZone:TZ});const _fH=_F({hour:"2-digit",minute:"2-digit"}),_fDMA=_F({day:"2-digit",month:"2-digit",year:"numeric"}),_fDM=_F({day:"2-digit",month:"2-digit"});
const _fmtOuInv=(f,d)=>{const x=d instanceof Date?d:new Date(d);return isNaN(x)?"Invalid Date":f.format(x);};// v135: formatadores criados uma vez (mesmo texto de antes)
const fT=d=>_fmtOuInv(_fH,d);
const fD=d=>_fmtOuInv(_fDMA,d);
// Datetime do D1: "YYYY-MM-DD HH:MM:SS" é UTC naïve → força Z; se já tiver fuso, respeita. Converte p/ Cuiabá.
const d1date=s=>{const x=String(s||"");const temFuso=/[zZ]$|[+\-]\d{2}:?\d{2}$/.test(x.slice(10));return new Date(temFuso?x:(x.replace(" ","T")+"Z"));};
const fTU=s=>{const d=d1date(s);return isNaN(d)?String(s):_fH.format(d);};
const fDU=s=>{const d=d1date(s);return isNaN(d)?String(s):_fDMA.format(d);};
const fDS=d=>_fmtOuInv(_fDM,d);
const mins=(a,b)=>Math.max(0,Math.round((new Date(b)-new Date(a))/60000));
const hrsMin=m=>m>=60?`${Math.floor(m/60)}h${(m%60).toString().padStart(2,"0")}`:`${m}min`;
const hourDec=d=>{const t=new Date(d);return t.getHours()+t.getMinutes()/60;};
const hav=(a,b,c,d)=>{const R=6371,x=((c-a)*Math.PI)/180,y=((d-b)*Math.PI)/180;const z=Math.sin(x/2)**2+Math.cos((a*Math.PI)/180)*Math.cos((c*Math.PI)/180)*Math.sin(y/2)**2;return R*2*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));};
// v68: bairro na grafia que já existe na mesma cidade (a Receita devolve tudo em MAIÚSCULAS e criava variante)
const _bk=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[-/.'’´`]/g," ").replace(/\s+/g," ").trim();
// v84: texto para BUSCA — sem acento, sem maiúscula, apóstrofo vira espaço ("cac" acha "Cáceres", "d oeste" acha "D'Oeste")
const normBusca=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/['’´`]/g," ").replace(/\s+/g," ");
const contemBusca=(txt,q)=>{const n=normBusca(q).trim();return !n||normBusca(txt).includes(n);};
// v84: CIDADE na grafia certa — a Receita devolve "CUIABA"; une com "Cuiabá" (prefere a grafia com minúsculas/acento mais usada)
const _caps=t=>t===t.toUpperCase()&&/[A-Z]/.test(t);
const _temAcento=t=>/[\u00C0-\u017F]/.test(t);
function _mapaCidades(orgs){const m={};(orgs||[]).forEach(o=>{const c=String(o.addr?.city_name||o.addr?.city||"").trim();if(!c)return;const k=_bk(c);(m[k]=m[k]||{})[c]=(m[k][c]||0)+1;});const best={};for(const[k,v]of Object.entries(m)){const top=Object.entries(v).sort((a,b)=>((_caps(b[0])?0:2e6)+(_temAcento(b[0])?1e6:0)+b[1])-((_caps(a[0])?0:2e6)+(_temAcento(a[0])?1e6:0)+a[1]))[0][0];best[k]=_caps(top)?_tc(top.toLowerCase()):top;}return best;}
function cidadeCanon(orgs,c){const t=String(c||"").trim().replace(/\s+/g," ");if(!t)return t;const b=_mapaCidades(orgs)[_bk(t)];if(b&&!_caps(b))return b;return _caps(t)?_tc(t.toLowerCase()):t;}
// aplica a grafia única em todos os clientes carregados (filtros de cidade sem duplicata)
function unificarCidades(lista){const best=_mapaCidades(lista);(lista||[]).forEach(o=>{if(!o.addr)return;const c=String(o.addr.city_name||o.addr.city||"").trim();if(!c)return;const b=best[_bk(c)];if(b&&b!==c){o.addr={...o.addr,city_name:b,city:b};}});return lista;}
const _tc=t=>t.toLowerCase().split(" ").map((w,i)=>/^(i|ii|iii|iv|v|vi|cpa)$/i.test(w)?w.toUpperCase():(i>0&&/^(de|da|do|dos|das|e)$/.test(w))?w:w.charAt(0).toUpperCase()+w.slice(1)).join(" ");
function bairroCanon(orgs,cidade,b){const t=String(b||"").trim().replace(/\s+/g," ");if(!t)return t;const k=_bk(t),c=_bk(cidade),n={};(orgs||[]).forEach(o=>{const ob=o.addr?.district;if(ob&&_bk(o.addr?.city_name||o.addr?.city)===c&&_bk(ob)===k)n[ob]=(n[ob]||0)+1;});const best=Object.entries(n).sort((x,y)=>y[1]-x[1])[0];if(best)return best[0];return t===t.toUpperCase()?_tc(t):t;}
// v69: PENDÊNCIAS do cliente — tarefas abertas presas ao cliente. "📌 Próxima visita: …" é a pendência sem data
// criada no fechamento do atendimento; aparece no próximo check-in e é conferida no próximo check-out.
const PEND_PREFIXO="📌 Próxima visita: ";
// data do D1 ("YYYY-MM-DD HH:MM:SS" em UTC, sem fuso) → dd/mm/aaaa em Cuiabá; o Safari não lê o formato cru
const fD1=s=>{if(!s)return"";const t=String(s);return fD(/[zZ]$|[+-]\d\d:\d\d$/.test(t)?t:t.replace(" ","T")+(t.length>10?"Z":"T12:00:00Z"));};
async function pendenciasDe(token,orgId,cnpj){
  const get=async q=>{try{const r=await fetch(`${DASH}/api/crm/atividades?${q}&limit=1000`,{headers:{"X-Session":token},cache:"no-store"});const d=await r.json();return (d&&d.atividades)||[];}catch{return[];}};
  const l=orgId?await get(`org_id=${orgId}`):[];const c=cnpjLimpo(cnpj||"");
  if(c){const ids=new Set(l.map(a=>a.id));(await get(`cnpj=${c}`)).forEach(a=>{if(!ids.has(a.id))l.push(a);});}
  return l.filter(a=>a.origem==="tarefa"&&!a.concluida&&!a.excluido).map(a=>{const t=String(a.texto||"");const prox=t.startsWith(PEND_PREFIXO);return{...a,proxima:prox,txt:prox?t.slice(PEND_PREFIXO.length):t};})
    .sort((a,b)=>(b.proxima-a.proxima)||String(a.due_em||"9").localeCompare(String(b.due_em||"9")));
}
function sL(k,f){try{return JSON.parse(localStorage.getItem(k))||f;}catch{return f;}}
function sS(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){console.warn("sync:",e);}}
// v120: toda chamada ao sync (?sync=) e ao CNPJ reserva (?cnpj=) do agendor-proxy leva a sessão (X-Session).
// 401 = sessão vencida → avisa o App (vai para o login SEM apagar nada do aparelho).
// GET com 401 lança erro (a rotina para: não grava lista vazia por cima da nuvem).
// PUT/DELETE com 401 fica guardado em "jc:sync-pend" e é reenviado depois do login (reenviarSyncPendente).
const SYNC_PEND="jc:sync-pend";
const sessaoAtual=()=>{const t=sL("jc:session","");return typeof t==="string"?t:"";};
let _expAvisada=0;
function avisaSessaoExpirada(){const t=Date.now();if(t-_expAvisada<3000)return;_expAvisada=t;try{window.dispatchEvent(new Event("jc:sessao-expirada"));}catch{}}
function erroSessao(){const e=new Error("Sessão expirada — entre de novo.");e.sessao=true;return e;}
async function syncFetch(chave,opts={}){
  const tok=sessaoAtual();const method=String(opts.method||"GET").toUpperCase();
  const headers={...(opts.headers||{})};if(tok)headers["X-Session"]=tok;
  const r=await fetch(`${API}?sync=${chave}`,{...opts,headers});
  if(r.status===401){
    if(method!=="GET"){const p=sL(SYNC_PEND,{});p[chave]={method,body:typeof opts.body==="string"?opts.body:null,em:Date.now()};sS(SYNC_PEND,p);}
    avisaSessaoExpirada();throw erroSessao();
  }
  return r;
}
const temSyncPendente=()=>Object.keys(sL(SYNC_PEND,{})).length>0;
// Reenvia o que ficou pendente. GPS (plocs) e visitas (visits_*) são JUNTADOS com a nuvem, não sobrescritos.
async function reenviarSyncPendente(){
  const pend=sL(SYNC_PEND,{});const chaves=Object.keys(pend).sort((a,b)=>(pend[a].em||0)-(pend[b].em||0));
  let ok=0,falha=0;
  for(const k of chaves){const it=pend[k];
    try{
      let body=it.body;
      if(it.method==="PUT"&&body&&(k==="plocs"||k.startsWith("visits_"))){
        const loc=(JSON.parse(body)||{}).active;const nuv=(await (await syncFetch(k,{cache:"no-store"})).json()||{}).active;
        if(k==="plocs"){const m={...(nuv||{}),...(loc||{})};sL("jc:deletedGPS",[]).forEach(id=>{delete m[id];});body=JSON.stringify({active:m});}
        else{const id=v=>v.orgId+"|"+(v.userName||"")+"|"+v.checkinTime;const vistos=new Set();const all=[];
          [...(Array.isArray(loc)?loc:[]),...(Array.isArray(nuv)?nuv:[])].forEach(v=>{const c=id(v);if(!vistos.has(c)){vistos.add(c);all.push(v);}});
          body=JSON.stringify({active:all.slice(0,200)});}
      }
      const r=await syncFetch(k,{method:it.method,headers:body?{"Content-Type":"application/json"}:{},...(body?{body}:{})});
      if(r.ok){const p=sL(SYNC_PEND,{});if(p[k]&&p[k].em===it.em){delete p[k];sS(SYNC_PEND,p);}ok++;}else falha++;
    }catch(e){falha++;if(e.sessao)break;}
  }
  return{ok,falha};
}
// 2º parâmetro carrega a SESSÃO (autenticação no Worker)
// Config (catálogos no D1 via Worker /api/config): usuários, segmentos, status, indústrias, origens
let ETIQUETAS=[], ETQ_COR={}; // v118
const etiquetasCat=()=>ETIQUETAS; const corEtiqueta=n=>ETQ_COR[n]||"#8899AB";
async function cfgApi(token, method="GET", body=null){
  const r=await fetch(`${API}/api/config`,{method,cache:"no-store",
    headers:{"X-Session":token,"Content-Type":"application/json; charset=utf-8"},
    ...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){let b="";try{b=await r.text();}catch{}const e=new Error(`config ${r.status}`);e.body=b;throw e;}
  return r.json();
}
// Carrega catálogos do D1 (/api/config) e substitui as listas fixas. Chamado no sync → novos cadastros aparecem sozinhos.
async function loadCatalogos(token){
  try{
    const d=await cfgApi(token,"GET");
    const it=(d&&d.itens)||[];
    const by=t=>it.filter(x=>x.tipo===t&&x.ativo!==0).sort((a,b)=>(a.ordem||0)-(b.ordem||0));
    const st=by("status");
    if(st.length){
      CAT_IDS=st.map(x=>({id:x.agendor_id,n:x.nome}));
      CATS=st.filter(x=>x.nome!=="Excluido").map(x=>x.nome);
      CC=Object.fromEntries(st.map(x=>[x.nome,x.cor||"#78716C"]));
    }
    const sg=by("segmento");  if(sg.length)  SECTORS=sg.map(x=>({id:x.agendor_id,n:x.nome}));
    const or=by("origem");    if(or.length)  ORIGINS=or.map(x=>({id:x.agendor_id,n:x.nome}));
    const ind=by("industria");if(ind.length) BRANDS=ind.map(x=>x.nome);
    { // v127: indústria inativa no cadastro sai da prospecção; ativa volta mesmo se estiver em EX_REPRESENTADAS
      const fora=new Set(EX_REPRESENTADAS.map(chaveMarca));
      it.filter(x=>x.tipo==="industria").forEach(x=>{const k=chaveMarca(x.nome);if(x.ativo===0)fora.add(k);else fora.delete(k);});
      MARCAS_FORA=fora; }
    const cg=by("cargo"); if(cg.length) CARGOS.splice(0,CARGOS.length,...cg.map(x=>x.nome));
    const cn=by("canal"); if(cn.length) CANAIS=cn.map(x=>x.nome);
    const ci=by("cargo_industria"); if(ci.length) CARGOS_IND=ci.map(x=>x.nome);
    // v118: etiquetas das pessoas (mesma lista do agente de WhatsApp) — ativas para marcar; cor de todas para exibir
    ETIQUETAS=by("etiqueta").map(x=>({nome:x.nome,cor:x.cor||"#8899AB"}));
    ETQ_COR=Object.fromEntries(it.filter(x=>x.tipo==="etiqueta").map(x=>[x.nome,x.cor||"#8899AB"]));
    { // v138: jornada ideal — cadastro opcional tipo "jornada_ideal" (extra = JSON da tabela por vigência); sem ele, vale a padrão
      const ji=by("jornada_ideal")[0];let t=null;if(ji){try{t=JSON.parse(ji.extra||"null");}catch{}}
      definirJornadaIdeal(t,ji?"configuração":"padrão"); }
    const us=by("usuario");
    if(us.length){
      USERS=us.map(x=>({id:x.agendor_id,n:x.nome}));
      const h={};
      for(const x of us){let e={};try{e=JSON.parse(x.extra||"{}");}catch{} if(e.homeLat!=null&&e.homeLng!=null)h[x.agendor_id]={lat:e.homeLat,lng:e.homeLng,label:"Casa "+String(x.nome||"").split(" ")[0]};}
      if(Object.keys(h).length){HOMES=h;try{localStorage.setItem("jc:homes",JSON.stringify(h));}catch{}}
    }
    return true;
  }catch(e){console.warn("catalogos:",e);return false;}
}
function trAg(m){const s=String(m||"").trim();const map=[[/contact email is invalid|email is invalid/i,"E-mail inválido (precisa ter @ e domínio)"],[/name is missing|name can't be blank/i,"Nome é obrigatório"],[/cnpj is invalid/i,"CNPJ inválido"],[/cnpj has already been taken/i,"CNPJ já cadastrado"],[/cpf is invalid/i,"CPF inválido"],[/cpf has already been taken/i,"CPF já cadastrado"],[/whatsapp.*invalid/i,"WhatsApp inválido"],[/(mobile|phone).*invalid/i,"Telefone inválido"],[/organization.*(missing|blank|required)/i,"Empresa é obrigatória"],[/has already been taken/i,"Já cadastrado"],[/is missing|can't be blank|is required/i,"Campo obrigatório não preenchido"],[/is invalid/i,"Campo com formato inválido"]];for(const[re,pt]of map){if(re.test(s))return pt;}return s;}
function agErr(e){let arr=[];if(e&&e.body){try{const j=JSON.parse(e.body);if(Array.isArray(j.errors))arr=j.errors.map(x=>typeof x==="string"?x:(x.message||x.field||JSON.stringify(x)));else if(j.message)arr=[j.message];else if(j.error)arr=[j.error];}catch{if(e.body)arr=[e.body];}}if(!arr.length){const m=(e&&e.message)||"Erro";arr=[/^\d{3}$/.test(m)?("Erro "+m+" (dados inválidos)"):m];}const pt=[...new Set(arr.map(trAg).filter(Boolean))];return pt.join(" · ");}
function gps(){return new Promise((r,j)=>{if(!navigator.geolocation)return j(new Error("GPS"));navigator.geolocation.getCurrentPosition(p=>r({lat:p.coords.latitude,lng:p.coords.longitude,acc:Math.round(p.coords.accuracy)}),j,{enableHighAccuracy:true,timeout:15000,maximumAge:0});});}
async function roadKm(a,b,c,d){try{const r=await fetch(`${OSRM}/${b},${a};${d},${c}?overview=false`);const j=await r.json();if(j.code==="Ok"&&j.routes?.[0])return{km:j.routes[0].distance/1000,dur:Math.round(j.routes[0].duration/60)};}catch{}return{km:hav(a,b,c,d)*1.3,dur:0};}
// Célula "crua": sai sem aspas externas. Usada por txtCel() para forçar TEXTO no Excel/Sheets.
const cel=c=>(c&&typeof c==="object"&&"__raw" in c)?String(c.__raw):`"${String(c??"").replace(/"/g,'""')}"`;
// Força o Excel a ler como texto (preserva zeros à esquerda em CNPJ, CEP, telefone).
const txtCel=v=>{const s=String(v??"").replace(/"/g,'""');return s?{__raw:`="${s}"`}:"\"\"";};
function csv(rows,fn){const b="\uFEFF"+rows.map(r=>r.map(cel).join(";")).join("\n");Object.assign(document.createElement("a"),{href:URL.createObjectURL(new Blob([b],{type:"text/csv;charset=utf-8"})),download:fn}).click();}
// ROBUST encoding fix: tries multiple strategies, picks the best result
function fixMojibake(s){
  if(!s||typeof s!=="string")return s;
  // Quick path: if no high-bit chars or replacement char, return as-is
  let hasIssue=false;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c>=0x80){hasIssue=true;break;}}
  if(!hasIssue)return s;
  
  const candidates=[s];
  
  // Strategy 1: U+FFFD replacement → known terms
  if(s.indexOf("\uFFFD")>=0){
    let r=s
      .replace(/CONSTRU\uFFFD+O/gi,"CONSTRUÇÃO")
      .replace(/CONSTRU\uFFFD+ES/gi,"CONSTRUÇÕES")
      .replace(/MAT\uFFFDRIAS/gi,"MATÉRIAS")
      .replace(/MAT\uFFFDRIA/gi,"MATÉRIA")
      .replace(/PRE\uFFFDO/gi,"PREÇO")
      .replace(/Cuiab\uFFFD/g,"Cuiabá")
      .replace(/V\uFFFDrzea/g,"Várzea")
      .replace(/Cap\uFFFDo/g,"Capão")
      .replace(/Bel\uFFFDm/g,"Belém")
      .replace(/Bras\uFFFDlia/g,"Brasília")
      .replace(/J\uFFFDlio/g,"Júlio")
      .replace(/Mour\uFFFDo/g,"Mourão")
      .replace(/Guimar\uFFFDes/g,"Guimarães")
      .replace(/Aren\uFFFDpolis/g,"Arenápolis")
      .replace(/Campin\uFFFDpolis/g,"Campinápolis")
      .replace(/Chapad\uFFFDo/g,"Chapadão")
      .replace(/ALIAN\uFFFDA/g,"ALIANÇA")
      .replace(/REPRESENTA\uFFFD\uFFFDES/gi,"REPRESENTAÇÕES")
      .replace(/representa\uFFFD\uFFFDes/gi,"representações");
    candidates.push(r);
  }
  
  // Strategy 2: Treat as Latin-1, re-decode as UTF-8
  try{
    const bytes=new Uint8Array(s.length);
    let allFit=true;
    for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c>255){allFit=false;break;}bytes[i]=c;}
    if(allFit){
      const decoded=new TextDecoder("utf-8",{fatal:false}).decode(bytes);
      candidates.push(decoded);
    }
  }catch{}
  
  // Strategy 3: Last-resort character substitutions for common Portuguese
  let r3=s.replace(/\uFFFD/g,"a"); // Replace unknown with 'a' (most common vowel)
  candidates.push(r3);
  
  // Pick best: fewest replacement chars, fewest control chars
  let best=candidates[0],bestScore=-1;
  for(const c of candidates){
    if(!c||typeof c!=="string")continue;
    let score=100;
    score-=(c.match(/\uFFFD/g)||[]).length*20;
    score-=(c.match(/[\x00-\x08\x0B-\x1F\x7F-\x9F]/g)||[]).length*10;
    // Prefer Portuguese-looking results (has á, é, ç, ã, ô, etc)
    if(/[áéíóúâêîôûãõçÁÉÍÓÚÂÊÎÔÛÃÕÇ]/.test(c))score+=15;
    if(score>bestScore){bestScore=score;best=c;}
  }
  return best;
}
function strip(o){const a=o.address||{};const desc=fixMojibake(o.description||"");return{id:o.id,name:fixMojibake(o.name||""),nickname:fixMojibake(o.nickname||""),legalName:fixMojibake(o.legalName||""),cnpj:o.cnpj||"",cat:o.category?.name||"",sector:o.sector?.name||"",products:(o.products||[]).map(p=>p.name).join(", "),owner:o.ownerUser?.name||"",ownerId:o.ownerUser?.id||null,grupo:desc.startsWith("Grupo:")?desc:"",addr:{street:fixMojibake(a.streetName||a.street||""),number:a.streetNumber||a.number||"",district:fixMojibake(a.district||a.neighborhood||""),city:fixMojibake(a.city||""),city_name:fixMojibake(a.city_name||a.city||""),state:a.state||""},people:(o.people||[]).map(p=>p.name).join(", "),email:o.contact?.email||"",phone:o.contact?.whatsapp||o.contact?.work||o.contact?.mobile||"",ranking:o.ranking||0};}
async function fetchCNPJ(cnpj){const clean=cnpjLimpo(cnpj||"");// v141: aceita CNPJ com letras e confere o dígito antes de consultar
  if(!cnpjFormatoOk(clean))throw new Error("CNPJ precisa ter 14 posições (números; letras só nas 12 primeiras)");if(!cnpjValido(clean))throw new Error("CNPJ inválido: o dígito verificador não confere");try{const r=await fetch(`https://brasilapi.com.br/api/cnpj/v1/${clean}`);if(r.ok)return r.json();}catch{}
  // v120: reserva pelo agendor-proxy — com a sessão e só os 14 dígitos
  const tok=sessaoAtual();const r2=await fetch(`${API}?cnpj=${clean}`,{headers:tok?{"X-Session":tok}:{}});if(r2.status===401){avisaSessaoExpirada();throw erroSessao();}if(!r2.ok)throw new Error("CNPJ nao encontrado");return r2.json();}
// ─── Base do dia (origem/destino) ───
// v90: uma base só vale com coordenada. O destino "Hotel (GPS ao fechar)" nasce sem lat/lng e, se o roteiro
// não era fechado, o cálculo usava (0,0) → ~8.300 km de "retorno". Base sem coordenada nunca entra no cálculo.
// legado=true também lê a chave antiga sem usuário (dayBases[data]) — só para os dados do próprio usuário.
const temCoord=b=>!!b&&b.lat!=null&&b.lng!=null&&isFinite(+b.lat)&&isFinite(+b.lng);
const _diaSeguinte=dt=>{const d=new Date(dt+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
const _regDia=(dayBases,date,userId,legado)=>dayBases[userId+"_"+date]||(legado?dayBases[date]:null)||null;
const _inicioReg=b=>b?(b.start||(b.lat!=null?b:null)):null;
function getBase(dayBases,date,userId,legado=true){const s=_inicioReg(_regDia(dayBases,date,userId,legado));return temCoord(s)?s:(HOMES[userId]||null);}
function getEnd(dayBases,date,userId,legado=true){
  const e=_regDia(dayBases,date,userId,legado)?.end;if(temCoord(e))return e;
  const ini=getBase(dayBases,date,userId,legado);
  if(!e)return ini;
  // destino marcado sem GPS e roteiro não fechado: vale onde o dia seguinte começou (casa ou o hotel)
  const prox=_inicioReg(_regDia(dayBases,_diaSeguinte(date),userId,legado));if(temCoord(prox))return prox;
  if(e.type!=="hotel")return ini;
  if(ini?.type==="hotel")return ini;// já estava hospedado: mesmo hotel
  return{...e,lat:null,lng:null};// hotel desconhecido: sem trecho de retorno (nunca inventa km)
}
// ─── Helper: only real visits (check-in based, not WhatsApp/calls) ───
// v90: visita com selo ⚠️ (GPS longe do cadastro) é visita real — o check-out sempre gravou dizendo que conta no relatório.
function isRealVisit(v){if(!v.checkoutTime)return false;if(v.taskType&&v.taskType!=="VISITA")return false;return true;}
// v90: CHECK-OUT ESQUECIDO — visita fechada em outro dia (ex.: check-in 16:38, check-out no dia seguinte em outra loja).
// O horário e o GPS do check-out não dizem nada da visita: vale o ponto e a hora do check-in.
const checkoutEsquecido=v=>!!(v&&v.checkinTime&&v.checkoutTime&&toLocalDate(v.checkoutTime)!==toLocalDate(v.checkinTime));
const saidaEfetiva=v=>checkoutEsquecido(v)?v.checkinTime:v.checkoutTime;
// v112: JORNADA LÍQUIDA (regra "b" do Jordan, 03/11/2026) = 1º check-in → último check-out − INTERVALO REAL.
// Intervalo = do último check-out da manhã (maior saída até 13:00 entre as visitas que começaram antes das 12:00)
// ao 1º check-in da tarde (primeira entrada a partir das 12:00) — mesma definição do PDF de comissão do Dashboard.
// Sem intervalo medido: se o dia atravessa o almoço (começa antes das 12:00 e termina depois das 13:00) desconta 1h;
// se não atravessa (ex.: sábado só de manhã), não desconta nada.  Retorna minutos: { bruto, intervalo, liquida, medido }.
const minDiaCba=iso=>{const d=new Date(iso);if(isNaN(d))return null;const p=new Intl.DateTimeFormat("en-GB",{timeZone:TZ,hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(d);const h=+p.find(x=>x.type==="hour").value%24,m=+p.find(x=>x.type==="minute").value;return h*60+m;};
const jornadaDia=vs=>{
  const l=(vs||[]).filter(v=>v&&v.checkinTime).slice().sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));
  if(!l.length)return{bruto:0,intervalo:0,liquida:0,medido:false};
  const ini=l[0].checkinTime;let fim=null;l.forEach(v=>{const s=saidaEfetiva(v)||v.checkinTime;if(!fim||new Date(s)>new Date(fim))fim=s;});
  const fm=iso=>Math.floor(new Date(iso).getTime()/60000);const bruto=Math.max(0,fm(fim)-fm(ini));/* em minutos inteiros, como os horários mostrados */
  let saiManha=null,entTarde=null;
  l.forEach(v=>{const e=minDiaCba(v.checkinTime),s=minDiaCba(saidaEfetiva(v)||v.checkinTime);if(e==null)return;
    if(e<720&&s!=null&&s<=780&&(saiManha==null||s>saiManha))saiManha=s;
    if(e>=720&&(entTarde==null||e<entTarde))entTarde=e;});
  let intervalo=0,medido=false;
  if(saiManha!=null&&entTarde!=null&&entTarde>saiManha){intervalo=entTarde-saiManha;medido=true;}
  else{const e0=minDiaCba(ini),f0=minDiaCba(fim);if(e0!=null&&f0!=null&&e0<720&&f0>780)intervalo=60;}
  intervalo=Math.min(intervalo,bruto);
  return{bruto,intervalo,liquida:Math.max(0,bruto-intervalo),medido};
};
// v90: dedup de visitas. A MESMA visita gravada duas vezes (KV + cópia reconstruída do D1, check-in repetido) tem horários
// sobrepostos → fica a mais longa. Duas visitas reais ao mesmo cliente no dia (saiu e voltou) não se sobrepõem e contam as duas.
// A cópia reconstruída do D1 (d1:true, sem horários reais) sai quando há visita real do cliente no dia do check-in OU do check-out.
function dedupVisitas(lista){
  const nu=s=>String(s||"").toLowerCase().trim();const ch=(v,t)=>v.orgId+"|"+nu(v.userName)+"|"+toLocalDate(t);
  const reais=new Set();(lista||[]).forEach(v=>{if(v.d1)return;reais.add(ch(v,v.checkinTime));if(v.checkoutTime)reais.add(ch(v,v.checkoutTime));});
  const ord=(lista||[]).filter(v=>!(v.d1&&reais.has(ch(v,v.checkinTime)))).sort((a,b)=>new Date(a.checkinTime)-new Date(b.checkinTime));
  const out=[];const ult=new Map();
  for(const v of ord){const k=ch(v,v.checkinTime);const i=ult.get(k);
    if(i!=null){const w=out[i];if(new Date(v.checkinTime)<=new Date(saidaEfetiva(w))){
      if(new Date(saidaEfetiva(v))-new Date(v.checkinTime)>new Date(saidaEfetiva(w))-new Date(w.checkinTime))out[i]=v;continue;}}
    ult.set(k,out.length);out.push(v);}
  return out;
}

// ─── Google Agenda: monta o link "Adicionar evento" pré-preenchido (sem OAuth) ───
function gcalUrl({titulo,detalhes,inicio,duracaoMin=60,local}){
  const d=inicio instanceof Date?inicio:new Date(inicio);
  if(isNaN(d))return null;
  const fim=new Date(d.getTime()+duracaoMin*60000);
  const z=x=>x.toISOString().replace(/[-:]|\.\d{3}/g,"");
  const p=new URLSearchParams({action:"TEMPLATE",text:titulo||"Tarefa TeamCheck",dates:`${z(d)}/${z(fim)}`,details:detalhes||"",ctz:"America/Cuiaba"});
  if(local)p.set("location",local);
  return "https://calendar.google.com/calendar/render?"+p.toString();
}

// ─── v149: Google Agenda automático (agendor-proxy v18, agenda "TeamCheck" na conta Google) ───
// "jc:gcal"="1" quando a conta está conectada (vem do /api/google/status). Com ele ligado, o app não abre mais o
// "Adicionar evento" manual: só pede ao servidor para espelhar na hora (o cron de 5 min cobre o resto).
const gcalAuto=()=>{try{return localStorage.getItem("jc:gcal")==="1";}catch{return false;}};
let _gcalT=null;
function gcalSync(token){if(!token||!gcalAuto())return;clearTimeout(_gcalT);_gcalT=setTimeout(()=>{fetch(`${API}/api/google/sincronizar`,{method:"POST",headers:{"X-Session":token}}).catch(()=>{});},2500);}

// ─── Helper: resolve GPS from visit directly OR from plocs by orgId ───
function getVCoord(v,plocs){if(v.lat&&v.lng)return{lat:v.lat,lng:v.lng};if(plocs&&v.orgId&&plocs[v.orgId])return{lat:plocs[v.orgId].lat,lng:plocs[v.orgId].lng};return null;}
function getVEndCoord(v,plocs){if(!checkoutEsquecido(v)&&v.checkoutLat&&v.checkoutLng)return{lat:v.checkoutLat,lng:v.checkoutLng};return getVCoord(v,plocs);}
const MIN_OBS=50;

export {syncFetch, reenviarSyncPendente, temSyncPendente};
export {sessaoAtual as sessaoAtualPonto};// v152: ponto
export {gcalAuto, gcalSync};
export {marcaFora, EX_REPRESENTADAS};
export {etiquetasCat, corEtiqueta, jornadaDia, minDiaCba, chaveMarca, marcasCadastro, _bk as chaveTexto, normBusca, contemBusca, cidadeCanon, unificarCidades, PEND_PREFIXO, pendenciasDe, fD1, bairroCanon, CARGOS, CARGOS_IND, SEG_INDUSTRIA, cargosDe, CANAIS, API, OSRM, DASH, crmFire, HOMES, LUNCH_START, LUNCH_END, PG, TZ, toLocalDate, todayLocal, TYPES, CATS, BRANDS, SECTORS, CAT_IDS, ORIGINS, USERS, CC, CITY_GEO, BRG, RGC, geoEstimate, S, PC, solidoDe, corIndustria, TEMA_ESCURO, aplicarTema, parCor, fT, fD, fDS, fTU, fDU, mins, hrsMin, hourDec, hav, sL, sS, cfgApi, loadCatalogos, agErr, trAg, gps, roadKm, csv, txtCel, fixMojibake, strip, fetchCNPJ, getBase, getEnd, isRealVisit, getVCoord, getVEndCoord, MIN_OBS, gcalUrl, temCoord, checkoutEsquecido, saidaEfetiva, dedupVisitas };

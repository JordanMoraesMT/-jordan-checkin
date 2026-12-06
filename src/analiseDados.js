// TeamCheck — carga compartilhada da Análise de visitas (v79)
// Uma só leitura (com cache de 10 min) serve a Análise, o Rotas › Planejar, o cartão da semana e o balão "perto daqui".
import { API, DASH, USERS, syncFetch } from "./lib";
import { INDUSTRIAS, PREMISSAS_PADRAO, setTramTaxas } from "./analiseVisitas.js";
import { cnpjChave } from "./cnpj.js";

const k14 = x => cnpjChave(x); // v141: aceita CNPJ com letras
const mesMenos = (ym, n) => { const [y, m] = ym.split("-").map(Number); const t = y * 12 + (m - 1) - n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`; };
const DEZ_MIN = 10 * 60 * 1000;
let cacheBase = null, cachePrem = null;

// v136 — comissão fora do aparelho do vendedor:
//  • admin: taxas padrão vêm da rota /api/crm/tram-taxas (campo "padrao"; 403 para vendedor) + as salvas nas premissas;
//  • vendedor (ou rota fora do ar): sem taxa nenhuma — vem a FOTO do diagnóstico (/api/crm/diag-visitas: rótulos,
//    datas e o intervalo em dias que o admin gravou) e o veredito é refeito com a última visita local (analiseVisitas.js).
let basePadrao = null;
export const premissasPadrao = () => basePadrao || PREMISSAS_PADRAO;
const tokSessao = () => { try { const t = JSON.parse(localStorage.getItem("jc:session") || "\"\""); return typeof t === "string" ? t : ""; } catch { return ""; } };
const SEM_TAXA = ({ taxas, excecoes, tramPorCliente, foto, ...r }) => r;   // eslint-disable-line no-unused-vars
export function carregarPremissas(forcar = false) {
  if (cachePrem && !forcar && Date.now() - cachePrem.t < DEZ_MIN) return cachePrem.p;
  const H = { headers: { "X-Session": tokSessao() }, cache: "no-store" };
  const p = (async () => {
    const [pr, tt] = await Promise.all([
      syncFetch(`analisePremissas`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${DASH}/api/crm/tram-taxas`, H).then(r => { if (r.ok) return r.json(); try { r.body && r.body.cancel(); } catch {} return null; }).catch(() => null),
    ]);
    const ativo = pr && pr.active && pr.active.inicio ? pr.active : null;
    if (tt && tt.ok && tt.padrao) {
      setTramTaxas(tt);
      basePadrao = { ...PREMISSAS_PADRAO, taxas: { ...(tt.padrao.taxas || {}) }, excecoes: tt.padrao.excecoes || [] };
      return ativo ? { ...basePadrao, ...SEM_TAXA(ativo), taxas: { ...basePadrao.taxas, ...(ativo.taxas || {}) }, excecoes: ativo.excecoes || basePadrao.excecoes } : basePadrao;
    }
    const f = await fetch(`${DASH}/api/crm/diag-visitas`, H).then(r => r.ok ? r.json() : null).catch(() => null);
    return { ...PREMISSAS_PADRAO, ...(ativo ? SEM_TAXA(ativo) : {}), taxas: {}, excecoes: [], foto: (f && f.mapa) || {}, fotoEm: (f && f.gerado_em) || null };
  })().catch(() => ({ ...PREMISSAS_PADRAO, foto: {} }));
  cachePrem = { t: Date.now(), p }; return p;
}
export async function salvarPremissas(p) {
  const { foto, fotoEm, ...limpo } = p || {};   // eslint-disable-line no-unused-vars
  cachePrem = { t: Date.now(), p: Promise.resolve(limpo) };
  await syncFetch(`analisePremissas`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: limpo }) });
}

/** check-outs desde o início + vendas por cliente×representada (período e 12 meses) */
// v135: `uids` = de quem buscar as visitas do app no sync (vendedor: só ele; admin: todos). O servidor do sync também confere.
export function carregarBase(token, inicio, hoje, uids) {
  const ids = (uids && uids.length ? uids : (USERS || []).map(u => u.id)).map(String);
  const chave = `${inicio}|${hoje}|${ids.join(",")}`;
  if (cacheBase && cacheBase.chave === chave && Date.now() - cacheBase.t < DEZ_MIN) return cacheBase.p;
  const H = { headers: { "X-Session": token }, cache: "no-store" };
  const pIni = inicio.slice(0, 7), pFim = hoje.slice(0, 7), p12 = mesMenos(pFim, 11);
  // 1 consulta por indústria + Plastilit só tubos (taxa própria); "Plastilit" = total − tubos
  const consultas = [...INDUSTRIAS.map(ind => [ind, `ind=${encodeURIComponent(ind)}`]), ["Plastilit Tubos", "ind=Plastilit&cat=Tubos"]];
  const porInd = (de, ate) => Promise.all(consultas.map(([conta, q]) => fetch(`${DASH}/api/detalhada?de=${de}&ate=${ate}&${q}`, H).then(r => r.json()).then(d => [conta, (d && d.clients) || null]).catch(() => [conta, null])))
    .then(lst => { const m = {}; let falhou = 0; lst.forEach(([conta, cl]) => { if (!cl) { falhou++; return; } cl.forEach(c => { const k = k14(c.cnpj); (m[k] = m[k] || {})[conta] = +c.fat || 0; }); });
      Object.values(m).forEach(x => { if (x["Plastilit Tubos"]) x.Plastilit = Math.max(0, (x.Plastilit || 0) - x["Plastilit Tubos"]); });
      return { m, falhou }; });
  const p = Promise.all([
    fetch(`${DASH}/api/crm/atividades?tipo=VISITA&desde=${encodeURIComponent(inicio + " 04:00:00")}&limit=2000`, H).then(r => r.json()).catch(() => null),
    porInd(pIni, pFim), porInd(p12, pFim),
    fetch(`${DASH}/api/crm/tram-taxas`, H).then(r => r.ok ? r.json() : null).catch(() => null),
    // v88: visitas do app (têm check-in E check-out) — últimas 200 de cada usuário
    Promise.all(ids.map(id => syncFetch(`visits_${id}`, { cache: "no-store" }).then(r => r.json()).then(d => Array.isArray(d && d.active) ? d.active : []).catch(() => []))).then(l => l.flat()),
  ]).then(([a, v, f, tt, kv]) => {
    setTramTaxas(tt); // v87: taxa Tramontina por cliente direto dos extratos (só admin; vendedor recebe 403 → sem taxa)
    const ok = !!(a && a.atividades);
    // duração real (min) de cada visita: casa o check-out do D1 com a visita do app (mesmo cliente, check-out a até 10 min)
    const porOrg = new Map(); (kv || []).forEach(x => { if (!x || !x.orgId || !x.checkinTime || !x.checkoutTime || x.note === "Auto 18h") return;
      const ci = Date.parse(x.checkinTime), co = Date.parse(x.checkoutTime); if (isNaN(ci) || isNaN(co)) return;
      const k = String(x.orgId); if (!porOrg.has(k)) porOrg.set(k, []); porOrg.get(k).push({ ci, co }); });
    // v89: o check-in vem gravado no próprio check-out do D1 (checkin_em, Dashboard v334); o registro do app é reserva
    // v113: durReal = tempo EXATO no PDV (check-in → check-out da MESMA visita, com segundos), sem filtro de faixa;
    //       só fica de fora o check-out esquecido (fechado em outro dia, em hora de Cuiabá).
    //       durMin (2 min–4 h) continua só para repartir a jornada (valor da hora), como antes.
    const diaC = t => new Date(t - 4 * 3600000).toISOString().slice(0, 10);
    const comTempo = (x, ci, co) => { const dd = (co - ci) / 60000; if (isNaN(dd)) return x;
      const real = dd >= 0 && diaC(ci) === diaC(co) ? dd : null;
      return { ...x, ...(dd >= 2 && dd <= 240 ? { durMin: dd } : {}), durReal: real, ciMs: ci, coMs: co }; };
    const comDur = l => l.map(x => { const ms = Date.parse(String(x.criado_em || "").replace(" ", "T") + "Z");
      if (x.checkin_em) { const ci = Date.parse(x.checkin_em); if (!isNaN(ci) && !isNaN(ms)) return comTempo(x, ci, ms); }
      const c = porOrg.get(String(x.org_id)) || [];
      let best = null; for (const k of c) { const d = Math.abs(k.co - ms); if (d <= 600000 && (!best || d < best.d)) best = { d, k }; }
      return best ? comTempo(x, best.k.ci, best.k.co) : x; });
    const r = { visitas: ok ? comDur(a.atividades.filter(x => x.origem === "checkout")) : [], vendInd: v.m, fat12Ind: f.m, falhouVisitas: !ok, falhouVendas: v.falhou + f.falhou };
    if (!ok || r.falhouVendas) cacheBase = null; // não guarda leitura incompleta
    return r;
  });
  cacheBase = { chave, t: Date.now(), p };
  return p;
}
export const limparCacheAnalise = () => { cacheBase = null; };

// TeamCheck — motor da Análise de Visitas (v76)
// Régua da planilha "VISITAS_ALISSON" (Resumo / Jornada / Carteira / Premissas) com as trocas pedidas pelo Jordan:
//  • custo medido em HORAS investidas no cliente (não por visita);
//  • retorno = comissão estimada POR REPRESENTADA (taxa de cada indústria × o que o cliente comprou dela);
//  • o "valor da hora" sai dos próprios dados: comissão gerada ÷ horas de campo do vendedor;
//  • quem não é admin só vê o veredito (rentável / aguardar / não rentável), nunca valores.
// Função pura (sem React/fetch) — conferível fora do app.

import { marcaFora } from "./lib.js";
import { cnpjLimpo, cnpjChave } from "./cnpj.js";

export const INDUSTRIAS = ["TRAMONTINA", "PADO", "Zagonel", "Plastilit", "Santana", "Festcolor", "Ruvolo", "Hiper Têxtil"];
// Plastilit tem taxa por linha: tubos (categoria "Tubos") × conexões e demais — vira duas "contas" no cálculo
export const CONTAS = ["TRAMONTINA", "PADO", "Zagonel", "Plastilit Tubos", "Plastilit", "Santana", "Festcolor", "Ruvolo", "Hiper Têxtil"];
export const ROTULO_CONTA = { "Plastilit Tubos": "Plastilit — tubos", "Plastilit": "Plastilit — conexões e demais" };

export const PREMISSAS_PADRAO = {
  inicio: "2026-07-04",          // início da implantação do TeamCheck
  // v136 — sem taxa de comissão no código (o JavaScript do app é público). Admin: as taxas vêm da rota
  //  /api/crm/tram-taxas do Dashboard (campo "padrao") + as que ele salvar nas premissas. Vendedor: não recebe taxa;
  //  o veredito vem da FOTO do diagnóstico (/api/crm/diag-visitas) — ver analiseDados.js e "foto" abaixo.
  taxas: {},
  excecoes: [],
  limitePct: 65,                 // cliente rentável = rende ≥ 65% do valor médio da hora do vendedor
  horaMin: 88,                   // reserva quando o vendedor tem pouca hora registrada (< 40 h): R$ 80/visita ÷ 0,91 h
  intervaloMaxPago: 120,         // se nem 1 visita a cada 120 dias se paga → atender a distância
  tolerancia: 1.5,
  fator: 1.3,
  cnpjEscritorio: "44185799000103",
  classes: [
    { c: "A", min: 2000, ideal: 3, max: 10 },
    { c: "B", min: 800, ideal: 2, max: 15 },
    { c: "C", min: 0.01, ideal: 1, max: 30 },
    { c: "Sem compra", min: 0, ideal: 1, max: 45 },
  ],
};

const DIA_MS = 86400000;
const soDig = x => String(x || "").replace(/\D/g, "");
const k14 = x => cnpjChave(x); // v141: aceita CNPJ com letras
export const msD1 = s => { const t = String(s || ""); if (!t) return NaN; return Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(t) ? t : t.replace(" ", "T") + "Z"); };
export const diaCba = ms => new Date(ms - 4 * 3600000).toISOString().slice(0, 10);
export const horaCba = ms => new Date(ms - 4 * 3600000).toISOString().slice(11, 16);
export const hav = (a, b, c, d) => { const R = 6371, r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const diffDias = (a, b) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / DIA_MS);
const somaDias = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + Math.round(n) * DIA_MS).toISOString().slice(0, 10);

export function classeDe(fatMes, prem) {
  if (!(fatMes > 0)) return prem.classes.find(k => k.c === "Sem compra");
  return prem.classes.filter(k => k.c !== "Sem compra").sort((a, b) => b.min - a.min).find(k => fatMes >= k.min) || prem.classes[2];
}
// v87: taxas Tramontina AO VIVO (rota /api/crm/tram-taxas do Dashboard, só admin). v136: sem rota, sem taxa por cliente.
let TRAM_VIVO = null;   // v136: sem foto local — só a rota (admin)
export function setTramTaxas(t) { if (t && t.ok && t.clientes && Object.keys(t.clientes).length) TRAM_VIVO = t; }
export const tramTaxasInfo = () => TRAM_VIVO;
// taxa (%) de uma indústria para um cliente (aplica exceções por razão social)
export function taxaDe(ind, org, P) {
  // v128: marca que não é mais representada (Ruvolo, WD-40, Ventimais, Vasap — ou inativa no cadastro de Indústrias)
  // não gera comissão daqui para a frente: sai da estimativa. As vendas (faturamento) continuam como histórico.
  if (marcaFora(ind)) return 0;
  const ex = (P.excecoes || []).find(e => e.ind === ind && new RegExp(e.razao, "i").test(`${org?.legalName || ""} ${org?.name || ""}`));
  if (ex) return ex.taxa;
  // Tramontina: taxa REAL do cliente nos extratos (mix de linhas/promoções), quando houver
  if (ind === "TRAMONTINA" && P.tramPorCliente !== false) { const t = TRAM_VIVO && TRAM_VIVO.clientes[k14(org?.cnpj)]; if (t) return t; }
  return P.taxas?.[ind] ?? 0;
}
// comissão estimada de um cliente sobre {industria: valor}
export const comissaoDe = (porInd, org, P) => Object.entries(porInd || {}).reduce((s, [ind, v]) => s + (+v || 0) * taxaDe(ind, org, P) / 100, 0);

export const SAUDE = ["Saudável", "Atenção", "Não se paga", "Sem visita"];
export const VEREDITO = ["Rentável visitar", "Aguardar", "Atender a distância", "Prospecção"];

/**
 * @param visitas  check-outs [{org_id,cnpj,org_nome,criado_em,lat,lng}] do vendedor
 * @param carteira clientes do vendedor
 * @param vendInd  {cnpj14: {industria: valor vendido de início até a última carga}}
 * @param fat12Ind {cnpj14: {industria: valor dos últimos 12 meses}}
 * @param dataVendas "YYYY-MM-DD" — última venda carregada (horas do retorno contam só até aqui)
 */
export function analisar({ visitas, carteira, carteiraValor, ultimaEquipe, vendInd, fat12Ind, rfv, prem = PREMISSAS_PADRAO, hoje, dataVendas }) {
  // carteiraValor: clientes do vendedor para o valor da hora (padrão = carteira).
  // ultimaEquipe: {orgId: "AAAA-MM-DD"} última visita de QUALQUER usuário — conta para "aguardar" (cliente já atendido).
  const P = { ...PREMISSAS_PADRAO, ...prem, taxas: { ...PREMISSAS_PADRAO.taxas, ...(prem?.taxas || {}) } };
  const esc = cnpjLimpo(P.cnpjEscritorio), ini = P.inicio, ateV = dataVendas && dataVendas < hoje ? dataVendas : hoje;
  const vs = (visitas || []).map(v => { const ms = msD1(v.criado_em); if (isNaN(ms)) return null; /* v113: data inválida não derruba a análise */ return { ...v, ms, dia: diaCba(ms), cn: k14(v.cnpj),
      escritorio: cnpjLimpo(v.cnpj) === esc || /JORDAN REPRESENTA/i.test(v.org_nome || "") }; })
    .filter(v => v && !isNaN(v.ms) && v.dia >= ini && v.dia <= hoje).sort((a, b) => a.ms - b.ms);

  // ── jornada por dia (1º → último check-out; o do escritório fecha a jornada, mas não é visita) ──
  const porDia = new Map();
  for (const v of vs) { if (!porDia.has(v.dia)) porDia.set(v.dia, []); porDia.get(v.dia).push(v); }
  const dias = [...porDia.entries()].map(([dia, l]) => {
    const cli = l.filter(v => !v.escritorio);
    const horas = l.length > 1 ? (l[l.length - 1].ms - l[0].ms) / 3600000 : 0;
    let km = 0; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) km += hav(+a.lat, +a.lng, +b.lat, +b.lng) * P.fator; }
    return { dia, dow: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][new Date(dia + "T12:00:00Z").getUTCDay()], visitas: cli.length, checkouts: l.length,
      inicio: horaCba(l[0].ms), fim: horaCba(l[l.length - 1].ms), horas, km };
  });
  const diasCampo = dias.filter(d => d.visitas > 0);
  const hTot = diasCampo.reduce((s, d) => s + (d.horas > 0 ? d.horas : 0), 0);
  const vComH = diasCampo.reduce((s, d) => s + (d.horas > 0 ? d.visitas : 0), 0);
  const mediaH = vComH ? hTot / vComH : 1;
  const hDia = new Map(dias.map(d => [d.dia, d.visitas ? (d.horas > 0 ? d.horas / d.visitas : mediaH) : 0]));
  const vCli = vs.filter(v => !v.escritorio);
  // v88: horas de cada visita. Com check-in casado, a jornada do dia é repartida NA PROPORÇÃO da duração real
  // (quem tomou 1h leva mais que quem tomou 15 min; o total do dia continua = jornada, coerente com o valor da hora).
  // Visita sem duração no mesmo dia pesa a média das conhecidas; dia sem nenhuma duração = divisão igual (reserva).
  const jDia = new Map(dias.map(d => [d.dia, d.horas]));
  const hVis = new Map();
  for (const [dia, l] of porDia) { const cli = l.filter(v => !v.escritorio); if (!cli.length) continue; const H = jDia.get(dia) || 0;
    const conh = cli.filter(v => v.durMin > 0); const med = conh.length ? conh.reduce((s, v) => s + v.durMin, 0) / conh.length : null;
    if (H > 0 && med) { const pesos = cli.map(v => v.durMin > 0 ? v.durMin : med); const tot = pesos.reduce((s, x) => s + x, 0); cli.forEach((v, i) => hVis.set(v, H * pesos[i] / tot)); }
    else cli.forEach(v => hVis.set(v, H > 0 ? H / cli.length : (v.durMin > 0 ? v.durMin / 60 : mediaH))); }
  const hDe = v => hVis.get(v) ?? (hDia.get(v.dia) || mediaH);
  const meses = Math.max(diffDias(hoje, ini), 1) / 30.44;

  // ── valor da hora do vendedor = comissão gerada pela carteira ÷ horas de campo (mesma janela das vendas) ──
  const hJanela = vCli.filter(v => v.dia <= ateV).reduce((s, v) => s + hDe(v), 0);
  const comJanela = (carteiraValor || carteira || []).reduce((s, o) => s + comissaoDe(vendInd?.[k14(o.cnpj)], o, P), 0);
  const valorHora = hJanela > 0 ? comJanela / hJanela : null;
  const pocaHora = hJanela < 40;
  const limiteHora = !pocaHora && valorHora ? valorHora * P.limitePct / 100 : P.horaMin;
  const custoVisita = limiteHora * mediaH;

  const rfvDe = o => (rfv && (rfv.byCnpj?.[k14(o.cnpj)] || rfv.byOrg?.[o.id])) || null;
  // taxa média ponderada da própria carteira — só para cliente sem detalhe por indústria (ex.: rota de vendas fora do ar)
  let fB = 0, cB = 0; (carteira || []).forEach(o => { const f = fat12Ind?.[k14(o.cnpj)]; if (f) { fB += Object.values(f).reduce((s, v) => s + (+v || 0), 0); cB += comissaoDe(f, o, P); } });
  const taxaMedia = fB > 0 ? cB / fB : ((+P.taxas.TRAMONTINA || 0) + (+P.taxas.PADO || 0)) / 200;
  const linhas = (carteira || []).map(o => {
    const cn = k14(o.cnpj);
    const mv = vCli.filter(v => (v.org_id && String(v.org_id) === String(o.id)) || (cnpjLimpo(o.cnpj) && v.cn === cn));
    const f12 = fat12Ind?.[cn] || {}; const fat12m = Object.values(f12).reduce((s, v) => s + (+v || 0), 0) || (+rfvDe(o)?.fat12m || 0);
    const fatMes = fat12m / 12; const k = classeDe(fatMes, P);
    const nVis = mv.length, porMes = nVis / meses;
    const ultVis = nVis ? mv[mv.length - 1].dia : null; const diasSem = ultVis ? diffDias(hoje, ultVis) : null;
    const horas = mv.reduce((s, v) => s + hDe(v), 0);
    const horasJanela = mv.filter(v => v.dia <= ateV).reduce((s, v) => s + hDe(v), 0);
    // v113: tempo EXATO no PDV — soma de check-in → check-out de cada visita (durReal); última visita com horário
    const reais = mv.filter(v => v.durReal != null); const emLoja = reais.reduce((s, v) => s + v.durReal / 60, 0); const nReal = reais.length;
    const longas = reais.filter(v => v.durReal > 240).length;
    const uv = nVis ? mv[mv.length - 1] : null;
    const ultAtend = uv ? { dia: uv.dia, ci: uv.durReal != null ? horaCba(uv.ciMs) : null, co: horaCba(uv.durReal != null ? uv.coMs : uv.ms), min: uv.durReal != null ? uv.durReal : null, esquecido: uv.durReal == null && uv.ciMs != null } : null;
    const vendido = Object.values(vendInd?.[cn] || {}).reduce((s, v) => s + (+v || 0), 0);
    const comGerada = comissaoDe(vendInd?.[cn], o, P);
    const comMes = Object.keys(f12).length ? comissaoDe(f12, o, P) / 12 : fatMes * taxaMedia;
    const quePagam = custoVisita > 0 ? comMes / custoVisita : 0;          // visitas/mês que se pagam
    const intervaloPago = quePagam > 0 ? 30.44 / quePagam : Infinity;     // dias entre visitas para se pagar
    const situacao = !nVis ? "Sem visita" : diasSem > k.max ? "Visita atrasada" : "Em dia";
    const diagnostico = !nVis ? (k.c === "Sem compra" ? "Prospectar / avaliar" : "Priorizar visita")
      : (porMes > k.ideal * P.tolerancia && porMes > quePagam) ? "Excesso de visitas"
      : porMes > quePagam ? "Visitas acima do retorno"
      : diasSem > k.max ? "Retomar frequência" : "Adequado";
    const indice = horasJanela > 0 ? comGerada / (horasJanela * limiteHora) : null;
    const saude = indice == null ? "Sem visita" : indice >= 1 ? "Saudável" : indice >= 0.5 ? "Atenção" : "Não se paga";
    // veredito para a PRÓXIMA visita (o que o vendedor vê)
    let veredito, aPartir = null;
    // v136 — vendedor (P.foto): o intervalo que se paga vem da foto gravada pelo admin (sem taxa nem R$);
    //  a última visita é a local, então quem acabou de visitar já vê "Aguardar". Cliente fora da foto: frequência ideal da classe.
    const ft = P.foto ? P.foto[cn] : null;
    const intv = !P.foto ? intervaloPago
      : ft ? (ft.veredito === "Atender a distância" ? Infinity : Number.isFinite(+ft.intervalo) && ft.intervalo !== null ? +ft.intervalo : null)
      : 30.44 / Math.max(k.ideal || 1, 0.1);
    if (!(fat12m > 0)) veredito = "Prospecção";
    else if (intv == null) { veredito = ft.veredito || "Rentável visitar"; aPartir = ft.aPartir || null; }   // foto antiga, sem intervalo
    else if (intv > P.intervaloMaxPago) veredito = "Atender a distância";
    else { const ue = ultimaEquipe?.[o.id]; const uRef = ue && (!ultVis || ue > ultVis) ? ue : ultVis; const dRef = uRef ? diffDias(hoje, uRef) : null;
      const prox = Math.max(intv, 0); if (!uRef || dRef >= prox) veredito = "Rentável visitar"; else { veredito = "Aguardar"; aPartir = somaDias(uRef, prox); } }
    return { id: o.id, org: o, nome: o.nickname || o.name, cnpj: cn, cidade: o.addr?.city_name || o.addr?.city || "", bairro: o.addr?.district || "", status: o.cat || "",
      segmento: o.sector || "", fat12m, fatMes, classe: k.c, ideal: k.ideal, max: k.max, visitas: nVis, porMes, ultVis, diasSem, horas, emLoja, nReal, vendido,
      ultCompra: rfvDe(o)?.ultima || null, longas, ultAtend, quePagam, intervaloPago, situacao, diagnostico, indice, saude, veredito, aPartir };
  });

  const soma = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0);
  return {
    premissas: P, meses, mediaH, dias, valorHora, limiteHora, pocaHora, hJanela, ateV, taxaMedia,
    resumo: {
      visitas: vCli.length, diasCampo: diasCampo.length, horas: hTot, km: soma(dias, d => d.km),
      fat12m: soma(linhas, x => x.fat12m), vendido: soma(linhas, x => x.vendido), clientes: linhas.length,
      indice: hJanela > 0 ? comJanela / (hJanela * limiteHora) : null,
    },
    linhas,
  };
}

/** Sugestão de próxima visita perto do cliente recém-visitado (balão do check-out).
 *  Usa só dados que o app já tem: GPS dos PDVs, última visita (qualquer usuário), RFV e status de recompra. */
// v91: sugestão da próxima visita — só na CIDADE onde o vendedor está (a do cliente recém-visitado) e na ordem de
// importância da Matriz RFV (Campeão → Leal → Em Crescimento → Em Risco → Inativo); dentro da mesma classe, o mais próximo.
const RFV_ORDEM = { "Campeão": 0, "Leal": 1, "Em Crescimento": 2, "Em Risco": 3, "Inativo": 4 };
// v92: Cuiabá e Várzea Grande contam como UMA área (conurbação)
const AREA_CID = { "cuiaba": "cuiaba+vg", "varzea grande": "cuiaba+vg" };
const chaveCid = s => { const k = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-/.'’´`]/g, " ").replace(/\s+/g, " ").trim(); return AREA_CID[k] || k; };
export const chaveArea = c => chaveCid(c);
export const rotuloArea = c => chaveCid(c) === "cuiaba+vg" ? "Cuiabá/VG" : c;
export function sugerirProxima({ origem, orgs, plocs, visits, rfv, excluirId, cidade = null, raioKm = 4, hoje, prem = PREMISSAS_PADRAO, vereditos = null, max = 5 }) {
  if (!origem || origem.lat == null) return [];
  const kCid = cidade ? chaveCid(cidade) : null;
  const ult = {}; (visits || []).forEach(v => { if (v.checkoutTime && (!ult[v.orgId] || v.checkinTime > ult[v.orgId])) ult[v.orgId] = v.checkinTime; });
  const out = [];
  for (const o of orgs || []) {
    if (o.id === excluirId || o.excluido) continue;
    if (vereditos && vereditos[o.id] && vereditos[o.id] !== "Rentável visitar") continue; // análise carregada: só quem vale visita
    if (kCid && chaveCid(o.addr?.city_name || o.addr?.city) !== kCid) continue;     // só a cidade onde o vendedor está
    const g = plocs?.[o.id]; if (!g || g.lat == null) continue;
    const km = hav(origem.lat, origem.lng, +g.lat, +g.lng); if (!kCid && km > raioKm) continue;   // sem cidade: raio (reserva)
    const r = (rfv && (rfv.byCnpj?.[k14(o.cnpj)] || rfv.byOrg?.[o.id])) || null;
    const fat12m = +r?.fat12m || 0; if (!(fat12m > 0)) continue;              // só quem já compra (potencial comprovado)
    const k = classeDe(fat12m / 12, prem);
    const uv = ult[o.id] ? diaCba(Date.parse(ult[o.id])) : null; const dSem = uv ? diffDias(hoje, uv) : null;
    if (dSem != null && dSem < Math.min(k.max, 15)) continue;                    // visitado há pouco
    const nivel = RFV_ORDEM[r?.rfv] ?? 9;
    out.push({ org: o, km, dSem, classe: k.c, recompra: r?.status || null, rfv: r?.rfv || null, nivel });
  }
  return out.sort((a, b) => (a.nivel - b.nivel) || (a.km - b.km)).slice(0, max);
}

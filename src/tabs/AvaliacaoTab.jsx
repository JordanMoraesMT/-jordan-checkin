// TeamCheck v139 — Avaliação de rota (coaching de campo), SÓ ADMINISTRADOR.
// Ficha 2024 do Jordan + melhorias 2026 (avaliacaoModelo.js), indicadores objetivos do próprio TeamCheck no dia e nos
// 30 dias anteriores, leitura do comportamento, plano de desenvolvimento (GROW) e histórico com evolução.
// Dados: D1 crm_avaliacao_rota pelo agendor-proxy v16 (/api/crm/avaliacoes-rota, só admin).
import { useEffect, useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { S, API, USERS, toLocalDate, todayLocal, jornadaDia, dedupVisitas, minDiaCba, PC, solidoDe } from "../lib";
import { DateField } from "../components";
import { idealDia, addDias } from "../jornadaIdeal";
import { MODELO, ETAPAS, ITENS, DIRECIONA, FAIXAS, faixaPorNota, faixaPorPontos, calcular, leitura } from "../avaliacaoModelo";

const nrm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const pad = (n) => String(n).padStart(2, "0");
const hhmm = (m) => (m == null ? "—" : `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}`);
const hm = (m) => (m == null ? "—" : `${Math.floor(m / 60)}h${pad(Math.round(m % 60))}`);
const ddmmaa = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const pct = (x) => (x == null ? "—" : `${Math.round(x)}%`);
const corFaixa = (f) => (f ? S[f.cor] : S.ts);

async function apiAval(token, method, q = "", body) {
  const r = await fetch(API + "/api/crm/avaliacoes-rota" + q, { method, cache: "no-store", headers: { "X-Session": token, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || "HTTP " + r.status);
  return d;
}

// indicadores objetivos do TeamCheck: o dia avaliado × média dos 30 dias anteriores (dias com visita)
function indicadores(visits, nome, data) {
  const vs = dedupVisitas((visits || []).filter((v) => v && v.checkinTime && v.checkoutTime && (!v.taskType || v.taskType === "VISITA") && nrm(v.userName) === nrm(nome)));
  const por = {};
  vs.forEach((v) => { const d = toLocalDate(v.checkinTime); (por[d] = por[d] || []).push(v); });
  const est = (l, d) => {
    if (!l || !l.length) return { visitas: 0 };
    const sr = [...l].sort((a, b) => new Date(a.checkinTime) - new Date(b.checkinTime));
    const dur = sr.map((v) => (new Date(v.checkoutTime) - new Date(v.checkinTime)) / 60000).filter((m) => m > 0 && m <= 240);
    return { visitas: l.length, tempoMedio: dur.length ? dur.reduce((a, b) => a + b, 0) / dur.length : null,
      pctNota: l.filter((v) => String(v.note || "").trim().length >= 10).length / l.length,
      pctVenda: l.filter((v) => v.sale && Number(String(v.sale.value || "").replace(/\./g, "").replace(",", ".")) > 0).length / l.length,
      primeiro: minDiaCba(sr[0].checkinTime), jornada: jornadaDia(sr).liquida, ideal: idealDia(d).min };
  };
  const dia = est(por[data], data);
  const dias = []; for (let s = addDias(data, -30); s < data; s = addDias(s, 1)) if (por[s]) dias.push(est(por[s], s));
  const m = (f) => { const v = dias.map(f).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const base = dias.length ? { dias: dias.length, visitasDia: m((d) => d.visitas), tempoMedio: m((d) => d.tempoMedio), pctNota: m((d) => d.pctNota), pctVenda: m((d) => d.pctVenda), primeiro: m((d) => d.primeiro), jornada: m((d) => d.jornada) } : null;
  return { dia, base, pdvsDoDia: (por[data] || []).slice().sort((a, b) => new Date(a.checkinTime) - new Date(b.checkinTime)) };
}

const fichaNova = (vend, data) => ({ modelo: MODELO, vendedor: vend, data, regiao: "", pdvs: [], resp: {}, fortes: "", desenvolver: "", obsPdv: "", obsVend: "",
  grow: { meta: "", realidade: "", opcoes: "", acao: "", prazo: "" }, proxima: "", ciente: "" });

const card = { background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "12px 14px", marginBottom: 14 , boxShadow: "var(--card-shadow)"};
const rotulo = { fontSize: 11, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: S.ts, margin: "0 0 6px" };
const inp = { width: "100%", padding: "7px 9px", border: `1px solid ${S.inpBdr}`, borderRadius: "var(--r-ctl)", background: S.inp, color: S.txt, fontSize: 13 };
const btn = (prim) => ({ padding: "7px 14px", borderRadius: "var(--r-ctl)", border: prim ? "none" : `1px solid ${S.inpBdr}`, background: prim ? S.sol.pri : S.card, color: prim ? "#fff" : S.txt, fontSize: 13, fontWeight: 600, cursor: "pointer" });
const RESP = [["s", "Sim"], ["n", "Não"], ["na", "N/A"]];
const corResp = { s: S.sol.acc, n: S.sol.dng, na: "#5A6B7C" };

function Barra({ nome, v }) {
  const f = faixaPorNota(v);
  return <div style={{ display: "grid", gridTemplateColumns: "minmax(110px,160px) 1fr 44px", gap: 8, alignItems: "center", margin: "4px 0" }}>
    <span style={{ fontSize: 13, color: S.t2 }}>{nome}</span>
    <div style={{ height: 10, background: S.track, borderRadius:"var(--r-pill)", overflow: "hidden" }}><div style={{ width: `${v == null ? 0 : Math.max(2, v)}%`, height: "100%", background: f ? solidoDe(S[f.cor]) : S.ts }} /></div>
    <b style={{ fontSize: 13, textAlign: "right", color: S.txt, fontVariantNumeric: "tabular-nums" }}>{pct(v)}</b>
  </div>;
}

export function AvaliacaoTab({ token, user, visits, allOrgs }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [ficha, setFicha] = useState(null); // edição
  const [fVend, setFVend] = useState("todos");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [aba, setAba] = useState("dia"); // PDV em edição ("dia" = itens do dia)
  const [buscaPdv, setBuscaPdv] = useState("");
  const [confirmaExc, setConfirmaExc] = useState(false);

  const vendedores = useMemo(() => USERS.filter((u) => u.id !== user?.id).concat(USERS.filter((u) => u.id === user?.id)), [user]);
  const carregar = () => { setErro(""); apiAval(token, "GET").then((d) => setLista((d.avaliacoes || []).map((a) => { let j = {}; try { j = JSON.parse(a.json || "{}"); } catch {} return { ...a, j }; }))).catch((e) => { setErro(e.message); setLista([]); }); };
  useEffect(carregar, [token]); // eslint-disable-line

  const calc = useMemo(() => (ficha ? calcular(ficha.pdvs, ficha.resp) : null), [ficha]);
  const ind = useMemo(() => (ficha ? indicadores(visits, ficha.vendedor.nome, ficha.data) : null), [ficha?.vendedor?.nome, ficha?.data, visits]); // eslint-disable-line
  const anterior = useMemo(() => (ficha && lista ? lista.filter((a) => a.vendedor_id === ficha.vendedor.id && a.id !== ficha.id && a.data < ficha.data).sort((a, b) => b.data.localeCompare(a.data))[0] : null), [ficha, lista]);
  const leit = useMemo(() => (calc ? leitura(calc, ind) : []), [calc, ind]);

  const upd = (f) => setFicha((x) => ({ ...x, ...(typeof f === "function" ? f(x) : f) }));
  const marcar = (itemId, k, v) => upd((x) => { const r = { ...(x.resp[itemId] || {}) }; if (r[k] === v || v === "") delete r[k]; else r[k] = v; return { resp: { ...x.resp, [itemId]: r } }; });
  const ciclo = (itemId, k) => { const atual = (ficha.resp[itemId] || {})[k] || ""; const prox = { "": "s", s: "n", n: "na", na: "" }[atual]; marcar(itemId, k, prox || ""); };

  // PDVs sugeridos: check-ins do vendedor no dia avaliado
  const sugerirPdvs = (f) => {
    const i = indicadores(visits, f.vendedor.nome, f.data);
    const vistos = new Set();
    return i.pdvsDoDia.filter((v) => { const k = String(v.orgId); if (vistos.has(k)) return false; vistos.add(k); return true; })
      .slice(0, 15).map((v) => ({ k: "o" + v.orgId, orgId: v.orgId, nome: v.orgName || "?", hora: minDiaCba(v.checkinTime), foco: false }));
  };
  const nova = () => {
    const v = vendedores[0]; const f = fichaNova({ id: v.id, nome: v.n }, todayLocal());
    f.pdvs = sugerirPdvs(f); setFicha(f); setAba(f.pdvs[0] ? f.pdvs[0].k : "dia"); setMsg(""); setConfirmaExc(false);
  };
  const abrir = (a) => { const f = { ...fichaNova({ id: a.vendedor_id, nome: a.vendedor_nome }, a.data), ...a.j, id: a.id, avaliador_nome: a.avaliador_nome }; setFicha(f); setAba(f.pdvs?.[0]?.k || "dia"); setMsg(""); setConfirmaExc(false); };
  const trocarVendOuData = (patch) => upd((x) => { const f = { ...x, ...patch }; const temResp = Object.values(x.resp || {}).some((r) => Object.keys(r).length); return temResp ? patch : { ...patch, pdvs: sugerirPdvs(f) }; });

  const salvar = async () => {
    if (!ficha) return; setSalvando(true); setMsg("");
    const f1 = faixaPorNota(calc.nota);
    const json = { ...ficha, indicadores: ind ? { dia: ind.dia, base: ind.base } : null, resultado: { nota: calc.nota, etapas: calc.etapas, pontos2024: calc.pontos2024, blindagem: calc.blindagem, leitura: leit } };
    delete json.id; delete json.avaliador_nome;
    try {
      const d = await apiAval(token, "POST", "", { id: ficha.id, vendedor_id: ficha.vendedor.id, vendedor_nome: ficha.vendedor.nome, data: ficha.data, regiao: ficha.regiao, modelo: MODELO,
        nota: calc.nota == null ? null : Math.round(calc.nota * 10) / 10, pontos_2024: calc.pontos2024, faixa: f1 ? f1.nome : null, proxima_em: ficha.proxima || null, ciente_em: ficha.ciente || null, json });
      upd({ id: d.id }); setMsg("Avaliação salva."); carregar();
    } catch (e) { setMsg("Não salvou: " + e.message); }
    setSalvando(false);
  };
  const excluir = async () => { try { await apiAval(token, "DELETE", "?id=" + ficha.id); setFicha(null); carregar(); } catch (e) { setMsg("Não excluiu: " + e.message); } };

  // ───────────── impressão / PDF ─────────────
  const imprimir = () => {
    const f = ficha, c = calc, fx = faixaPorNota(c.nota), f24 = faixaPorPontos(c.pontos2024);
    const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
    const cel = (v) => (v === "s" ? "✓" : v === "n" ? "X" : v === "na" ? "N/A" : "");
    const cab = f.pdvs.map((p, i) => `<th title="${esc(p.nome)}">${i + 1}${p.foco ? "*" : ""}</th>`).join("");
    const linhas = ETAPAS.map((e) => ITENS.filter((it) => it.etapa === e.id).map((it, j, arr) => {
      const r = f.resp[it.id] || {}, st = c.porItem[it.id];
      const cols = it.dia ? `<td colspan="${Math.max(1, f.pdvs.length)}" class="c">${cel(r.dia)}</td>` : f.pdvs.map((p) => `<td class="c">${cel(r[p.k])}</td>`).join("");
      return `<tr>${j === 0 ? `<td rowspan="${arr.length}" class="et">${esc(e.nome)}</td>` : ""}<td>${esc(it.txt)}${it.novo ? ' <i class="nv">novo</i>' : ""}</td>${cols}<td class="c">${st.exec == null ? "—" : Math.round(st.exec * 100) + "%"}</td><td class="c">${it.orig ? (st.pts ?? "—") : ""}</td></tr>`;
    }).join("")).join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Avaliação de rota — ${esc(f.vendedor.nome)} — ${ddmmaa(f.data)}</title>
<style>body{font-family:"Segoe UI",system-ui,sans-serif;color:#0B2538;margin:18px;font-size:11px}h1{font-size:16px;margin:0 0 2px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#4C6B82;margin:14px 0 6px;border-bottom:1px solid #C6DCEB;padding-bottom:3px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #9EC4DC;padding:3px 5px;vertical-align:top}th{background:#E3EEF5;font-size:10px}.c{text-align:center;white-space:nowrap}.et{font-weight:700;writing-mode:horizontal-tb;width:80px;background:#F3F8FB}.nv{color:#0578A6;font-size:9px}
.kv{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.kv div{border:1px solid #C6DCEB;padding:5px}.kv b{display:block;font-size:14px}.txt{white-space:pre-wrap;border:1px solid #C6DCEB;padding:6px;min-height:28px}.duas{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ass{margin-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:30px}.ass div{border-top:1px solid #0B2538;padding-top:3px;text-align:center}
@page{size:A4 landscape;margin:10mm}</style></head><body>
<h1>Jordan Representações — Avaliação de rota (coaching de campo)</h1>
<div>Vendedor: <b>${esc(f.vendedor.nome)}</b> · Data: <b>${ddmmaa(f.data)}</b> · Região: ${esc(f.regiao || "—")} · Avaliador: ${esc(f.avaliador_nome || user?.name || "")} · Modelo ${MODELO}</div>
<h2>Resultado</h2><div class="kv"><div>Nota da rota<b>${pct(c.nota)}</b>${esc(fx ? fx.nome : "")}</div><div>Pontuação ficha 2024 (15–75)<b>${c.pontos2024 ?? "incompleta"}</b>${esc(f24 ? f24.nome : "")}</div>
${ETAPAS.map((e) => `<div>${esc(e.nome)}<b>${pct(c.etapas[e.id])}</b></div>`).join("")}<div>PDVs blindados<b>${c.blindagem.filter((b) => b.blindado).length} / ${c.blindagem.filter((b) => b.blindado != null).length}</b></div></div>
<h2>PDVs</h2><div>${f.pdvs.map((p, i) => `${i + 1}. ${esc(p.nome)}${p.hora != null ? " (" + hhmm(p.hora) + ")" : ""}${p.foco ? " * foco blindagem" : ""}`).join(" · ") || "—"}</div>
<h2>Ficha</h2><table><thead><tr><th>Etapa</th><th>Atividade</th>${cab || "<th>Dia</th>"}<th>Execução</th><th>Pts 2024</th></tr></thead><tbody>${linhas}</tbody></table>
<h2>Leitura do comportamento</h2><div class="txt">${leit.map(esc).join("\n")}</div>
<div class="duas"><div><h2>Pontos fortes</h2><div class="txt">${esc(f.fortes)}</div></div><div><h2>Pontos a desenvolver</h2><div class="txt">${esc(f.desenvolver)}</div></div>
<div><h2>Observações no PDV</h2><div class="txt">${esc(f.obsPdv)}</div></div><div><h2>Observações sobre o vendedor</h2><div class="txt">${esc(f.obsVend)}</div></div></div>
<h2>Plano de desenvolvimento (GROW)</h2><div class="duas"><div><b>Objetivo</b><div class="txt">${esc(f.grow.meta)}</div></div><div><b>Realidade</b><div class="txt">${esc(f.grow.realidade)}</div></div>
<div><b>Opções</b><div class="txt">${esc(f.grow.opcoes)}</div></div><div><b>Ação (o quê, quem, até quando)</b><div class="txt">${esc(f.grow.acao)}${f.grow.prazo ? "\nPrazo: " + ddmmaa(f.grow.prazo) : ""}</div></div></div>
<div>Próxima avaliação: <b>${ddmmaa(f.proxima)}</b> · Feedback apresentado ao vendedor em: <b>${ddmmaa(f.ciente)}</b></div>
<div class="ass"><div>Vendedor</div><div>Supervisor</div></div>
<p style="color:#4C6B82;margin-top:10px">Marcação: ✓ realizado · X não realizado · N/A não se aplica (conta como realizado). Item 2024: 5 = ponto forte, 1 = ponto a desenvolver ("X" ≥ realizados). Blindado = no máximo um "X" nas questões de leitura de loja e exposição. * = PDV foco de blindagem.</p>
<script>window.onload=()=>setTimeout(()=>window.print(),200)</script></body></html>`;
    const w = window.open("", "_blank"); if (!w) { setMsg("O navegador bloqueou a janela de impressão."); return; }
    w.document.open(); w.document.write(html); w.document.close();
  };

  // ───────────── LISTA / HISTÓRICO ─────────────
  if (!ficha) {
    const l = (lista || []).filter((a) => fVend === "todos" || String(a.vendedor_id) === fVend);
    const ult90 = l.filter((a) => a.data >= addDias(todayLocal(), -90));
    const media = ult90.length ? ult90.reduce((s, a) => s + (a.nota || 0), 0) / ult90.length : null;
    const porVend = {}; (lista || []).forEach((a) => { (porVend[a.vendedor_nome] = porVend[a.vendedor_nome] || []).push(a); });
    const datas = [...new Set((lista || []).map((a) => a.data))].sort();
    const serie = datas.map((d) => { const o = { d: ddmmaa(d).slice(0, 5) }; Object.entries(porVend).forEach(([n, as]) => { const a = as.find((x) => x.data === d); if (a) o[n] = a.nota; }); return o; });
    const vencidas = (lista || []).filter((a) => a.proxima_em && a.proxima_em < todayLocal() && !(lista || []).some((b) => b.vendedor_id === a.vendedor_id && b.data > a.data));
    return <div data-avaliacao>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <button type="button" onClick={nova} style={btn(true)}>Nova avaliação</button>
        <select value={fVend} onChange={(e) => setFVend(e.target.value)} style={{ ...inp, width: "auto", minWidth: 180 }} aria-label="Vendedor">
          <option value="todos">Toda a equipe</option>{vendedores.map((u) => <option key={u.id} value={String(u.id)}>{u.n}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: S.ts, fontStyle: "italic" }}>Só administradores veem esta tela.</span>
      </div>
      {erro && <div style={{ ...card, borderLeft: `3px solid ${S.sol.dng}`, color: S.txt }}><b>Não carregou as avaliações.</b> <i style={{ color: S.ts }}>{erro}</i></div>}
      {vencidas.length > 0 && <div style={{ ...card, borderLeft: `3px solid ${S.sol.gold}` }}><b>Reavaliação vencida</b> <i style={{ color: S.ts }}>— {vencidas.map((a) => `${a.vendedor_nome} (prevista para ${ddmmaa(a.proxima_em)})`).join(", ")}</i></div>}
      <div className="jc-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(160px,100%),1fr))", gap: 14, marginBottom: 14 }}>
        {[["Avaliações (90 dias)", ult90.length], ["Nota média (90 dias)", pct(media)], ["Última nota", l[0] ? pct(l[0].nota) : "—"], ["Última avaliação", l[0] ? ddmmaa(l[0].data) : "—"]].map(([k, v]) =>
          <div key={k} style={{ ...card, marginBottom: 0, borderTop: `3px solid ${S.sol.pri}` }}><div style={rotulo}>{k}</div><div style={{ fontSize: 22, fontWeight: 700, color: S.txt, fontVariantNumeric: "tabular-nums" }}>{v}</div></div>)}
      </div>
      {serie.length > 1 && <div style={card}>
        <div style={rotulo}>Evolução da nota da rota</div>
        <div style={{ height: 220 }}><ResponsiveContainer><LineChart data={serie} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--border-subtle)" vertical={false} /><XAxis dataKey="d" tick={{ fontSize: 11, fill: "var(--text-muted)" }} /><YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
          <Tooltip contentStyle={{ background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--r-ctl)", fontSize: 12 }} formatter={(v) => pct(v)} /><Legend wrapperStyle={{ fontSize: 12 }} />
          {Object.keys(porVend).map((n, i) => <Line key={n} type="monotone" dataKey={n} stroke={PC[i % PC.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls />)}
        </LineChart></ResponsiveContainer></div>
      </div>}
      <div style={card}>
        <div style={rotulo}>Histórico</div>
        {lista === null ? <p style={{ color: S.ts }}>Carregando…</p> : !l.length ? <p style={{ color: S.ts, fontStyle: "italic" }}>Nenhuma avaliação ainda. Use "Nova avaliação" no dia em que acompanhar a rota.</p> :
          <div className="jc-rola-x" style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
            <thead><tr>{["Data", "Vendedor", "Nota", "Faixa", "Ficha 2024", "PDVs", "Próxima", "Avaliador"].map((h) => <th key={h} style={{ textAlign: "left", padding: "6px 8px", fontSize: 11, color: S.ts }}>{h}</th>)}</tr></thead>
            <tbody>{l.map((a) => { const fx = faixaPorNota(a.nota); return <tr key={a.id} onClick={() => abrir(a)} style={{ cursor: "pointer", borderTop: `1px solid ${S.brd}` }}>
              <td style={{ padding: "6px 8px", fontWeight: 600, color: S.txt }}><button type="button" onClick={(e) => { e.stopPropagation(); abrir(a); }} style={{ background: "none", border: 0, padding: 0, color: S.pl, fontWeight: 600, cursor: "pointer", font: "inherit" }}>{ddmmaa(a.data)}</button></td>
              <td style={{ padding: "6px 8px", color: S.txt }}>{a.vendedor_nome}</td>
              <td style={{ padding: "6px 8px", fontWeight: 700, color: S.txt, fontVariantNumeric: "tabular-nums" }}>{pct(a.nota)}</td>
              <td style={{ padding: "6px 8px" }}><span style={{ fontSize: 11, padding: "2px 6px", borderRadius: "var(--r-tag)", background: corFaixa(fx) + "22", color: corFaixa(fx), fontWeight: 600 }}>{a.faixa || "—"}</span></td>
              <td style={{ padding: "6px 8px", color: S.t2, fontVariantNumeric: "tabular-nums" }}>{a.pontos_2024 ?? "—"}</td>
              <td style={{ padding: "6px 8px", color: S.t2 }}>{(a.j.pdvs || []).length}</td>
              <td style={{ padding: "6px 8px", color: a.proxima_em && a.proxima_em < todayLocal() ? S.dng : S.t2 }}>{ddmmaa(a.proxima_em)}</td>
              <td style={{ padding: "6px 8px", color: S.ts }}>{a.avaliador_nome || "—"}</td>
            </tr>; })}</tbody></table></div>}
      </div>
      <div style={{ ...card, background: "var(--bg-surface-subtle)" }}>
        <div style={rotulo}>Como a nota é calculada</div>
        <div style={{ fontSize: 13, color: S.t2, lineHeight: 1.5 }}>
          Cada atividade é marcada por PDV (Sim, Não ou N/A — N/A conta como realizado, como na ficha 2024). A <b>nota da rota</b> é a média da execução de todas as atividades (0 a 100%).
          A <b>pontuação da ficha 2024</b> (15 a 75) usa só os 15 itens originais: 5 quando os "não" são menos que os realizados, 1 quando não.
          Faixas: {FAIXAS.slice().reverse().map((f) => `${f.nome} (${f.pts ? "≥ " + f.pts + " pts / " + Math.round(f.min) + "%" : "abaixo"})`).join(" · ")}.
          <br /><i>Itens marcados como "novo" vieram dos aprendizados da Juvina (base comercial e conferência de pedidos) e das ferramentas do TeamCheck.</i>
        </div>
      </div>
    </div>;
  }

  // ───────────── FICHA ─────────────
  const f = ficha, c = calc, fx = faixaPorNota(c.nota), f24 = faixaPorPontos(c.pontos2024);
  const pdvAtual = f.pdvs.find((p) => p.k === aba);
  const itensAba = ITENS.filter((it) => (aba === "dia" ? it.dia : !it.dia));
  const chave = aba === "dia" ? "dia" : aba;
  const fortes = ITENS.filter((it) => c.porItem[it.id].exec != null && c.porItem[it.id].exec >= 0.8);
  const fracos = ITENS.filter((it) => c.porItem[it.id].exec != null && c.porItem[it.id].exec < 0.5).sort((a, b) => c.porItem[a.id].exec - c.porItem[b.id].exec);
  const orgsBusca = buscaPdv.trim().length >= 2 ? (allOrgs || []).filter((o) => nrm((o.nickname || "") + " " + o.name + " " + (o.city || "")).includes(nrm(buscaPdv))).slice(0, 8) : [];
  const addPdv = (o) => { if (f.pdvs.some((p) => String(p.orgId) === String(o.id)) || f.pdvs.length >= 15) return; const p = { k: "o" + o.id, orgId: o.id, nome: o.nickname || o.name, hora: null, foco: false }; upd({ pdvs: [...f.pdvs, p] }); setBuscaPdv(""); setAba(p.k); };
  const remPdv = (k) => upd((x) => { const resp = {}; Object.entries(x.resp).forEach(([i, r]) => { const { [k]: _, ...rest } = r; resp[i] = rest; }); return { pdvs: x.pdvs.filter((p) => p.k !== k), resp }; });
  const tudoSim = () => upd((x) => { const resp = { ...x.resp }; itensAba.forEach((it) => { const r = { ...(resp[it.id] || {}) }; if (!r[chave]) r[chave] = "s"; resp[it.id] = r; }); return { resp }; });
  const sugerirTextos = () => upd((x) => ({
    fortes: x.fortes || fortes.map((it) => "• " + it.txt.replace(/\?$/, "")).join("\n"),
    desenvolver: x.desenvolver || fracos.map((it) => "• " + it.txt.replace(/\?$/, "")).join("\n"),
    grow: { ...x.grow, realidade: x.grow.realidade || leit.join("\n"), opcoes: x.grow.opcoes || fracos.slice(0, 3).map((it) => "• " + DIRECIONA[it.id]).join("\n") },
  }));
  const ia = ind?.dia, ib = ind?.base;

  return <div data-avaliacao>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
      <button type="button" onClick={() => setFicha(null)} style={btn(false)}>← Avaliações</button>
      <span style={{ flex: 1 }} />
      {msg && <span style={{ fontSize: 12, color: msg.startsWith("Não") ? S.dng : S.acc }}>{msg}</span>}
      <button type="button" onClick={imprimir} style={btn(false)}>Imprimir / PDF</button>
      <button type="button" onClick={salvar} disabled={salvando} style={btn(true)}>{salvando ? "Salvando…" : "Salvar avaliação"}</button>
    </div>

    {/* cabeçalho */}
    <div style={card}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,100%),1fr))", gap: 10 }}>
        <label><div style={rotulo}>Vendedor</div>
          <select value={String(f.vendedor.id)} onChange={(e) => { const u = vendedores.find((x) => String(x.id) === e.target.value); trocarVendOuData({ vendedor: { id: u.id, nome: u.n } }); }} style={inp}>
            {vendedores.map((u) => <option key={u.id} value={String(u.id)}>{u.n}</option>)}</select></label>
        <div><div style={rotulo}>Data da rota</div><DateField value={f.data} onChange={(d) => trocarVendOuData({ data: d })} today={todayLocal()} style={{ width: "100%" }} /></div>
        <label><div style={rotulo}>Região / cidades</div><input value={f.regiao} onChange={(e) => upd({ regiao: e.target.value })} placeholder="Ex.: Cuiabá Norte, Várzea Grande" style={inp} /></label>
        <div><div style={rotulo}>Avaliador</div><div style={{ fontSize: 14, color: S.txt, padding: "7px 0" }}>{f.avaliador_nome || user?.name}</div></div>
      </div>
    </div>

    {/* PDVs */}
    <div style={card}>
      <div style={rotulo}>PDVs da rota ({f.pdvs.length})</div>
      {!f.pdvs.length && <p style={{ fontSize: 13, color: S.ts, fontStyle: "italic", margin: "0 0 8px" }}>Nenhum check-in de {f.vendedor.nome} em {ddmmaa(f.data)}. Inclua os PDVs acompanhados pela busca.</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {f.pdvs.map((p, i) => { const b = c.blindagem.find((x) => x.k === p.k); return <div key={p.k} style={{ display: "flex", alignItems: "center", gap: 6, border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", padding: "4px 6px 4px 10px", background: S.card, maxWidth: "100%" }}>
          <span style={{ fontSize: 13, color: S.txt, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><b>{i + 1}.</b> {p.nome}{p.hora != null && <i style={{ color: S.ts }}> {hhmm(p.hora)}</i>}</span>
          {b && b.blindado != null && <span style={{ fontSize: 11, fontWeight: 600, padding: "1px 5px", borderRadius: "var(--r-tag)", background: (b.blindado ? S.acc : S.dng) + "22", color: b.blindado ? S.acc : S.dng }}>{b.blindado ? "blindado" : "exposto"}</span>}
          <label className="jc-caixa" title="PDV foco de blindagem" style={{ fontSize: 11, color: S.ts, gap: 3 }}><input type="checkbox" checked={!!p.foco} onChange={(e) => upd((x) => ({ pdvs: x.pdvs.map((q) => (q.k === p.k ? { ...q, foco: e.target.checked } : q)) }))} />foco</label>
          <button type="button" onClick={() => remPdv(p.k)} aria-label={"Tirar " + p.nome} style={{ border: 0, background: "none", color: S.ts, cursor: "pointer", padding: "0 4px" }}>×</button>
        </div>; })}
      </div>
      <div style={{ position: "relative", maxWidth: 420 }}>
        <input value={buscaPdv} onChange={(e) => setBuscaPdv(e.target.value)} placeholder="Incluir PDV acompanhado (nome, cidade)" style={inp} aria-label="Buscar PDV" />
        {orgsBusca.length > 0 && <div style={{ position: "absolute", zIndex: 20, left: 0, right: 0, top: "100%", background: S.card, border: `1px solid ${S.bdrForte}`, borderRadius: "var(--r-card)", boxShadow: "var(--shadow-dropdown)" }}>
          {orgsBusca.map((o) => <button type="button" key={o.id} onClick={() => addPdv(o)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", border: 0, borderRadius: 0, background: "transparent", color: S.txt, fontSize: 13, cursor: "pointer" }}>{o.nickname || o.name} <i style={{ color: S.ts }}>{o.city}</i></button>)}
        </div>}
      </div>
    </div>

    {/* marcação */}
    <div style={card}>
      <div style={rotulo}>Ficha — marque o que o vendedor fez</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }} role="tablist">
        <button type="button" role="tab" aria-selected={aba === "dia"} onClick={() => setAba("dia")} style={{ ...btn(aba === "dia"), padding: "6px 12px" }}>Itens do dia</button>
        {f.pdvs.map((p, i) => <button type="button" role="tab" key={p.k} aria-selected={aba === p.k} onClick={() => setAba(p.k)} style={{ ...btn(aba === p.k), padding: "6px 12px", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i + 1}. {p.nome}</button>)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <span style={{ fontSize: 13, color: S.t2 }}>{aba === "dia" ? "Avaliados uma vez na rota." : <>PDV: <b style={{ color: S.txt }}>{pdvAtual?.nome}</b></>}</span>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={tudoSim} style={{ ...btn(false), fontSize: 12, padding: "5px 10px" }}>Marcar os vazios como Sim</button>
      </div>
      {(aba === "dia" || pdvAtual) ? ETAPAS.map((e) => { const its = itensAba.filter((it) => it.etapa === e.id); if (!its.length) return null; return <div key={e.id} style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: S.pl, margin: "6px 0 4px" }}>{e.nome}</div>
        {its.map((it) => { const v = (f.resp[it.id] || {})[chave] || ""; return <div key={it.id} data-item={it.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "7px 0", borderTop: `1px solid ${S.brd}` }}>
          <div style={{ flex: "1 1 280px", minWidth: 0, fontSize: 13.5, color: S.txt, lineHeight: 1.35 }}>
            <span style={{ fontSize: 11, color: S.ts, marginRight: 6 }}>{it.passo}</span>{it.txt}
            {it.novo && <span style={{ fontSize: 11, fontWeight: 600, marginLeft: 6, padding: "1px 5px", borderRadius: "var(--r-tag)", background: S.pri + "1c", color: S.pl }}>novo</span>}
            {it.blind && <span style={{ fontSize: 11, marginLeft: 6, color: S.ts, fontStyle: "italic" }}>blindagem</span>}
          </div>
          <div style={{ display: "flex", gap: 4 }} role="group" aria-label={"Resposta: " + it.id}>
            {RESP.map(([k, l]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => marcar(it.id, chave, k)} style={{ minWidth: 52, padding: "6px 8px", borderRadius: "var(--r-ctl)", fontSize: 13, fontWeight: 600, cursor: "pointer",
              border: `1px solid ${v === k ? corResp[k] : S.inpBdr}`, background: v === k ? corResp[k] : S.card, color: v === k ? "#fff" : S.t2 }}>{l}</button>)}
          </div>
        </div>; })}
      </div>; }) : <p style={{ color: S.ts }}>Escolha um PDV.</p>}

      {/* matriz como a ficha em papel (toque na célula para trocar) */}
      <div style={{ ...rotulo, marginTop: 14 }}>Visão da ficha {f.pdvs.length > 0 && <i style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>— toque na célula para trocar (Sim → Não → N/A → vazio)</i>}</div>
      <p className="jc-dica-rola">Deslize a tabela para o lado para ver todas as colunas →</p>
      <div className="jc-rola-x" style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 360 + f.pdvs.length * 40 }}>
          <thead><tr><th style={{ textAlign: "left", padding: "4px 6px", fontSize: 11, color: S.ts }}>Atividade</th>{f.pdvs.map((p, i) => <th key={p.k} title={p.nome} style={{ fontSize: 11, color: S.ts, padding: "4px 2px", width: 40 }}>{i + 1}{p.foco ? "*" : ""}</th>)}<th style={{ fontSize: 11, color: S.ts, padding: "4px 6px" }}>Exec.</th><th style={{ fontSize: 11, color: S.ts, padding: "4px 6px" }}>2024</th></tr></thead>
          <tbody>{ITENS.map((it) => { const r = f.resp[it.id] || {}, st = c.porItem[it.id]; return <tr key={it.id} style={{ borderTop: `1px solid ${S.brd}` }}>
            <td style={{ padding: "4px 6px", fontSize: 12, color: S.t2, maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={it.txt}><b style={{ color: S.txt }}>{it.id}</b> {it.passo}</td>
            {it.dia ? <td colSpan={Math.max(1, f.pdvs.length)} style={{ textAlign: "center" }}><Cel v={r.dia} onClick={() => ciclo(it.id, "dia")} largo /></td>
              : f.pdvs.map((p) => <td key={p.k} style={{ textAlign: "center", padding: 1 }}><Cel v={r[p.k]} onClick={() => ciclo(it.id, p.k)} /></td>)}
            <td style={{ padding: "4px 6px", fontSize: 12, textAlign: "right", fontVariantNumeric: "tabular-nums", color: st.exec == null ? S.ts : st.exec >= 0.8 ? S.acc : st.exec < 0.5 ? S.dng : S.gold }}>{st.exec == null ? "—" : Math.round(st.exec * 100) + "%"}</td>
            <td style={{ padding: "4px 6px", fontSize: 12, textAlign: "center", color: S.t2 }}>{it.orig ? (st.pts ?? "—") : ""}</td>
          </tr>; })}</tbody>
        </table>
      </div>
    </div>

    {/* resultado */}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(320px,100%),1fr))", gap: 14, alignItems: "start" }}>
      <div style={{ ...card, borderTop: `3px solid ${fx ? solidoDe(S[fx.cor]) : S.sol.pri}` }} data-resultado>
        <div style={rotulo}>Resultado</div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "baseline" }}>
          <div><div style={rotulo}>Nota da rota · {ITENS.length} itens</div><div style={{ fontSize: 30, fontWeight: 700, color: S.txt, fontVariantNumeric: "tabular-nums" }} data-nota>{pct(c.nota)}</div><div style={{ fontSize: 13, fontWeight: 600, color: corFaixa(fx) }}>{fx ? fx.nome : "Marque a ficha"}</div>{fx && <i style={{ fontSize: 12, color: S.ts }}>{fx.acao}. {fx.txt}</i>}</div>
          <div><div style={rotulo}>Ficha 2024 · 15 itens</div><div style={{ fontSize: 20, fontWeight: 700, color: S.txt }} data-pontos2024>{c.pontos2024 ?? "—"}<span style={{ fontSize: 12, color: S.ts, fontWeight: 400 }}> / 75</span></div>
            <i style={{ fontSize: 12, color: S.ts }}>{c.pontos2024 == null ? `faltam ${c.faltam2024.length} itens originais` : f24?.nome}</i></div>
        </div>
        <div style={{ marginTop: 10 }}>{ETAPAS.map((e) => <Barra key={e.id} nome={e.nome} v={c.etapas[e.id]} />)}</div>
        {anterior && <div style={{ marginTop: 10, fontSize: 12.5, color: S.t2 }}>Comparado com {ddmmaa(anterior.data)} ({pct(anterior.nota)}):{" "}
          {ETAPAS.map((e) => { const a = anterior.j?.resultado?.etapas?.[e.id], b = c.etapas[e.id]; if (a == null || b == null) return null; const d = Math.round(b - a); return <span key={e.id} style={{ marginRight: 10, whiteSpace: "nowrap" }}>{e.nome} <b style={{ color: d > 0 ? S.acc : d < 0 ? S.dng : S.ts }}>{d > 0 ? "+" : ""}{d}</b></span>; })}</div>}
      </div>
      <div style={card} data-leitura>
        <div style={rotulo}>Leitura do comportamento</div>
        <ul style={{ margin: "0 0 8px 18px", padding: 0, fontSize: 13.5, color: S.txt, lineHeight: 1.45 }}>{leit.map((t, i) => <li key={i} style={{ marginBottom: 4 }}>{t}</li>)}</ul>
        {fracos.length > 0 && <><div style={rotulo}>Direcionamento (o que treinar)</div>
          {fracos.slice(0, 5).map((it) => <div key={it.id} style={{ borderLeft: `3px solid ${S.sol.gold}`, padding: "4px 8px", margin: "0 0 6px", fontSize: 13, color: S.t2 }}><b style={{ color: S.txt }}>{it.id} · {it.passo}</b> <i>({Math.round(c.porItem[it.id].exec * 100)}%)</i><br />{DIRECIONA[it.id]}</div>)}</>}
      </div>
    </div>

    {/* indicadores objetivos */}
    <div style={card} data-indicadores>
      <div style={rotulo}>Indicadores do TeamCheck — {ddmmaa(f.data)} × média dos 30 dias anteriores{ib ? ` (${ib.dias} dias com visita)` : ""}</div>
      {!ia?.visitas ? <p style={{ fontSize: 13, color: S.ts, fontStyle: "italic" }}>Sem check-in de {f.vendedor.nome} nesse dia.</p> :
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(150px,100%),1fr))", gap: 8 }}>
          {[["Visitas", ia.visitas, ib?.visitasDia != null ? ib.visitasDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : null], ["Tempo médio no PDV", ia.tempoMedio != null ? Math.round(ia.tempoMedio) + " min" : "—", ib?.tempoMedio != null ? Math.round(ib.tempoMedio) + " min" : null],
            ["Com anotação útil", pct(ia.pctNota * 100), ib ? pct(ib.pctNota * 100) : null], ["Com venda registrada", pct(ia.pctVenda * 100), ib ? pct(ib.pctVenda * 100) : null],
            ["1º check-in", hhmm(ia.primeiro), ib?.primeiro != null ? hhmm(ib.primeiro) : null], ["Jornada × ideal", `${hm(ia.jornada)} / ${hm(ia.ideal)}`, ib?.jornada != null ? hm(ib.jornada) : null]].map(([k, v, b]) =>
            <div key={k} style={{ border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "8px 10px" }}><div style={{ fontSize: 11, color: S.ts }}>{k}</div><div style={{ fontSize: 17, fontWeight: 700, color: S.txt, fontVariantNumeric: "tabular-nums" }}>{v}</div>{b != null && <i style={{ fontSize: 11.5, color: S.ts }}>média: {b}</i>}</div>)}
        </div>}
    </div>

    {/* feedback e PDI */}
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ ...rotulo, margin: 0 }}>Feedback e plano de desenvolvimento</div><span style={{ flex: 1 }} />
        <button type="button" onClick={sugerirTextos} style={{ ...btn(false), fontSize: 12, padding: "5px 10px" }}>Preencher com a leitura da ficha</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(280px,100%),1fr))", gap: 10 }}>
        {[["fortes", "Pontos fortes"], ["desenvolver", "Pontos a desenvolver"], ["obsPdv", "Observações no PDV"], ["obsVend", "Observações sobre o vendedor"]].map(([k, l]) =>
          <label key={k}><div style={rotulo}>{l}</div><textarea value={f[k]} onChange={(e) => upd({ [k]: e.target.value })} rows={4} style={{ ...inp, resize: "vertical" }} /></label>)}
      </div>
      <div style={{ ...rotulo, marginTop: 12 }}>Plano de desenvolvimento (GROW)</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(280px,100%),1fr))", gap: 10 }}>
        {[["meta", "Objetivo — o que muda até a próxima avaliação"], ["realidade", "Realidade — o que a rota mostrou"], ["opcoes", "Opções — caminhos e treinos"], ["acao", "Ação — o quê, quem, até quando"]].map(([k, l]) =>
          <label key={k}><div style={{ fontSize: 12, color: S.t2, marginBottom: 4 }}>{l}</div><textarea value={f.grow[k]} onChange={(e) => upd((x) => ({ grow: { ...x.grow, [k]: e.target.value } }))} rows={3} style={{ ...inp, resize: "vertical" }} /></label>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,100%),1fr))", gap: 10, marginTop: 10 }}>
        <div><div style={rotulo}>Prazo da ação</div><DateField value={f.grow.prazo} onChange={(d) => upd((x) => ({ grow: { ...x.grow, prazo: d } }))} today={todayLocal()} placeholder="Prazo" style={{ width: "100%" }} /></div>
        <div><div style={rotulo}>Próxima avaliação</div><DateField value={f.proxima} onChange={(d) => upd({ proxima: d })} today={todayLocal()} placeholder="Data" style={{ width: "100%" }} /></div>
        <div><div style={rotulo}>Feedback apresentado ao vendedor em</div><DateField value={f.ciente} onChange={(d) => upd({ ciente: d })} today={todayLocal()} placeholder="Data" style={{ width: "100%" }} /></div>
      </div>
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 20 }}>
      <button type="button" onClick={salvar} disabled={salvando} style={btn(true)}>{salvando ? "Salvando…" : "Salvar avaliação"}</button>
      <button type="button" onClick={imprimir} style={btn(false)}>Imprimir / PDF</button>
      <span style={{ flex: 1 }} />
      {f.id && (confirmaExc ? <><span style={{ fontSize: 13, color: S.t2 }}>Excluir esta avaliação?</span><button type="button" onClick={excluir} style={{ ...btn(false), color: S.dng, borderColor: S.dng }}>Sim, excluir</button><button type="button" onClick={() => setConfirmaExc(false)} style={btn(false)}>Cancelar</button></>
        : <button type="button" onClick={() => setConfirmaExc(true)} style={{ ...btn(false), color: S.dng }}>Excluir</button>)}
    </div>
  </div>;
}

function Cel({ v, onClick, largo }) {
  const t = v === "s" ? "✓" : v === "n" ? "X" : v === "na" ? "N/A" : "";
  return <button type="button" onClick={onClick} aria-label={t || "vazio"} style={{ width: largo ? "100%" : 36, height: 26, padding: 0, borderRadius: "var(--r-tag)", fontSize: 11, fontWeight: 700, cursor: "pointer",
    border: `1px solid ${v ? corResp[v] : S.inpBdr}`, background: v ? corResp[v] : "transparent", color: v ? "#fff" : S.ts }}>{t}</button>;
}

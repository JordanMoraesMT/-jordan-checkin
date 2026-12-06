// TeamCheck — Aba CRM (v14)
// CRM próprio: histórico de atividades, contatos, fotos/arquivos da loja e GPS.
// Fonte de verdade: D1 (via Worker do Dashboard). Agendor segue como espelho.
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Sparkles, ListFilter, CalendarPlus, Target, Unlink, Search, ArrowLeft, MapPin, Phone, MessageCircle, Mail, Users2, FileText, Camera, Paperclip, Trash2, RefreshCw, ExternalLink, BarChart3, Pencil, StickyNote, Handshake, PhoneCall, Send, Clock, Building2, Plus, X, Download, Navigation, Star, Calendar, Check, Headset, SlidersHorizontal, Link2, Tag } from "lucide-react";
import {CARGOS, cargosDe, CANAIS, S, CC, fT, fD, fD1, gps, sL, sS, CATS, USERS, crmFire, csv, txtCel, todayLocal, normBusca, toLocalDate, marcasCadastro, chaveMarca, HOMES, fixMojibake, SECTORS } from "../lib";
import { SearchSelect, MultiSelect, DateField, TarefaModal, ColunasMenu, ColFiltro } from "../components";
import { otimizar } from "./PlanejarRota";
import { EtqChips, EtqModal, etqDosContatos, etqTodas, porContato, PARA_TRANSMITIR } from "../etiquetas";
import { etiquetasCat } from "../lib";
import { cnpjLimpo, cnpjChave, cnpjFormatoOk, cnpjMascara } from "../cnpj.js";

const DASH = "https://dashboard.jordanmt.com";
const TIPOS = [
  { id: "NOTA",     l: "Nota",     I: StickyNote,    c: "#8C80C4" },
  { id: "VISITA",   l: "Visita",   I: MapPin,        c: "#2A9D8F" },
  { id: "LIGACAO",  l: "Ligação",  I: PhoneCall,     c: "#168ABF" },
  { id: "WHATSAPP", l: "WhatsApp", I: MessageCircle, c: "#4FA872" },
  { id: "EMAIL",    l: "E-mail",   I: Mail,          c: "#B98A4A" },
  { id: "REUNIAO",  l: "Reunião",  I: Handshake,     c: "#B5718E" },
  { id: "PROPOSTA", l: "Proposta", I: FileText,      c: "#C8964E" },
];
const tipoDe = (id) => TIPOS.find(t => t.id === id) || TIPOS[0];
const soDig = (x) => String(x || "").replace(/\D/g, "");
const fCnpj = (c) => cnpjMascara(cnpjChave(c)); // v141: máscara também para CNPJ com letras
const fCep = (c) => { const d = soDig(c); return d.length === 8 ? d.slice(0, 5) + "-" + d.slice(5) : (c || ""); };

// ─── Planilhas de EMPRESAS — padrão único: CNPJ é SEMPRE a 1ª coluna ───
const COLS_IMP = ["CNPJ", "Nome Fantasia", "Razão Social", "Grupo", "UF", "Cidade", "Bairro", "Endereço", "CEP", "Categoria", "Canal", "Responsável", "Telefone", "E-mail"];
const COLS_EMP = [...COLS_IMP.slice(0, 12), "Contato Principal", "Cargo", "Telefone", "E-mail", "Pessoa 2", "Telefone 2", "Pessoa 3", "Telefone 3", "Pessoa 4", "Telefone 4", "Última visita", "Visitado por", "Última compra", "Marcas que compra", "Prospecção"];
const norm = (s) => String(s || "").replace(/^\uFEFF/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
// Parser de CSV que respeita aspas — casa com o export (delimitador ; e aspas)
function parseCSVEmp(text) {
  const linhas = String(text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.length);
  if (!linhas.length) return [];
  const pv = (linhas[0].match(/;/g) || []).length, vg = (linhas[0].match(/,/g) || []).length;
  const dl = pv >= vg ? ";" : ",";
  return linhas.map(linha => {
    const out = []; let cur = "", inQ = false;
    for (let i = 0; i < linha.length; i++) { const ch = linha[i];
      if (inQ) { if (ch === '"') { if (linha[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
      else { if (ch === '"') inQ = true; else if (ch === dl) { out.push(cur); cur = ""; } else cur += ch; }
    }
    out.push(cur); return out.map(x => x.trim());
  });
}
const fDH = (iso) => { // datetime do D1 -> Cuiabá (aceita "YYYY-MM-DD HH:MM:SS" UTC ou ISO com fuso)
  try { const s = String(iso); const temFuso = /[zZ]$|[+\-]\d{2}:?\d{2}$/.test(s.slice(10)); const d = new Date(temFuso ? s : (s.replace(" ", "T") + "Z")); if (isNaN(d)) return s; return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Cuiaba" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Cuiaba" }); } catch { return String(iso); }
};

// fetch autenticado por sessão (mesma sessão do proxy) — JSON
async function crm(token, path, opts = {}) {
  const headers = { "X-Session": token, ...(opts.headers || {}) };
  if (opts.body && !(opts.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const r = await fetch(DASH + path, { ...opts, headers, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.erro) throw new Error(d.erro || d.detalhe || ("HTTP " + r.status));
  return d;
}

// v86: GRUPO de lojas — vincular contatos de uma loja às demais lojas do mesmo grupo (mesma pessoa em várias lojas)
const grupoDe = o => ((o?.grupo || "").replace("Grupo: ", "")).trim();
const lojasDoGrupo = (org, allOrgs) => { const g = normBusca(grupoDe(org)).trim(); if (!g || !org) return [];
  return (allOrgs || []).filter(o => o.id !== org.id && normBusca(grupoDe(o)).trim() === g); };
async function vincularNoGrupo(token, contatos, lojas, onProg) { let ok = 0, falhas = 0, i = 0; const tot = contatos.length * lojas.length;
  for (const c of contatos) for (const l of lojas) { i++; onProg && onProg(i, tot);
    if (Number(c.org_id) === Number(l.id)) continue;
    try { await crm(token, "/api/crm/contato-vincular", { method: "POST", body: JSON.stringify({ contato_id: c.id, org_id: l.id, cnpj: cnpjLimpo(l.cnpj) || null }) }); ok++; }
    catch (e) { if (!/já pertence/.test(e.message || "")) falhas++; } }
  return { ok, falhas }; }
const confirmaGrupo = (nomes, lojas, g) => confirm(`Vincular ${nomes} às ${lojas.length} outras lojas do grupo "${g}"?\n\n${lojas.slice(0, 12).map(l => "• " + (l.nickname || l.name)).join("\n")}${lojas.length > 12 ? `\n… e mais ${lojas.length - 12}` : ""}\n\nÉ a MESMA pessoa em todas: editar os dados dela em qualquer loja atualiza todas.`);

// comprime imagem no aparelho antes do upload (máx 1600px, webp)
function comprime(file) {
  return new Promise((res) => {
    if (!file.type.startsWith("image/")) return res(file);
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1600; let { width: w, height: h } = img;
      if (w > max || h > max) { const k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      cv.toBlob((b) => { URL.revokeObjectURL(url); if (!b || b.size >= file.size) return res(file);
        res(new File([b], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" })); }, "image/webp", 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
}

const Crd = ({ children, style }) => <div style={{ background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "12px 14px", marginBottom: 14, ...style , boxShadow: "var(--card-shadow)"}}>{children}</div>;
const Chip = ({ on, onClick, children }) => <button type="button" aria-pressed={!!on} onClick={onClick} style={{ border: `1px solid ${on ? S.txt : S.inpBdr}`, background: on ? S.txt : "transparent", color: on ? S.bg : S.t2, borderRadius: "var(--r-ctl)", height: 36, padding: "0 13px", fontSize: 13, fontWeight: on ? 600 : 400, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>{children}</button>;
const inp = { width: "100%", boxSizing: "border-box", background: "var(--inp)", border: `1px solid ${S.inpBdr}`, borderRadius: "var(--r-ctl)", padding: "10px 12px", fontSize: 15, color: S.txt };

// ─────────────────────────────────────────────────────────────
//  Card de atividade (timeline — mesmo desenho do início do Agendor)
// ─────────────────────────────────────────────────────────────
function AtvCard({ a, onOrg, onDel, canDel, onFinish }) {
  // v74: linha do histórico — tipo + quando + quem + texto; sem faixa de cabeçalho
  const t = tipoDe(a.tipo);
  const isTask = a.origem === "tarefa"; const done = !!a.concluida;
  const atrasada = isTask && !done && a.due_em && a.due_em.slice(0, 10) < todayLocal();
  const remoto = a.origem === "teamcheck" && a.tipo !== "NOTA";
  return (<Crd style={{ padding: "11px 12px" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <t.I size={15} color={t.c} style={{ flexShrink: 0 }} />
      <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: S.txt, flex: 1, minWidth: 0 }}>{t.l}
        {a.origem === "checkout" && <span style={{ fontWeight: 400, color: S.ts }}> · check-out</span>}
        {remoto && <span style={{ fontWeight: 400, color: S.ts }}> · a distância</span>}
        {isTask && <span style={{ fontWeight: 600, color: done ? S.ok : atrasada ? S.dng : S.gold }}> · {done ? "tarefa feita" : atrasada ? "tarefa atrasada" : "tarefa"}</span>}
        <span style={{ fontWeight: 400, color: S.ts }}> · {(a.user_nome || "—").split(" ")[0]}</span></p>
      <span className="num" style={{ fontSize: 11.5, color: S.ts, flexShrink: 0 }}>{fDH(a.criado_em)}</span>
      {canDel && <button onClick={() => onDel(a)} aria-label="Excluir atividade" style={{ background: "transparent", border: "none", padding: 4, cursor: "pointer", display: "flex" }}><Trash2 size={14} color="var(--t4)" /></button>}
    </div>
    {a.org_nome && onOrg && <button onClick={() => onOrg(a)} style={{ background: "transparent", border: "none", padding: 0, margin: "4px 0 0 23px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, color: S.pl, fontSize: 13, fontWeight: 600, textAlign: "left" }}><Building2 size={12} />{a.org_nome}</button>}
    <p style={{ margin: "5px 0 0 23px", fontSize: 14.5, color: S.txt, lineHeight: 1.45, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{a.texto}</p>
    {isTask && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: "10px 0 0 23px", flexWrap: "wrap" }}>
      {a.due_em ? <span className="num" style={{ fontSize: 12, color: done ? S.ts : atrasada ? S.dng : S.gold }}>prazo {fD(a.due_em)} {fT(a.due_em)}</span> : <span />}
      <button onClick={() => !done && onFinish && onFinish(a)} disabled={done || !onFinish} title={done ? "Tarefa finalizada" : "Marcar como finalizada"} style={{ display: "flex", alignItems: "center", gap: 8, height: 38, background: "transparent", border: `1px solid ${done ? S.ok : S.inpBdr}`, borderRadius: "var(--r-ctl)", padding: "0 12px", cursor: done ? "default" : (onFinish ? "pointer" : "default") }}>
        <span style={{ width: 17, height: 17, borderRadius: "var(--r-check)", border: `1.5px solid ${done ? S.ok : S.inpBdr}`, background: done ? S.ok : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>{done && <Check size={12} color="#fff" strokeWidth={3} />}</span>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: done ? S.ok : S.t2 }}>{done ? "Finalizada" : "Finalizar"}</span>
      </button>
    </div>}
  </Crd>);
}

// ─────────────────────────────────────────────────────────────
//  Tela do cliente — cabeçalho + Histórico | Contatos | Fotos | Dados
// ─────────────────────────────────────────────────────────────
function ClienteCRM({ org, token, user, visits, plocs, onBack, onEdit, onPerson, rfv, onCrmChange, backLabel, onRemoto, allOrgs, prospDe, onProspFim, onIris }) {
  const [sub, setSub] = useState("hist");
  const [info, setInfo] = useState(null);           // /api/crm/cliente
  const [atvs, setAtvs] = useState([]); const [ldA, setLdA] = useState(false);
  const [ctts, setCtts] = useState([]); const [ldC, setLdC] = useState(false);
  const [arqs, setArqs] = useState([]); const [ldF, setLdF] = useState(false);
  const [thumbs, setThumbs] = useState({});         // id -> objectURL
  const [msg, setMsg] = useState("");
  const cnpjN = cnpjLimpo(org.cnpj);
  const idQS = `org_id=${org.id}${cnpjN ? `&cnpj=${cnpjN}` : ""}`;

  const carregaInfo = async () => { try { const d = await crm(token, `/api/crm/cliente?${cnpjN ? "cnpj=" + cnpjN : "org_id=" + org.id}`); setInfo(d); } catch (e) { setInfo({ erro: e.message }); } };
  const carregaAtvs = async () => { setLdA(true); try {
    // Histórico COMPLETO do cliente (sem filtro de data). limit alto p/ nunca truncar.
    const r1 = await crm(token, `/api/crm/atividades?org_id=${org.id}&limit=1000`);
    let lista = r1.atividades || [];
    if (cnpjN) { try { const r2 = await crm(token, `/api/crm/atividades?cnpj=${cnpjN}&limit=1000`); const ids = new Set(lista.map(a => a.id)); lista = [...lista, ...(r2.atividades || []).filter(a => !ids.has(a.id))]; } catch {} }
    lista.sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || "") || b.id - a.id);
    setAtvs(lista);
  } catch (e) { setMsg("Histórico: " + e.message); } setLdA(false); };
  // v118: etiquetas das pessoas (chips) + janela de edição
  const [etqMap, setEtqMap] = useState(() => new Map()); const [etqAlvo, setEtqAlvo] = useState(null);
  useEffect(() => { let ok = true; const ids = (ctts || []).map(c => c.id).filter(Boolean);
    etqDosContatos(token, ids).then(l => { if (ok) setEtqMap(porContato(l)); }).catch(() => { if (ok) setEtqMap(new Map()); });
    return () => { ok = false; }; }, [ctts]); // eslint-disable-line
  const carregaCtts = async () => { setLdC(true); try { const d = await crm(token, `/api/crm/contatos?${idQS}`); setCtts(d.contatos || []); } catch (e) { setMsg("Contatos: " + e.message); } setLdC(false); };
  const carregaArqs = async () => { setLdF(true); try { const d = await crm(token, `/api/crm/arquivos?${idQS}`); setArqs(d.arquivos || []); } catch (e) { setMsg("Arquivos: " + e.message); } setLdF(false); };
  useEffect(() => { setMsg(""); carregaInfo(); carregaAtvs(); carregaCtts(); carregaArqs(); }, [org.id]);

  // thumbs das fotos (fetch autenticado -> objectURL)
  useEffect(() => { let vivo = true; (async () => {
    for (const a of arqs.filter(x => x.tipo === "foto" && !thumbs[x.id])) {
      try { const r = await fetch(`${DASH}/api/crm/arquivo?id=${a.id}`, { headers: { "X-Session": token } });
        if (!r.ok) continue; const b = await r.blob(); if (!vivo) return;
        setThumbs(p => ({ ...p, [a.id]: URL.createObjectURL(b) }));
      } catch {} }
  })(); return () => { vivo = false; }; }, [arqs]);

  // ── composer do histórico ──
  const [nTipo, setNTipo] = useState("NOTA"); const [nTxt, setNTxt] = useState(""); const [espelha, setEspelha] = useState(true); const [salvando, setSalvando] = useState(false);
  const [nUsers, setNUsers] = useState(() => [String(user?.id)]);// responsáveis do registro (igual à Agenda)
  const salvaAtv = async () => { if (!nTxt.trim() || salvando) return; if (!nUsers.length) { alert("Escolha ao menos um responsável."); return; } setSalvando(true); setMsg("");
    try {
      for (const uid of nUsers) { const U = USERS.find(u => String(u.id) === String(uid));
        await crm(token, "/api/crm/atividades", { method: "POST", body: JSON.stringify({ org_id: org.id, cnpj: cnpjN || null, org_nome: org.nickname || org.name, tipo: nTipo, texto: nTxt.trim(), user_id: Number(uid) || null, user_nome: U ? U.n : null }) }); }
      setNTxt(""); carregaAtvs(); onCrmChange && onCrmChange();
    } catch (e) { setMsg("Erro ao salvar: " + e.message); }
    setSalvando(false); };
  const delAtv = async (a) => { if (!confirm("Excluir esta atividade do CRM?")) return; try { await crm(token, `/api/crm/atividades?id=${a.id}`, { method: "DELETE" }); setAtvs(p => p.filter(x => x.id !== a.id)); } catch (e) { alert("Erro: " + e.message); } };

  // ── contatos ──
  const cttVazio = { nome: "", cargo: "", telefone: "", whatsapp: "", email: "", obs: "" };
  const [cttForm, setCttForm] = useState(null); // null | {..., id?}
  const salvaCtt = async () => { const f = cttForm; if (!f?.nome?.trim()) return alert("Informe o nome.");
    try {
      if (f.id) await crm(token, "/api/crm/contatos", { method: "PUT", body: JSON.stringify(f) });
      else await crm(token, "/api/crm/contatos", { method: "POST", body: JSON.stringify({ ...f, org_id: org.id, cnpj: cnpjN || null }) });
      setCttForm(null); carregaCtts();
    } catch (e) { alert("Erro: " + e.message); } };
  const delCtt = async (c) => {
    const aviso = c.vinculado
      ? `EXCLUIR ${c.nome} do CRM?\n\nEsta pessoa está VINCULADA a mais de uma empresa — excluir some com ela de TODAS.\nSe você só quer tirá-la desta loja, use o botão (dourado).`
      : `Excluir o contato ${c.nome} do CRM?\n\nPara só tirá-lo desta empresa (mantendo em Pessoas), use o botão (dourado).`;
    if (!confirm(aviso)) return;
    try { await crm(token, `/api/crm/contatos?id=${c.id}`, { method: "DELETE" }); carregaCtts(); } catch (e) { alert("Erro: " + e.message); } };
  const desvProprio = async (c) => { if (!confirm(`Tirar ${c.nome} desta empresa?\n\nO contato NÃO é excluído do CRM — só perde o vínculo com a empresa (fica em Pessoas, sem empresa).`)) return; try { await crm(token, "/api/crm/contato-desvincular", { method: "PUT", body: JSON.stringify({ id: c.id }) }); carregaCtts(); } catch (e) { alert("Erro: " + e.message); } };
  // v42: vincular pessoa JÁ EXISTENTE (rede com comprador único — editar uma vez reflete em todas as lojas)
  const [vincBusca, setVincBusca] = useState(null); // null | "" | texto
  const [vincRes, setVincRes] = useState([]); const [vincLo, setVincLo] = useState(false);
  useEffect(() => { if (vincBusca === null || vincBusca.trim().length < 2) { setVincRes([]); return; }
    const t = setTimeout(async () => { setVincLo(true);
      try { const d = await crm(token, "/api/crm/contatos-todos?limit=5000"); const q = normBusca(vincBusca.trim());
        setVincRes((d.contatos || []).filter(c => c.id && !ctts.some(x => x.id === c.id) && normBusca([c.nome, c.cargo, c.org_nome, c.empresa, c.telefone, c.whatsapp, c.email].filter(Boolean).join(" ")).includes(q)).slice(0, 10));
      } catch (e) { setVincRes([]); }
      setVincLo(false); }, 300);
    return () => clearTimeout(t); }, [vincBusca, ctts]);
  const vincular = async (c) => { try { await crm(token, "/api/crm/contato-vincular", { method: "POST", body: JSON.stringify({ contato_id: c.id, org_id: org.id, cnpj: cnpjN || null }) }); setVincBusca(null); carregaCtts(); } catch (e) { alert("Erro: " + (e.body || e.message)); } };
  const lojasG = useMemo(() => lojasDoGrupo(org, allOrgs), [org, allOrgs]);
  const [grpMsg, setGrpMsg] = useState("");
  const vincGrupo = async (lista) => { if (!lista.length || !lojasG.length) return;
    if (!confirmaGrupo(lista.length === 1 ? lista[0].nome : `os ${lista.length} contatos desta loja`, lojasG, grupoDe(org))) return;
    const r = await vincularNoGrupo(token, lista, lojasG, (i, t) => setGrpMsg(`Vinculando ${i} de ${t}…`));
    setGrpMsg(`Pronto: ${lista.length} contato(s) nas ${lojasG.length} lojas do grupo${r.falhas ? ` · ${r.falhas} falha(s)` : ""}.`); carregaCtts(); };
  const desvincular = async (c) => { if (!confirm(`Desvincular ${c.nome} desta empresa? (a pessoa continua nas demais)`)) return; try { await crm(token, `/api/crm/contato-vincular?contato_id=${c.id}&org_id=${org.id}`, { method: "DELETE" }); carregaCtts(); } catch (e) { alert("Erro: " + e.message); } };

  // ── arquivos/fotos ──
  const fotoRef = useRef(); const arqRef = useRef(); const [subindo, setSubindo] = useState("");
  // v41: vários arquivos de uma vez · v42: após o envio abre o campo de DESCRIÇÃO de cada um
  const [descrevendo, setDescrevendo] = useState(null); // null | [{id, nome, descricao}]
  const upload = async (files) => { const lista = Array.from(files || []).filter(Boolean); if (!lista.length) return; setMsg("");
    let falhas = 0; const enviados = [];
    for (let i = 0; i < lista.length; i++) { const file = lista[i];
      setSubindo(lista.length > 1 ? `${i + 1}/${lista.length} — ${file.name}` : file.name);
      try { const f = await comprime(file);
        const fd = new FormData(); fd.append("file", f, f.name); fd.append("org_id", String(org.id)); if (cnpjN) fd.append("cnpj", cnpjN);
        const d = await crm(token, "/api/crm/arquivos", { method: "POST", body: fd });
        if (d && d.id) enviados.push({ id: d.id, nome: f.name, descricao: "" });
      } catch (e) { falhas++; setMsg(`Upload de ${file.name}: ` + e.message); }
    }
    setSubindo(""); carregaArqs();
    if (falhas && lista.length > 1) setMsg(`${lista.length - falhas} de ${lista.length} enviados — ${falhas} falharam.`);
    if (enviados.length) setDescrevendo(enviados); };
  const salvaDescricoes = async () => { const itens = descrevendo || [];
    for (const it of itens) { if ((it.descricao || "").trim()) { try { await crm(token, "/api/crm/arquivos", { method: "PUT", body: JSON.stringify({ id: it.id, descricao: it.descricao.trim() }) }); } catch (e) { alert("Descrição de " + it.nome + ": " + e.message); } } }
    setDescrevendo(null); carregaArqs(); };
  const editaDescricao = async (a) => { const nova = prompt("Descrição do arquivo:", a.descricao || ""); if (nova === null) return;
    try { await crm(token, "/api/crm/arquivos", { method: "PUT", body: JSON.stringify({ id: a.id, descricao: nova.trim() }) }); carregaArqs(); } catch (e) { alert("Erro: " + e.message); } };
  const delArq = async (a) => { if (!confirm(`Excluir ${a.nome}?`)) return; try { await crm(token, `/api/crm/arquivos?id=${a.id}`, { method: "DELETE" }); setArqs(p => p.filter(x => x.id !== a.id)); } catch (e) { alert("Erro: " + e.message); } };
  const baixaArq = async (a) => { try { const r = await fetch(`${DASH}/api/crm/arquivo?id=${a.id}`, { headers: { "X-Session": token } }); const b = await r.blob(); const u = URL.createObjectURL(b); const el = document.createElement("a"); el.href = u; el.download = a.nome || "arquivo"; el.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); } catch (e) { alert("Erro: " + e.message); } };
  const [preview, setPreview] = useState(null);
  // v42: navegação entre fotos pelas setas do teclado (e botões na tela)
  // v70: fotos/arquivos agrupados por ENVIO — mesmo autor e pausa de no máx. 3 min entre um arquivo e o próximo
  //      (no D1, um envio grava os arquivos com 1–7 s de diferença; envios distintos ficam a minutos/dias)
  const lotes = useMemo(() => {
    const ms = s => { const t = String(s || ""); return new Date(/[zZ]$|[+-]\d\d:\d\d$/.test(t) ? t : t.replace(" ", "T") + "Z").getTime() || 0; };
    const asc = [...arqs].sort((a, b) => ms(a.criado_em) - ms(b.criado_em) || a.id - b.id);
    const out = []; let cur = null;
    for (const a of asc) { const t = ms(a.criado_em), u = a.user_nome || "";
      if (cur && cur.user === u && t - cur.ult <= 3 * 60 * 1000) { cur.itens.push(a); cur.ult = t; cur.fim = a.criado_em; }
      else { cur = { id: a.id, user: u, ini: a.criado_em, fim: a.criado_em, ult: t, itens: [a] }; out.push(cur); } }
    return out.reverse(); // envio mais recente primeiro
  }, [arqs]);
  const fotosOrd = useMemo(() => lotes.flatMap(l => l.itens.filter(a => a.tipo === "foto")), [lotes]);
  // Histórico = atividades + envios de fotos, numa linha do tempo só
  const chaveT = s => String(s || "").replace("T", " ").slice(0, 19);
  const linhaTempo = useMemo(() => [...atvs.map(a => ({ k: "a" + a.id, t: chaveT(a.criado_em), a })), ...lotes.map(l => ({ k: "l" + l.id, t: chaveT(l.fim), l }))]
    .sort((x, y) => y.t.localeCompare(x.t)), [atvs, lotes]);
  const blocoLote = (l, naAbaFotos) => { const fotos = l.itens.filter(a => a.tipo === "foto"), outros = l.itens.filter(a => a.tipo !== "foto");
    const pl = (n, s) => `${n} ${s}${n > 1 ? "s" : ""}`;
    // v142 — cópia do pedido gravada pela Juvina (crm_arquivo.tipo = 'pedido') ganha rótulo próprio
    const nPed = outros.filter(a => a.tipo === "pedido").length, nArq = outros.length - nPed;
    const partes = [fotos.length && (nPed || nArq ? pl(fotos.length, "foto") : `${pl(fotos.length, "foto")} da loja`), nPed && (nPed > 1 ? `${nPed} cópias de pedido` : "cópia do pedido"), nArq && pl(nArq, "arquivo")].filter(Boolean);
    const tit = partes.length > 1 ? partes.slice(0, -1).join(", ") + " e " + partes[partes.length - 1] : (partes[0] || "");
    return (<Crd key={"lote" + l.id} style={{ padding: "11px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {fotos.length ? <Camera size={15} color={S.pl} style={{ flexShrink: 0 }} /> : <Paperclip size={15} color={S.pl} style={{ flexShrink: 0 }} />}
        <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: S.txt, flex: 1, minWidth: 0 }}>{tit.charAt(0).toUpperCase() + tit.slice(1)}<span style={{ fontWeight: 400, color: S.ts }}> · {(l.user || "—").split(" ")[0]}</span></p>
        <span className="num" style={{ fontSize: 11.5, color: S.ts, flexShrink: 0 }}>{fDH(l.ini)}</span>
      </div>
      <div style={{ padding: "8px 0 0 23px" }}>
        {!naAbaFotos && <button onClick={() => setSub("arq")} style={{ background: "transparent", border: "none", padding: 0, margin: "0 0 8px", color: S.pl, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Ver em Fotos e arquivos</button>}
        {fotos.length > 0 && <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          {fotos.map(a => <div key={a.id} style={{ flexShrink: 0, width: naAbaFotos ? 130 : 104 }}>
            <div style={{ position: "relative", borderRadius: "var(--r-card)", overflow: "hidden", border: `1px solid ${S.brd}`, background: S.cl, width: naAbaFotos ? 130 : 104, height: naAbaFotos ? 130 : 104 }}>
              {thumbs[a.id] ? <img src={thumbs[a.id]} alt={a.nome} onClick={() => setPreview(a)} style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "pointer" }} /> : <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}><Camera size={20} color={S.td} /></div>}
              {naAbaFotos && <button onClick={() => delArq(a)} style={{ position: "absolute", top: 4, right: 4, width: 26, height: 26, borderRadius: "var(--r-ctl)", background: "rgba(0,0,0,0.5)", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Trash2 size={13} color="#fff" /></button>}
            </div>
            {(naAbaFotos || a.descricao) && <p onClick={() => naAbaFotos && editaDescricao(a)} title={naAbaFotos ? "Toque para editar a descrição" : ""} style={{ margin: "5px 1px 0", fontSize: 11, lineHeight: 1.35, color: a.descricao ? S.ts : S.td, cursor: naAbaFotos ? "pointer" : "default", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontStyle: a.descricao ? "normal" : "italic" }}>{a.descricao || "＋ descrição"}</p>}
          </div>)}
        </div>}
        {outros.map(a => <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: fotos.length ? `1px solid ${S.cl}` : "none" }}>
          <FileText size={18} color={S.pri} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: S.txt, wordBreak: "break-all" }}>{a.tipo === "pedido" && <span style={{ display: "inline-block", marginRight: 6, padding: "1px 7px", borderRadius: "var(--r-tag)", background: "var(--status-success-bg)", color: "var(--status-success-text)", fontSize: 11, fontWeight: 600, verticalAlign: "1px", wordBreak: "normal" }}>Pedido</span>}{a.nome}</p>
            {a.descricao && <p style={{ margin: "1px 0 0", fontSize: 11.5, color: S.ts }}>{a.descricao}</p>}
            <p style={{ margin: 0, fontSize: 11, color: S.td }}>{((a.tamanho || 0) / 1024).toFixed(0)} KB</p>
          </div>
          {naAbaFotos && <button onClick={() => editaDescricao(a)} title="Descrição" style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.cl, border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Pencil size={14} color={S.ts} /></button>}
          <button onClick={() => baixaArq(a)} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.pri + "22", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Download size={15} color={S.pl} /></button>
          {naAbaFotos && <button onClick={() => delArq(a)} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.dng + "18", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Trash2 size={14} color={S.dng} /></button>}
        </div>)}
      </div>
    </Crd>); };
  const navFoto = useCallback((delta) => { setPreview(p => { if (!p) return p; const i = fotosOrd.findIndex(x => x.id === p.id); if (i < 0) return p; const j = (i + delta + fotosOrd.length) % fotosOrd.length; return fotosOrd[j]; }); }, [fotosOrd]);
  useEffect(() => { if (!preview) return; const h = (e) => { if (e.key === "ArrowRight") { e.preventDefault(); navFoto(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); navFoto(-1); } else if (e.key === "Escape") setPreview(null); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [preview, navFoto]);

  // ── GPS ──
  const gpsD1 = info?.gps; const gpsKV = plocs?.[org.id];
  const gpsAtual = gpsD1 || gpsKV || null;
  const salvaGPS = async () => { try { const g = await gps();
      await crm(token, "/api/crm/gps", { method: "PUT", body: JSON.stringify({ org_id: org.id, cnpj: cnpjN || null, lat: g.lat, lng: g.lng, precisao: g.acc }) });
      carregaInfo(); alert(`GPS salvo (±${g.acc}m).`);
    } catch (e) { alert("GPS: " + (e.message || e)); } };

  // Agendar tarefa: cria tarefa com prazo no D1 (aparece na Agenda)
  const [agTask, setAgTask] = useState(false);
  const [agTipo, setAgTipo] = useState("VISITA"); const [agTxt, setAgTxt] = useState("");
  const [agData, setAgData] = useState(""); const [agHora, setAgHora] = useState("09:00"); const [agLo, setAgLo] = useState(false);
  const [agUsers, setAgUsers] = useState(() => [String(user?.id)]); // responsáveis (permite atribuir a outro)
  const salvaTarefa = async () => { if (!agTxt.trim() || !agData) { alert("Preencha descrição e data."); return; } if (!agUsers.length) { alert("Escolha ao menos um responsável."); return; } setAgLo(true);
    try {
      for (const uid of agUsers) { const U = USERS.find(u => String(u.id) === String(uid));
        await fetch(`${DASH}/api/crm/atividades`, { method: "POST", headers: { "X-Session": token, "Content-Type": "application/json" }, body: JSON.stringify({ org_id: org.id, cnpj: cnpjN || null, org_nome: org.nickname || org.name, tipo: agTipo, texto: agTxt, origem: "tarefa", due_em: `${agData}T${agHora}:00-04:00`, agendor_id: null, user_id: Number(uid) || null, user_nome: U ? U.n : null }) }).catch(() => {}); }
      alert("Tarefa agendada!"); setAgTask(false); setAgTxt(""); setAgData(""); onCrmChange && onCrmChange();
    } catch (e) { alert("Erro: " + (e.message || e)); } setAgLo(false); };
  const catCor = CC[org.cat] || S.ts;
  // Matriz RFV consolidada (mesma régua do Dashboard)
  const rfvInfo = useMemo(() => { if (!rfv) return null; const k = cnpjLimpo(org.cnpj); if (k && rfv.byCnpj[k.padStart(14, "0")]) return rfv.byCnpj[k.padStart(14, "0")]; return rfv.byOrg[org.id] || null; }, [rfv, org.id, org.cnpj]);
  const RFVC = { "Campeão": S.gold, "Leal": S.ok, "Em Crescimento": S.pri, "Em Risco": "#E76F51", "Inativo": S.td };
  const SRC_ = { "Em Dia": S.ok, "Momento de Recompra": S.gold, "Atrasado": S.dng };
  const ultimaVisita = useMemo(() => (visits || []).filter(v => v.orgId === org.id && v.checkoutTime).sort((a, b) => b.checkinTime.localeCompare(a.checkinTime))[0], [visits, org.id]);
  const subs = [["hist", "Histórico"], ["ctt", "Contatos"], ["arq", "Fotos e arquivos"], ["dados", "Dados"]];
  const infoContato = (
    <Crd>
      <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 800, color: S.txt }}>Informações para contato</p>
      {(org.addr?.street||org.addr?.city_name) && <p style={{ margin: "0 0 4px", fontSize: 12, color: S.ts, display:"flex", gap:6, alignItems:"flex-start" }}><MapPin size={13} style={{marginTop:2, flexShrink:0}}/>{[ [org.addr?.street, org.addr?.number].filter(Boolean).join(", "), org.addr?.district, [org.addr?.city_name||org.addr?.city, org.addr?.state].filter(Boolean).join("/"), org.addr?.zip && ("CEP " + fCep(org.addr.zip)) ].filter(Boolean).join(" · ")}</p>}
      {org.phone && <p style={{ margin: "0 0 4px", fontSize: 12, color: S.ts, display:"flex", gap:6, alignItems:"center" }}><Phone size={13}/>{org.phone}
        <a href={`https://wa.me/55${String(org.phone).replace(/\D/g,"")}`} target="_blank" rel="noreferrer" style={{color:S.ok, fontWeight:700, textDecoration:"none"}}>WhatsApp</a>
        <a href={`tel:${String(org.phone).replace(/\D/g,"")}`} style={{color:S.pl, fontWeight:700, textDecoration:"none"}}>Ligar</a></p>}
      {org.email && <p style={{ margin: 0, fontSize: 12, color: S.ts, display:"flex", gap:6, alignItems:"center" }}><Mail size={13}/><a href={`mailto:${org.email}`} style={{color:S.pl, textDecoration:"none"}}>{org.email}</a></p>}
      {!org.phone && !org.email && !(org.addr?.street||org.addr?.city_name) && <p style={{margin:0, fontSize:12, color:S.td}}>Sem contato no cadastro — use Editar para preencher.</p>}
    </Crd>);

  const PEND_PFX = "📌 Próxima visita: ";
  const pendAbertas = useMemo(() => atvs.filter(a => a.origem === "tarefa" && !a.concluida).map(a => { const t = String(a.texto || ""); const px = t.startsWith(PEND_PFX); return { ...a, proxima: px, txt: px ? t.slice(PEND_PFX.length) : t }; })
    .sort((a, b) => (b.proxima - a.proxima) || String(a.due_em || "9").localeCompare(String(b.due_em || "9"))), [atvs]);
  const finalizar = async (x) => { if (!confirm("Finalizar esta tarefa?")) return; try { await crm(token, "/api/crm/tarefa-concluir", { method: "PUT", body: JSON.stringify({ id: x.id }) }); setAtvs(p => p.map(y => y.id === x.id ? { ...y, concluida: 1 } : y)); onCrmChange && onCrmChange(); } catch (e) { alert("Erro: " + e.message); } };
  const diasDe = (iso) => { const d = new Date(iso); return isNaN(d) ? null : Math.max(0, Math.floor((Date.now() - d) / 86400000)); };
  const dVis = ultimaVisita ? diasDe(ultimaVisita.checkinTime) : null;
  const fato = (k, v, sub, cor) => <div style={{ padding: "12px 0" }}><dt style={{ fontSize: 12.5, color: S.t2 }}>{k}</dt><dd style={{ margin: "3px 0 0", fontSize: 19, fontWeight: 600, color: cor || S.txt }}>{v}</dd>{sub && <dd className="num" style={{ margin: "2px 0 0", fontSize: 11.5, color: S.ts }}>{sub}</dd>}</div>;
  const btnSec = { height: 44, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: "transparent", color: S.txt, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 14, cursor: "pointer", padding: "0 12px" };

  return (<div style={{ maxWidth: 980, margin: "0 auto" }}>
    <button onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "transparent", border: "none", color: S.pl, fontSize: 14, fontWeight: 600, height: 40, padding: "0 4px 0 0", cursor: "pointer" }}><ArrowLeft size={16} />{backLabel || "Voltar ao CRM"}</button>

    {/* Cabeçalho do cliente — v74: sem cartão, hierarquia por tipografia */}
    <header style={{ padding: "6px 0 14px" }}>
      <p style={{ margin: 0, fontSize: 12.5, color: S.t2, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {org.cat && <span style={{ color: catCor, fontWeight: 600 }}>{org.cat}</span>}{org.sector && <span>· {org.sector}</span>}{org.owner && <span>· resp. {org.owner.split(" ")[0]}</span>}
        {(org.ranking || 0) > 0 && <span style={{ color: S.gold }} aria-label={`${org.ranking} de 5`}>· {"".repeat(org.ranking)}</span>}
      </p>
      <h1 style={{ margin: "4px 0 0", fontSize: 26, fontWeight: 700, letterSpacing: "-.4px", lineHeight: 1.12, color: S.txt }}>{org.nickname || org.name}</h1>
      {org.legalName && org.legalName !== (org.nickname || org.name) && <p style={{ margin: "3px 0 0", fontSize: 13, color: S.t2 }}>{org.legalName}</p>}
      <p style={{ margin: "4px 0 0", fontSize: 14, color: S.t2 }}>{[org.addr?.district, [org.addr?.city_name || org.addr?.city, org.addr?.state].filter(Boolean).join("/")].filter(Boolean).join(" · ") || "—"}</p>
      <p className="num" style={{ margin: "3px 0 0", fontSize: 12, color: S.ts }}>{org.cnpj ? "CNPJ " + fCnpj(org.cnpj) : "sem CNPJ"}{org.products ? <span style={{ fontFamily: "Archivo, sans-serif" }}> · {String(org.products).split(",").map(m => m.trim()).filter(Boolean).join(", ")}</span> : null}</p>
    </header>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(150px,100%),1fr))", gap: 8, marginBottom: 8 }}>
      {onRemoto && <button onClick={() => onRemoto(org)} style={{ ...btnSec, background: S.sol.pri, border: "none", color: "#fff", fontWeight: 600 }}><Headset size={16} />Atender a distância</button>}
      <button onClick={() => setAgTask(v => !v)} aria-expanded={agTask} style={btnSec}><Calendar size={15} />Agendar tarefa</button>
    </div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
      {cnpjN && <button onClick={() => window.open(`${DASH}/?cliente=${cnpjN}`, "_blank", "noopener")} style={{ ...btnSec, height: 40, fontSize: 13.5 }}><BarChart3 size={15} />Dashboard</button>}
      {cnpjN && onIris && <button onClick={() => onIris(org)} title="Abrir a Íris já com este cliente" style={{ ...btnSec, height: 40, fontSize: 13.5 }}><Sparkles size={15} />Íris</button>}
      <button onClick={() => onEdit && onEdit(org)} style={{ ...btnSec, height: 40, fontSize: 13.5 }}><Pencil size={14} />Editar</button>
      <button onClick={() => onPerson && onPerson(org)} style={{ ...btnSec, height: 40, fontSize: 13.5 }}><Users2 size={14} />Pessoas</button>
    </div>

    <dl style={{ margin: "8px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(140px,100%),1fr))", columnGap: 16, borderTop: `1px solid ${S.brd}`, borderBottom: `1px solid ${S.brd}` }}>
      {fato("Última compra", rfvInfo && rfvInfo.dias != null ? `${rfvInfo.dias} dias` : "—", rfvInfo && rfvInfo.ultima ? fD(rfvInfo.ultima + "T12:00") : "sem compra no histórico")}
      {fato("Última visita", dVis != null ? (dVis === 0 ? "hoje" : `${dVis} dias`) : "nunca", ultimaVisita ? `${fD(ultimaVisita.checkinTime)} · ${(ultimaVisita.userName || "").split(" ")[0] || "—"}` : "sem check-in registrado", dVis == null ? S.dng : null)}
      {fato("Classe RFV", rfvInfo ? rfvInfo.rfv : "—", null, rfvInfo ? RFVC[rfvInfo.rfv] : null)}
      {fato("Recompra", rfvInfo && rfvInfo.status ? rfvInfo.status : "—", null, rfvInfo ? SRC_[rfvInfo.status] : null)}
    </dl>
    {/* v116: pedido faturado em outro CNPJ (ex.: G6 Atacado) e entregue nesta loja — ou central de compras */}
    {(() => { const via = [...new Set([...(rfvInfo?.via || []), ...((info?.entregas?.via) || []).map(x => x.nome || x.cnpj)])];
      const cen = (rfv?.centrais || {})[cnpjN ? String(cnpjN).padStart(14, "0") : ""];
      const para = cen ? cen.para.map(x => x.nome) : ((info?.entregas?.para) || []).map(x => x.nome || x.cnpj);
      if (!via.length && !para.length) return null;
      return <div style={{ margin: "10px 0 0", display: "grid", gap: 6 }}>
        {via.length > 0 && <div style={{ fontSize: 12.5, color: S.txt, background: S.acc + "18", border: `1px solid ${S.acc}55`, borderRadius: "var(--r-card)", padding: "8px 10px" }}><b>Recebe pedidos faturados via {via.join(", ")}</b> — as compras contam para esta loja.</div>}
        {para.length > 0 && <div style={{ fontSize: 12.5, color: S.txt, background: S.gold + "1f", border: `1px solid ${S.gold}66`, borderRadius: "var(--r-card)", padding: "8px 10px" }}><b>Central de compras</b> — fatura pedidos entregues a {para.join(", ")}. As compras aparecem nessas lojas.</div>}
      </div>; })()}

    {pendAbertas.length > 0 && <section aria-label="Pendências" style={{ marginTop: 14, border: `1px solid ${S.gold}55`, background: S.gold + "12", borderRadius: "var(--r-card)", padding: "10px 12px" }}>
      <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 600, color: S.gold }}>{pendAbertas.length === 1 ? "1 pendência aberta" : `${pendAbertas.length} pendências abertas`}</p>
      {pendAbertas.slice(0, 4).map(x => <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: `1px solid ${S.gold}22` }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: S.txt }}>{x.txt}</p>
          <p className="num" style={{ margin: "1px 0 0", fontSize: 11.5, color: S.ts }}>{x.proxima ? "próxima visita" : `tarefa${x.due_em ? " · prazo " + fD(x.due_em) : ""}`} · {(x.user_nome || "—").split(" ")[0]}</p>
        </div>
        <button onClick={() => finalizar(x)} style={{ height: 38, padding: "0 12px", fontSize: 13, fontWeight: 600, border: `1px solid ${S.gold}77`, background: "transparent", color: S.txt, flexShrink: 0 }}>Resolver</button>
      </div>)}
      {pendAbertas.length > 4 && <p style={{ margin: "4px 0 0", fontSize: 12, color: S.ts }}>+{pendAbertas.length - 4} no histórico</p>}
    </section>}
    {/* v93: marcas em PROSPECÇÃO (marcadas no check-out); somem sozinhas quando o cliente compra a marca */}
    {prospDe && prospDe(org).length > 0 && <section aria-label="Prospecção" style={{ marginTop: 10, border: `1px solid ${S.acc}55`, background: S.acc + "12", borderRadius: "var(--r-card)", padding: "10px 12px" }}>
      <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 600, color: S.acc }}>Em prospecção</p>
      {prospDe(org).map(x => <div key={x.industria} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", borderTop: `1px solid ${S.acc}22` }}>
        <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: S.txt }}>{x.industria}<span style={{ fontWeight: 400, fontSize: 12, color: S.ts }}> · {(x.user_nome || "—").split(" ")[0]} · desde {fD1(x.criado_em || x.atualizado_em)}</span></span>
        {x.id && onProspFim && <button onClick={() => { if (confirm(`Encerrar a prospecção de ${x.industria} neste cliente?`)) onProspFim(x); }} style={{ height: 32, padding: "0 10px", fontSize: 12, border: `1px solid ${S.inpBdr}`, borderRadius: "var(--r-ctl)", background: "transparent", color: S.t2, cursor: "pointer" }}>Encerrar</button>}
      </div>)}
    </section>}

    {/* GPS — uma linha */}
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 0", borderBottom: `1px solid ${S.brd}` }}>
      <Navigation size={16} color={gpsAtual ? S.acc : S.td} />
      <p className="num" style={{ flex: 1, minWidth: 160, margin: 0, fontSize: 12, color: S.ts }}>{gpsAtual ? `GPS ${(+gpsAtual.lat).toFixed(5)}, ${(+gpsAtual.lng).toFixed(5)}${gpsD1?.atualizado_em ? " · " + fDH(gpsD1.atualizado_em) : gpsKV ? " · do app" : ""}` : "GPS do PDV não registrado"}</p>
      {gpsAtual && <button onClick={() => window.open(`https://www.google.com/maps?q=${gpsAtual.lat},${gpsAtual.lng}`, "_blank", "noopener")} style={{ height: 36, padding: "0 10px", fontSize: 13, border: "none", color: S.pl, fontWeight: 600 }}>Maps</button>}
      <button onClick={salvaGPS} style={{ height: 36, padding: "0 10px", fontSize: 13, border: "none", color: S.pl, fontWeight: 600 }}>{gpsAtual ? "Atualizar GPS" : "Salvar GPS aqui"}</button>
    </div>

    {msg && <p style={{ fontSize: 12.5, color: S.dng, margin: "8px 0" }}>{msg}</p>}

    {agTask && <Crd style={{ marginTop: 12 }}>
      <p style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700, color: S.txt }}>Agendar tarefa</p>
      <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
        {TIPOS.filter(x=>x.id!=="NOTA").map(x => <Chip key={x.id} on={agTipo===x.id} onClick={()=>setAgTipo(x.id)}>{x.l}</Chip>)}
      </div>
      <textarea value={agTxt} onChange={e=>setAgTxt(e.target.value)} placeholder="Descrição da tarefa" rows={2} style={{ ...inp, resize: "vertical", marginBottom: 8 }}/>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <DateField value={agData} onChange={setAgData} today={todayLocal()} placeholder="Data" style={{ flex: 2 }}/>
        <input type="time" value={agHora} onChange={e=>setAgHora(e.target.value)} className="num" style={{ ...inp, flex: 1 }}/>
      </div>
      <p style={{ margin: "0 0 6px", fontSize: 12.5, color: S.t2 }}>Responsável(eis)</p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>{USERS.map(u => { const on = agUsers.includes(String(u.id)); return <Chip key={u.id} on={on} onClick={() => setAgUsers(p => on ? p.filter(x => x !== String(u.id)) : [...p, String(u.id)])}>{u.n.split(" ")[0]}</Chip>; })}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
        <button onClick={()=>setAgTask(false)} style={{ height: 44, fontSize: 14 }}>Cancelar</button>
        <button onClick={salvaTarefa} disabled={agLo} style={{ height: 44, background: S.sol.pri, color: "#fff", border: "none", fontSize: 14, fontWeight: 600 }}>{agLo ? "Salvando..." : "Agendar"}</button>
      </div>
    </Crd>}

    {/* Sub-abas — sublinhado */}
    <div role="tablist" aria-label="Seções da ficha" style={{ display: "flex", gap: 20, margin: "14px 0 12px", borderBottom: `1px solid ${S.brd}`, overflowX: "auto" }}>
      {subs.map(([id, l]) => <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)} style={{ flexShrink: 0, height: 44, padding: 0, border: "none", borderRadius: 0, borderBottom: `2px solid ${sub === id ? S.txt : "transparent"}`, marginBottom: -1, background: "transparent", fontSize: 14, fontWeight: sub === id ? 600 : 400, color: sub === id ? S.txt : S.ts, cursor: "pointer" }}>{l}</button>)}
    </div>

    {/* ── HISTÓRICO ── */}
    {sub === "hist" && <div>
      <Crd>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>{TIPOS.map(t => <Chip key={t.id} on={nTipo === t.id} onClick={() => setNTipo(t.id)}>{t.l}</Chip>)}</div>
        <textarea value={nTxt} onChange={e => setNTxt(e.target.value)} rows={3} placeholder="Escreva uma nota ou registro" style={{ ...inp, resize: "vertical", marginTop: 4 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          <span style={{ fontSize: 12.5, color: S.t2, marginRight: 2 }}>Responsável</span>
          {USERS.map(u => { const on = nUsers.includes(String(u.id)); return <Chip key={u.id} on={on} onClick={() => setNUsers(p => on ? p.filter(x => x !== String(u.id)) : [...p, String(u.id)])}>{u.n.split(" ")[0]}</Chip>; })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <button onClick={salvaAtv} disabled={salvando || !nTxt.trim() || !nUsers.length} style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, background: nTxt.trim() ? S.pri : S.cl, color: nTxt.trim() ? "#fff" : S.td, border: "none", borderRadius: "var(--r-ctl)", height: 42, padding: "0 16px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}><Send size={14} />{salvando ? "Salvando..." : "Registrar"}</button>
        </div>
      </Crd>
      {ldA && <p style={{ fontSize: 12, color: S.ts }}>Carregando histórico...</p>}
      {!ldA && !ldF && !linhaTempo.length && <Crd><p style={{ margin: 0, fontSize: 13, color: S.ts, textAlign: "center" }}>Nenhuma atividade registrada ainda.</p></Crd>}
      {linhaTempo.map(({ k, a, l }) => l ? blocoLote(l, false) : <AtvCard key={k} a={a} onFinish={finalizar} canDel={user?.role === "admin" || a.user_id === user?.id} onDel={delAtv} />)}
    </div>}

    {/* ── CONTATOS ── */}
    {sub === "ctt" && <div>
      {!cttForm && <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <button onClick={() => { setCttForm({ ...cttVazio }); setVincBusca(null); }} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: S.sol.acc, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}><Plus size={16} />Novo contato</button>
        <button onClick={() => setVincBusca(vincBusca === null ? "" : null)} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: vincBusca !== null ? S.pri : S.card, color: vincBusca !== null ? "#fff" : S.txt, border: vincBusca !== null ? "none" : `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Vincular pessoa existente</button>
      </div>}
      {!cttForm && lojasG.length > 0 && <Crd style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: S.txt }}>Grupo {grupoDe(org)} · {lojasG.length} outra{lojasG.length > 1 ? "s" : ""} loja{lojasG.length > 1 ? "s" : ""}</p>
          <p style={{ margin: "2px 0 0", fontSize: 11.5, color: S.ts }}>{grpMsg || "Leve os contatos desta loja para as demais do grupo (mesma pessoa em todas)."}</p>
        </div>
        <button onClick={() => vincGrupo(ctts)} disabled={!ctts.length} style={{ display: "flex", alignItems: "center", gap: 6, background: ctts.length ? S.pri : S.cl, color: ctts.length ? "#fff" : S.ts, border: "none", borderRadius: "var(--r-ctl)", padding: "9px 12px", fontSize: 12.5, fontWeight: 700, cursor: ctts.length ? "pointer" : "default" }}><Link2 size={15} />Vincular contatos ao grupo</button>
      </Crd>}
      {vincBusca !== null && !cttForm && <Crd>
        <p style={{ margin: "0 0 4px", fontWeight: 700, fontSize: 13.5 }}>Vincular pessoa de outra empresa</p>
        <p style={{ margin: "0 0 8px", fontSize: 11.5, color: S.ts }}>Para redes com comprador único: a MESMA pessoa fica em várias lojas — editar os dados dela em qualquer loja atualiza todas.</p>
        <input style={inp} autoFocus placeholder="Buscar por nome, cargo, empresa, telefone..." value={vincBusca} onChange={e => setVincBusca(e.target.value)} />
        {vincLo && <p style={{ fontSize: 11.5, color: S.ts, margin: "8px 0 0" }}>Buscando...</p>}
        {vincRes.map(c => <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 4px", borderTop: `1px solid ${S.cl}` }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: S.txt }}>{c.nome}{c.cargo ? <span style={{ fontWeight: 400, color: S.ts }}> · {c.cargo}</span> : null}</p>
            <p style={{ margin: 0, fontSize: 11, color: S.td }}>{[c.org_nome || c.empresa, c.whatsapp || c.telefone].filter(Boolean).join(" · ")}</p>
          </div>
          <button onClick={() => vincular(c)} style={{ background: S.sol.pri, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "7px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer", flexShrink: 0 }}>Vincular</button>
        </div>)}
        {vincBusca.trim().length >= 2 && !vincLo && !vincRes.length && <p style={{ fontSize: 11.5, color: S.td, margin: "8px 0 0" }}>Ninguém encontrado. Cadastre como novo contato.</p>}
      </Crd>}
      {cttForm && <Crd>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>{cttForm.id ? "Editar contato" : "Novo contato"}</p><button onClick={() => setCttForm(null)} style={{ background: "transparent", border: "none", cursor: "pointer" }}><X size={16} color={S.ts} /></button></div>
        <div style={{ display: "grid", gap: 8 }}>
          <input style={inp} placeholder="Nome *" value={cttForm.nome} onChange={e => setCttForm(f => ({ ...f, nome: e.target.value }))} />
          <input style={inp} list="tc-cargos" placeholder="Cargo (toque para escolher da lista)" value={cttForm.cargo || ""} onChange={e => setCttForm(f => ({ ...f, cargo: e.target.value }))} />
          <datalist id="tc-cargos">{cargosDe(org?.sector).map(c => <option key={c} value={c} />)}</datalist>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input style={inp} placeholder="Telefone" inputMode="tel" value={cttForm.telefone || ""} onChange={e => setCttForm(f => ({ ...f, telefone: e.target.value }))} />
            <input style={inp} placeholder="WhatsApp" inputMode="tel" value={cttForm.whatsapp || ""} onChange={e => setCttForm(f => ({ ...f, whatsapp: e.target.value }))} />
          </div>
          <input style={inp} placeholder="E-mail" inputMode="email" value={cttForm.email || ""} onChange={e => setCttForm(f => ({ ...f, email: e.target.value }))} />
          <input style={inp} placeholder="Observações" value={cttForm.obs || ""} onChange={e => setCttForm(f => ({ ...f, obs: e.target.value }))} />
          <button onClick={salvaCtt} style={{ background: S.sol.acc, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Salvar contato</button>
        </div>
      </Crd>}
      {ldC && <p style={{ fontSize: 12, color: S.ts }}>Carregando contatos...</p>}
      {!ldC && !ctts.length && !cttForm && <Crd><p style={{ margin: 0, fontSize: 13, color: S.ts, textAlign: "center" }}>Nenhum contato no CRM. Use “Novo contato”.</p></Crd>}
      {ctts.map(c => <Crd key={c.id}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: S.txt }}>{c.nome}{c.vinculado ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: S.pl, border: `1px solid ${S.pri}55`, padding: "2px 7px", borderRadius: "var(--r-tag)", verticalAlign: "middle" }}>vinculada</span> : null}</p>
            {c.cargo && <p style={{ margin: "1px 0 0", fontSize: 12, color: S.ts }}>{c.cargo}</p>}
            <EtqChips lista={etqMap.get(c.id)} />
            {(c.telefone || c.whatsapp || c.email) && <p style={{ margin: "3px 0 0", fontSize: 11.5, color: S.td, wordBreak: "break-word" }}>{[c.telefone, c.whatsapp && "WA " + c.whatsapp, c.email].filter(Boolean).join(" · ")}</p>}
            {c.obs && <p style={{ margin: "3px 0 0", fontSize: 11.5, color: S.ts }}>{c.obs}</p>}
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexShrink: 0 }}>
            {c.whatsapp && <a href={`https://wa.me/55${soDig(c.whatsapp)}`} target="_blank" rel="noopener noreferrer" style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: "#25D36622", display: "flex", alignItems: "center", justifyContent: "center" }}><MessageCircle size={17} color="#25D366" /></a>}
            {c.telefone && <a href={`tel:${soDig(c.telefone)}`} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.pri + "22", display: "flex", alignItems: "center", justifyContent: "center" }}><Phone size={16} color={S.pl} /></a>}
            {lojasG.length > 0 && <button onClick={() => vincGrupo([c])} title={`Vincular ${c.nome} às ${lojasG.length} lojas do grupo`} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.pri + "18", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Link2 size={15} color={S.pl} /></button>}
            <button onClick={() => setEtqAlvo(c)} title="Etiquetas (iguais às do WhatsApp Business)" aria-label={`Etiquetas de ${c.nome}`} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.pri + "18", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 15 }}><Tag size={15} strokeWidth={1.8}/></button>
            <button onClick={() => setCttForm({ ...c })} title={c.vinculado ? "Editar (atualiza em TODAS as empresas vinculadas)" : "Editar"} style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.cl, border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Pencil size={14} color={S.ts} /></button>
            <button onClick={() => c.vinculado ? desvincular(c) : desvProprio(c)} title="Tirar desta empresa (o contato continua no CRM)" style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.gold + "18", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Unlink size={14} color={S.gold} /></button>
            <button onClick={() => delCtt(c)} title="Excluir contato do CRM (some de todas as empresas)" style={{ width: 36, height: 36, borderRadius: "var(--r-ctl)", background: S.dng + "18", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Trash2 size={14} color={S.dng} /></button>
          </div>
        </div>
      </Crd>)}
      {org.people && <p style={{ fontSize: 11.5, color: S.td, margin: "4px 2px" }}>Pessoas: {org.people}</p>}
      {etqAlvo && <EtqModal token={token} contato={{ ...etqAlvo, cnpj: etqAlvo.cnpj || cnpjN }} ativas={etqMap.get(etqAlvo.id) || []} onFechar={() => setEtqAlvo(null)} onMudou={(id, l) => setEtqMap(m => { const n = new Map(m); n.set(id, l); return n; })} />}
    </div>}

    {/* visualizador de fotos — abre do Histórico ou da aba Fotos */}
    {preview && <div onClick={() => setPreview(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: 60, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <img src={thumbs[preview.id]} alt={preview.nome} onClick={e => e.stopPropagation()} style={{ maxWidth: "100%", maxHeight: "76vh", borderRadius: "var(--r-ctl)" }} />
        {fotosOrd.length > 1 && <>
          <button onClick={e => { e.stopPropagation(); navFoto(-1); }} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", width: 46, height: 46, borderRadius: "50%", background: "rgba(255,255,255,0.14)", border: "none", color: "#fff", fontSize: 24, cursor: "pointer" }}>‹</button>
          <button onClick={e => { e.stopPropagation(); navFoto(1); }} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", width: 46, height: 46, borderRadius: "50%", background: "rgba(255,255,255,0.14)", border: "none", color: "#fff", fontSize: 24, cursor: "pointer" }}>›</button>
        </>}
        {preview.descricao && <p style={{ color: "#fff", fontSize: 13.5, fontWeight: 600, margin: "12px 0 0", textAlign: "center", maxWidth: 640 }}>{preview.descricao}</p>}
        <p style={{ color: "rgba(255,255,255,0.75)", fontSize: 12, margin: "6px 0 0", textAlign: "center" }}>{fotosOrd.findIndex(x => x.id === preview.id) + 1} de {fotosOrd.length} · {preview.nome} · {preview.user_nome || "—"} · {fDH(preview.criado_em)}</p>
        <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, margin: "4px 0 0" }}>← → navegam · Esc ou toque fora fecha</p>
      </div>}
    {/* ── FOTOS & ARQUIVOS ── */}
    {sub === "arq" && <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <button onClick={() => fotoRef.current?.click()} disabled={!!subindo} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: S.sol.pri, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}><Camera size={16} />Foto da loja</button>
        <button onClick={() => arqRef.current?.click()} disabled={!!subindo} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: S.card, color: S.txt, border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}><Paperclip size={16} />Arquivo</button>
        <input ref={fotoRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={e => { upload(e.target.files); e.target.value = ""; }} />
        <input ref={arqRef} type="file" multiple style={{ display: "none" }} onChange={e => { upload(e.target.files); e.target.value = ""; }} />
      </div>
      {subindo && <p style={{ fontSize: 12, color: S.pri, margin: "0 0 8px" }}>Enviando {subindo}...</p>}
      {ldF && <p style={{ fontSize: 12, color: S.ts }}>Carregando arquivos...</p>}
      {!ldF && !arqs.length && <Crd><p style={{ margin: 0, fontSize: 13, color: S.ts, textAlign: "center" }}>Nenhuma foto ou arquivo desta loja ainda.</p></Crd>}
      {/* v70: um bloco por ENVIO, com data e autor — o envio mais recente primeiro */}
      {lotes.map(l => blocoLote(l, true))}
      {/* v42: modal de descrição pós-upload */}
      {descrevendo && <div className="jc-ov" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="jc-sheet" style={{ background: "var(--card-solid)", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "1.3rem", width: "100%", maxWidth: 460, maxHeight: "88vh", overflowY: "auto" }}>
          <p style={{ fontWeight: 700, fontSize: 15, margin: "0 0 4px" }}>Descrever {descrevendo.length > 1 ? `os ${descrevendo.length} arquivos` : "o arquivo"}</p>
          <p style={{ fontSize: 11.5, color: S.ts, margin: "0 0 12px" }}>A descrição aparece sob a miniatura e no visualizador. Pode deixar em branco.</p>
          {descrevendo.map((it, i) => <div key={it.id} style={{ marginBottom: 10 }}>
            <p style={{ margin: "0 0 4px", fontSize: 11, color: S.td, wordBreak: "break-all" }}>{it.nome}</p>
            <input style={inp} autoFocus={i === 0} placeholder="Ex.: gôndola Tramontina reposta, fachada, nota fiscal..." value={it.descricao} onChange={e => setDescrevendo(p => p.map(x => x.id === it.id ? { ...x, descricao: e.target.value } : x))} onKeyDown={e => { if (e.key === "Enter" && i === descrevendo.length - 1) salvaDescricoes(); }} />
          </div>)}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button onClick={() => setDescrevendo(null)} style={{ flex: 1 }}>Pular</button>
            <button onClick={salvaDescricoes} style={{ flex: 2, background: S.sol.acc, border: "none", fontWeight: 600, color: "#fff" }}>Salvar descrições</button>
          </div>
        </div>
      </div>}
    </div>}

    {/* ── DADOS ── */}
    {sub === "dados" && <div>
    {infoContato}
      <Crd>
        <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 800, color: S.txt }}>Cadastro</p>
        {[["Razão social", org.legalName], ["CNPJ", org.cnpj && fCnpj(org.cnpj)], ["Categoria", org.cat], ["Setor", org.sector], ["Responsável", org.owner], ["Grupo", org.grupo], ["Marcas", org.products],
          ["Endereço", [org.addr?.street, org.addr?.number].filter(Boolean).join(", ")], ["Bairro", org.addr?.district], ["CEP", org.addr?.zip && fCep(org.addr.zip)], ["Cidade", (org.addr?.city_name || org.addr?.city || "") + (org.addr?.state ? "/" + org.addr.state : "")]]
          .filter(([, v]) => v).map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", borderBottom: `1px solid ${S.cl}` }}>
            <span style={{ fontSize: 12, color: S.ts, flexShrink: 0 }}>{k}</span><span style={{ fontSize: 12.5, color: S.txt, textAlign: "right", wordBreak: "break-word" }}>{v}</span></div>)}
      </Crd>
      <Crd>
        <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 800, color: S.txt }}>Resumo comercial</p>
        {info?.compras ? <>
          {[["Última compra", info.compras.ultima_compra ? fD(info.compras.ultima_compra + "T12:00:00") : "—"],
            // v135: vendedor não vê valor em R$ (regra do Jordan); o servidor também deve deixar de mandar o fat_12m para ele
            ...(user?.id === 743088 ? [["Faturamento 12m", info.compras.fat_12m != null ? "R$ " + Number(info.compras.fat_12m).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "—"]] : []),
            ["Pedidos (total)", info.compras.pedidos ?? "—"], ["Indústrias", info.compras.industrias || "—"],
            ...(info.entregas?.via?.length ? [["Faturado via", info.entregas.via.map(x => `${x.nome || x.cnpj} (${x.pedidos} ped.)`).join(", ")]] : []),
            ...(info.entregas?.para?.length ? [["Entregue a (central)", info.entregas.para.map(x => `${x.nome || x.cnpj} (${x.pedidos} ped.)`).join(", ")]] : []),
            ["Última visita", ultimaVisita ? fD(ultimaVisita.checkinTime) + " (" + (ultimaVisita.userName || "—") + ")" : "—"]]
            .map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", borderBottom: `1px solid ${S.cl}` }}>
              <span style={{ fontSize: 12, color: S.ts }}>{k}</span><span style={{ fontSize: 12.5, color: S.txt, textAlign: "right" }}>{v}</span></div>)}
          {cnpjN && <button onClick={() => window.open(`${DASH}/?cliente=${cnpjN}`, "_blank", "noopener")} style={{ width: "100%", marginTop: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: S.sol.pri, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}><ExternalLink size={14} />Ficha completa no Dashboard</button>}
          {cnpjN && onIris && <button onClick={() => onIris(org)} title="Abrir a Íris já com este cliente" style={{ width: "100%", marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: "transparent", color: S.pl, border: `1px solid ${S.pri}`, borderRadius: "var(--r-ctl)", padding: "9px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}><Sparkles size={14} />Abrir na Íris</button>}
        </> : <p style={{ margin: 0, fontSize: 12, color: S.ts }}>{info?.erro ? "Erro: " + info.erro : "Carregando..."}</p>}
      </Crd>
    </div>}
  </div>);
}

// ─────────────────────────────────────────────────────────────
//  EMPRESAS — relação de clientes fiel à tela do Agendor:
//  tabela Nome | Categoria | Responsável | E-mail | Telefone |
//  Ranking | Editar, com busca, filtros e "Exibindo X de N".
// ─────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────
//  PESSOAS — lista global de contatos (menu Pessoas do Agendor):
//  todos os contatos do CRM (D1), com empresa, cargo e ações
//  WhatsApp/Ligar/E-mail. Enche de vez com a importação do backup.
// ─────────────────────────────────────────────────────────────
function PessoasView({ token, allOrgs, excl, onOpenOrg, onPerson, q0 }) {
  // v86: tabela no padrão de Empresas (Nome · Empresa · Telefone · E-mail) + vincular ao grupo da empresa
  const [lista, setLista] = useState(null); const [vincs, setVincs] = useState([]); const [q, setQ] = useState(q0 || ""); const [vc, setVc] = useState(60);
  const [ordem, setOrdem] = useState(1); const [msg, setMsg] = useState("");
  // v118: etiquetas (filtro + contador + chips + editar)
  const [etqMap, setEtqMap] = useState(() => new Map()); const [fEtq, setFEtq] = useState(() => { const v = sL("jc:pessoas-etq", []); return Array.isArray(v) ? v : []; }); const [etqAlvo, setEtqAlvo] = useState(null);
  useEffect(() => { sS("jc:pessoas-etq", fEtq); }, [fEtq]);
  const carregaEtq = async () => { try { setEtqMap(porContato(await etqTodas(token))); } catch (e) { console.warn("etiquetas:", e); } };
  const carrega = async () => { carregaEtq(); try { const d = await crm(token, "/api/crm/contatos-todos?limit=5000"); setLista(d.contatos || []); } catch (e) { setLista([]); console.warn("pessoas:", e); }
    try { const v = await crm(token, "/api/crm/contato-vinculos-todos"); setVincs(v.vinculos || []); } catch (e) { setVincs([]); } };
  useEffect(() => { carrega(); }, []);
  const tudo = useMemo(() => [...(allOrgs || []), ...(excl || [])], [allOrgs, excl]);
  const porId = useMemo(() => new Map(tudo.map(o => [Number(o.id), o])), [tudo]);
  const porCnpj = useMemo(() => new Map(tudo.filter(o => cnpjLimpo(o.cnpj)).map(o => [cnpjLimpo(o.cnpj), o])), [tudo]);
  const achaOrg = (c) => (c.org_id && porId.get(Number(c.org_id))) || (cnpjLimpo(c.cnpj) && porCnpj.get(cnpjLimpo(c.cnpj))) || null;
  const outras = useMemo(() => { const m = new Map(); vincs.forEach(v => { const o = (v.org_id && porId.get(Number(v.org_id))) || (cnpjLimpo(v.cnpj) && porCnpj.get(cnpjLimpo(v.cnpj))); if (!o) return; const a = m.get(v.contato_id) || []; if (!a.some(x => x.id === o.id)) a.push(o); m.set(v.contato_id, a); }); return m; }, [vincs, porId, porCnpj]);
  const contEtq = useMemo(() => { const m = new Map(); etqMap.forEach(arr => arr.forEach(e => m.set(e.etiqueta, (m.get(e.etiqueta) || 0) + 1))); return m; }, [etqMap]);
  const filtrada = useMemo(() => { if (!lista) return []; const n = normBusca(q.trim());
    const l0 = !fEtq.length ? lista : lista.filter(c => (etqMap.get(c.id) || []).some(e => fEtq.includes(e.etiqueta)));
    const l = !n ? l0 : l0.filter(c => { const o = achaOrg(c); return normBusca([c.nome, c.empresa, c.org_nome, o?.nickname, o?.name, grupoDe(o), c.cargo, c.telefone, c.whatsapp, c.email].filter(Boolean).join(" ")).includes(n); });
    return [...l].sort((a, b) => ordem * String(a.nome || "").localeCompare(String(b.nome || ""))); }, [lista, q, ordem, porId, porCnpj, fEtq, etqMap]);
  const vincGrupo = async (c, o, lojas) => { const ja = new Set((outras.get(c.id) || []).map(x => x.id)); const faltam = lojas.filter(l => !ja.has(l.id));
    if (!faltam.length) { alert(`${c.nome} já está em todas as lojas do grupo.`); return; }
    if (!confirmaGrupo(c.nome, faltam, grupoDe(o))) return;
    const r = await vincularNoGrupo(token, [c], faltam, (i, t) => setMsg(`Vinculando ${c.nome}: ${i} de ${t}…`));
    setMsg(`${c.nome} vinculado a ${r.ok} loja(s) do grupo ${grupoDe(o)}${r.falhas ? ` · ${r.falhas} falha(s)` : ""}.`); carrega(); };
  const th = { textAlign: "left", padding: "10px 10px", fontSize: 12.5, fontWeight: 600, color: S.t2, whiteSpace: "nowrap", borderBottom: `1px solid ${S.brd}`, position: "sticky", top: 0, background: S.cardSolid, zIndex: 1 };
  const td = { padding: "9px 10px", fontSize: 13, color: S.txt, borderBottom: `1px solid ${S.brd}`, verticalAlign: "middle" };
  const ico = (bg, bd) => ({ width: 32, height: 32, padding: 0, borderRadius: "var(--r-ctl)", background: bg, border: `1px solid ${bd}`, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 });
  return (<div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
      <p style={{ margin: 0, fontSize: 12.5, color: S.ts }}>Exibindo <b style={{ color: S.txt }}>{Math.min(vc, filtrada.length)}</b> de <b style={{ color: S.txt }}>{filtrada.length}</b> pessoas</p>
      <button onClick={carrega} style={{ display: "flex", alignItems: "center", gap: 5, background: "transparent", border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", padding: "7px 10px", fontSize: 12, color: S.ts, cursor: "pointer" }}><RefreshCw size={13}/>Atualizar</button>
    </div>
    <div style={{ display: "flex", alignItems: "center", gap: 10, background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "0 12px", height: 46, marginBottom: 14 , boxShadow: "var(--card-shadow)"}}>
      <Search size={17} strokeWidth={1.8} color="var(--t3)" style={{ flexShrink: 0 }} />
      <input value={q} onChange={e => { setQ(e.target.value); setVc(60); }} placeholder="Pessoa, empresa, grupo, cargo, telefone ou e-mail" aria-label="Buscar pessoa" style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, fontSize: 15 }} />
      {q && <button onClick={() => { setQ(""); setVc(60); }} aria-label="Limpar busca" style={{ border: "none", padding: 4, color: S.ts, display: "flex", background: "transparent" }}><X size={16} /></button>}
    </div>
    {/* v118: filtro por etiqueta com contador */}
    {(() => { const nomes = [...new Set([...etiquetasCat().map(c => c.nome), ...contEtq.keys()])]; if (!nomes.length) return null;
      const pill = (on, cor) => ({ display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 11px", borderRadius: "var(--r-ctl)", fontSize: 12.5, fontWeight: on ? 700 : 500, cursor: "pointer", border: `1px solid ${on ? cor : S.inpBdr}`, background: on ? cor + "22" : "transparent", color: on ? cor : S.txt });
      return <div role="group" aria-label="Filtrar por etiqueta" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        <span style={{ alignSelf: "center", fontSize: 12, color: S.ts, marginRight: 2 }}>Etiquetas:</span>
        <button onClick={() => { setFEtq([]); setVc(60); }} aria-pressed={!fEtq.length} style={pill(!fEtq.length, S.pl)}>Todas</button>
        {/* v119: PV TRANSFORMAR em destaque — fila de pedidos a validar/transmitir no sistema da indústria */}
        {nomes.includes(PARA_TRANSMITIR) && (() => { const on = fEtq.includes(PARA_TRANSMITIR); const n = contEtq.get(PARA_TRANSMITIR) || 0;
          return <button onClick={() => { setFEtq(f => on ? f.filter(x => x !== PARA_TRANSMITIR) : [...f, PARA_TRANSMITIR]); setVc(60); }} aria-pressed={on} title="Etiqueta PV TRANSFORMAR: cliente aprovou, falta validar/transmitir o pedido no sistema da indústria"
            style={{ ...pill(on, S.acc), fontWeight: 800, border: `1.5px solid ${S.acc}`, background: on ? S.acc + "33" : S.acc + "14", color: on ? S.acc : S.txt }}>
            Para transmitir<span className="num" style={{ fontSize: 11.5, fontWeight: 800, color: n ? S.acc : S.ts }}>{n}</span></button>; })()}
        {nomes.filter(n => n !== PARA_TRANSMITIR).map(n => { const on = fEtq.includes(n); const cor = (etiquetasCat().find(c => c.nome === n) || {}).cor || "#8899AB";
          return <button key={n} onClick={() => { setFEtq(f => on ? f.filter(x => x !== n) : [...f, n]); setVc(60); }} aria-pressed={on} style={pill(on, cor)}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: cor }} />{n}<span className="num" style={{ fontSize: 11, color: on ? cor : S.ts }}>{contEtq.get(n) || 0}</span></button>; })}
      </div>; })()}
    {msg && <p style={{ fontSize: 12.5, color: S.acc, margin: "0 0 8px" }}>{msg}</p>}
    {lista === null && <p style={{ color: S.ts, textAlign: "center", padding: "1.5rem 0" }}>Carregando pessoas...</p>}
    {lista !== null && filtrada.length === 0 && <Crd><p style={{ margin: 0, fontSize: 12.5, color: S.ts, textAlign: "center" }}>Nenhuma pessoa encontrada.</p></Crd>}
    {lista !== null && filtrada.length > 0 && <p className="jc-dica-rola">Deslize a tabela para o lado para ver todas as colunas →</p>}
    {lista !== null && filtrada.length > 0 && <div className="jc-rola-x" style={{ overflow: "auto", maxHeight: "calc(100vh - 230px)", background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)" , boxShadow: "var(--card-shadow)"}}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 820 }}>
        <thead><tr>
          <th style={{ ...th, cursor: "pointer" }} onClick={() => setOrdem(o => -o)}>Nome {ordem === 1 ? "▲" : "▼"}</th>
          <th style={th}>Empresa</th><th style={th}>Telefone</th><th style={th}>E-mail</th><th style={th}></th>
        </tr></thead>
        <tbody>
          {filtrada.slice(0, vc).map(c => { const o = achaOrg(c); const ext = outras.get(c.id) || []; const lojas = o ? lojasDoGrupo(o, allOrgs) : [];
            const tel = c.whatsapp || c.telefone; const faltam = lojas.filter(l => !ext.some(x => x.id === l.id)).length;
            return (<tr key={c.id}>
            <td style={{ ...td, maxWidth: 220 }}>
              <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nome}</span>
              {c.cargo && <span style={{ display: "block", fontSize: 11.5, color: S.ts }}>{c.cargo}</span>}
              <EtqChips lista={etqMap.get(c.id)} small /></td>
            <td style={{ ...td, maxWidth: 300 }}>
              {o ? <button onClick={() => onOpenOrg(o)} title="Abrir a ficha" style={{ background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer", color: S.pl, fontSize: 13, fontWeight: 600, display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.nickname || o.name}</button>
                : <span style={{ color: S.ts }}>{c.empresa || c.org_nome || "sem empresa"}</span>}
              <span style={{ display: "block", fontSize: 11.5, color: S.ts, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={ext.map(x => x.nickname || x.name).join("\n")}>
                {[o && grupoDe(o) && "Grupo " + grupoDe(o), ext.length ? `+${ext.length} loja${ext.length > 1 ? "s" : ""} vinculada${ext.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</span></td>
            <td style={{ ...td, whiteSpace: "nowrap" }}>{tel ? <a href={`https://wa.me/55${soDig(tel)}`} target="_blank" rel="noreferrer" className="num" style={{ color: S.ok, textDecoration: "none", fontWeight: 600 }}>{tel}</a> : <span style={{ color: S.ts }}>—</span>}
              {c.whatsapp && c.telefone && soDig(c.whatsapp) !== soDig(c.telefone) && <span className="num" style={{ display: "block", fontSize: 11.5, color: S.ts }}>{c.telefone}</span>}</td>
            <td style={{ ...td, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.email ? <a href={`mailto:${c.email}`} style={{ color: S.pl, textDecoration: "none" }}>{c.email}</a> : <span style={{ color: S.ts }}>—</span>}</td>
            <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}><div style={{ display: "inline-flex", gap: 6 }}>
              {o && lojas.length > 0 && <button onClick={() => vincGrupo(c, o, lojas)} title={faltam ? `Vincular às ${faltam} loja(s) do grupo que faltam` : "Já está em todas as lojas do grupo"} style={{ ...ico(S.pri + "18", S.pri + "55"), opacity: faltam ? 1 : .45 }}><Link2 size={14} color={S.pl} /></button>}
              <button onClick={() => setEtqAlvo({ ...c, cnpj: c.cnpj || o?.cnpj })} title="Etiquetas" aria-label={`Etiquetas de ${c.nome}`} style={{ ...ico(S.pri + "18", S.pri + "55"), fontSize: 14 }}><Tag size={15} strokeWidth={1.8}/></button>
              {onPerson && o && <button onClick={() => onPerson(o)} title="Editar pessoas desta empresa" style={ico(S.gold + "18", S.gold + "55")}><Pencil size={14} color={S.gold}/></button>}
              {!o && <button onClick={async () => { if (!confirm(`Excluir o contato ${c.nome}?\n\nEle não está vinculado a nenhuma empresa da base.`)) return; try { await crm(token, `/api/crm/contatos?id=${c.id}`, { method: "DELETE" }); carrega(); } catch (e) { alert("Erro: " + e.message); } }} title="Excluir contato (sem empresa)" style={ico(S.dng + "18", S.dng + "55")}><Trash2 size={14} color={S.dng}/></button>}
            </div></td>
          </tr>); })}
        </tbody>
      </table>
    </div>}
    {etqAlvo && <EtqModal token={token} contato={etqAlvo} ativas={etqMap.get(etqAlvo.id) || []} onFechar={() => setEtqAlvo(null)} onMudou={(id, l) => setEtqMap(m => { const n = new Map(m); l.length ? n.set(id, l) : n.delete(id); return n; })} />}
    {vc < filtrada.length && <button onClick={() => setVc(v => v + 60)} style={{ width: "100%", marginTop: 8, padding: 12, fontSize: 13, background: S.cl, border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", color: S.txt }}>Ver mais ({filtrada.length - vc})</button>}
  </div>);
}

// v103: datas da última visita / última compra (dd/mm/aa + "há N dias")
const diasAte = d => { if (!d) return null; const t = Date.parse(d + "T12:00:00"); return isNaN(t) ? null : Math.max(0, Math.round((Date.parse(todayLocal() + "T12:00:00") - t) / 86400000)); };
const dmy = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "";
const haDias = n => n == null ? "" : n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`;
// v105: colunas da tabela de Empresas — ocultar/mostrar e largura do nome (salvo no aparelho)
const COLS_E = [["cat", "Categoria · canal"], ["seg", "Segmento"], ["bairro", "Bairro"], ["cidade", "Cidade"], ["rfv", "RFV"], ["uv", "Últ. visita"], ["uc", "Últ. compra"], ["prosp", "Prospecção"], ["resp", "Responsável"], ["ctt", "Contato"]];
const FAIXAS_D = ["Até 30 dias", "31 a 60 dias", "61 a 90 dias", "91 a 180 dias", "Mais de 180 dias", "Sem registro"];
const faixaD = n => n == null ? "Sem registro" : n <= 30 ? "Até 30 dias" : n <= 60 ? "31 a 60 dias" : n <= 90 ? "61 a 90 dias" : n <= 180 ? "91 a 180 dias" : "Mais de 180 dias";
const hhmmR = m => { m = Math.round(m); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const paraMinR = t => { const [h, m] = String(t || "08:00").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const amanhaR = () => { const d = new Date(todayLocal() + "T12:00:00"); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };

// v104: escolher marcas em prospecção — uma empresa (marca/desmarca) ou várias (marcar / encerrar em lote)
function ProspModal({ titulo, sub, compra = [], atuais = [], lote = false, onSalvar, onFechar }) {
  const marcas = marcasCadastro();
  const kC = new Set(compra.map(chaveMarca)), kA = new Set(atuais.map(chaveMarca));
  const [sel, setSel] = useState(() => new Set(marcas.filter(m => kA.has(chaveMarca(m)))));
  const [lo, setLo] = useState(false);
  const tog = m => setSel(s => { const n = new Set(s); n.has(m) ? n.delete(m) : n.add(m); return n; });
  const ir = async modo => { setLo(true); await onSalvar([...sel], modo); setLo(false); };
  const muda = !lote && (marcas.some(m => sel.has(m) !== kA.has(chaveMarca(m))));
  return createPortal(<div className="jc-ov" onMouseDown={e => { if (e.target === e.currentTarget && !lo) onFechar(); }} style={{ position: "fixed", inset: 0, background: "rgba(4,10,18,.66)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
    <div className="jc-sheet" role="dialog" aria-label="Marcas em prospecção" style={{ width: "100%", maxWidth: 460, maxHeight: "calc(100vh - 24px)", overflowY: "auto", background: "var(--card-solid)", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: 16, boxShadow: "var(--shadow-dropdown)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
        <Target size={18} color={S.acc} style={{ marginTop: 2 }} /><span style={{ flex: 1, fontSize: 15, fontWeight: 800, color: S.txt }}>{titulo}</span>
        <button onClick={onFechar} disabled={lo} aria-label="Fechar" style={{ padding: 6, border: "none", display: "flex" }}><X size={17} color={S.ts} /></button>
      </div>
      {sub && <p style={{ margin: "0 0 12px 26px", fontSize: 12, color: S.ts }}>{sub}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
        {marcas.map(m => { const bloq = !lote && kC.has(chaveMarca(m)); const on = sel.has(m);
          return <button key={m} disabled={bloq || lo} onClick={() => tog(m)} aria-pressed={on} style={{ padding: "8px 12px", fontSize: 13, borderRadius: "var(--r-ctl)", fontWeight: on ? 700 : 500, border: `1px solid ${on ? S.acc : S.inpBdr}`, background: on ? S.acc + "22" : S.inp, color: bloq ? S.td : on ? S.acc : S.t2, cursor: bloq ? "default" : "pointer", opacity: bloq ? .55 : 1 }}>{on ? "✓ " : ""}{m}{bloq ? " · compra" : ""}</button>; })}
      </div>
      {lote ? <>
        <p style={{ margin: "0 0 10px", fontSize: 11.5, color: S.td }}>Quem já compra a marca fica de fora automaticamente. "Encerrar" tira a prospecção dessas marcas das empresas selecionadas.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button onClick={() => ir("rem")} disabled={lo || !sel.size} style={{ padding: "10px 14px", fontSize: 13, borderRadius: "var(--r-ctl)", border: `1px solid ${S.dng}66`, background: "transparent", color: S.dng, cursor: "pointer", opacity: sel.size ? 1 : .5 }}>Encerrar prospecção</button>
          <button onClick={() => ir("add")} disabled={lo || !sel.size} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800, borderRadius: "var(--r-ctl)", border: "none", background: S.sol.acc, color: "#fff", cursor: "pointer", opacity: sel.size ? 1 : .5 }}>{lo ? "Gravando…" : "Marcar prospecção"}</button>
        </div>
      </> : <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button onClick={onFechar} disabled={lo} style={{ padding: "10px 14px", fontSize: 13, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, color: S.t2, cursor: "pointer" }}>Cancelar</button>
        <button onClick={() => ir("set")} disabled={lo || !muda} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800, borderRadius: "var(--r-ctl)", border: "none", background: S.sol.acc, color: "#fff", cursor: "pointer", opacity: muda ? 1 : .5 }}>{lo ? "Gravando…" : "Salvar"}</button>
      </div>}
    </div>
  </div>, document.body);
}

// v117: a mesma tabela serve Rotas › Planejar (prop `rota`): a seleção vira a seleção do roteiro e entram
//  ordenação por prioridade/distância, "ocultar atender a distância", Cuiabá + VG e os selos do roteiro.
export function EmpresasView({ token, allOrgs, excl, rfv, onOpen, onEdit, onNovaEmpresa, user, onCrmChange, visits, prospDe, onProspSalvar, plocs, onIrRotas, rota, onIris }) {
  const rfvDe = (o) => { if (!rfv) return null; const k = cnpjLimpo(o.cnpj); if (k && rfv.byCnpj[k.padStart(14, "0")]) return rfv.byCnpj[k.padStart(14, "0")]; return rfv.byOrg[o.id] || null; };
  const PREF = rota ? "jc:rotas-lista-prefs" : "jc:empresas-prefs";
  const p0 = sL(PREF, {});
  const arr = v => Array.isArray(v) ? v : [];
  const [q, setQ] = useState("");
  const [fCat, setFCat] = useState(arr(p0.fCat)); const [fResp, setFResp] = useState(() => p0.fResp !== undefined ? arr(p0.fResp) : (user?.name ? [user.name] : []));/* v43: pré-seleção do usuário */
  const [fRfv, setFRfv] = useState(arr(p0.fRfv)); const [fGrp, setFGrp] = useState(arr(p0.fGrp)); const [fSr, setFSr] = useState(arr(p0.fSr)); const [fCid, setFCid] = useState(arr(p0.fCid)); // v41: Grupo no lugar da Curva ABC
  const [fCanal, setFCanal] = useState(arr(p0.fCanal)); // v64: canal de venda
  const [fCtt, setFCtt] = useState(arr(p0.fCtt)); // v85: com/sem pessoa de contato
  const [fInd, setFInd] = useState(arr(p0.fInd)); const [fSit, setFSit] = useState(arr(p0.fSit)); // v103: marca × situação (Compra / Prospecção)
  // v111: filtros das colunas — bairro, faixas de última visita/compra, prospecção e contato (telefone/e-mail)
  const [fSeg, setFSeg] = useState(arr(p0.fSeg)); /* v115: segmento */ const [fBai, setFBai] = useState(arr(p0.fBai)); const [fUv, setFUv] = useState(arr(p0.fUv)); const [fUc, setFUc] = useState(arr(p0.fUc)); const [fPr, setFPr] = useState(arr(p0.fPr)); const [fTel, setFTel] = useState(arr(p0.fTel));
  // v103: última visita de cada cliente — histórico completo do servidor (por CNPJ) + visitas do app (cobre quem não tem CNPJ e o dia de hoje)
  const [uvSrv, setUvSrv] = useState(null);
  useEffect(() => { if (!token) return; let vivo = true; crm(token, "/api/crm/ultimas-visitas").then(d => { if (vivo) setUvSrv(d.visitas || {}); }).catch(() => { if (vivo) setUvSrv({}); }); return () => { vivo = false; }; }, [token]);
  const uvLocal = useMemo(() => { const m = {}; (visits || []).forEach(v => { if (!v.checkoutTime || /JORDAN REPRESENTA/i.test(v.orgName || "")) return; const d = toLocalDate(v.checkinTime); if (!m[v.orgId] || d > m[v.orgId].d) m[v.orgId] = { d, u: v.userName || "" }; }); return m; }, [visits]);
  const uvDe = o => { const k = cnpjLimpo(o.cnpj); const a = k ? uvSrv?.[k.padStart(14, "0")] : null; const b = uvLocal[o.id]; if (a && b) return b.d > a.d ? { ...a, d: b.d, u: b.u || a.u } : a; return a || b || null; };
  const ucDe = o => rfvDe(o)?.ultima || null;
  // v105: colunas visíveis e largura do nome
  const CPREF = rota ? "jc:rotas-lista-cols" : "jc:empresas-cols"; const c0 = sL(CPREF, {});
  const [ocultas, setOcultas] = useState(arr(c0.ocultas));
  // v107: largura de TODAS as colunas (px); sem valor = automática. Nome padrão 215.
  const [larg, setLarg] = useState(() => (c0.larg && typeof c0.larg === "object") ? c0.larg : (c0.nomeW ? { nome: Number(c0.nomeW) } : {}));
  const NOME_PAD = rota ? 270 : 215; // v117: em Rotas o nome leva os selos do roteiro
  const nomeW = Number(larg.nome) || NOME_PAD;
  const setNomeW = w => setLarg(l => ({ ...l, nome: typeof w === "function" ? w(Number(l.nome) || NOME_PAD) : w }));
  const [quebra, setQuebra] = useState(!!c0.quebra);
  useEffect(() => { sS(CPREF, { ocultas, larg, quebra }); }, [ocultas, larg, quebra]); // eslint-disable-line
  const V = k => !ocultas.includes(k);
  const arrastar = k => e => { e.preventDefault(); e.stopPropagation(); const x0 = e.clientX, w0 = Math.round(e.currentTarget.parentElement.getBoundingClientRect().width); const mn = k === "nome" ? 140 : 60;
    const mv = ev => setLarg(l => ({ ...l, [k]: Math.max(mn, Math.min(700, Math.round(w0 + ev.clientX - x0))) })); const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
  const autoLarg = k => setLarg(l => { const n = { ...l }; delete n[k]; return n; });
  const wSt = k => larg[k] ? { width: larg[k], minWidth: larg[k], maxWidth: larg[k], overflow: "hidden", textOverflow: "ellipsis" } : {};
  const alca = (k, rot) => <span onPointerDown={arrastar(k)} onClick={e => e.stopPropagation()} onDoubleClick={e => { e.stopPropagation(); autoLarg(k); }} title="Arraste para ajustar a largura · duplo clique: automática" aria-label={`Ajustar largura de ${rot}`} style={{ position: "absolute", top: 6, bottom: 6, right: 0, width: 10, cursor: "col-resize", display: "flex", justifyContent: "center", touchAction: "none", zIndex: 2 }}><span style={{ width: 2, height: "100%", borderRadius: 1, background: S.inpBdr }} /></span>;
  const LARG_PAD = { cat: 130, seg: 140, bairro: 120, cidade: 150, rfv: 110, uv: 120, uc: 105, prosp: 170, resp: 100, ctt: 175 };
  // v104: prospecção manual — por empresa (🎯) e em lote (seleção)
  const compraDe = o => { const a = [...String(rfvDe(o)?.inds || "").split(","), ...String(o.products || "").split(",")].map(x => x.trim()).filter(Boolean); const vis = new Set(); return a.filter(x => { const k = chaveMarca(x); if (vis.has(k)) return false; vis.add(k); return true; }); };
  const [selE0, setSelE] = useState(() => new Set());
  const selE = rota ? rota.sel : selE0; // v117: em Rotas, a seleção é a do roteiro
  const togSel = o => { if (rota) { rota.onToggle(o); return; } setSelE(s => { const n = new Set(s); n.has(o.id) ? n.delete(o.id) : n.add(o.id); return n; }); };
  const limparSel = () => { if (rota) rota.onClear(); else setSelE(new Set()); };
  const [pModal, setPModal] = useState(null); // { orgs:[o], lote:bool }
  const [pMsg, setPMsg] = useState("");
  const salvarP = async (marcas, modo) => {
    const os = pModal.orgs; let lista;
    if (modo === "set") { const o = os[0]; const at = (prospDe ? prospDe(o) : []).map(x => x.industria); const kS = new Set(marcas.map(chaveMarca)), kA = new Set(at.map(chaveMarca));
      lista = [{ o, add: marcas.filter(m => !kA.has(chaveMarca(m))), rem: at.filter(m => !kS.has(chaveMarca(m))) }]; }
    else if (modo === "add") lista = os.map(o => { const kC = new Set(compraDe(o).map(chaveMarca)); return { o, add: marcas.filter(m => !kC.has(chaveMarca(m))), rem: [] }; }).filter(x => x.add.length);
    else lista = os.map(o => { const kA = new Set((prospDe ? prospDe(o) : []).map(x => chaveMarca(x.industria))); return { o, add: [], rem: marcas.filter(m => kA.has(chaveMarca(m))) }; }).filter(x => x.rem.length);
    if (!lista.length) { setPModal(null); setPMsg(modo === "rem" ? "Nenhuma das empresas selecionadas estava em prospecção dessas marcas." : "Todas as selecionadas já compram essas marcas."); return; }
    if (!onProspSalvar) return;
    const r = await onProspSalvar(lista);
    setPModal(null); if (pModal.lote && !rota) setSelE(new Set());
    setPMsg(r.falha ? `Gravei ${r.ok} de ${lista.length}. ${r.falha} falharam — tente de novo.` : `✓ Prospecção ${modo === "rem" ? "encerrada" : "gravada"} em ${r.ok} empresa(s).`);
  };
  // v108: planilha de prospecção — baixar (lista atual, uma coluna por marca com "X") e carregar preenchida
  const [pUp, setPUp] = useState(null); const [pUpLo, setPUpLo] = useState(false); const upRef = useRef(null);
  const [plEscolha, setPlEscolha] = useState(false); // v110: escolher o formato da planilha
  const baixarProsp = async (modo = "colunas") => {
    setPlEscolha(false); setPMsg("Gerando planilha…");
    try {
      const { gerarPlanilhaProsp } = await import("../planilhaProsp.js");
      // v109: SEMPRE a carteira inteira (inclusive Excluídos), sem depender dos filtros da tela
      const vis = new Set(); const todos = [...(allOrgs || []), ...(excl || [])].filter(o => { if (vis.has(o.id)) return false; vis.add(o.id); return true; }).sort((a, b) => (a.nickname || a.name || "").localeCompare(b.nickname || b.name || ""));
      const cl = todos.filter(o => cnpjLimpo(o.cnpj)).map(o => ({ cnpj: cnpjLimpo(o.cnpj).padStart(14, "0"), nome: o.nickname || o.name || "", razao: o.legalName || "", cidade: o.addr?.city_name || o.addr?.city || "", uf: o.addr?.state || "", resp: o.owner || "", cat: o.cat || "", compra: compraDe(o), prosp: prospDe ? prospDe(o).map(x => x.industria) : [] }));
      const blob = gerarPlanilhaProsp(cl, marcasCadastro(), chaveMarca, modo);
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `prospeccao-${modo === "celula" ? "1-celula-" : ""}${todayLocal()}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
      setPMsg(`✓ Planilha com ${cl.length} empresa(s) baixada (carteira inteira, inclusive excluídos). Marque X nas marcas e carregue em "Carregar prospecção".`);
    } catch (e) { setPMsg("Erro ao gerar a planilha: " + (e.message || e)); }
  };
  const lerProsp = async file => {
    if (!file) return; setPMsg(""); setPUpLo(true);
    try {
      const { lerPlanilha, marcado, marcasDaCelula } = await import("../planilhaProsp.js");
      const d = await lerPlanilha(file);
      const cab = d.cab.map(h => String(h || "").trim());
      const iC = cab.findIndex(h => /cnpj/i.test(h));
      if (iC < 0) throw new Error("a planilha precisa da coluna CNPJ (use a planilha baixada aqui).");
      const MARCAS = marcasCadastro();
      const colM = MARCAS.map(m => [m, cab.findIndex(h => chaveMarca(h) === chaveMarca(m))]).filter(([, i]) => i >= 0);
      // v110: formato "uma célula" — coluna "Marcas em prospecção" (ou "Prospecção") com várias marcas separadas por vírgula
      const iCel = colM.length ? -1 : cab.findIndex(h => /PROSPEC/.test(chaveMarca(h)));
      if (!colM.length && iCel < 0) throw new Error("nenhuma coluna de marca reconhecida (ex.: TRAMONTINA, PADO… ou \"Marcas em prospecção\").");
      const kCols = new Set((iCel >= 0 ? MARCAS : colM.map(([m]) => m)).map(chaveMarca)); const naoRec = new Set();
      const porCnpj = new Map([...(allOrgs || []), ...(excl || [])].filter(o => cnpjLimpo(o.cnpj)).map(o => [cnpjLimpo(o.cnpj).padStart(14, "0"), o]));
      const itens = [], nao = [], vistos = new Set(); let ignor = 0, marc = 0;
      for (const l of d.linhas) {
        const cn = cnpjLimpo(l[iC]); if (!cn) continue; const o = porCnpj.get(cn.padStart(14, "0"));
        if (!o) { nao.push(cn); continue; } if (vistos.has(o.id)) continue; vistos.add(o.id);
        const kC = new Set(compraDe(o).map(chaveMarca)); const at = (prospDe ? prospDe(o) : []).map(x => x.industria); const kA = new Set(at.map(chaveMarca));
        let quer; if (iCel >= 0) { const r = marcasDaCelula(l[iCel], MARCAS, chaveMarca); quer = r.ok; r.nao.forEach(t => naoRec.add(t)); } else quer = colM.filter(([, i]) => marcado(l[i])).map(([m]) => m);
        marc += quer.length;
        const ok = quer.filter(m => !kC.has(chaveMarca(m))); ignor += quer.length - ok.length; const kQ = new Set(ok.map(chaveMarca));
        const add = ok.filter(m => !kA.has(chaveMarca(m))), rem = at.filter(m => kCols.has(chaveMarca(m)) && !kQ.has(chaveMarca(m)));
        if (add.length || rem.length) itens.push({ o, add, rem });
      }
      setPUp({ arq: file.name, itens, nao, ignor, marc, lidas: vistos.size, encerrar: true, formato: iCel >= 0 ? "uma célula" : "colunas", naoRec: [...naoRec] });
    } catch (e) { setPMsg("Não consegui ler a planilha: " + (e.message || e)); }
    setPUpLo(false); if (upRef.current) upRef.current.value = "";
  };
  const gravarUp = async () => {
    const lista2 = pUp.itens.map(x => ({ o: x.o, add: x.add, rem: pUp.encerrar ? x.rem : [] })).filter(x => x.add.length || x.rem.length);
    if (!lista2.length || !onProspSalvar) { setPUp(null); return; }
    setPUpLo(true); const r = await onProspSalvar(lista2); setPUpLo(false); setPUp(null);
    setPMsg(r.falha ? `Gravei ${r.ok} de ${lista2.length} empresa(s). ${r.falha} falharam — carregue a planilha de novo para tentar o restante.` : `✓ Prospecção atualizada em ${r.ok} empresa(s) pela planilha.`);
  };
  // v111: "Colocar em rota" — empresas selecionadas → roteiro de um dia (junta com o que já houver), ordem pela localização
  const [rd, setRd] = useState(null); // { orgs, dia, uid, lo, msg, feito, avisos }
  const orgPorId = useMemo(() => { const m = new Map(); [...(allOrgs || []), ...(excl || [])].forEach(o => m.set(o.id, o)); return m; }, [allOrgs, excl]);
  const abrirRd = () => {
    const orgs = [...selE].map(id => orgPorId.get(id)).filter(Boolean);
    setRd({ orgs, dia: amanhaR(), uid: String(user?.id || ""), lo: false, msg: "", feito: null, avisos: null });
    crm(token, `/api/crm/tarefas?desde=${todayLocal()}&limit=3000`).then(d => {
      const ag = {}; (d.tarefas || []).forEach(t => { if (t.done || String(t.type || "").toUpperCase() !== "VISITA" || !t.orgId) return; const dd = String(t.due || "").slice(0, 10); if (dd >= todayLocal()) (ag[t.orgId] = ag[t.orgId] || []).push(`${dd.slice(8, 10)}/${dd.slice(5, 7)} · ${String(t.userName || "").split(" ")[0]}`); });
      setRd(r => r ? { ...r, avisos: ag } : r);
    }).catch(() => setRd(r => r ? { ...r, avisos: {} } : r));
  };
  const colocarRota = async () => {
    const { dia, uid } = rd; const U = USERS.find(u => String(u.id) === String(uid)) || { id: user?.id, n: user?.name };
    const pref = String(uid) === String(user?.id) ? sL(`jc:rotaPlan:${uid}`, {}) : {};
    const casa = HOMES[uid] || null; const partida = pref.partidaTipo === "outro" && pref.outro ? pref.outro : casa;
    if (!partida) { setRd(r => ({ ...r, msg: `Sem endereço de partida cadastrado para ${U.n}.` })); return; }
    const voltar = pref.voltar !== false, saida = pref.saida || "08:00", mv = Number(pref.minVisita) || 30;
    setRd(r => ({ ...r, lo: true, msg: "" }));
    try {
      const d = await crm(token, `/api/crm/tarefas?desde=${dia}&ate=${encodeURIComponent(dia + "T23:59:59-04:00")}&limit=500`);
      const nrm = x => String(x || "").toLowerCase().trim(); const meu = t => String(t.userId || "") === String(U.id) || nrm(t.userName) === nrm(U.n);
      const rot = (d.tarefas || []).filter(t => /^Roteiro planejado/.test(String(t.text || "")) && String(t.type || "").toUpperCase() === "VISITA" && meu(t) && String(t.due || "").slice(0, 10) === dia).sort((a, b) => String(a.due).localeCompare(String(b.due)));
      const abertas = rot.filter(t => !t.done), feitas = new Set(rot.filter(t => t.done).map(t => Number(t.orgId)));
      const ids = []; const semGps = [];
      [...abertas.map(t => Number(t.orgId)), ...rd.orgs.map(o => o.id)].forEach(id => { if (!id || ids.includes(id) || feitas.has(id)) return; if (plocs?.[id]?.lat != null) ids.push(id); else { const o = orgPorId.get(id); if (o && !semGps.includes(o.nickname || o.name)) semGps.push(o.nickname || o.name); } });
      if (!ids.length) throw new Error("nenhuma empresa com GPS para colocar na rota.");
      if (ids.length > 30) throw new Error(`o dia ficaria com ${ids.length} paradas — o máximo é 30.`);
      const r = await otimizar(partida, ids.map(id => ({ id, lat: plocs[id].lat, lng: plocs[id].lng })), voltar);
      for (const a of abertas) await crm(token, `/api/crm/atividades?id=${a.d1_id}`, { method: "DELETE" });
      let t = paraMinR(saida), ok = 0; const N = r.ordem.length;
      for (const [i, pt] of r.ordem.entries()) {
        t += r.legs[i]?.min || 0; const hh = hhmmR(t); t += mv; const o = orgPorId.get(pt.id);
        await crm(token, "/api/crm/atividades", { method: "POST", body: JSON.stringify({ org_id: pt.id, cnpj: cnpjLimpo(o?.cnpj) || null, org_nome: o ? (o.nickname || o.name) : "", tipo: "VISITA", texto: `Roteiro planejado — parada ${i + 1} de ${N}`, origem: "tarefa", due_em: `${dia}T${hh}:00-04:00`, agendor_id: null, user_id: Number(U.id) || null, user_nome: U.n }) });
        ok++;
      }
      const km = r.legs.reduce((a, l) => a + l.km, 0);
      setRd(x => ({ ...x, lo: false, feito: { n: ok, km, antes: abertas.length, semGps, estimado: r.estimado, ordem: r.ordem.map(z => { const o = orgPorId.get(z.id); return o ? (o.nickname || o.name) : z.id; }), resp: U.n, meu: String(U.id) === String(user?.id) } }));
      if (!rota) setSelE(new Set()); onCrmChange && onCrmChange();
    } catch (e) { setRd(x => ({ ...x, lo: false, msg: "Não foi possível: " + (e.message || e) })); }
  };
  const [filtAberto, setFiltAberto] = useState(false);
  // v85: quem tem pessoa de contato (carrega só quando o filtro de contato é usado)
  const [cttSet, setCttSet] = useState(null);
  useEffect(() => { if (!fCtt.length || cttSet || !token) return; let vivo = true;
    crm(token, "/api/crm/contatos-todos?limit=5000").then(d => { if (!vivo) return; const ids = new Set(), cn = new Set(); (d.contatos || []).forEach(c => { if (c.org_id) ids.add(Number(c.org_id)); const k = cnpjLimpo(c.cnpj); if (k) cn.add(k); }); setCttSet({ ids, cn }); }).catch(() => setCttSet({ ids: new Set(), cn: new Set() }));
    return () => { vivo = false; }; }, [fCtt, cttSet, token]);
  const [ordem, setOrdem] = useState(1); // 1 = A→Z, -1 = Z→A
  const [ordKey, setOrdKey] = useState(() => rota ? (p0.ordKey || "prio") : "nome"); // v103: nome | uv | uc · v117 (Rotas): prio | perto
  const ordenar = k => { if (ordKey === k) setOrdem(o => -o); else { setOrdKey(k); setOrdem(k === "nome" ? 1 : -1); } };
  useEffect(() => { sS(PREF, { fCat, fResp, fRfv, fGrp, fSr, fCid, fCanal, fCtt, fInd, fSit, fBai, fUv, fUc, fPr, fTel, fSeg, ...(rota ? { ordKey } : {}) }); }, [fCat, fResp, fRfv, fGrp, fSr, fCid, fCanal, fCtt, fInd, fSit, fBai, fUv, fUc, fPr, fTel, fSeg, ordKey]); // eslint-disable-line
  const seta = k => ordKey === k ? (ordem === 1 ? " ▲" : " ▼") : "";
  const [vc, setVc] = useState(60);
  const resps = useMemo(() => { const s = new Set(USERS.map(u => u.n)); (allOrgs||[]).forEach(o => { if (o.owner) s.add(o.owner); }); return [...s].sort(); }, [allOrgs]);
  const cidades = useMemo(() => { const s = new Set(); (allOrgs||[]).forEach(o => { const c = o.addr?.city_name || o.addr?.city; if (c) s.add(c); }); return [...s].sort(); }, [allOrgs]);
  const SEM_SEG = "(sem segmento)";
  // v115: "Mat. Construção" (cadastro antigo) conta como "Materiais de Construção"
  const segCanon = v => { const t = String(v || "").trim(); return /^mat\.?\s*constru/i.test(normBusca(t)) ? "Materiais de Construção" : t; };
  const segDe = o => segCanon(o.sector) || SEM_SEG;
  const segsE = useMemo(() => { const s = new Set(SECTORS.map(x => segCanon(x.n))); [...(allOrgs || []), ...(excl || [])].forEach(o => { const v = segCanon(o.sector); if (v) s.add(v); }); return [...[...s].sort((a, b) => a.localeCompare(b)), SEM_SEG]; }, [allOrgs, excl]);
  const gruposE = useMemo(() => { const s = new Set(); (allOrgs||[]).forEach(o => { const g = ((o.grupo || "").replace("Grupo: ", "")).trim(); if (g) s.add(g); }); return [...s].sort(); }, [allOrgs]);
  const lista = useMemo(() => {
    let l = (q.trim() || fCat.includes("Excluido")) ? [ ...(allOrgs || []), ...(excl || []) ] : (allOrgs || []);
    if (q.trim()) { const n = normBusca(q).replace(/[.\-\/]/g, "");
      const casa = o => normBusca([o.name, o.nickname, o.legalName, cnpjLimpo(o.cnpj), o.addr?.district, o.addr?.city_name, o.email, o.phone].filter(Boolean).join(" ")).replace(/[.\-\/]/g, "").includes(n);
      l = l.filter(casa); }
    if (fCat.length) l = l.filter(o => fCat.includes(o.cat));
    if (fResp.length) l = l.filter(o => fResp.includes(o.owner));
    if (fCanal.length) l = l.filter(o => fCanal.includes(o.canal || "Presencial"));
    if (fSeg.length) l = l.filter(o => fSeg.includes(segDe(o)));
    if (fCid.length) l = l.filter(o => fCid.includes(o.addr?.city_name || o.addr?.city));
    if (fGrp.length) l = l.filter(o => fGrp.includes(((o.grupo || "").replace("Grupo: ", "")).trim()));
    if (fCtt.length && cttSet) { const tem = o => cttSet.ids.has(Number(o.id)) || (cnpjLimpo(o.cnpj) && cttSet.cn.has(cnpjLimpo(o.cnpj)));
      l = l.filter(o => (fCtt.includes("Com pessoa de contato") && tem(o)) || (fCtt.includes("Sem pessoa de contato") && !tem(o))); }
    if (fRfv.length || fSr.length) l = l.filter(o => { const r = rfvDe(o); if (!r) return false;
      if (fRfv.length && !fRfv.includes(r.rfv)) return false; if (fSr.length && !fSr.includes(r.status)) return false; return true; });
    // v103: Marca × Situação na marca — mesma regra de PDVs (sem situação = compra OU prospecção)
    if (fInd.length || fSit.length) { const mk = new Set((fInd.length ? fInd : marcasCadastro()).map(chaveMarca)); const qC = !fSit.length || fSit.includes("Compra"), qP = !fSit.length || fSit.includes("Prospecção");
      l = l.filter(o => { const compra = String(rfvDe(o)?.inds || "").split(",").some(i => mk.has(chaveMarca(i))); const pr = prospDe ? prospDe(o).some(x => mk.has(chaveMarca(x.industria))) : false; return (qC && compra) || (qP && pr); }); }
    if (fBai.length) { const kb = new Set(fBai.map(b => normBusca(b).trim())); l = l.filter(o => kb.has(normBusca(fixMojibake(o.addr?.district || "")).trim() || "(sem bairro)")); }
    if (fUv.length) l = l.filter(o => { const v = uvDe(o); return fUv.includes(faixaD(v ? diasAte(v.d) : null)); });
    if (fUc.length) l = l.filter(o => { const d = ucDe(o); return fUc.includes(faixaD(d ? diasAte(d) : null)); });
    if (fPr.length) l = l.filter(o => { const ps = (prospDe ? prospDe(o) : []).map(x => chaveMarca(x.industria)); return fPr.some(v => v === "Com prospecção" ? ps.length > 0 : v === "Sem prospecção" ? !ps.length : ps.includes(chaveMarca(v))); });
    if (fTel.length) l = l.filter(o => fTel.some(v => v === "Com telefone" ? !!o.phone : v === "Sem telefone" ? !o.phone : v === "Com e-mail" ? !!o.email : !o.email));
    if (rota?.ocultaDist && rota.verDe) l = l.filter(o => rota.verDe(o) !== "Atender a distância");
    const nome = o => o.nickname || o.name || "";
    if (ordKey === "nome") return [...l].sort((a, b) => ordem * nome(a).localeCompare(nome(b)));
    if (rota && (ordKey === "prio" || ordKey === "perto")) { // v117: decora → ordena (prioridade do roteiro ou distância da partida)
      const fn = ordKey === "prio" ? (o => -rota.prioDe(o)) : (o => rota.distDe(o));
      return l.map(o => [fn(o), nome(o), o]).sort((a, b) => (a[0] - b[0]) || a[1].localeCompare(b[1])).map(x => x[2]); }
    const val = o => ordKey === "uv" ? (uvDe(o)?.d || "") : (ucDe(o) || "");
    return [...l].sort((a, b) => { const va = val(a), vb = val(b); if (!va && !vb) return nome(a).localeCompare(nome(b)); if (!va) return 1; if (!vb) return -1; return ordem * va.localeCompare(vb) || nome(a).localeCompare(nome(b)); });
  }, [allOrgs, excl, q, fSeg, fCat, fResp, fCid, fRfv, fGrp, fSr, fCanal, fCtt, fInd, fSit, fBai, fUv, fUc, fPr, fTel, prospDe, cttSet, ordem, ordKey, uvSrv, uvLocal, rfv, rota]); // eslint-disable-line
  // v111: opções (com contagem) dos filtros de coluna — sobre a base inteira
  const opcCol = useMemo(() => {
    const base = [...(allOrgs || []), ...(excl || [])]; const cont = (fn) => { const m = new Map(); base.forEach(o => { const v = fn(o); (Array.isArray(v) ? v : [v]).forEach(x => { if (x != null && x !== "") m.set(x, (m.get(x) || 0) + 1); }); }); return m; };
    const lista_ = (ordemV, m, sortAlpha) => { const ks = ordemV || [...m.keys()]; const out = ks.map(v => ({ v, l: v, n: m.get(v) || 0 })); return sortAlpha ? out.sort((a, b) => a.l.localeCompare(b.l)) : out; };
    const bai = new Map(), baiL = {}; base.forEach(o => { const b = fixMojibake(o.addr?.district || "").trim() || "(sem bairro)"; const k = normBusca(b).trim(); bai.set(k, (bai.get(k) || 0) + 1); if (!baiL[k]) baiL[k] = b; });
    const marcas = marcasCadastro();
    return {
      cat: lista_([...CATS, "Excluido"], cont(o => o.cat)),
      bairro: [...bai.entries()].map(([k, n]) => ({ v: baiL[k], l: baiL[k], n })).sort((a, b) => a.l.localeCompare(b.l)),
      cidade: lista_(null, cont(o => o.addr?.city_name || o.addr?.city), true),
      seg: lista_(segsE, cont(segDe)).filter(x => x.n > 0),
      rfv: lista_(["Campeão", "Leal", "Em Crescimento", "Em Risco", "Inativo"], cont(o => rfvDe(o)?.rfv)),
      uv: lista_(FAIXAS_D, cont(o => { const v = uvDe(o); return faixaD(v ? diasAte(v.d) : null); })),
      uc: lista_(FAIXAS_D, cont(o => { const d = ucDe(o); return faixaD(d ? diasAte(d) : null); })),
      prosp: lista_(["Com prospecção", "Sem prospecção", ...marcas], cont(o => { const ps = (prospDe ? prospDe(o) : []).map(x => x.industria); const ks = new Set(ps.map(chaveMarca)); return [ps.length ? "Com prospecção" : "Sem prospecção", ...marcas.filter(m => ks.has(chaveMarca(m)))]; })),
      resp: lista_(resps, cont(o => o.owner)),
      ctt: lista_(["Com telefone", "Sem telefone", "Com e-mail", "Sem e-mail"], cont(o => [o.phone ? "Com telefone" : "Sem telefone", o.email ? "Com e-mail" : "Sem e-mail"])),
    };
  }, [allOrgs, excl, rfv, uvSrv, uvLocal, prospDe, resps, segsE]); // eslint-disable-line
  const th = { textAlign: "left", padding: "10px 10px", fontSize: 12.5, fontWeight: 600, color: S.t2, whiteSpace: "nowrap", borderBottom: `1px solid ${S.brd}`, position: "sticky", top: 0, background: S.cardSolid, zIndex: 1 };
  const td = { padding: "10px 10px", fontSize: 13, color: S.txt, borderBottom: `1px solid ${S.brd}`, whiteSpace: "nowrap", verticalAlign: "middle" };

  // ── Planilhas: CNPJ SEMPRE na 1ª coluna, gravado como TEXTO (preserva o zero à esquerda) ──
  const [importar, setImportar] = useState(false);
  const [impMsg, setImpMsg] = useState("");
  const [impLog, setImpLog] = useState([]);

  const exportar = async () => {
    let ctts = [], vincs = [];
    try { const d = await crm(token, "/api/crm/contatos-todos?limit=5000"); ctts = d.contatos || []; } catch (e) { alert("Não consegui carregar os contatos: " + e.message); }
    try { const v = await crm(token, "/api/crm/contato-vinculos-todos"); vincs = v.vinculos || []; } catch (e) {}
    const porId = new Map(ctts.map(c => [c.id, c]));
    const prio = (c) => { const g = (c.cargo || "").toLowerCase(); if (/comprad/.test(g)) return 0; if (/propriet|dono|s[oó]ci/.test(g)) return 1; return 2; };
    const deOrg = (o) => {
      const k = cnpjLimpo(o.cnpj);
      const proprios = ctts.filter(c => (c.org_id && c.org_id === o.id) || (k && cnpjLimpo(c.cnpj) === k));
      const ids = new Set(proprios.map(c => c.id));
      const ligados = vincs.filter(v => ((v.org_id && Number(v.org_id) === Number(o.id)) || (k && cnpjLimpo(v.cnpj) === k)) && !ids.has(v.contato_id))
        .map(v => porId.get(v.contato_id)).filter(Boolean);
      return [...proprios, ...ligados].sort((a, b) => prio(a) - prio(b));
    };
    const fmtP = (c) => c ? (c.nome + (c.cargo ? " (" + c.cargo + ")" : "")) : "";
    const rows = [COLS_EMP.slice()];
    lista.forEach(o => { const ps = deOrg(o); const p1 = ps[0];
      rows.push([txtCel(cnpjLimpo(o.cnpj)), o.nickname || o.name, o.legalName || "", (o.grupo || "").replace("Grupo: ", ""), o.addr?.state || "", o.addr?.city_name || o.addr?.city || "", o.addr?.district || "", o.addr?.street || "", txtCel(soDig(o.addr?.zip)),
        o.cat || "", o.canal || "Presencial", o.owner || "",
        p1 ? p1.nome : "", p1 ? (p1.cargo || "") : "", txtCel(p1 ? (p1.telefone || p1.whatsapp || o.phone || "") : (o.phone || "")), p1 ? (p1.email || o.email || "") : (o.email || ""),
        fmtP(ps[1]), txtCel(ps[1] ? (ps[1].telefone || ps[1].whatsapp || "") : ""),
        fmtP(ps[2]), txtCel(ps[2] ? (ps[2].telefone || ps[2].whatsapp || "") : ""),
        fmtP(ps[3]), txtCel(ps[3] ? (ps[3].telefone || ps[3].whatsapp || "") : ""),
        uvDe(o)?.d ? dmy(uvDe(o).d) : "", uvDe(o)?.u || "", ucDe(o) ? dmy(ucDe(o)) : "", String(rfvDe(o)?.inds || "").split(",").filter(Boolean).join(", "), prospDe ? prospDe(o).map(x => x.industria).join(", ") : ""]); });
    csv(rows, `empresas-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const baixarModelo = () => {
    const rows = [COLS_IMP.slice()];
    [...(allOrgs || [])].sort((a, b) => (a.nickname || a.name || "").localeCompare(b.nickname || b.name || "")).forEach(o =>
      rows.push([txtCel(cnpjLimpo(o.cnpj)), o.nickname || o.name || "", o.legalName || "", (o.grupo || "").replace("Grupo: ", ""), o.addr?.state || "", o.addr?.city_name || o.addr?.city || "", o.addr?.district || "", o.addr?.street || "", txtCel(soDig(o.addr?.zip)), o.cat || "", o.canal || "Presencial", o.owner || "", txtCel(o.phone || ""), o.email || ""]));
    csv(rows, `Jordan_Modelo_Empresas_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const importarArquivo = async (file) => {
    const texto = await file.text();
    const linhas = parseCSVEmp(texto);
    if (linhas.length < 2) { alert("Planilha vazia. Use o modelo (CNPJ na 1ª coluna)."); return; }
    const hdr = linhas[0].map(h => norm(h));
    const ix = (...alvos) => hdr.findIndex(h => alvos.some(a => h.includes(a)));
    const iCnpj = 0; // padronizado: CNPJ é sempre a 1ª coluna
    if (!/cnpj/.test(hdr[0] || "")) { alert("A 1ª coluna precisa se chamar CNPJ.\nBaixe o modelo e use o mesmo cabeçalho."); return; }
    const iFant = ix("nome fantasia", "fantasia"), iRaz = ix("razao social", "razao"), iGrp = ix("grupo"),
      iUf = ix("uf"), iCid = ix("cidade"), iBai = ix("bairro"), iEnd = ix("endereco"), iCep = ix("cep"),
      iCat = ix("categoria"), iCanal = ix("canal"), iResp = ix("responsavel"), iTel = ix("telefone"), iMail = ix("mail");
    const val = (cols, i) => (i >= 0 ? String(cols[i] ?? "").replace(/^="?|"?$/g, "").trim() : "");
    const body = linhas.slice(1).map(c => ({
      cnpj: cnpjLimpo(val(c, iCnpj).replace(/^=/, "")), fantasia: val(c, iFant), razao: val(c, iRaz), grupo: val(c, iGrp),
      uf: val(c, iUf), cidade: val(c, iCid), bairro: val(c, iBai), endereco: val(c, iEnd), cep: soDig(val(c, iCep)),
      categoria: val(c, iCat), canal: val(c, iCanal), responsavel: val(c, iResp), telefone: val(c, iTel), email: val(c, iMail),
    })).filter(r => cnpjFormatoOk(r.cnpj));
    if (!body.length) { alert("Nenhuma linha com CNPJ válido (14 posições, números ou letras) na 1ª coluna."); return; }
    if (!confirm(`Processar ${body.length} empresa(s)?\nCNPJ existente = atualizar · CNPJ novo = cadastrar.`)) return;
    setImpLog([]); let ok = 0, novos = 0, falhas = 0; const log = [];
    for (let i = 0; i < body.length; i++) {
      const r = body[i];
      setImpMsg(`Processando ${i + 1} de ${body.length}...`);
      const org = (allOrgs || []).find(o => cnpjLimpo(o.cnpj) === r.cnpj) || (excl || []).find(o => cnpjLimpo(o.cnpj) === r.cnpj);
      const corpo = { cnpj: r.cnpj, fantasia: r.fantasia || null, razao: r.razao || null, cidade: r.cidade || null, uf: r.uf || null,
        grupo: r.grupo || null, categoria_nome: r.categoria || null, vendedor: r.responsavel || null,
        endereco: r.endereco || null, bairro: r.bairro || null, cep: r.cep || null, telefone: r.telefone || null, email: r.email || null, canal: r.canal || null };
      try {
        if (org) { await crm(token, "/api/crm/cliente-upsert", { method: "POST", body: JSON.stringify({ ...corpo, org_id: org.id }) }); ok++; log.push(`${(r.fantasia || r.cnpj).slice(0, 34)}`); }
        else { await crm(token, "/api/crm/cliente-criar", { method: "POST", body: JSON.stringify({ ...corpo, rua: r.endereco || null }) }); novos++; log.push(`${(r.fantasia || r.cnpj).slice(0, 34)}`); }
      } catch (e) { falhas++; log.push(`${(r.fantasia || r.cnpj).slice(0, 28)}: ${e.message}`); }
      setImpLog([...log]);
    }
    setImpMsg("");
    alert(`Concluído!\n${ok} atualizadas\n${novos} cadastradas\n${falhas} falharam\n\nToque em (sincronizar) no topo para ver na lista.`);
    onCrmChange && onCrmChange();
  };

  return (<div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
      <p style={{ margin: 0, fontSize: 12.5, color: S.ts }}>Exibindo <b style={{ color: S.txt }}>{Math.min(vc, lista.length)}</b> de <b style={{ color: S.txt }}>{lista.length}</b> empresas</p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <ColunasMenu cols={COLS_E} ocultas={ocultas} setOcultas={setOcultas} nomeW={nomeW} setNomeW={setNomeW} quebra={quebra} setQuebra={setQuebra} nLarg={Object.keys(larg).filter(k => k !== "nome").length} onRestaurar={() => { setOcultas([]); setLarg({}); setQuebra(false); }} />
        <button onClick={onNovaEmpresa} style={{ display: "flex", alignItems: "center", gap: 5, background: S.sol.pri, color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "8px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}><Plus size={14}/>Adicionar empresa</button>
      </div>
    </div>
    {rota && <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
      <select value={ordKey} onChange={e => { setOrdKey(e.target.value); setOrdem(e.target.value === "nome" ? 1 : -1); }} aria-label="Ordenar" style={{ fontSize: 12.5, padding: "6px 8px", height: 34 }}>
        <option value="prio">Ordenar: prioridade</option><option value="perto">Ordenar: mais perto da partida</option><option value="nome">Ordenar: A → Z</option><option value="uv">Ordenar: última visita</option><option value="uc">Ordenar: última compra</option>
      </select>
      {(() => { const CV = ["Cuiabá", "Várzea Grande"]; const on = fCid.length === 2 && CV.every(c => fCid.includes(c)); return <button onClick={() => { setFCid(on ? [] : CV); setVc(60); }} aria-pressed={on} style={{ height: 34, padding: "0 12px", borderRadius: "var(--r-ctl)", fontSize: 12.5, fontWeight: 600, border: `1px solid ${on ? S.txt : S.inpBdr}`, background: on ? S.txt : "transparent", color: on ? S.bg : S.txt, cursor: "pointer" }}>Cuiabá + VG</button>; })()}
      <button onClick={() => rota.setOcultaDist(v => !v)} aria-pressed={!!rota.ocultaDist} title="Clientes cujo retorno não cobre visita presencial" style={{ height: 34, padding: "0 12px", borderRadius: "var(--r-ctl)", fontSize: 12.5, fontWeight: 600, border: `1px solid ${rota.ocultaDist ? S.txt : S.inpBdr}`, background: rota.ocultaDist ? S.txt : "transparent", color: rota.ocultaDist ? S.bg : S.txt, cursor: "pointer" }}>{rota.ocultaDist ? "Ocultando \"atender a distância\"" : "Mostrando \"atender a distância\""}</button>
      {rota.aviso && <span style={{ fontSize: 12, color: S.ts }}>{rota.aviso}</span>}
    </div>}
    {/* v85: busca + "Filtros · N" + etiquetas — mesmo padrão de PDVs e Análise */}
    <div style={{ display: "flex", alignItems: "center", gap: 10, background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "0 12px", height: 46, marginBottom: 14 , boxShadow: "var(--card-shadow)"}}>
      <Search size={17} strokeWidth={1.8} color="var(--t3)" style={{ flexShrink: 0 }} />
      <input value={q} onChange={e => { setQ(e.target.value); setVc(60); }} placeholder="Nome, CNPJ, bairro, cidade, e-mail ou telefone" aria-label="Buscar empresa" style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, fontSize: 15 }} />
      {q && <button onClick={() => { setQ(""); setVc(60); }} aria-label="Limpar busca" style={{ border: "none", padding: 4, color: S.ts, display: "flex", background: "transparent" }}><X size={16} /></button>}
    </div>
    {(() => { const grupos = [[fCat, setFCat], [fSeg, setFSeg], [fResp, setFResp], [fCid, setFCid], [fCanal, setFCanal], [fGrp, setFGrp], [fRfv, setFRfv], [fSr, setFSr], [fCtt, setFCtt], [fInd, setFInd], [fSit, setFSit], [fBai, setFBai, "Bairro: "], [fUv, setFUv, "Visita: "], [fUc, setFUc, "Compra: "], [fPr, setFPr, "Prosp.: "], [fTel, setFTel]];
      const chips = grupos.flatMap(([vals, set, pre = ""]) => vals.map(v => ({ k: pre + v, l: pre + v, tira: () => { set(vals.filter(x => x !== v)); setVc(60); } })));
      const limpar = () => { grupos.forEach(([, set]) => set([])); setVc(60); };
      return (<>
        <div style={{ display: "flex", gap: 6, alignItems: "center", overflowX: "auto", paddingBottom: 2, marginBottom: filtAberto ? 10 : 8 }}>
          <button onClick={() => setFiltAberto(v => !v)} aria-expanded={filtAberto} style={{ flexShrink: 0, height: 36, padding: "0 12px", borderRadius: "var(--r-ctl)", display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, border: `1px solid ${filtAberto || chips.length ? S.txt : S.inpBdr}`, background: filtAberto || chips.length ? S.txt : "transparent", color: filtAberto || chips.length ? S.bg : S.txt, cursor: "pointer" }}><SlidersHorizontal size={14} strokeWidth={2} />Filtros{chips.length ? ` · ${chips.length}` : ""}</button>
          {chips.map(c => <button key={c.k} onClick={c.tira} title="Remover filtro" style={{ flexShrink: 0, height: 36, padding: "0 10px 0 12px", borderRadius: "var(--r-ctl)", display: "flex", alignItems: "center", gap: 6, fontSize: 13, border: `1px solid ${S.inpBdr}`, background: "transparent", color: S.txt, whiteSpace: "nowrap", cursor: "pointer" }}>{c.l}<X size={12} strokeWidth={2.2} color="var(--t3)" /></button>)}
          {chips.length > 1 && <button onClick={limpar} style={{ flexShrink: 0, height: 36, padding: "0 8px", border: "none", background: "transparent", color: S.ts, fontSize: 13, cursor: "pointer" }}>Limpar</button>}
          {/* v133: "Íris" — abre a Íris com o cliente MARCADO na lista (só lê a seleção; um cliente por vez) */}
          {!rota && onIris && (() => {
            const ids = [...selE]; const o1 = ids.length === 1 ? (allOrgs || []).find(x => x.id === ids[0]) : null;
            const temCnpj = o1 && cnpjLimpo(o1.cnpj || "");
            const dica = !ids.length ? "Marque um cliente para abrir na Íris" : ids.length > 1 ? "Marque só um cliente" : !temCnpj ? "Este cliente não tem CNPJ" : "Abrir a Íris já com este cliente";
            const ok = !!temCnpj; const soIcone = typeof window !== "undefined" && window.innerWidth < 640;
            return <button onClick={() => { if (ok) onIris(o1); }} disabled={!ok} aria-disabled={!ok} title={dica} aria-label="Íris" style={{ flexShrink: 0, height: 36, padding: soIcone ? "0 10px" : "0 14px", borderRadius: "var(--r-ctl)", display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, border: `1px solid ${ok ? S.pri : S.inpBdr}`, background: ok ? S.pri : "transparent", color: ok ? "#fff" : S.td, opacity: ok ? 1 : 0.6, cursor: ok ? "pointer" : "default", whiteSpace: "nowrap" }}><Sparkles size={15} strokeWidth={2} />{!soIcone && "Íris"}</button>;
          })()}
        </div>
        {filtAberto && <div style={{ background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: 12, marginBottom: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(160px,100%),1fr))", gap: 8 , boxShadow: "var(--card-shadow)"}}>
          <MultiSelect values={fCat} onChange={v => { setFCat(v); setVc(60); }} placeholder="Categoria" allLabel="Todas" colorFor={c => CC[c] || S.pri} options={[...CATS, "Excluido"]} />
          <MultiSelect values={fSeg} onChange={v => { setFSeg(v); setVc(60); }} placeholder="Segmento" allLabel="Todos" options={segsE} />
          <MultiSelect values={fResp} onChange={v => { setFResp(v); setVc(60); }} placeholder="Responsável" allLabel="Todos" options={resps} />
          <MultiSelect values={fCid} onChange={v => { setFCid(v); setVc(60); }} placeholder="Cidade" allLabel="Todas" options={cidades} />
          <MultiSelect values={fCanal} onChange={v => { setFCanal(v); setVc(60); }} placeholder="Canal" allLabel="Todos" options={CANAIS} />
          <MultiSelect values={fGrp} onChange={v => { setFGrp(v); setVc(60); }} placeholder="Grupo" allLabel="Todos" options={gruposE} />
          <MultiSelect values={fRfv} onChange={v => { setFRfv(v); setVc(60); }} placeholder="Classe RFV" allLabel="Todas" options={["Campeão", "Leal", "Em Crescimento", "Em Risco", "Inativo"]} />
          <MultiSelect values={fSr} onChange={v => { setFSr(v); setVc(60); }} placeholder="Recompra" allLabel="Todos" options={["Em Dia", "Momento de Recompra", "Atrasado"]} />
          <MultiSelect values={fCtt} onChange={v => { setFCtt(v); setVc(60); }} placeholder="Contato" allLabel="Todos" options={["Sem pessoa de contato", "Com pessoa de contato"]} />
          <MultiSelect values={fInd} onChange={v => { setFInd(v); setVc(60); }} placeholder="Marca" allLabel="Todas" options={marcasCadastro()} />
          <MultiSelect values={fSit} onChange={v => { setFSit(v); setVc(60); }} placeholder="Situação na marca" allLabel="Todas" options={["Compra", "Prospecção"]} />
        </div>}
        {fCtt.length > 0 && !cttSet && <p style={{ fontSize: 12, color: S.ts, margin: "0 0 8px" }}>Carregando contatos…</p>}
      </>); })()}
    {pModal && <ProspModal lote={pModal.lote} titulo={pModal.lote ? `Prospecção em ${pModal.orgs.length} empresa(s)` : `Marcas em prospecção · ${pModal.orgs[0].nickname || pModal.orgs[0].name}`}
      sub={pModal.lote ? "Escolha as marcas e toque em Marcar ou Encerrar." : "Marque as marcas que estão sendo prospectadas. As que o cliente já compra ficam bloqueadas."}
      compra={pModal.lote ? [] : compraDe(pModal.orgs[0])} atuais={pModal.lote ? [] : (prospDe ? prospDe(pModal.orgs[0]).map(x => x.industria) : [])}
      onSalvar={salvarP} onFechar={() => setPModal(null)} />}
    {pMsg && <p style={{ margin: "0 0 8px", fontSize: 12.5, color: pMsg.startsWith("✓") ? S.ok : S.gold }}>{pMsg}</p>}
    {rd && createPortal(<div className="jc-ov" onMouseDown={e => { if (e.target === e.currentTarget && !rd.lo) setRd(null); }} style={{ position: "fixed", inset: 0, background: "rgba(4,10,18,.66)", zIndex: 9990, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div className="jc-sheet" role="dialog" aria-label="Colocar em rota" style={{ width: "100%", maxWidth: 520, maxHeight: "calc(100vh - 24px)", overflowY: "auto", background: "var(--card-solid)", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: 16, boxShadow: "var(--shadow-dropdown)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}><CalendarPlus size={18} color={S.pl} /><span style={{ flex: 1, fontSize: 15, fontWeight: 800, color: S.txt }}>Colocar em rota</span>
          <button onClick={() => setRd(null)} disabled={rd.lo} aria-label="Fechar" style={{ padding: 6, border: "none", display: "flex" }}><X size={17} color={S.ts} /></button></div>
        {!rd.feito ? <>
          <p style={{ margin: "0 0 10px", fontSize: 12.5, color: S.ts }}>{rd.orgs.length} empresa(s) selecionada(s). Se o dia já tiver roteiro, elas entram nele e a <b>ordem é recalculada pela localização</b> (partida e volta: casa do responsável). Depois dá para ajustar em Rotas.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <DateField value={rd.dia} onChange={d => d && setRd(r => ({ ...r, dia: d }))} today={todayLocal()} placeholder="Dia da rota" style={{ minWidth: 200, flex: 1 }} />
            <select value={rd.uid} onChange={e => setRd(r => ({ ...r, uid: e.target.value }))} aria-label="Responsável" style={{ flex: 1, minWidth: 160, fontSize: 13 }}>{USERS.map(u => <option key={u.id} value={String(u.id)}>{u.n}</option>)}</select>
          </div>
          <div style={{ maxHeight: 230, overflowY: "auto", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "4px 10px", marginBottom: 10 }}>
            {rd.orgs.map(o => { const gps = plocs?.[o.id]?.lat != null; const ag = rd.avisos?.[o.id] || []; const v = uvDe(o); const dv = v ? diasAte(v.d) : null;
              return <div key={o.id} style={{ padding: "6px 0", borderBottom: `1px solid ${S.cl}`, fontSize: 12.5 }}>
                <b style={{ color: gps ? S.txt : S.td }}>{o.nickname || o.name}</b> <span style={{ color: S.ts }}>· {o.addr?.city_name || o.addr?.city || ""}</span>
                {!gps && <span style={{ display: "block", color: S.dng, fontSize: 11.5 }}>sem GPS — fica fora (faça um check-in para capturar)</span>}
                {dv != null && dv <= 30 && <span style={{ display: "block", color: S.gold, fontSize: 11.5 }}>visitado {haDias(dv)}{v.u ? ` por ${v.u.split(" ")[0]}` : ""}</span>}
                {ag.length > 0 && <span style={{ display: "block", color: S.purple || S.gold, fontSize: 11.5 }}>já agendado: {ag.slice(0, 3).join("; ")}</span>}
              </div>; })}
          </div>
          {rd.msg && <p style={{ margin: "0 0 8px", fontSize: 12.5, color: S.gold }}>{rd.msg}</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button onClick={() => setRd(null)} disabled={rd.lo} style={{ padding: "10px 14px", fontSize: 13, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, color: S.t2, cursor: "pointer" }}>Cancelar</button>
            <button onClick={colocarRota} disabled={rd.lo || !rd.orgs.some(o => plocs?.[o.id]?.lat != null)} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800, borderRadius: "var(--r-ctl)", border: "none", background: "#0578A6", color: "#fff", cursor: "pointer" }}>{rd.lo ? "Calculando a rota…" : `Colocar na rota de ${rd.dia.slice(8, 10)}/${rd.dia.slice(5, 7)}`}</button>
          </div>
        </> : <>
          <p style={{ margin: "0 0 6px", fontSize: 13.5, color: S.ok, fontWeight: 700 }}>✓ Roteiro de {rd.dia.slice(8, 10)}/{rd.dia.slice(5, 7)} ({rd.feito.resp}): {rd.feito.n} visita(s) na Agenda{rd.feito.antes ? `, junto com as ${rd.feito.antes} que já estavam` : ""}.</p>
          <p style={{ margin: "0 0 8px", fontSize: 12, color: S.ts }}>Ordem calculada pela localização · cerca de {Math.round(rd.feito.km)} km{rd.feito.estimado ? " (estimativa em linha reta — o roteador não respondeu)" : ""}.</p>
          <ol style={{ margin: "0 0 10px", paddingLeft: 22, fontSize: 12.5, color: S.t2, maxHeight: 200, overflowY: "auto" }}>{rd.feito.ordem.map((n, i) => <li key={i}>{n}</li>)}</ol>
          {rd.feito.semGps.length > 0 && <p style={{ margin: "0 0 8px", fontSize: 12, color: S.gold }}>Ficaram fora (sem GPS): {rd.feito.semGps.join(", ")}.</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button onClick={() => setRd(null)} style={{ padding: "10px 14px", fontSize: 13, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, color: S.t2, cursor: "pointer" }}>Fechar</button>
            {rd.feito.meu && onIrRotas && <button onClick={() => { try { localStorage.setItem("jc:abrirRoteiroDia", JSON.stringify({ dia: rd.dia })); } catch {} setRd(null); onIrRotas(); }} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800, borderRadius: "var(--r-ctl)", border: "none", background: "#0578A6", color: "#fff", cursor: "pointer" }}>Abrir em Rotas para ajustar a ordem</button>}
          </div>
        </>}
      </div>
    </div>, document.body)}
    {pUp && createPortal(<div className="jc-ov" onMouseDown={e => { if (e.target === e.currentTarget && !pUpLo) setPUp(null); }} style={{ position: "fixed", inset: 0, background: "rgba(4,10,18,.66)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div className="jc-sheet" role="dialog" aria-label="Carregar prospecção" style={{ width: "100%", maxWidth: 560, maxHeight: "calc(100vh - 24px)", overflowY: "auto", background: "var(--card-solid)", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: 16, boxShadow: "var(--shadow-dropdown)" }}>
        {(() => { const nAdd = pUp.itens.reduce((t, x) => t + x.add.length, 0), nRem = pUp.itens.reduce((t, x) => t + x.rem.length, 0); const nEmp = pUp.itens.filter(x => x.add.length || (pUp.encerrar && x.rem.length)).length;
          const linha = (x, k) => <div key={k} style={{ fontSize: 12.5, color: S.t2, padding: "5px 0", borderBottom: `1px solid ${S.cl}` }}><b style={{ color: S.txt }}>{x.o.nickname || x.o.name}</b>{x.add.length ? <span style={{ color: S.ok }}> · + {x.add.join(", ")}</span> : null}{pUp.encerrar && x.rem.length ? <span style={{ color: S.dng }}> · − {x.rem.join(", ")}</span> : null}</div>;
          return <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}><Target size={18} color={S.acc} /><span style={{ flex: 1, fontSize: 15, fontWeight: 800, color: S.txt }}>Carregar prospecção</span>
              <button onClick={() => setPUp(null)} disabled={pUpLo} aria-label="Fechar" style={{ padding: 6, border: "none", display: "flex" }}><X size={17} color={S.ts} /></button></div>
            <p style={{ margin: "0 0 10px 26px", fontSize: 12, color: S.ts }}>{pUp.arq} · formato {pUp.formato} · {pUp.lidas} empresa(s) reconhecida(s) · {pUp.marc} marca(s) marcada(s)</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 10 }}>
              {[["Novas", nAdd, S.ok], ["Encerrar", pUp.encerrar ? nRem : 0, S.dng], ["Empresas", nEmp, S.pl]].map(([l, v, c]) => <div key={l} style={{ border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "8px 10px" }}><div style={{ fontSize: 11, color: S.ts }}>{l}</div><div className="num" style={{ fontSize: 20, fontWeight: 800, color: c }}>{v}</div></div>)}
            </div>
            {nRem > 0 && <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: S.t2, marginBottom: 8, cursor: "pointer" }}><input type="checkbox" checked={pUp.encerrar} onChange={e => setPUp(p => ({ ...p, encerrar: e.target.checked }))} style={{ width: 16, height: 16 }} /> Encerrar as {nRem} prospecção(ões) que não estão marcadas na planilha</label>}
            {pUp.naoRec?.length > 0 && <p style={{ margin: "0 0 6px", fontSize: 12, color: S.gold }}>Marca(s) não reconhecida(s), ignorada(s): {pUp.naoRec.slice(0, 8).join(", ")}{pUp.naoRec.length > 8 ? "…" : ""}</p>}
            {pUp.ignor > 0 && <p style={{ margin: "0 0 6px", fontSize: 12, color: S.ts }}>{pUp.ignor} marcação(ões) ignorada(s): o cliente já compra a marca.</p>}
            {pUp.nao.length > 0 && <p style={{ margin: "0 0 6px", fontSize: 12, color: S.gold }}>{pUp.nao.length} CNPJ não encontrado(s) no cadastro: {pUp.nao.slice(0, 6).join(", ")}{pUp.nao.length > 6 ? "…" : ""}</p>}
            <div style={{ maxHeight: 260, overflowY: "auto", margin: "6px 0 12px", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "4px 10px" }}>
              {nEmp ? pUp.itens.filter(x => x.add.length || (pUp.encerrar && x.rem.length)).map(linha) : <p style={{ fontSize: 12.5, color: S.ts, margin: "8px 0" }}>Nada a alterar: a planilha está igual ao que já está gravado.</p>}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={() => setPUp(null)} disabled={pUpLo} style={{ padding: "10px 14px", fontSize: 13, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, color: S.t2, cursor: "pointer" }}>Cancelar</button>
              <button onClick={gravarUp} disabled={pUpLo || !nEmp} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800, borderRadius: "var(--r-ctl)", border: "none", background: S.sol.acc, color: "#fff", cursor: "pointer", opacity: nEmp ? 1 : .5 }}>{pUpLo ? "Gravando…" : `Gravar em ${nEmp} empresa(s)`}</button>
            </div>
          </>; })()}
      </div>
    </div>, document.body)}
    {selE.size > 0 && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: S.acc + "14", border: `1px solid ${S.acc}55`, borderRadius: "var(--r-card)", padding: "8px 12px", marginBottom: 8 }}>
      <span style={{ flex: 1, minWidth: 160, fontSize: 13, color: S.txt }}><b>{selE.size}</b> empresa(s) selecionada(s){rota ? " para o roteiro" : ""}</span>
      <button onClick={() => { setPMsg(""); setPModal({ lote: true, orgs: [...(allOrgs || []), ...(excl || [])].filter(o => selE.has(o.id)) }); }} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, borderRadius: "var(--r-ctl)", border: "none", background: S.sol.acc, color: "#fff", cursor: "pointer" }}><Target size={14} /> Prospecção…</button>
      <button onClick={abrirRd} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, borderRadius: "var(--r-ctl)", border: "none", background: "#0578A6", color: "#fff", cursor: "pointer" }}><CalendarPlus size={14} /> Colocar em rota…</button>
      <button onClick={limparSel} style={{ padding: "8px 10px", fontSize: 12.5, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: "transparent", color: S.ts, cursor: "pointer" }}>Limpar seleção</button>
    </div>}
    <p className="jc-dica-rola">Deslize a tabela para o lado para ver todas as colunas →</p>
    <div className="jc-rola-x jc-fixa2" style={{ overflow: "auto", maxHeight: "calc(100vh - 260px)", background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)" , boxShadow: "var(--card-shadow)"}}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 120 + nomeW + Object.entries(LARG_PAD).reduce((t, [k, w]) => t + (V(k) ? (Number(larg[k]) || w) : 0), 0) }}>
        <thead><tr>
          <th style={{ ...th, width: 34, padding: "10px 4px 10px 10px" }}><label className="jc-caixa"><input type="checkbox" aria-label="Selecionar todas as empresas filtradas" title={rota ? "Selecionar os filtrados com GPS (até o máximo de paradas)" : undefined} checked={lista.length > 0 && lista.every(o => selE.has(o.id))} onChange={e => { if (rota) { e.target.checked ? rota.onAddMany(lista) : rota.onRemoveMany(lista); return; } setSelE(e.target.checked ? new Set(lista.map(o => o.id)) : new Set()); }} style={{ width: 16, height: 16, cursor: "pointer" }} /></label></th>
          <th style={{ ...th, cursor: "pointer", width: nomeW, minWidth: nomeW, maxWidth: nomeW, userSelect: "none" }} onClick={() => ordenar("nome")}>Nome{seta("nome")}{alca("nome", "Nome")}</th>
          {V("cat") && <th style={{ ...th, ...wSt("cat") }}>Categoria · canal<ColFiltro rot="Categoria" opcoes={opcCol.cat} vals={fCat} set={v => { setFCat(v); setVc(60); }} />{alca("cat", "Categoria")}</th>}
          {V("seg") && <th style={{ ...th, ...wSt("seg") }}>Segmento<ColFiltro rot="Segmento" opcoes={opcCol.seg} vals={fSeg} set={v => { setFSeg(v); setVc(60); }} />{alca("seg", "Segmento")}</th>}
          {V("bairro") && <th style={{ ...th, ...wSt("bairro") }}>Bairro<ColFiltro rot="Bairro" opcoes={opcCol.bairro} vals={fBai} set={v => { setFBai(v); setVc(60); }} />{alca("bairro", "Bairro")}</th>}
          {V("cidade") && <th style={{ ...th, ...wSt("cidade") }}>Cidade<ColFiltro rot="Cidade" opcoes={opcCol.cidade} vals={fCid} set={v => { setFCid(v); setVc(60); }} />{alca("cidade", "Cidade")}</th>}
          {V("rfv") && <th style={{ ...th, ...wSt("rfv") }}>RFV<ColFiltro rot="Classe RFV" opcoes={opcCol.rfv} vals={fRfv} set={v => { setFRfv(v); setVc(60); }} />{alca("rfv", "RFV")}</th>}
          {V("uv") && <th style={{ ...th, cursor: "pointer", ...wSt("uv") }} onClick={() => ordenar("uv")} title="Ordenar pela última visita">Últ. visita{seta("uv")}<ColFiltro rot="Última visita" opcoes={opcCol.uv} vals={fUv} set={v => { setFUv(v); setVc(60); }} />{alca("uv", "Últ. visita")}</th>}
          {V("uc") && <th style={{ ...th, cursor: "pointer", ...wSt("uc") }} onClick={() => ordenar("uc")} title="Ordenar pela última compra">Últ. compra{seta("uc")}<ColFiltro rot="Última compra" opcoes={opcCol.uc} vals={fUc} set={v => { setFUc(v); setVc(60); }} />{alca("uc", "Últ. compra")}</th>}
          {V("prosp") && <th style={{ ...th, ...wSt("prosp") }}>Prospecção<ColFiltro rot="Prospecção" opcoes={opcCol.prosp} vals={fPr} set={v => { setFPr(v); setVc(60); }} />{alca("prosp", "Prospecção")}</th>}
          {V("resp") && <th style={{ ...th, ...wSt("resp") }}>Responsável<ColFiltro rot="Responsável" opcoes={opcCol.resp} vals={fResp} set={v => { setFResp(v); setVc(60); }} />{alca("resp", "Responsável")}</th>}
          {V("ctt") && <th style={{ ...th, ...wSt("ctt") }}>Contato<ColFiltro rot="Contato" opcoes={opcCol.ctt} vals={fTel} set={v => { setFTel(v); setVc(60); }} />{alca("ctt", "Contato")}</th>}<th style={th}></th>
        </tr></thead>
        <tbody>
          {lista.slice(0, vc).map(o => { const cor = CC[o.cat] || S.ts; return (<tr key={o.id} style={selE.has(o.id) ? { background: S.acc + "10" } : undefined}>
            <td style={{ ...td, padding: "10px 4px 10px 10px" }}><label className="jc-caixa"><input type="checkbox" aria-label={`Selecionar ${o.nickname || o.name}`} checked={selE.has(o.id)} onChange={() => togSel(o)} style={{ width: 16, height: 16, cursor: "pointer" }} /></label></td>
            <td style={{ ...td, width: nomeW, minWidth: nomeW, maxWidth: nomeW, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: quebra ? "normal" : "nowrap" }} title={quebra ? undefined : (o.nickname || o.name)}>
              <button onClick={() => onOpen(o)} style={{ background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer", maxWidth: "100%" }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: S.txt, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: quebra ? "normal" : "nowrap", wordBreak: "break-word" }}>{o.nickname || o.name}</span>
                <span className="num" style={{ display: "block", fontSize: 11.5, color: S.ts }}>{[o.addr?.city_name || o.addr?.city, o.cnpj].filter(Boolean).join(" · ")}</span>
              </button>{rota?.extraNome && rota.extraNome(o, selE.has(o.id))}</td>
            {V("cat") && <td style={{ ...td, ...wSt("cat") }}>{o.cat && <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: S.txt }}><span style={{ width: 8, height: 8, borderRadius: 4, background: cor, flexShrink: 0 }} />{o.cat}</span>}
              <span style={{ display: "block", fontSize: 11.5, color: (o.canal || "Presencial") === "Presencial" ? S.ts : S.acc, marginLeft: 14 }}>{o.canal || "Presencial"}</span></td>}
            {V("seg") && <td style={{ ...td, fontSize: 13, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", ...wSt("seg") }} title={o.sector || ""}>{segCanon(o.sector) || <span style={{ color: S.td }}>—</span>}</td>}
            {V("bairro") && <td style={{ ...td, maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", ...wSt("bairro") }} title={o.addr?.district || ""}>{o.addr?.district || "—"}</td>}
            {V("cidade") && <td style={{ ...td, fontSize: 13, ...wSt("cidade") }}>{o.addr?.city_name || o.addr?.city || "—"}{o.addr?.state ? <span style={{ color: S.ts }}>/{o.addr.state}</span> : null}</td>}
            {V("rfv") && <td style={{ ...td, ...wSt("rfv") }}>{(() => { const r = rfvDe(o); if (!r) return "—"; const rc = { "Campeão": S.gold, "Leal": S.ok, "Em Crescimento": S.pri, "Em Risco": "#E76F51", "Inativo": S.td }[r.rfv] || S.ts; return <span style={{ fontSize: 11, color: rc, border: `1px solid ${rc}66`, background: rc + "18", padding: "2px 7px", borderRadius: "var(--r-tag)", fontWeight: 700 }}>{r.rfv}</span>; })()}</td>}
            {V("uv") && <td style={{ ...td, ...wSt("uv") }} title={(() => { const v = uvDe(o); return v ? `Última visita ${dmy(v.d)}${v.u ? " por " + v.u : ""}${v.n12 != null ? ` · ${v.n12} visita(s) em 12 meses` : ""}` : "Sem visita registrada"; })()}>{(() => { const v = uvDe(o); if (!v) return uvSrv ? <span style={{ fontSize: 12, color: S.td }}>sem visita</span> : <span style={{ color: S.td }}>…</span>; const n = diasAte(v.d); const c = n > 90 ? S.dng : n > 45 ? S.gold : S.ts;
              return <><span className="num" style={{ display: "block", fontSize: 13 }}>{dmy(v.d)}</span><span style={{ display: "block", fontSize: 11.5, color: c }}>{haDias(n)}{v.u ? ` · ${v.u.split(" ")[0]}` : ""}</span></>; })()}</td>}
            {V("uc") && <td style={{ ...td, ...wSt("uc") }}>{(() => { const d = ucDe(o); if (!d) return <span style={{ fontSize: 12, color: S.td }}>{rfv ? "sem compra" : "…"}</span>; const st = rfvDe(o)?.status; const c = st === "Atrasado" ? S.dng : st === "Momento de Recompra" ? S.gold : S.ts;
              return <span title={st ? `Recompra: ${st}` : ""}><span className="num" style={{ display: "block", fontSize: 13 }}>{dmy(d)}</span><span style={{ display: "block", fontSize: 11.5, color: c }}>{haDias(diasAte(d))}</span></span>; })()}</td>}
            {V("prosp") && <td style={{ ...td, whiteSpace: "normal", minWidth: 150, maxWidth: 230, ...wSt("prosp") }}>{(() => { const ps = prospDe ? prospDe(o) : [];
              return <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                {ps.map(x => <span key={x.industria} title={`Em prospecção${x.user_nome ? " · " + x.user_nome : ""}${(x.atualizado_em || x.criado_em) ? " · desde " + dmy(String(x.criado_em || x.atualizado_em).slice(0, 10)) : ""}`} style={{ fontSize: 11, fontWeight: 700, color: S.acc, background: S.acc + "18", border: `1px solid ${S.acc}55`, borderRadius: "var(--r-tag)", padding: "2px 6px", whiteSpace: "nowrap" }}>{x.industria}</span>)}
                <button onClick={() => { setPMsg(""); setPModal({ lote: false, orgs: [o] }); }} title="Marcar / desmarcar marcas em prospecção" aria-label={`Prospecção de ${o.nickname || o.name}`} style={{ display: "flex", alignItems: "center", gap: 3, padding: "3px 7px", fontSize: 11, borderRadius: "var(--r-ctl)", border: `1px dashed ${S.acc}88`, background: "transparent", color: S.acc, cursor: "pointer" }}><Target size={12} />{ps.length ? "" : " Marcar"}</button>
              </div>; })()}</td>}
            {V("resp") && <td style={{ ...td, fontSize: 13, ...wSt("resp") }} title={o.owner || ""}>{o.owner ? o.owner.split(" ")[0] : "—"}</td>}
            {V("ctt") && <td style={{ ...td, maxWidth: 175, overflow: "hidden", textOverflow: "ellipsis", ...wSt("ctt") }} title={[o.phone, o.email].filter(Boolean).join(" · ")}>
              {o.phone ? <a href={`https://wa.me/55${String(o.phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="num" style={{ display: "block", fontSize: 13, color: S.ok, textDecoration: "none", fontWeight: 600 }}>{o.phone}</a> : null}
              {o.email ? <a href={`mailto:${o.email}`} style={{ display: "block", fontSize: 12, color: S.pl, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis" }}>{o.email}</a> : null}
              {!o.phone && !o.email ? <span style={{ color: S.ts }}>—</span> : null}</td>}
            <td style={td}><button onClick={() => onEdit(o)} title="Editar empresa" style={{ background: "transparent", border: `1px solid ${S.gold}66`, color: S.gold, borderRadius: "var(--r-ctl)", padding: "5px 8px", cursor: "pointer", display: "flex", alignItems: "center" }}><Pencil size={14}/></button></td>
          </tr>); })}
        </tbody>
      </table>
    </div>
    {/* Barra de planilhas: exportar (CNPJ na 1ª coluna, como texto) e importar/cadastrar em massa */}
    {plEscolha && <div style={{ marginTop: 10, background: S.card, border: `1px solid ${S.gold}66`, borderRadius: "var(--r-card)", padding: 12 , boxShadow: "var(--card-shadow)"}}>
      <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, color: S.txt }}>Formato da planilha de prospecção (carteira inteira, inclusive excluídos)</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(240px,100%),1fr))", gap: 8 }}>
        <button onClick={() => baixarProsp("colunas")} style={{ textAlign: "left", padding: "10px 12px", borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, cursor: "pointer" }}><b style={{ display: "block", fontSize: 13, color: S.txt }}>Uma coluna por marca</b><span style={{ fontSize: 11.5, color: S.ts }}>Marque X em cada marca. Funciona em qualquer programa (Excel, Google, LibreOffice).</span></button>
        <button onClick={() => baixarProsp("celula")} style={{ textAlign: "left", padding: "10px 12px", borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, cursor: "pointer" }}><b style={{ display: "block", fontSize: 13, color: S.txt }}>Várias marcas na mesma célula</b><span style={{ fontSize: 11.5, color: S.ts }}>Google Planilhas: seleção múltipla na lista. Excel: escolha uma e digite as outras separadas por vírgula.</span></button>
      </div>
    </div>}
    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
      <button onClick={() => setPlEscolha(v => !v)} aria-expanded={plEscolha} title="Excel com TODA a carteira (inclusive excluídos), uma coluna por marca: marque X nas prospectadas" style={{ flex: 1, minWidth: 200, padding: 12, fontSize: 13, background: S.gold + "1c", border: `1px solid ${S.gold}66`, color: S.gold, fontWeight: 600, borderRadius: "var(--r-ctl)", cursor: "pointer" }}>Planilha de prospecção ({new Set([...(allOrgs || []), ...(excl || [])].filter(o => cnpjLimpo(o.cnpj)).map(o => o.id)).size})</button>
      <button onClick={() => upRef.current && upRef.current.click()} disabled={pUpLo} style={{ flex: 1, minWidth: 200, padding: 12, fontSize: 13, background: S.gold + "1c", border: `1px solid ${S.gold}66`, color: S.gold, fontWeight: 600, borderRadius: "var(--r-ctl)", cursor: "pointer" }}>{pUpLo ? "Lendo…" : "Carregar prospecção (Excel/CSV)"}</button>
      <input ref={upRef} type="file" accept=".xlsx,.csv,.txt" style={{ display: "none" }} onChange={e => lerProsp(e.target.files?.[0])} />
      <button onClick={exportar} disabled={!!impMsg} style={{ flex: 1, minWidth: 200, padding: 12, fontSize: 13, background: S.pri + "22", border: `1px solid ${S.pri}55`, color: S.pl, fontWeight: 600, borderRadius: "var(--r-ctl)", cursor: "pointer" }}>Exportar {lista.length} empresas (Excel)</button>
      <button onClick={() => setImportar(v => !v)} style={{ flex: 1, minWidth: 200, padding: 12, fontSize: 13, background: importar ? S.acc : S.acc + "18", border: `1px solid ${S.acc}66`, color: importar ? "#fff" : S.acc, fontWeight: 600, borderRadius: "var(--r-ctl)", cursor: "pointer" }}>Cadastrar empresas por planilha</button>
    </div>

    {importar && <Crd style={{ marginTop: 10, borderColor: S.acc + "66" }}>
      <p style={{ margin: "0 0 4px", fontWeight: 700, fontSize: 13.5, color: S.txt }}>Cadastrar / atualizar empresas por planilha</p>
      <p style={{ margin: "0 0 10px", fontSize: 11.5, color: S.ts, lineHeight: 1.5 }}>
        O <b>CNPJ é sempre a 1ª coluna</b> — mesmo padrão do arquivo exportado. Linhas com CNPJ que <b>já existe</b> são <b>atualizadas</b>; CNPJ novo <b>cria</b> a empresa.
        Campos em branco não apagam o que já está no cadastro. Colunas lidas: CNPJ · Nome Fantasia · Razão Social · Grupo · UF · Cidade · Bairro · Endereço · CEP · Categoria · Canal · Responsável · Telefone · E-mail.
      </p>
      <button onClick={() => baixarModelo()} style={{ width: "100%", marginBottom: 8, padding: "9px", fontSize: 12, fontWeight: 600, background: S.pri + "18", border: `1px solid ${S.pri}66`, color: S.pl, borderRadius: "var(--r-ctl)", cursor: "pointer" }}>Baixar modelo (cabeçalho + carteira atual)</button>
      <input type="file" accept=".csv,text/csv" disabled={!!impMsg} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importarArquivo(f); }} style={{ width: "100%", fontSize: 11, padding: 6 }} />
      {impMsg && <p style={{ margin: "8px 0 0", fontSize: 12, color: S.pri, fontWeight: 600 }}>{impMsg}</p>}
      {impLog.length > 0 && <div style={{ marginTop: 8, maxHeight: 180, overflowY: "auto", background: S.cl, borderRadius: "var(--r-card)", padding: "8px 10px" }}>
        {impLog.map((l, i) => <p key={i} style={{ margin: 0, fontSize: 11, color: S.ts, fontFamily: "monospace", wordBreak: "break-word" }}>{l}</p>)}
      </div>}
    </Crd>}

    {vc < lista.length && <button onClick={() => setVc(v => v + 60)} style={{ width: "100%", marginTop: 10, padding: 12, fontSize: 13, background: S.cl, border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", color: S.txt, cursor: "pointer" }}>Ver mais ({lista.length - vc})</button>}
  </div>);
}

// ─────────────────────────────────────────────────────────────
//  Aba principal: busca de cliente + feed de atividades (Início)
// ─────────────────────────────────────────────────────────────
export function CrmTab({ visible, secao = "inicio", bump, focus, onCrmChange, token, user, allOrgs, visits, plocs, onEdit, onPerson, rfv, onNovaEmpresa, excl, pessoasQ, onRemoto, prospDe, onProspFim, onProspSalvar, onIrRotas, onIris }) {
  // secao controlada pelo menu lateral do App: inicio | empresas | pessoas
  const [sel, setSel] = useState(null);
  // Abrir a ficha de um cliente vindo de outra tela (ex.: clique no card em PDVs)
  useEffect(() => { if (focus && focus.org) setSel(focus.org); }, [focus?.t]);
  const [q, setQ] = useState("");
  const [feed, setFeed] = useState([]); const [ld, setLd] = useState(false); const [erro, setErro] = useState("");
  const [fTipo, setFTipo] = useState([]); const [fUser, setFUser] = useState([]); const [fDias, setFDias] = useState(90); // v41: multi (combináveis)
  // v135: o feed desenha 50 por vez ("Ver mais") — em 90 dias passa de 1.000 atividades
  const [fVc, setFVc] = useState(50);
  const [showTarefa, setShowTarefa] = useState(false);// modal "Nova tarefa" no Início (mesmo da Agenda)

  const carregaFeed = async () => { setLd(true); setErro("");
    try {
      const desde = new Date(Date.now() - fDias * 86400000).toISOString().slice(0, 10);
      const ps = new URLSearchParams({ limit: "1000", desde, ocultarExcluidos: "1" });
      const d = await crm(token, "/api/crm/atividades?" + ps.toString());
      setFeed(d.atividades || []);
    } catch (e) { setErro(e.message); }
    setLd(false); };
  useEffect(() => { if (visible && token) carregaFeed(); }, [visible, fDias, bump]);
  // v41: tipo e equipe filtram no aparelho (combináveis entre si)
  const feedF = useMemo(() => feed.filter(a => (!fTipo.length || fTipo.includes(a.tipo)) && (!fUser.length || fUser.includes(String(a.user_id)) || fUser.some(uid => { const U = USERS.find(u => String(u.id) === uid); return U && (a.user_nome || "") && (a.user_nome === U.n || a.user_nome.includes(U.n.split(" ")[0])); }))), [feed, fTipo, fUser]);
  useEffect(() => { setFVc(50); }, [feedF]);

  const achados = useMemo(() => { const t = normBusca(q.trim()); if (t.length < 2) return [];
    const casa = o => normBusca(o.nickname || o.name || "").includes(t) || (soDig(t) && cnpjLimpo(o.cnpj).includes(soDig(t))) || normBusca(o.addr?.city_name || "").includes(t);
    return [ ...(allOrgs || []).filter(casa), ...(excl || []).filter(casa) ].slice(0, 12);
  }, [q, allOrgs, excl]);

  const abrePorFeed = async (a) => {
    // Robusto contra: (1) base local ainda sincronizando (corrida na abertura do app);
    // (2) atividade apontando para cliente EXCLUÍDO (não entra em allOrgs);
    // (3) diferença de tipo número/texto no org_id.
    const nid = a.org_id != null ? Number(a.org_id) : null;
    const cn = cnpjLimpo(a.cnpj || "");
    const acha = (arr) => (arr || []).find(x => (nid != null && Number(x.id) === nid) || (cn && cnpjLimpo(x.cnpj) === cn));
    let o = acha(allOrgs) || acha(excl);
    if (!o) { // fallback: busca direto no D1 (independe da sincronização local)
      try {
        const q = cn || (a.org_nome || "").trim().toLowerCase();
        if (q) {
          const r = await crm(token, `/api/crm/clientes?q=${encodeURIComponent(q)}&limit=6`);
          const arr = r.clientes || [];
          o = arr.find(x => nid != null && Number(x.id) === nid) || arr.find(x => cn && cnpjLimpo(x.cnpj) === cn) || (arr.length === 1 ? arr[0] : null);
        }
      } catch {}
    }
    if (o) { setSel(o); setQ(""); }
    else alert("Cliente não encontrado. Toque em (Sincronizar) no topo e tente novamente.");
  };

  if (!visible) return null;
  // v106: a ficha mostra sempre a versão atual do cliente (depois de editar, sem precisar sair e voltar)
  const selAt = sel ? ([...(allOrgs || []), ...(excl || [])].find(o => o.id === sel.id) || sel) : null;
  if (sel) return <ClienteCRM onIris={onIris} org={selAt} allOrgs={allOrgs} prospDe={prospDe} onProspFim={onProspFim} token={token} user={user} visits={visits} plocs={plocs} rfv={rfv} onBack={() => { setSel(null); carregaFeed(); }} onEdit={onEdit} onPerson={onPerson} onCrmChange={onCrmChange} onRemoto={onRemoto} backLabel={secao === "pessoas" ? "Voltar a Pessoas" : "Voltar ao CRM"} />;

  return (<div>
    {secao === "empresas" && <EmpresasView onIris={onIris} plocs={plocs} onIrRotas={onIrRotas} token={token} allOrgs={allOrgs} excl={excl} rfv={rfv} user={user} visits={visits} prospDe={prospDe} onProspSalvar={onProspSalvar} onOpen={o => setSel(o)} onEdit={onEdit} onNovaEmpresa={onNovaEmpresa} onCrmChange={onCrmChange} />}
    {secao === "pessoas" && <PessoasView token={token} allOrgs={allOrgs} excl={excl} onOpenOrg={o => setSel(o)} onPerson={onPerson} q0={pessoasQ} />}
    {secao === "inicio" && <div>
    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
      <button onClick={() => setShowTarefa(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--chrome)", color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "9px 15px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><Calendar size={15}/> Nova tarefa</button>
    </div>
    <TarefaModal open={showTarefa} onClose={() => setShowTarefa(false)} token={token} user={user} allOrgs={allOrgs} onCreated={() => { carregaFeed(); onCrmChange && onCrmChange(); }} />
    {/* Busca de cliente */}
    <div style={{ position: "relative", marginBottom: 10 }}>
      <Search size={16} color={S.td} style={{ position: "absolute", left: 12, top: 12 }} />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Abrir cliente: nome, CNPJ ou cidade..." style={{ ...inp, paddingLeft: 36 }} />
      {achados.length > 0 && <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 20, background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", marginTop: 4, boxShadow: "var(--shadow-dropdown)", overflow: "hidden" }}>
        {achados.map(o => <button key={o.id} onClick={() => { setSel(o); setQ(""); }} style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: `1px solid ${S.cl}`, padding: "10px 12px", cursor: "pointer" }}>
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: S.txt }}>{o.nickname || o.name}</p>
          <p style={{ margin: 0, fontSize: 11, color: S.ts }}>{[o.addr?.city_name || o.addr?.city, o.cat].filter(Boolean).join(" · ")}</p>
        </button>)}
      </div>}
    </div>

    {/* Filtros do feed */}
    <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8 }}>
      <Chip on={!fTipo.length} onClick={() => setFTipo([])}>Todos</Chip>
      {TIPOS.map(t => <Chip key={t.id} on={fTipo.includes(t.id)} color={t.c} onClick={() => setFTipo(p => p.includes(t.id) ? p.filter(x => x !== t.id) : [...p, t.id])}>{t.l}</Chip>)}
    </div>
    <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
      <MultiSelect values={fUser} onChange={setFUser} placeholder="Equipe" allLabel="toda" style={{ flex: "1 1 110px" }} options={USERS.map(u => [String(u.id), u.n.split(" ")[0]])} />
      <SearchSelect value={String(fDias)} onChange={v => setFDias(+v)} placeholder="Período" style={{ flex: "1 1 110px" }} options={[["7", "7 dias"], ["30", "30 dias"], ["90", "3 meses"], ["180", "6 meses"], ["365", "12 meses"]]} />
      <button onClick={carregaFeed} style={{ width: 38, height: 38, borderRadius: "var(--r-ctl)", background: S.sol.pri, border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}><RefreshCw size={16} color="#fff" className={ld ? "spin" : ""} /></button>
    </div>

    <p style={{ fontSize: 12, color: S.ts, margin: "0 0 8px" }}>{ld ? "Carregando atividades..." : `${feedF.length} atividade(s) no período`}</p>
    {erro && <Crd style={{ borderColor: S.dng + "66" }}><p style={{ margin: 0, fontSize: 12.5, color: S.dng }}>Erro ao carregar o feed: {erro}</p><p style={{ margin: "4px 0 0", fontSize: 11.5, color: S.ts }}>Verifique se o Dashboard está no ar (rotas CRM) e se você está logado.</p></Crd>}
    {!ld && !erro && !feedF.length && <Crd><p style={{ margin: 0, fontSize: 13, color: S.ts, textAlign: "center" }}>Sem atividades no período. Elas aparecem aqui a cada check-out, ligação, WhatsApp ou registro manual na tela do cliente.</p></Crd>}
    {feedF.slice(0, fVc).map(a => <AtvCard key={a.id} a={a} onOrg={abrePorFeed} onFinish={async (x) => { if (!confirm("Finalizar esta tarefa?")) return; try { await crm(token, "/api/crm/tarefa-concluir", { method: "PUT", body: JSON.stringify({ id: x.id }) }); setFeed(p => p.map(y => y.id === x.id ? { ...y, concluida: 1 } : y)); onCrmChange && onCrmChange(); } catch (e) { alert("Erro: " + e.message); } }} canDel={user?.role === "admin" || a.user_id === user?.id} onDel={async (x) => { if (!confirm("Excluir esta atividade do CRM?")) return; try { await crm(token, `/api/crm/atividades?id=${x.id}`, { method: "DELETE" }); setFeed(p => p.filter(y => y.id !== x.id)); } catch (e) { alert("Erro: " + e.message); } }} />)}
    {fVc < feedF.length && <button onClick={() => setFVc(v => v + 50)} style={{ width: "100%", marginTop: 8, padding: 12, fontSize: 13, background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", color: S.pl, cursor: "pointer" }}>Ver mais {Math.min(50, feedF.length - fVc)} de {feedF.length - fVc}</button>}
  </div>}
  </div>);
}

// TeamCheck v151 — Contatos das indústrias (instrução da sessão Máquina da Íris, 13/12/2026)
// Lê e grava na tabela industria_contato do D1 (a mesma da Juvina) pelo agendor-proxy: /api/industria-contatos.
// Administrador inclui, edita (a linha antiga vira histórico) e desativa. Vendedor só lê e não recebe "Comissões".
import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { S, API, normBusca } from "../lib";
import { Pencil, Power, RotateCcw, Plus, History, MessageCircle, Mail } from "lucide-react";

// Mesma grafia que a Juvina usa na coluna industria (ordem do cadastro de indústrias)
const INDUSTRIAS = ["Tramontina", "Pado", "Plastilit", "Festcolor", "Zagonel", "Santana", "Dacar", "Sinal Fort"];

// WhatsApp gravado → dígitos para o link (linhas antigas sem 55 ganham o 55 só no link; o banco não muda)
const waDig = w => { const d = String(w || "").replace(/\D/g, ""); return d.length === 10 || d.length === 11 ? "55" + d : d; };
const semDdi = w => { const d = String(w || "").replace(/\D/g, ""); return d && (d.length === 10 || d.length === 11); };
const waFmt = w => {
  const d = waDig(w);
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : (d ? "+" + d : "");
};
// criado_em vem em UTC (datetime('now') do D1) → mostra o dia no horário de Cuiabá
const dataBr = s => { if (!s) return ""; const d = new Date(String(s).replace(" ", "T") + (/[Z+-]\d*:?\d*$/.test(String(s).slice(10)) ? "" : "Z")); return isNaN(d) ? String(s).slice(0, 10) : d.toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba" }); };
const VAZIO = { industria: "", area: "", nome: "", cargo: "", whatsapp: "", email: "", obs: "" };

async function api(token, method, body) {
  const r = await fetch(`${API}/api/industria-contatos`, { method, headers: { "X-Session": token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.erro || d.error || ("Erro " + r.status));
  return d;
}

function ContatosIndustrias({ token }) {
  const [dados, setDados] = useState({ contatos: [], areas: [], admin: false });
  const [lo, setLo] = useState(true);
  const [err, setErr] = useState("");
  const [ind, setInd] = useState("Tramontina");
  const [busca, setBusca] = useState("");
  const [hist, setHist] = useState(false);
  const [form, setForm] = useState(null); // { ...campos, id?, areaAntiga? }
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");

  const carregar = async () => {
    setLo(true); setErr("");
    try { const d = await api(token, "GET"); setDados({ contatos: d.contatos || [], areas: d.areas || [], admin: !!d.admin }); }
    catch (e) { setErr("Não foi possível carregar os contatos: " + e.message); }
    setLo(false);
  };
  useEffect(() => { if (token) carregar(); }, [token]);

  const { contatos, areas, admin } = dados;
  const industrias = useMemo(() => {
    const extra = [...new Set(contatos.map(c => c.industria))].filter(i => !INDUSTRIAS.some(x => normBusca(x) === normBusca(i)));
    return [...INDUSTRIAS, ...extra];
  }, [contatos]);
  const daInd = c => normBusca(c.industria) === normBusca(ind);
  const qtd = i => contatos.filter(c => c.ativo && normBusca(c.industria) === normBusca(i)).length;
  const q = normBusca(busca.trim());
  const casa = c => !q || normBusca([c.nome, c.cargo, c.email, c.whatsapp, c.area, c.obs].filter(Boolean).join(" ")).includes(q);
  const ativos = contatos.filter(c => c.ativo && daInd(c) && casa(c));
  const inativos = contatos.filter(c => !c.ativo && daInd(c)).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
  const grupos = areas.map(a => ({ area: a, itens: ativos.filter(c => c.grupo === a) })).filter(g => g.itens.length);

  const abrirNovo = () => { setMsg(""); setForm({ ...VAZIO, industria: ind, area: areas[0] || "" }); };
  const abrirEdit = c => { setMsg(""); setForm({ id: c.id, industria: c.industria, area: areas.includes(c.area) ? c.area : c.area, areaAntiga: areas.includes(c.area) ? null : c.area, nome: c.nome || "", cargo: c.cargo || "", whatsapp: c.whatsapp || "", email: c.email || "", obs: c.obs || "" }); };
  const salvar = async () => {
    if (!form.nome.trim()) { setMsg("Informe o nome."); return; }
    if (!form.whatsapp.trim() && !form.email.trim()) { setMsg("Informe o WhatsApp ou o e-mail."); return; }
    setSalvando(true); setMsg("");
    try {
      const corpo = { industria: form.industria, area: form.area, nome: form.nome, cargo: form.cargo, whatsapp: form.whatsapp, email: form.email, obs: form.obs };
      if (form.id) await api(token, "PATCH", { id: form.id, acao: "editar", ...corpo });
      else await api(token, "POST", corpo);
      setForm(null); await carregar();
    } catch (e) { setMsg(e.message); }
    setSalvando(false);
  };
  const mudarAtivo = async (c, acao) => {
    if (acao === "desativar" && !confirm(`Desativar ${c.nome}?\nO contato sai da lista e fica no histórico (nada é apagado).`)) return;
    try { await api(token, "PATCH", { id: c.id, acao }); await carregar(); } catch (e) { alert(e.message); }
  };

  const rotulo = { fontSize: 11, color: S.ts, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" };
  const btIc = cor => ({ width: 32, height: 32, borderRadius: "var(--r-ctl)", border: `1px solid ${cor || S.inpBdr}`, background: S.inp, color: cor ? cor.slice(0, 7) : S.t2, cursor: "pointer", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 });

  const Cartao = ({ c, velho }) => (
    <div data-contato={c.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "12px 14px", boxShadow: "var(--card-shadow)", opacity: velho ? .72 : 1 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 650, color: S.txt, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {c.nome}
          {velho && <span style={{ fontSize: 10.5, padding: "2px 6px", borderRadius: "var(--r-tag)", background: S.td + "33", color: S.td, fontWeight: 700 }}>INATIVO</span>}
        </div>
        {(c.cargo || (velho || c.area !== c.grupo)) && <div style={{ fontSize: 12, color: S.ts, marginTop: 2 }}>{[c.cargo, (velho || c.area !== c.grupo) ? c.area : null].filter(Boolean).join(" · ")}</div>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 6 }}>
          {c.whatsapp && <a href={`https://wa.me/${waDig(c.whatsapp)}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, color: S.ok, textDecoration: "none", fontWeight: 600 }}><MessageCircle size={14} strokeWidth={2} />{waFmt(c.whatsapp)}</a>}
          {c.email && <a href={`mailto:${c.email}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, color: S.pl, textDecoration: "none", wordBreak: "break-all" }}><Mail size={14} strokeWidth={2} />{c.email}</a>}
        </div>
        {admin && !velho && semDdi(c.whatsapp) && <div style={{ fontSize: 11, color: S.gold, marginTop: 4 }}>WhatsApp gravado sem o 55. Edite e salve para corrigir.</div>}
        {c.obs && <div style={{ fontSize: 12, color: S.t2, marginTop: 6, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{c.obs}</div>}
        <div style={{ fontSize: 11, color: S.td, marginTop: 6 }}>Registrado por {c.registrado_por || "—"}{c.criado_em ? ` em ${dataBr(c.criado_em)}` : ""}</div>
      </div>
      {admin && !velho && <div style={{ display: "flex", gap: 6 }}>
        <button onClick={() => abrirEdit(c)} title="Editar (a versão atual fica no histórico)" aria-label="Editar" style={btIc()}><Pencil size={15} strokeWidth={1.8} /></button>
        <button onClick={() => mudarAtivo(c, "desativar")} title="Desativar" aria-label="Desativar" style={btIc(S.dng + "55")}><Power size={15} strokeWidth={1.8} /></button>
      </div>}
      {admin && velho && <button onClick={() => mudarAtivo(c, "reativar")} title="Reativar" aria-label="Reativar" style={btIc(S.acc + "55")}><RotateCcw size={15} strokeWidth={1.8} /></button>}
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: S.txt }}>Contatos das indústrias</div>
          <div style={{ fontSize: 12, color: S.ts, marginTop: 2 }}>{err || (admin ? "Coordenação, gerência, assistentes, cadastro, fiscal, marketing, financeiro, comissões e logística" : "Quem procurar em cada indústria")}</div>
        </div>
        {admin && <button onClick={abrirNovo} style={{ display: "flex", alignItems: "center", gap: 7, background: "var(--chrome)", color: "#fff", border: "none", borderRadius: "var(--r-ctl)", padding: "9px 16px", fontSize: 13, fontWeight: 500, cursor: "pointer" }}><Plus size={15} strokeWidth={2} />Novo contato</button>}
      </div>

      <div style={{ display: "flex", gap: 5, background: S.cl, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: 4, marginBottom: 12, flexWrap: "wrap" }}>
        {industrias.map(i => {
          const sel = normBusca(i) === normBusca(ind); const n = qtd(i);
          return <button key={i} onClick={() => { setInd(i); setHist(false); }} style={{ flex: "1 1 96px", padding: "8px 6px", borderRadius: "var(--r-ctl)", fontSize: 12.5, fontWeight: sel ? 600 : 500, background: sel ? "var(--card-solid)" : "transparent", color: sel ? S.pl : S.ts, border: "none", cursor: "pointer" }}>{i}{n ? <span style={{ marginLeft: 5, fontSize: 11, color: sel ? S.ts : S.td }}>{n}</span> : null}</button>;
        })}
      </div>
      <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nome, cargo, e-mail ou número" style={{ width: "100%", marginBottom: 14 }} />

      {lo && <p style={{ color: S.ts, textAlign: "center", padding: "2rem 0" }}>Carregando…</p>}
      {!lo && !err && !grupos.length && <p style={{ color: S.ts, textAlign: "center", padding: "1.5rem 0" }}>{q ? "Nenhum contato encontrado." : `Nenhum contato da ${ind} cadastrado ainda.`}</p>}
      {grupos.map(g => (
        <div key={g.area} style={{ marginBottom: 16 }}>
          <div style={{ ...rotulo, marginBottom: 7 }}>{g.area} <span style={{ color: S.td, fontWeight: 500 }}>· {g.itens.length}</span></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(320px,100%),1fr))", gap: 9 }}>
            {g.itens.map(c => <Cartao key={c.id} c={c} />)}
          </div>
        </div>
      ))}

      {!lo && inativos.length > 0 && <div style={{ marginTop: 6 }}>
        <button onClick={() => setHist(h => !h)} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${S.inpBdr}`, color: S.t2, borderRadius: "var(--r-ctl)", padding: "8px 12px", fontSize: 12.5, cursor: "pointer" }}><History size={14} strokeWidth={1.8} />{hist ? "Esconder histórico" : `Ver histórico (${inativos.length})`}</button>
        {hist && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(320px,100%),1fr))", gap: 9, marginTop: 10 }}>
          {inativos.map(c => <Cartao key={c.id} c={c} velho />)}
        </div>}
      </div>}

      <p style={{ fontSize: 11, color: S.td, marginTop: 18, lineHeight: 1.6 }}>
        Estes contatos ficam no banco compartilhado com a Juvina. Ela usa o WhatsApp daqui para saber quem é da indústria e não responder como se fosse cliente.
        {admin ? " Editar guarda a versão anterior no histórico; desativar não apaga." : ""}
      </p>

      {form && createPortal(
        <div className="jc-ov" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 80, padding: 16 }}>
          <div className="jc-sheet" role="dialog" aria-label={form.id ? "Editar contato" : "Novo contato"} style={{ background: S.cardSolid, borderRadius: "var(--r-card)", padding: 20, width: "100%", maxWidth: 520, maxHeight: "92vh", overflowY: "auto", border: `1px solid ${S.brd}` }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: S.txt, marginBottom: 4 }}>{form.id ? "Editar contato" : "Novo contato"}</div>
            {form.id && <div style={{ fontSize: 11.5, color: S.ts, marginBottom: 10 }}>A versão atual vai para o histórico e esta entra no lugar.</div>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,100%),1fr))", gap: 12, marginTop: 8 }}>
              <div><label style={rotulo}>Indústria</label>
                <select value={form.industria} disabled={!!form.id} onChange={e => setForm(f => ({ ...f, industria: e.target.value }))} style={{ width: "100%", marginTop: 4 }}>
                  {industrias.map(i => <option key={i} value={i}>{i}</option>)}
                </select></div>
              <div><label style={rotulo}>Área</label>
                <select value={form.area} onChange={e => setForm(f => ({ ...f, area: e.target.value }))} style={{ width: "100%", marginTop: 4 }}>
                  {form.areaAntiga && <option value={form.areaAntiga}>Manter: {form.areaAntiga}</option>}
                  {areas.map(a => <option key={a} value={a}>{a}</option>)}
                </select></div>
              <div><label style={rotulo}>Nome *</label><input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={{ width: "100%", marginTop: 4 }} autoFocus /></div>
              <div><label style={rotulo}>Cargo</label><input value={form.cargo} onChange={e => setForm(f => ({ ...f, cargo: e.target.value }))} placeholder="Ex.: Coordenadora" style={{ width: "100%", marginTop: 4 }} /></div>
              <div><label style={rotulo}>WhatsApp</label><input value={form.whatsapp} onChange={e => setForm(f => ({ ...f, whatsapp: e.target.value }))} inputMode="tel" placeholder="(DDD) número" style={{ width: "100%", marginTop: 4 }} /></div>
              <div><label style={rotulo}>E-mail</label><input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} inputMode="email" placeholder="nome@empresa.com.br" style={{ width: "100%", marginTop: 4 }} /></div>
            </div>
            <div style={{ marginTop: 12 }}><label style={rotulo}>Observação</label><textarea value={form.obs} onChange={e => setForm(f => ({ ...f, obs: e.target.value }))} rows={3} style={{ width: "100%", marginTop: 4, resize: "vertical" }} /></div>
            {msg && <div role="alert" style={{ fontSize: 12.5, color: S.dng, marginTop: 10 }}>{msg}</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => setForm(null)} style={{ flex: 1, padding: 10, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: "transparent", color: S.t2, fontSize: 13 }}>Cancelar</button>
              <button onClick={salvar} disabled={salvando} style={{ flex: 2, padding: 10, borderRadius: "var(--r-ctl)", border: "none", background: S.sol.acc, color: "#fff", fontSize: 13, fontWeight: 600 }}>{salvando ? "Salvando…" : (form.id ? "Salvar alterações" : "Adicionar")}</button>
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}
export { ContatosIndustrias };

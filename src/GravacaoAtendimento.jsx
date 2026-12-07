// v143 — Cartão "Gravar o atendimento" (no check-in) e selo fixo "● Gravando atendimento".
// Só aparece com a função ligada na Juvina. A gravação só começa com a caixa do aviso marcada,
// e "Não gravar esta visita" sempre pode. O vendedor não vê nota nem resumo.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, Square } from "lucide-react";
import { S } from "./lib";
import { cnpjLimpo } from "./cnpj.js";
import { situacao, iniciar, parar, estado, ouvir, processaFila, gravacaoInterrompida, encerrarInterrompida } from "./gravacao.js";

const CAIXA = "Avisei o cliente de que a conversa será gravada para a avaliação interna do atendimento";
const chaveVisita = (a) => a ? `${a.orgId}:${a.checkinTime}` : null;
const decisaoLS = (k) => { try { return localStorage.getItem("jc:gravDecisao:" + k); } catch { return null; } };
const guardaDecisao = (k, v) => { try { localStorage.setItem("jc:gravDecisao:" + k, v); } catch {} };
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

export function GravacaoAtendimento({ token, active, allOrgs }) {
  const [g, setG] = useState(estado());
  const [sit, setSit] = useState(null);
  const [avisei, setAvisei] = useState(false);
  const [decisao, setDecisao] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const chave = active && !active.fromSync ? chaveVisita(active) : null;

  useEffect(() => ouvir(setG), []);
  useEffect(() => { processaFila(); }, []);

  // Situação da função na Juvina, uma vez por visita
  useEffect(() => {
    setSit(null); setAvisei(false); setDecisao(chave ? decisaoLS(chave) : null);
    if (!chave || !token) return;
    let vivo = true;
    situacao(token).then(d => { if (vivo) setSit(d); });
    return () => { vivo = false; };
  }, [chave, token]);

  // Página recarregada no meio de uma gravação: retoma na mesma visita; se a visita acabou, encerra
  useEffect(() => {
    const salvo = gravacaoInterrompida();
    if (!salvo || estado().fase === "gravando") return;
    if (!chave || salvo.chave !== chave) encerrarInterrompida(salvo);
  }, [chave]);

  // Check-out (ou visita encerrada por outro caminho): fecha a última parte e encerra
  useEffect(() => { if (!chave && g.fase === "gravando") parar(); }, [chave, g.fase]);

  useEffect(() => { if (g.fase !== "gravando") return; const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, [g.fase]);

  const org = active ? (allOrgs || []).find(o => String(o.id) === String(active.orgId)) : null;
  const comecar = (retomar = null) => {
    if (!retomar && !avisei) return;
    guardaDecisao(chave, "sim"); setDecisao("sim");
    iniciar(token, { cnpj: cnpjLimpo(org?.cnpj || ""), cliente: active?.orgName || org?.name || "", checkinId: chave, chave, retomar });
  };
  const naoGravar = () => { guardaDecisao(chave, "nao"); setDecisao("nao"); };

  const gravandoEsta = g.fase === "gravando" && g.chave === chave;
  const salvo = chave && g.fase !== "gravando" ? gravacaoInterrompida() : null;
  const retomavel = salvo && salvo.chave === chave;

  // Selo fixo, visível em todas as telas enquanto grava
  // Portal no <body>: fica por cima das janelas (check-out etc.) em qualquer tela
  const selo = g.fase === "gravando" && typeof document !== "undefined" ? createPortal(
    <div role="status" aria-live="polite" style={{ position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + 56px)", left: "50%", transform: "translateX(-50%)", zIndex: 10000, display: "flex", alignItems: "center", gap: 10, padding: "6px 6px 6px 14px", borderRadius: "var(--r-pill)", background: "#C62828", color: "#FFFFFF", boxShadow: "0 6px 18px rgba(0,0,0,.28)", fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap" }}>
      <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: "#FFFFFF", animation: "jcPisca 1.2s ease-in-out infinite" }} />
      <span>Gravando atendimento <span className="num" style={{ fontWeight: 600, opacity: .9 }}>{mmss(agora - g.inicio)}</span></span>
      <button onClick={parar} style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 12px", border: "1px solid rgba(255,255,255,.6)", borderRadius: "var(--r-pill)", background: "rgba(255,255,255,.14)", color: "#FFFFFF", fontSize: 13, fontWeight: 700, cursor: "pointer" }}><Square size={13} fill="#FFFFFF" />Parar</button>
      <style>{"@keyframes jcPisca{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion:reduce){[role=status] span{animation:none!important}}"}</style>
    </div>, document.body) : null;

  if (!chave || !sit?.ligado) return selo;

  const caixa = { border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", background: S.card, boxShadow: "var(--card-shadow)", padding: "12px 14px", marginBottom: 14 };
  const titulo = (txt) => <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 700, color: S.txt }}><Mic size={16} color={S.pl} />{txt}</p>;
  const nota = { margin: "6px 0 0", fontSize: 12.5, color: S.ts, lineHeight: 1.45 };

  let corpo = null;
  if (gravandoEsta) {
    corpo = <>
      {titulo("Gravando o atendimento")}
      <p style={nota}>Mantenha a tela ligada e o TeamCheck aberto: com a tela apagada ou o app em segundo plano, o aparelho pode pausar a gravação. Ela para sozinha no check-out.</p>
      {g.segundoPlano && <p style={{ ...nota, color: "var(--status-warning-text)", fontWeight: 600 }}>O TeamCheck saiu da tela durante a gravação: esse trecho pode não ter sido gravado.</p>}
    </>;
  } else if (g.fase === "iniciando") {
    corpo = <>{titulo("Gravar o atendimento")}<p style={nota}>Ligando o microfone…</p></>;
  } else if (g.fase === "erro" && decisao === "sim") {
    corpo = <>{titulo("Gravar o atendimento")}<p style={{ ...nota, color: S.dng }}>{g.erro}</p></>;
  } else if (retomavel) {
    corpo = <>
      {titulo("Gravação interrompida")}
      <p style={nota}>O TeamCheck foi recarregado durante a gravação desta visita. O cliente já foi avisado.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button onClick={() => comecar(salvo)} style={{ minHeight: 44, padding: "0 16px", border: "none", borderRadius: "var(--r-ctl)", background: "#C62828", color: "#FFFFFF", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Continuar gravando</button>
        <button onClick={() => { encerrarInterrompida(salvo); naoGravar(); }} style={{ minHeight: 44, padding: "0 16px", border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", background: "transparent", color: S.txt, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Encerrar a gravação</button>
      </div>
    </>;
  } else if (!decisao) {
    corpo = <>
      {titulo("Gravar o atendimento")}
      <p style={nota}>Antes de começar, leia para o cliente:</p>
      <blockquote style={{ margin: "8px 0 0", padding: "8px 12px", borderLeft: `3px solid ${S.pri}`, borderRadius: "var(--r-tag)", background: S.cl, color: S.txt, fontSize: 13.5, lineHeight: 1.45 }}>{sit.aviso || "Esta conversa será gravada só para a avaliação interna do atendimento."}</blockquote>
      <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginTop: 10, minHeight: 44, cursor: "pointer", fontSize: 13.5, color: S.txt, lineHeight: 1.4 }}>
        <input type="checkbox" checked={avisei} onChange={e => setAvisei(e.target.checked)} style={{ width: 22, height: 22, minHeight: 22, flexShrink: 0, marginTop: 1 }} />
        <span>{CAIXA}</span>
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button onClick={() => comecar()} disabled={!avisei} aria-disabled={!avisei} style={{ minHeight: 44, padding: "0 16px", border: "none", borderRadius: "var(--r-ctl)", background: avisei ? "#C62828" : "var(--state-disabled-bg)", color: avisei ? "#FFFFFF" : "var(--state-disabled-text)", fontSize: 14, fontWeight: 700, cursor: avisei ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 8 }}><Mic size={16} />Começar a gravar</button>
        <button onClick={naoGravar} style={{ minHeight: 44, padding: "0 16px", border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", background: "transparent", color: S.txt, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Não gravar esta visita</button>
      </div>
    </>;
  } else if (decisao === "sim" && g.fase === "encerrado") {
    corpo = <>{titulo("Gravação encerrada")}<p style={nota}>{g.fila ? `Enviando ${g.fila} parte${g.fila > 1 ? "s" : ""} da gravação…` : "Gravação enviada."}</p></>;
  }
  return <>{selo}{corpo && <section aria-label="Gravação do atendimento" style={caixa}>{corpo}</section>}</>;
}

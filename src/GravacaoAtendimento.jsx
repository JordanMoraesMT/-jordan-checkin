// v144 — Gravação do atendimento NO AUTOMÁTICO (instrução v2 da Juvina, 06/12/2026 21h20).
// Começa sozinha no check-in (se a função estiver ligada na Juvina) e para sozinha no check-out.
// Nada escondido: o selo vermelho "● Gravando atendimento" fica no topo de todas as telas, com a frase
// do aviso para o vendedor ler ao cliente e o botão "Cliente não quer". O vendedor não vê nota nem resumo.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, Minimize2 } from "lucide-react";
import { S } from "./lib";
import { cnpjLimpo } from "./cnpj.js";
import { situacao, iniciar, parar, cancelar, voltarAGravar, estado, ouvir, processaFila, gravacaoInterrompida, encerrarInterrompida, MAX_PARTES } from "./gravacao.js";

const AVISO_PADRAO = "Esta conversa será gravada só para a avaliação interna do atendimento.";
const chaveVisita = (a) => a ? `${a.orgId}:${a.checkinTime}` : null;
const recusouLS = (k) => { try { return localStorage.getItem("jc:gravDecisao:" + k) === "nao"; } catch { return false; } };
const guardaRecusa = (k) => { try { localStorage.setItem("jc:gravDecisao:" + k, "nao"); } catch {} };
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ":" : ""}${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
// Não liga sozinha numa visita esquecida aberta: depois do limite de 3 h da Juvina, só se já vinha gravando
const LIMITE_MS = MAX_PARTES * 60 * 1000;
// v148: com o selo encolhido, ele abre por só 3 s no começo da gravação e no aviso de pausa (pedido do Jordan, 07/12 21h56; antes 15 s e 20 s)
const ABERTO_MS = 3000;

export function GravacaoAtendimento({ token, active, allOrgs }) {
  const [g, setG] = useState(estado());
  const [sit, setSit] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  // v147: o selo pode ENCOLHER para um ícone vermelho no topo, junto dos botões do canto direito (pedido do Jordan, 07/12).
  // A escolha fica guardada no aparelho; mesmo encolhido, cada gravação abre com o selo inteiro por 3 s (para ler o aviso ao cliente).
  const [min, setMin] = useState(() => { try { return localStorage.getItem("jc:gravMin") === "1"; } catch { return false; } });
  const [abertoAte, setAbertoAte] = useState(0);
  const [slot, setSlot] = useState(null);
  const tentou = useRef(null);
  const chave = active && !active.fromSync ? chaveVisita(active) : null;
  const org = active ? (allOrgs || []).find(o => String(o.id) === String(active.orgId)) : null;

  useEffect(() => ouvir(setG), []);
  useEffect(() => { processaFila(); }, []);

  // Situação da função na Juvina, uma vez por visita
  useEffect(() => {
    setSit(null);
    if (!chave || !token) return;
    let vivo = true;
    situacao(token).then(d => { if (vivo) setSit(d || { ligado: false }); });
    return () => { vivo = false; };
  }, [chave, token]);

  // Página recarregada com uma gravação de visita que já acabou: encerra
  useEffect(() => {
    const salvo = gravacaoInterrompida();
    if (!salvo || estado().fase === "gravando") return;
    if (!chave || salvo.chave !== chave) encerrarInterrompida(salvo);
  }, [chave]);

  const comecar = () => iniciar(token, { cnpj: cnpjLimpo(org?.cnpj || ""), cliente: active?.orgName || org?.name || "", checkinId: chave, chave });

  // Automático: no check-in (ou ao reabrir o app com o check-in aberto), sem perguntar nada
  useEffect(() => {
    if (!chave || !sit?.ligado || tentou.current === chave) return;
    if (!org && !(allOrgs || []).length) return; // espera a lista de clientes para mandar o CNPJ
    if (recusouLS(chave)) { tentou.current = chave; return; }
    const e = estado();
    if ((e.fase === "gravando" || e.fase === "iniciando") && e.chave === chave) { tentou.current = chave; return; }
    const salvo = gravacaoInterrompida();
    const idade = Date.now() - new Date(active.checkinTime).getTime();
    if (!(idade < LIMITE_MS || salvo?.chave === chave)) { tentou.current = chave; return; }
    tentou.current = chave;
    comecar();
  }, [chave, sit, org, allOrgs]); // eslint-disable-line react-hooks/exhaustive-deps

  const comecouRef = useRef(null);
  useEffect(() => {
    const gravandoAqui = g.fase === "gravando" && g.chave === chave && !!chave;
    if (gravandoAqui && comecouRef.current !== g.id) { comecouRef.current = g.id; setAbertoAte(Date.now() + ABERTO_MS); }
  }, [g.fase, g.chave, g.id, chave]);

  // Check-out (ou visita encerrada por outro caminho): fecha a última parte e encerra
  useEffect(() => { if ((g.fase === "gravando" || g.fase === "iniciando") && g.chave !== chave) parar(); }, [chave, g.fase, g.chave]);

  useEffect(() => { if (g.fase !== "gravando") return; const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, [g.fase]);

  // O selo não cobre nada: fica logo abaixo do topo do app e empurra o conteúdo e as janelas para baixo
  const seloRef = useRef(null);
  const encolhidoJa = min && Date.now() >= abertoAte && !(g.pausa && (Date.now() - g.pausa.quando < ABERTO_MS || !g.pausa.voltou));
  const reservaEspaco = (g.fase === "gravando" || g.fase === "iniciando") && g.chave === chave && !!chave && !encolhidoJa;
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    if (!reservaEspaco) { raiz.classList.remove("jc-gravando"); return; }
    const mede = () => {
      const main = document.querySelector(".jc-main");
      const topo = Math.max(0, Math.round(main ? main.getBoundingClientRect().top : 56));
      raiz.style.setProperty("--jc-selo-top", topo + "px");
      raiz.style.setProperty("--jc-selo-h", Math.round(seloRef.current?.getBoundingClientRect().height || 0) + "px");
    };
    mede(); raiz.classList.add("jc-gravando");
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(mede) : null;
    if (ro && seloRef.current) ro.observe(seloRef.current);
    window.addEventListener("resize", mede);
    return () => { ro?.disconnect(); window.removeEventListener("resize", mede); raiz.classList.remove("jc-gravando"); };
  }, [reservaEspaco]);
  // onde fica o ícone encolhido: no topo, antes dos botões do canto direito (TopBar)
  useEffect(() => { setSlot(document.getElementById("jc-grav-slot")); }, [min, chave, g.fase]);
  const encolher = () => { setMin(true); setAbertoAte(0); try { localStorage.setItem("jc:gravMin", "1"); } catch {} };
  const abrir = () => { setMin(false); try { localStorage.setItem("jc:gravMin", "0"); } catch {} };

  const naoQuer = () => { if (chave) guardaRecusa(chave); cancelar(); };
  // A Juvina manda "Antes de gravar, avise o cliente: "<frase>"": o selo mostra só a frase entre aspas
  const avisoJuvina = (sit?.aviso || AVISO_PADRAO).trim();
  const entreAspas = avisoJuvina.match(/["“]([^"”]{8,})["”]/);
  const aviso = `“${(entreAspas ? entreAspas[1] : avisoJuvina).replace(/[.\s]+$/, "")}.”`;
  const pausaRecente = g.pausa && agora - g.pausa.quando < ABERTO_MS;
  const alerta = pausaRecente || (g.pausa && !g.pausa.voltou && g.fase === "gravando");
  const encolhido = min && agora >= abertoAte && !alerta; // aviso de pausa sempre abre o selo

  // Selo fixo, visível em todas as telas enquanto grava (portal no <body>: fica por cima das janelas, como a de check-out)
  const gravandoEsta = (g.fase === "gravando" || g.fase === "iniciando") && g.chave === chave && !!chave;
  const botaoSelo = { display: "flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 12px", border: "1px solid rgba(255,255,255,.65)", borderRadius: "var(--r-pill)", background: "rgba(255,255,255,.14)", color: "#FFFFFF", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const icone = gravandoEsta && encolhido && typeof document !== "undefined" ? createPortal(
    <button type="button" onClick={abrir} className={slot ? "tb-acao" : undefined} title={`Gravando atendimento ${g.fase === "gravando" ? mmss(agora - g.inicio) : ""} — toque para abrir`} aria-label="Gravando atendimento. Toque para abrir o selo"
      style={{ position: slot ? "relative" : "fixed", ...(slot ? {} : { top: "calc(env(safe-area-inset-top, 0px) + 8px)", right: 12, zIndex: 10000, width: 40, height: 40, borderRadius: 999 }), display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, background: "#C62828", borderColor: "#C62828", color: "#FFFFFF", cursor: "pointer", boxShadow: "0 0 0 3px rgba(198,40,40,.25)" }}>
      <Mic size={16} strokeWidth={2.2} />
      <span aria-hidden="true" className="jc-grav-ponto" style={{ position: "absolute", top: 5, right: 5, width: 8, height: 8, borderRadius: 4, background: "#FFFFFF", animation: "jcPisca 1.2s ease-in-out infinite" }} />
      <style>{"@keyframes jcPisca{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion:reduce){.jc-grav-ponto{animation:none!important}}"}</style>
    </button>, slot || document.body) : null;
  const selo = gravandoEsta && !encolhido && typeof document !== "undefined" ? createPortal(
    <div ref={seloRef} role="status" aria-live="polite" aria-label="Gravando atendimento" style={{ position: "fixed", top: "calc(var(--jc-selo-top, 56px) + 6px)", left: "50%", transform: "translateX(-50%)", zIndex: 10000, width: "max-content", maxWidth: "min(96vw, 560px)", boxSizing: "border-box", padding: "6px 6px 6px 14px", borderRadius: 18, background: "#C62828", color: "#FFFFFF", boxShadow: "0 6px 18px rgba(0,0,0,.28)", fontSize: 13.5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 auto", fontWeight: 700, whiteSpace: "nowrap" }}><span aria-hidden="true" className="jc-grav-ponto" style={{ width: 10, height: 10, flexShrink: 0, borderRadius: 5, background: "#FFFFFF", animation: "jcPisca 1.2s ease-in-out infinite" }} />Gravando atendimento {g.fase === "gravando" && <span className="num" style={{ fontWeight: 600, opacity: .9 }}>{mmss(agora - g.inicio)}</span>}</span>
        <span style={{ display: "flex", gap: 6, marginLeft: "auto" }}><button onClick={naoQuer} style={botaoSelo}>Cliente não quer</button>
        <button onClick={encolher} title="Encolher: fica só o ícone de gravação no topo" aria-label="Encolher o selo de gravação" style={{ ...botaoSelo, padding: 0, width: 36, justifyContent: "center" }}><Minimize2 size={16} /></button></span>
      </div>
      {<p style={{ margin: "6px 8px 4px 0", fontSize: 12.5, lineHeight: 1.4, fontWeight: 500 }}>Leia ao cliente: {aviso}</p>}
      {pausaRecente && <p style={{ margin: "6px 8px 4px 0", padding: "6px 8px", borderRadius: 8, background: "rgba(0,0,0,.22)", fontSize: 12.5, lineHeight: 1.4, fontWeight: 600 }}>
        Gravação pausada: a tela saiu do TeamCheck{g.pausa.fora != null ? ` (gravou ${mmss(g.pausa.fora * 1000)} fora da tela)` : ""}. {g.pausa.voltou ? "Já voltou a gravar." : ""}
      </p>}
      {g.pausa && !g.pausa.voltou && g.fase === "gravando" && <button onClick={voltarAGravar} style={{ ...botaoSelo, margin: "4px 0 2px" }}><Mic size={14} />Voltar a gravar</button>}
      <style>{"@keyframes jcPisca{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion:reduce){.jc-grav-ponto{animation:none!important}}"}</style>
    </div>, document.body) : null;

  if (!chave || !sit?.ligado) return <>{selo}{icone}</>;

  const caixa = { border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", background: S.card, boxShadow: "var(--card-shadow)", padding: "10px 14px", marginBottom: 14 };
  const linha = (txt, cor = S.ts) => <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: cor, lineHeight: 1.45 }}><Mic size={15} color={S.pl} style={{ flexShrink: 0 }} />{txt}</p>;

  let corpo = null;
  if (g.chave === chave && g.fase === "gravando" && !encolhido) { // encolhido: o aviso de tela ligada some junto
    corpo = linha("Gravando o atendimento. Mantenha a tela ligada e o TeamCheck aberto: com a tela apagada ou outro aplicativo na frente, o aparelho pode pausar a gravação. Ela para sozinha no check-out.");
  } else if (g.chave === chave && g.fase === "erro") {
    corpo = <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {linha(<span><b style={{ color: S.txt }}>Gravação não iniciou.</b> {g.erro} A visita segue normal.</span>)}
      <button onClick={() => { tentou.current = chave; comecar(); }} style={{ minHeight: 40, padding: "0 14px", border: `1px solid ${S.brd}`, borderRadius: "var(--r-ctl)", background: "transparent", color: S.txt, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Tentar de novo</button>
    </div>;
  } else if (g.chave === chave && g.fase === "cancelado") {
    corpo = linha("Gravação cancelada: o cliente não quis. Nada desta visita fica guardado.");
  }
  return <>{selo}{icone}{corpo && <section aria-label="Gravação do atendimento" style={caixa}>{corpo}</section>}</>;
}

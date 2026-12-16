// TeamCheck v153 — v2: férias, início do controle, dispensa pela empresa, concordância do sábado; administrador não marca ponto.
// TeamCheck v152 — PONTO do vendedor: 4 marcações, comprovante (NSR), esquecimento/erro, espelho mensal e administração.
// Instrução "RH — escala 5x2 do Alisson" (16/12/2026). O check-in de visita NÃO é ponto. Nada de R$ nem comissão aqui.
import { useState, useEffect, useMemo, useCallback } from "react";
import { ChevronLeft, ChevronRight, FileText, AlertTriangle, CheckCircle2, MapPinOff, WifiOff, Paperclip, X } from "lucide-react";
import { S, USERS, todayLocal } from "../lib";
import { DateField, SegTabs, Kpi } from "../components";
import { TIPOS, ROTULO_TIPO, escalaDoDia, apurarPeriodo, marcacoesEfetivas, localCuiaba, minHHMM, alertasPrazo, addDias, diaSemana } from "../shared/pontoApuracao.js";
import { pontoDados, pontoComprovantes, marcarPonto, filaPonto, enviarFilaPonto, ligarReenvioPonto, pontoSolicitar, pontoCiencia, pontoAnexo, pontoAjuste, pontoAbono, pontoAbonoCancelar,
  pontoEscalaMes, pontoEscalaMesCancelar, pontoSolicitacoes, pontoResponder, reduzirFoto, feriadoDeDados, paramsApuracao, pontoInicio, pontoConcordancia } from "../ponto.js";

const EMPRESA = "Jordan Representações Comerciais · CNPJ 44.185.799/0001-03";
const DOW = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const DOWc = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABONOS = [["atestado", "Atestado"], ["ausencia_legal", "Ausência legal (art. 473 CLT)"], ["saida_autorizada", "Saída autorizada"], ["dispensa_empresa", "Dispensa pela empresa"]];
const AJUDA_ABONO = {
  atestado: "Falta justificada. Sem desconto, mas no dia inteiro o vendedor perde o prêmio assiduidade (CCT, cláusula 11ª).",
  ausencia_legal: "Falta justificada pela lei (art. 473 da CLT). Sem desconto, mas no dia inteiro perde o prêmio assiduidade.",
  saida_autorizada: "A empresa autorizou sair antes ou chegar depois. Use em minutos; sem desconto.",
  dispensa_empresa: "A empresa liberou o vendedor: ele NÃO faltou. Sem desconto, sem falta e NÃO perde o prêmio assiduidade.",
};
const ddmm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const ddmmaa = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const hm = (m) => (m ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : "—");
const horaDe = (iso) => { const l = localCuiaba(iso); return l ? minHHMM(l.min) : "—"; };
const dataDe = (iso) => { const l = localCuiaba(iso); return l ? l.data : ""; };
const fimMes = (c) => { const [y, m] = c.split("-").map(Number); return `${c}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; };
const mesMais = (c, n) => { let [y, m] = c.split("-").map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, "0")}`; };
const nomeMes = (c) => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`;
const ROT_DIA = { util: "Dia útil", sabado_trabalho: "Sábado escalado", repouso: "Repouso", domingo: "Domingo", feriado: "Feriado", folga: "Folga compensatória", sem_escala: "Sem escala", ferias: "Férias" };
const escalaTxt = (e) => !e || !e.marcas ? (e?.feriado ? `Feriado — ${e.feriado}` : ROT_DIA[e?.tipo] || "—")
  : e.marcas.sai_int ? `${e.marcas.ent}–${e.marcas.sai_int} · ${e.marcas.ret}–${e.marcas.sai}` : `${e.marcas.ent}–${e.marcas.sai}`;
const card = { background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "12px 14px", marginBottom: 14, boxShadow: "var(--card-shadow)" };
const tit = { fontSize: 14, fontWeight: 600, color: S.txt, marginBottom: 10 };
const inp = { width: "100%", padding: "9px 10px", borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: S.inp, color: S.txt, fontSize: 14, boxSizing: "border-box" };
const btnP = { height: 40, padding: "0 16px", fontSize: 13.5, fontWeight: 600, background: S.sol.pri, border: "none", color: "#fff", borderRadius: "var(--r-ctl)", cursor: "pointer" };
const btnS = { height: 40, padding: "0 14px", fontSize: 13.5, borderRadius: "var(--r-ctl)", border: `1px solid ${S.inpBdr}`, background: "transparent", color: S.t2, cursor: "pointer" };
const CHAVE = { entrada: "ent", saida_intervalo: "sai_int", retorno_intervalo: "ret", saida: "sai" };

function Modal({ titulo, onFechar, children, largura = 460 }) {
  return <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }} onClick={onFechar}>
    <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--card-solid)", border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", width: "100%", maxWidth: largura, maxHeight: "92vh", overflowY: "auto", padding: "14px 16px", boxShadow: "var(--shadow-dropdown)" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 10 }}><b style={{ flex: 1, fontSize: 15, color: S.txt }}>{titulo}</b><button aria-label="Fechar" onClick={onFechar} style={{ border: "none", background: "transparent", color: S.ts, cursor: "pointer", padding: 4 }}><X size={18} /></button></div>
      {children}
    </div></div>;
}
const Rot = ({ t, children }) => <label style={{ display: "block", fontSize: 12.5, color: S.t2, margin: "10px 0 4px" }}>{t}{children}</label>;

// ───────────────────────── tela ─────────────────────────
export function PontoTab({ token, user, isAdmin }) {
  const admin = isAdmin || user?.role === "admin";
  const [sec, setSec] = useState(admin ? "espelho" : "marcar"); // v153: administrador não marca ponto (o dono não é empregado)
  const [uid, setUid] = useState(() => String(admin ? (USERS.find((u) => String(u.id) !== String(user.id))?.id || user.id) : user.id));
  useEffect(() => ligarReenvioPonto(), []);
  const itens = admin ? [["espelho", "Espelho do mês"], ["admin", "Administração"]] : [["marcar", "Marcar ponto"], ["espelho", "Espelho do mês"]];
  return <div>
    <div style={{ marginBottom: 14 }}><SegTabs items={itens} value={sec} onChange={setSec} /></div>
    {admin && sec !== "marcar" && <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
      {USERS.map((u) => { const on = String(uid) === String(u.id); return <button key={u.id} onClick={() => setUid(String(u.id))} style={{ flex: "1 1 140px", padding: 10, borderRadius: "var(--r-ctl)", fontSize: 13.5, fontWeight: on ? 600 : 500, background: S.card, border: on ? `1.5px solid ${S.acc}` : `1px solid ${S.brd}`, color: on ? S.acc : S.ts, cursor: "pointer" }}>{u.n}</button>; })}
    </div>}
    {sec === "marcar" && !admin && <Marcar user={user} />}
    {sec === "espelho" && <Espelho user={user} uid={admin ? uid : String(user.id)} admin={admin} />}
    {sec === "admin" && admin && <Administracao user={user} uid={uid} />}
  </div>;
}

// ───────────────────────── marcar (vendedor) ─────────────────────────
function Marcar({ user }) {
  const hoje = todayLocal();
  const [dados, setDados] = useState(null); const [erro, setErro] = useState(""); const [bloqueado, setBloqueado] = useState(false);
  const [fila, setFila] = useState(filaPonto()); const [comp, setComp] = useState(null); const [hist, setHist] = useState(null);
  const [ocupado, setOcupado] = useState(""); const [informar, setInformar] = useState(false); const [agora, setAgora] = useState(Date.now());
  const carregar = useCallback(async () => {
    try { await enviarFilaPonto(); } catch {}
    setFila(filaPonto());
    try { const d = await pontoDados(user.id, addDias(hoje, -1), hoje); setDados(d); setErro(""); setBloqueado(false); }
    catch (e) { if (e.status === 503) setBloqueado(true); setErro(e.status ? e.message : "Sem internet: as marcações ficam guardadas neste aparelho e vão quando a rede voltar."); }
  }, [user.id, hoje]);
  useEffect(() => { carregar(); const iv = setInterval(() => setAgora(Date.now()), 20000); return () => clearInterval(iv); }, [carregar]);

  const esc = useMemo(() => escalaDoDia(hoje, { escalas: dados?.escalas, escalaMes: dados?.escala_mes, feriadoDe: feriadoDeDados(dados), userId: user.id, ferias: dados?.ferias }), [dados, hoje, user.id]);
  const doDia = useMemo(() => {
    const srv = marcacoesEfetivas(dados?.marcacoes || [], dados?.ajustes || []).filter((m) => !m.desconsiderada && dataDe(m.ts) === hoje).map((m) => ({ ...m, origem: "servidor" }));
    const loc = fila.filter((f) => dataDe(f.ts_aparelho) === hoje).map((f) => ({ tipo: f.tipo, ts: f.ts_aparelho, offline: 1, pendente: true, client_id: f.client_id, erro: f.erro }));
    return [...srv, ...loc].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  }, [dados, fila, hoje]);
  const esperados = esc.marcas ? TIPOS.filter((t) => esc.marcas[CHAVE[t]]) : TIPOS;
  const feitos = new Set(doDia.map((m) => m.tipo));
  const proxima = esperados.find((t) => !feitos.has(t)) || null;

  const marcar = async (tipo) => {
    if (ocupado) return;
    if (tipo !== proxima && !confirm(proxima ? `A próxima marcação esperada é "${ROTULO_TIPO[proxima]}".\nMarcar "${ROTULO_TIPO[tipo]}" mesmo assim?` : `As marcações do dia já foram feitas.\nMarcar "${ROTULO_TIPO[tipo]}" de novo?`)) return;
    if (!esc.marcas && !confirm(`Hoje é ${esc.feriado ? "feriado (" + esc.feriado + ")" : (ROT_DIA[esc.tipo] || "dia sem escala").toLowerCase()}. Registrar a marcação mesmo assim?`)) return;
    setOcupado(tipo);
    try {
      const r = await marcarPonto(tipo, user);
      if (r.marcacao) setComp({ ...r.marcacao, ts: r.marcacao.ts_efetivo });
      else setComp({ tipo, ts: r.pendente.ts_aparelho, offline: 1, pendente: true, sem_localizacao: r.pendente.lat == null ? 1 : 0 });
      await carregar();
    } catch (e) { alert(e.message || "Não foi possível marcar."); }
    setOcupado("");
  };
  const verHist = async () => { if (hist) return setHist(null); try { setHist((await pontoComprovantes()).comprovantes); } catch (e) { alert(e.message); } };
  const relogio = minHHMM(localCuiaba(new Date(agora).toISOString()).min);

  return <div style={{ maxWidth: 640, margin: "0 auto" }}>
    {bloqueado && <div style={{ ...card, borderColor: S.gold + "88" }}><b style={{ color: S.gold }}>Ponto ainda não liberado.</b><div style={{ fontSize: 13, color: S.t2, marginTop: 4 }}>{erro}</div></div>}
    {!bloqueado && erro && <div style={{ ...card, borderColor: S.gold + "88", display: "flex", gap: 8, alignItems: "flex-start" }}><WifiOff size={18} color={S.gold} /><span style={{ fontSize: 13, color: S.t2 }}>{erro}</span></div>}
    <div style={card}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: S.txt, textTransform: "capitalize" }}>{DOW[diaSemana(hoje)]}, {ddmmaa(hoje)}</span>
        <span className="num" style={{ marginLeft: "auto", fontSize: 26, fontWeight: 700, color: S.txt }}>{relogio}</span>
      </div>
      <div style={{ fontSize: 13, color: S.t2, marginTop: 2 }}>Escala de hoje: <b>{ROT_DIA[esc.tipo]}{esc.marcas ? ` · ${escalaTxt(esc)}` : esc.feriado ? ` — ${esc.feriado}` : ""}</b></div>
      <div style={{ fontSize: 11.5, color: S.ts, marginTop: 2 }}>Hora oficial: a do servidor. Sem internet, vale a hora deste aparelho, marcada como offline.</div>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(240px,100%),1fr))", gap: 10, marginBottom: 14 }}>
      {TIPOS.map((t, i) => {
        const feito = doDia.filter((m) => m.tipo === t); const prev = esc.marcas && esc.marcas[CHAVE[t]];
        const eProx = t === proxima; const fora = esc.marcas && !prev;
        return <button key={t} onClick={() => marcar(t)} disabled={!!ocupado} data-tipo={t} style={{ textAlign: "left", padding: "14px 16px", minHeight: 74, borderRadius: "var(--r-card)", cursor: "pointer",
          border: eProx ? "none" : `1px solid ${S.brd}`, background: eProx ? S.sol.pri : S.card, color: eProx ? "#fff" : S.txt, opacity: fora && !feito.length ? 0.55 : 1, boxShadow: "var(--card-shadow)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 24, height: 24, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, fontWeight: 700, background: eProx ? "rgba(255,255,255,.22)" : S.cl, color: eProx ? "#fff" : S.t2 }}>{i + 1}</span>
            <b style={{ fontSize: 15.5 }}>{ROTULO_TIPO[t]}</b>
            {feito.length > 0 && <CheckCircle2 size={18} style={{ marginLeft: "auto" }} color={eProx ? "#fff" : S.acc} />}
          </div>
          <div style={{ fontSize: 12.5, marginTop: 6, color: eProx ? "rgba(255,255,255,.9)" : S.t2 }}>
            {ocupado === t ? "Marcando… (buscando GPS)" : feito.length ? `Marcado às ${feito.map((m) => horaDe(m.ts)).join(", ")}${feito.some((m) => m.pendente) ? " · aguardando envio" : ""}` : prev ? `Previsto ${prev}${eProx ? " · próxima marcação" : ""}` : fora ? "Sem esta marcação na escala de hoje" : eProx ? "Próxima marcação" : ""}
          </div>
        </button>;
      })}
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
      <button style={{ ...btnS, flex: "1 1 200px" }} onClick={() => setInformar(true)}>Informar esquecimento ou erro</button>
      <button style={{ ...btnS, flex: "1 1 200px" }} onClick={verHist}>{hist ? "Esconder comprovantes" : "Meus comprovantes"}</button>
    </div>
    {fila.length > 0 && <div style={{ ...card, borderColor: S.gold + "88" }}><b style={{ fontSize: 13.5, color: S.gold }}>{fila.length} marcação(ões) guardada(s) neste aparelho</b>
      <div style={{ fontSize: 12.5, color: S.t2, marginTop: 4 }}>Vão automaticamente quando a internet voltar.{fila.some((f) => f.erro) ? " Uma delas foi recusada: " + fila.find((f) => f.erro).erro : ""}</div>
      <button style={{ ...btnS, marginTop: 8, height: 34 }} onClick={carregar}>Enviar agora</button></div>}
    {hist && <div style={card}><div style={tit}>Comprovantes</div>
      {!hist.length && <div style={{ fontSize: 13, color: S.ts }}>Nenhuma marcação ainda.</div>}
      {hist.map((c) => <div key={c.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderTop: `1px solid ${S.brd}`, fontSize: 13, alignItems: "center" }}>
        <span className="num" style={{ color: S.ts, width: 70 }}>NSR {c.nsr}</span>
        <span style={{ flex: 1, color: S.txt }}>{ROTULO_TIPO[c.tipo]}</span>
        <span className="num" style={{ color: S.t2 }}>{ddmm(dataDe(c.ts))} {horaDe(c.ts)}</span>
        {c.offline ? <WifiOff size={14} color={S.gold} aria-label="offline" /> : null}{c.sem_localizacao ? <MapPinOff size={14} color={S.ts} aria-label="sem localização" /> : null}
      </div>)}</div>}
    {comp && <Comprovante c={comp} nome={user.name} onFechar={() => setComp(null)} />}
    {informar && <Informar onFechar={() => setInformar(false)} onFeito={() => { setInformar(false); alert("Enviado. A empresa vai conferir e ajustar."); }} />}
  </div>;
}

function Comprovante({ c, nome, onFechar }) {
  return <Modal titulo="Comprovante de marcação" onFechar={onFechar} largura={380}>
    <div style={{ fontSize: 13, color: S.t2, lineHeight: 1.7 }}>
      <div>{EMPRESA}</div><div>Empregado: <b style={{ color: S.txt }}>{nome}</b></div>
      <div>Tipo: <b style={{ color: S.txt }}>{ROTULO_TIPO[c.tipo]}</b></div>
      <div>Data: <b style={{ color: S.txt }}>{ddmmaa(dataDe(c.ts))}</b> · Hora: <b className="num" style={{ color: S.txt, fontSize: 16 }}>{horaDe(c.ts)}</b></div>
      <div>NSR: <b className="num" style={{ color: S.txt }}>{c.nsr || "— (sai quando a marcação chegar ao servidor)"}</b></div>
      {c.offline ? <div style={{ color: S.gold }}>Marcada sem internet: vale a hora do aparelho, para conferência da empresa.</div> : null}
      {c.sem_localizacao ? <div style={{ color: S.ts }}>Sem localização (GPS indisponível).</div> : null}
    </div>
    <button style={{ ...btnP, width: "100%", marginTop: 12 }} onClick={onFechar}>OK</button>
  </Modal>;
}

function Informar({ onFechar, onFeito, dataIni }) {
  const [data, setData] = useState(dataIni || todayLocal()); const [tipo, setTipo] = useState(""); const [hora, setHora] = useState(""); const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState(null); const [env, setEnv] = useState(false); const [msg, setMsg] = useState("");
  const enviar = async () => {
    if (texto.trim().length < 5) return setMsg("Escreva a justificativa.");
    if (hora && !/^\d{2}:\d{2}$/.test(hora)) return setMsg("Hora no formato 08:00.");
    setEnv(true); setMsg("");
    try { await pontoSolicitar({ data, tipo: tipo || null, hora: hora || null, texto: texto.trim(), anexo: foto }); onFeito(); }
    catch (e) { setMsg(e.status ? e.message : "Sem internet agora. Tente de novo quando a rede voltar."); }
    setEnv(false);
  };
  return <Modal titulo="Informar esquecimento ou erro" onFechar={onFechar}>
    <div style={{ fontSize: 12.5, color: S.ts }}>Você não altera a marcação: a empresa confere e faz o ajuste.</div>
    <Rot t="Dia" /><DateField value={data} onChange={setData} today={todayLocal()} />
    <Rot t="Qual marcação (se for o caso)" /><select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inp}><option value="">—</option>{TIPOS.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}</select>
    <Rot t="Hora certa (se souber)" /><input inputMode="numeric" placeholder="08:00" value={hora} onChange={(e) => setHora(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))} style={inp} />
    <Rot t="Justificativa" /><textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} style={{ ...inp, resize: "vertical" }} placeholder="Ex.: esqueci de marcar a saída; saí às 17:30." />
    <Rot t="Foto ou PDF (opcional, ex.: atestado)" />
    <label style={{ ...btnS, display: "inline-flex", alignItems: "center", gap: 6 }}><Paperclip size={15} />{foto ? "Trocar anexo" : "Anexar"}
      <input type="file" accept="image/*,application/pdf" capture="environment" style={{ display: "none" }} onChange={async (e) => { try { setFoto(await reduzirFoto(e.target.files[0])); } catch (er) { setMsg(er.message); } }} /></label>
    {foto && <span style={{ fontSize: 12.5, color: S.acc, marginLeft: 8 }}>anexo pronto</span>}
    {msg && <div style={{ color: S.dng, fontSize: 13, marginTop: 8 }}>{msg}</div>}
    <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button style={{ ...btnS, flex: 1 }} onClick={onFechar}>Cancelar</button><button style={{ ...btnP, flex: 1 }} disabled={env} onClick={enviar}>{env ? "Enviando…" : "Enviar"}</button></div>
  </Modal>;
}

// ───────────────────────── espelho mensal ─────────────────────────
function useMes(uid, comp, bump) {
  const [d, setD] = useState(null); const [erro, setErro] = useState("");
  useEffect(() => { let vivo = true; setD(null); setErro("");
    pontoDados(uid, `${comp}-01`, fimMes(comp)).then((x) => vivo && setD(x)).catch((e) => vivo && setErro(e.message || "Erro ao carregar"));
    return () => { vivo = false; }; }, [uid, comp, bump]);
  const ap = useMemo(() => d && apurarPeriodo({ userId: Number(uid), de: `${comp}-01`, ate: fimMes(comp), ...paramsApuracao(d), hoje: todayLocal() }), [d, uid, comp]);
  return { d, ap, erro };
}

function Espelho({ user, uid, admin }) {
  const [comp, setComp] = useState(todayLocal().slice(0, 7)); const [bump, setBump] = useState(0);
  const { d, ap, erro } = useMes(uid, comp, bump);
  const [ajDia, setAjDia] = useState(null); const [abDia, setAbDia] = useState(null);
  const [resp, setResp] = useState(""); const [texto, setTexto] = useState(""); const [msg, setMsg] = useState("");
  const nome = USERS.find((u) => String(u.id) === String(uid))?.n || (String(uid) === String(user.id) ? user.name : "");
  const meu = String(uid) === String(user.id);
  const ciencia = d?.ciencia?.find((c) => c.competencia === comp);
  const responder = async (r) => {
    if (r === "discordo" && !texto.trim()) return setMsg("Escreva o que está diferente.");
    try { await pontoCiencia({ competencia: comp, resposta: r, texto: texto.trim() || null }); setResp(""); setTexto(""); setMsg(""); setBump((b) => b + 1); } catch (e) { setMsg(e.message); }
  };
  const pdf = () => imprimirEspelho({ ap, d, nome, comp, ciencia, admin });

  return <div>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
      <button aria-label="Mês anterior" style={{ ...btnS, width: 40, padding: 0 }} onClick={() => setComp(mesMais(comp, -1))}><ChevronLeft size={18} /></button>
      <b style={{ flex: 1, textAlign: "center", fontSize: 15, color: S.txt, textTransform: "capitalize" }}>{nomeMes(comp)}{nome ? ` · ${nome}` : ""}</b>
      <button aria-label="Próximo mês" style={{ ...btnS, width: 40, padding: 0 }} onClick={() => setComp(mesMais(comp, 1))}><ChevronRight size={18} /></button>
      <button style={{ ...btnS, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={pdf} disabled={!ap}><FileText size={15} />PDF</button>
    </div>
    {erro && <div style={{ ...card, color: S.dng }}>{erro}</div>}
    {!ap && !erro && <p style={{ color: S.ts, textAlign: "center" }}>Carregando espelho…</p>}
    {ap && <>
      {(ap.inicio && ap.inicio > ap.de && ap.inicio <= ap.ate) || ap.totais.ferias ? <div style={{ fontSize: 12.5, color: S.t2, marginBottom: 10 }}>
        {ap.inicio && ap.inicio > ap.de && ap.inicio <= ap.ate ? `Controle de ponto desde ${ddmmaa(ap.inicio)}: os dias anteriores não são apurados. ` : ""}
        {ap.totais.ferias ? `${ap.totais.ferias} dia(s) de férias no mês (cadastro de férias do Dashboard).` : ""}</div> : null}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(140px,100%),1fr))", gap: 10, marginBottom: 14 }}>
        <Kpi k="Trabalhado" v={hm(ap.totais.trabalhado_min)} /><Kpi k="Previsto até hoje" v={hm(ap.totais.previsto_min)} />
        <Kpi k="Atrasos" v={hm(ap.totais.atraso_min)} /><Kpi k="Saídas antecipadas" v={hm(ap.totais.saida_antecipada_min)} />
        <Kpi k="Excedente" v={hm(ap.totais.excedente_min)} /><Kpi k="Domingo/feriado" v={hm(ap.totais.excedente_100_min)} />
        <Kpi k="Faltas" v={ap.totais.faltas} /><Kpi k="Pendências" v={ap.totais.pendentes} />
      </div>
      {(ap.alertas.length > 0 || (admin && ap.semanas.some((s) => s.risco_dsr || s.alertas.length))) && <div style={{ ...card, borderColor: S.gold + "88" }}>
        <div style={{ ...tit, display: "flex", gap: 6, alignItems: "center", color: S.gold }}><AlertTriangle size={16} />Alertas do mês</div>
        {ap.alertas.map((a) => <div key={a} style={{ fontSize: 13, color: S.t2 }}>• {a}</div>)}
        {admin && ap.semanas.map((s) => (s.risco_dsr || s.alertas.length) ? <div key={s.de} style={{ fontSize: 13, color: S.t2 }}>• Semana {ddmm(s.de)} a {ddmm(s.ate)}: {[s.risco_dsr ? "risco de DSR (atraso, saída ou falta sem abono)" : "", ...s.alertas].filter(Boolean).join(" · ")}</div> : null)}
      </div>}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div className="jc-rola-x" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, fontSize: 12.5 }}>
            <thead><tr style={{ background: S.cl }}>{["Dia", "Escala", "Entrada", "Saída int.", "Retorno", "Saída", "Trab.", "Atraso", "Saída ant.", "Excedente", "Situação", ...(admin ? [""] : [])].map((h, i) => <th key={i} style={{ padding: "8px 6px", textAlign: i < 2 || i === 10 ? "left" : "center", color: S.ts, fontWeight: 600, fontSize: 11.5 }}>{h}</th>)}</tr></thead>
            <tbody>{ap.dias.map((x) => <LinhaDia key={x.data} x={x} admin={admin} onAjustar={() => setAjDia(x)} onAbonar={() => setAbDia(x)} />)}</tbody>
          </table>
        </div>
      </div>
      {d.abonos.length > 0 && <div style={card}><div style={tit}>Abonos</div>{d.abonos.map((a) => <div key={a.id} style={{ fontSize: 13, color: S.t2, padding: "4px 0", display: "flex", gap: 8 }}>
        <span style={{ flex: 1 }}>{ddmm(a.data)} · {ABONOS.find((x) => x[0] === a.tipo)?.[1]} · {a.minutos ? `${a.minutos} min` : "dia inteiro"} — {a.motivo} <i style={{ color: S.ts }}>({a.feito_por})</i></span>
        {admin && <button style={{ ...btnS, height: 28, fontSize: 12 }} onClick={async () => { if (confirm("Cancelar este abono?")) { await pontoAbonoCancelar(a.id); setBump((b) => b + 1); } }}>Cancelar</button>}</div>)}</div>}
      <div style={card}>
        <div style={tit}>Ciência do empregado</div>
        {ciencia ? <div style={{ fontSize: 13, color: S.t2 }}>{ciencia.resposta === "conferi" ? "Conferido" : "Discordou"} em {ddmmaa(dataDe(ciencia.respondido_em))} às {horaDe(ciencia.respondido_em)}{ciencia.texto ? ` — "${ciencia.texto}"` : ""}</div>
          : <div style={{ fontSize: 13, color: S.ts }}>{meu ? "Confira o mês e responda." : "Ainda sem resposta do empregado."}</div>}
        {meu && <div style={{ marginTop: 10 }}>
          {resp === "discordo" && <textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} style={{ ...inp, marginBottom: 8 }} placeholder="O que está diferente? (dia, marcação, hora)" />}
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...btnP, flex: 1, background: S.sol.acc }} onClick={() => responder("conferi")}>Conferi</button>
            <button style={{ ...btnS, flex: 1 }} onClick={() => resp === "discordo" ? responder("discordo") : setResp("discordo")}>{resp === "discordo" ? "Enviar discordância" : "Discordo"}</button>
          </div>
          {msg && <div style={{ color: S.dng, fontSize: 13, marginTop: 6 }}>{msg}</div>}
        </div>}
      </div>
    </>}
    {ajDia && <AjusteModal dia={ajDia} uid={uid} onFechar={() => setAjDia(null)} onFeito={() => { setAjDia(null); setBump((b) => b + 1); }} />}
    {abDia && <AbonoModal data={abDia.data} uid={uid} onFechar={() => setAbDia(null)} onFeito={() => { setAbDia(null); setBump((b) => b + 1); }} />}
  </div>;
}

function situacao(x) {
  if (x.futuro) return "";
  if (x.antes_inicio) return "antes do início do controle";
  if (x.tipo_dia === "ferias") return "Férias";
  const s = [];
  if (x.em_andamento) s.push("em andamento");
  if (x.falta) s.push("FALTA"); if (x.abonado) s.push(x.abono_tipo === "dispensa_empresa" ? "dispensa pela empresa" : "abonado"); if (x.pendente) s.push("marcação incompleta");
  if (x.intervalo_reduzido_min) s.push(`intervalo −${x.intervalo_reduzido_min} min`);
  if (x.excedente_100_min) s.push(`dom/feriado ${hm(x.excedente_100_min)}`);
  for (const a of x.alertas) if (!["marcação incompleta", "intervalo menor que 60 min"].includes(a)) s.push(a);
  if (x.tolerancia === "dentro" && x.variacoes.some((v) => v.min)) s.push("na tolerância");
  return s.join(" · ");
}
function celula(x, t) {
  const l = (x.marcacoes || []).filter((m) => m.tipo === t || (m.original && m.original.tipo === t));
  if (!l.length) return <span style={{ color: S.ts }}>—</span>;
  return l.map((m, i) => <div key={i} title={m.ajuste ? `Ajuste: ${m.ajuste.motivo} (${m.ajuste.feito_por})` : ""}>
    <span className="num" style={{ textDecoration: m.desconsiderada ? "line-through" : "none", color: m.ajuste || m.incluida ? S.purple : S.txt, fontWeight: 600 }}>{horaDe(m.ts)}</span>
    {m.offline ? <WifiOff size={11} color={S.gold} style={{ marginLeft: 3 }} /> : null}
    {m.original && m.original.ts !== m.ts ? <div style={{ fontSize: 10.5, color: S.ts }}>orig. {horaDe(m.original.ts)}</div> : null}
    {m.incluida ? <div style={{ fontSize: 10.5, color: S.ts }}>incluída</div> : null}
  </div>);
}
function LinhaDia({ x, admin, onAjustar, onAbonar }) {
  const escala = x.escala?.tipo === "util" ? "" : x.escala?.tipo === "ferias" ? "Férias" : (x.escala?.feriado || ROT_DIA[x.escala?.tipo]);
  const forte = x.falta || x.pendente || x.atraso_min || x.saida_antecipada_min || x.alertas.length;
  const n = (m) => (m ? m : <span style={{ color: S.ts }}>—</span>);
  return <tr style={{ borderTop: `1px solid ${S.brd}`, opacity: x.futuro || x.antes_inicio ? 0.5 : 1, background: forte && !x.futuro && !x.em_andamento ? S.gold + "10" : "transparent" }}>
    <td style={{ padding: "7px 6px", whiteSpace: "nowrap", color: S.t2 }}><b>{DOWc[diaSemana(x.data)]} {ddmm(x.data)}</b></td>
    <td style={{ padding: "7px 6px", color: S.ts, fontSize: 11.5 }}>{x.antes_inicio && !x.escala?.feriado ? "—" : escala || escalaTxt(x.escala)}</td>
    {TIPOS.map((t) => <td key={t} style={{ padding: "7px 6px", textAlign: "center" }}>{celula(x, t)}</td>)}
    <td className="num" style={{ textAlign: "center" }}>{x.trabalhado_min ? hm(x.trabalhado_min) : "—"}</td>
    <td className="num" style={{ textAlign: "center", color: x.atraso_min ? S.dng : undefined }}>{n(x.atraso_min)}</td>
    <td className="num" style={{ textAlign: "center", color: x.saida_antecipada_min ? S.dng : undefined }}>{n(x.saida_antecipada_min)}</td>
    <td className="num" style={{ textAlign: "center", color: x.excedente_min ? S.acc : undefined }}>{n(x.excedente_min)}</td>
    <td style={{ padding: "7px 6px", fontSize: 11.5, color: x.falta ? S.dng : S.t2, maxWidth: 220 }}>{situacao(x)}</td>
    {admin && <td style={{ padding: "4px 6px", whiteSpace: "nowrap" }}>{!x.futuro && !x.antes_inicio && x.tipo_dia !== "ferias" && <>
      <button style={{ ...btnS, height: 28, fontSize: 12, padding: "0 8px" }} onClick={onAjustar}>Ajustar</button>{" "}
      <button style={{ ...btnS, height: 28, fontSize: 12, padding: "0 8px" }} onClick={onAbonar}>Abonar</button></>}</td>}
  </tr>;
}

// ───────────────────────── ajuste e abono (admin) ─────────────────────────
function AjusteModal({ dia, uid, onFechar, onFeito, solicitacao }) {
  const ms = dia.marcacoes || [];
  const [acao, setAcao] = useState(ms.length ? "alterar" : "incluir");
  const [mid, setMid] = useState(ms.find((m) => !m.incluida)?.id || "");
  const [tipo, setTipo] = useState(solicitacao?.tipo || "entrada"); const [hora, setHora] = useState(solicitacao?.hora_informada || "");
  const [motivo, setMotivo] = useState(solicitacao ? `Pedido do empregado: ${solicitacao.texto}` : ""); const [msg, setMsg] = useState(""); const [env, setEnv] = useState(false);
  const sel = ms.find((m) => String(m.id) === String(mid));
  useEffect(() => { if (acao === "alterar" && sel) { setTipo(sel.tipo); if (!hora) setHora(horaDe(sel.ts)); } }, [mid, acao]); // eslint-disable-line
  const salvar = async () => {
    if (!motivo.trim()) return setMsg("A justificativa é obrigatória.");
    if (acao !== "desconsiderar" && !/^\d{2}:\d{2}$/.test(hora)) return setMsg("Hora no formato 08:00.");
    setEnv(true); setMsg("");
    try { await pontoAjuste({ user_id: Number(uid), acao, marcacao_id: acao === "incluir" ? null : Number(mid), tipo, ts_novo: acao === "desconsiderar" ? null : `${dia.data}T${hora}:00-04:00`, motivo: motivo.trim(), solicitacao_id: solicitacao?.id || null }); onFeito(); }
    catch (e) { setMsg(e.message); }
    setEnv(false);
  };
  const reais = ms.filter((m) => !m.incluida);
  return <Modal titulo={`Ajustar marcação — ${ddmmaa(dia.data)}`} onFechar={onFechar}>
    <div style={{ fontSize: 12.5, color: S.ts }}>A marcação original nunca é apagada: o ajuste fica registrado com quem fez e quando.</div>
    <Rot t="O que fazer" /><SegTabs items={[["alterar", "Corrigir hora"], ["incluir", "Incluir"], ["desconsiderar", "Desconsiderar"]].filter(([k]) => k === "incluir" || reais.length)} value={acao} onChange={setAcao} size={12.5} />
    {acao !== "incluir" && <><Rot t="Marcação" /><select value={mid} onChange={(e) => setMid(e.target.value)} style={inp}>{reais.map((m) => <option key={m.id} value={m.id}>{ROTULO_TIPO[m.original?.tipo || m.tipo]} · {horaDe(m.original?.ts || m.ts)}{m.nsr ? ` · NSR ${m.nsr}` : ""}{m.ajuste ? " (já ajustada)" : ""}</option>)}</select></>}
    {acao !== "desconsiderar" && <><Rot t="Tipo" /><select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inp}>{TIPOS.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}</select>
      <Rot t="Hora correta" /><input inputMode="numeric" placeholder="08:00" value={hora} onChange={(e) => setHora(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))} style={inp} /></>}
    <Rot t="Justificativa (obrigatória)" /><textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} style={{ ...inp, resize: "vertical" }} />
    {msg && <div style={{ color: S.dng, fontSize: 13, marginTop: 8 }}>{msg}</div>}
    <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button style={{ ...btnS, flex: 1 }} onClick={onFechar}>Cancelar</button><button style={{ ...btnP, flex: 1 }} disabled={env} onClick={salvar}>Salvar ajuste</button></div>
  </Modal>;
}

function AbonoModal({ data, uid, onFechar, onFeito, solicitacao }) {
  const [tipo, setTipo] = useState("atestado"); const [inteiro, setInteiro] = useState(true); const [min, setMin] = useState("");
  const [motivo, setMotivo] = useState(solicitacao ? solicitacao.texto : ""); const [anexo, setAnexo] = useState(null); const [msg, setMsg] = useState(""); const [env, setEnv] = useState(false);
  const salvar = async () => {
    if (!motivo.trim()) return setMsg("Descreva o motivo.");
    if (!inteiro && !(parseInt(min, 10) > 0)) return setMsg("Informe os minutos abonados.");
    setEnv(true); setMsg("");
    try { await pontoAbono({ user_id: Number(uid), data, tipo, minutos: inteiro ? null : parseInt(min, 10), motivo: motivo.trim(), anexo: anexo || null, solicitacao_id: solicitacao?.id || null }); onFeito(); }
    catch (e) { setMsg(e.message); }
    setEnv(false);
  };
  return <Modal titulo={`Abonar — ${ddmmaa(data)}`} onFechar={onFechar}>
    <Rot t="Motivo" /><select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inp}>{ABONOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    <div style={{ fontSize: 12.5, color: tipo === "dispensa_empresa" ? S.acc : S.t2, marginTop: 6, lineHeight: 1.45 }}>{AJUDA_ABONO[tipo]}</div>
    <Rot t="Quanto" /><SegTabs items={[["dia", "Dia inteiro"], ["min", "Minutos (atraso ou saída)"]]} value={inteiro ? "dia" : "min"} onChange={(v) => setInteiro(v === "dia")} size={12.5} />
    {!inteiro && <><Rot t="Minutos" /><input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, "").slice(0, 4))} style={inp} /></>}
    <Rot t="Descrição" /><textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} style={{ ...inp, resize: "vertical" }} />
    {!solicitacao?.anexo && <><Rot t="Documento (opcional)" /><label style={{ ...btnS, display: "inline-flex", alignItems: "center", gap: 6 }}><Paperclip size={15} />{anexo ? "Trocar" : "Anexar"}
      <input type="file" accept="image/*,application/pdf" style={{ display: "none" }} onChange={async (e) => { try { setAnexo(await reduzirFoto(e.target.files[0])); } catch (er) { setMsg(er.message); } }} /></label></>}
    {msg && <div style={{ color: S.dng, fontSize: 13, marginTop: 8 }}>{msg}</div>}
    <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button style={{ ...btnS, flex: 1 }} onClick={onFechar}>Cancelar</button><button style={{ ...btnP, flex: 1 }} disabled={env} onClick={salvar}>Abonar</button></div>
  </Modal>;
}

// ───────────────────────── administração ─────────────────────────
function Administracao({ user, uid }) {
  const [sol, setSol] = useState(null); const [erro, setErro] = useState(""); const [bump, setBump] = useState(0);
  const [anexoVer, setAnexoVer] = useState(null); const [acaoSol, setAcaoSol] = useState(null);
  const [comp, setComp] = useState(mesMais(todayLocal().slice(0, 7), 1));
  const { d, ap } = useMes(uid, comp, bump);
  const [nova, setNova] = useState(""); const [novoTipo, setNovoTipo] = useState("sabado_trabalho"); const [msg, setMsg] = useState("");
  const [ini, setIni] = useState(""); const [msgIni, setMsgIni] = useState("");
  useEffect(() => { setIni((d && d.inicio && d.inicio.data) || ""); }, [d]);
  const salvarInicio = async () => { setMsgIni(""); if (!ini) return setMsgIni("Escolha a data."); try { await pontoInicio({ user_id: Number(uid), data: ini }); setMsgIni("Salvo."); setBump((b) => b + 1); } catch (e) { setMsgIni(e.message); } };
  const anexarConcordancia = async (id, file) => { try { const a = await reduzirFoto(file); await pontoConcordancia({ id, anexo: a }); setBump((b) => b + 1); } catch (e) { alert(e.message); } };
  useEffect(() => { pontoSolicitacoes().then((r) => setSol(r.solicitacoes)).catch((e) => setErro(e.message)); }, [bump]);
  const nomeDe = (id) => USERS.find((u) => String(u.id) === String(id))?.n || id;
  const verAnexo = async (k) => { try { setAnexoVer((await pontoAnexo(k)).dataUrl); } catch (e) { alert(e.message); } };
  const abrirAcao = async (s, tipo) => {
    try { const x = await pontoDados(s.user_id, s.data, s.data); const a = apurarPeriodo({ userId: s.user_id, de: s.data, ate: s.data, ...paramsApuracao(x) });
      setAcaoSol({ s, tipo, dia: a.dias[0] }); } catch (e) { alert(e.message); }
  };
  const lancar = async () => {
    setMsg(""); if (!nova) return setMsg("Escolha a data.");
    const w = diaSemana(nova); if (novoTipo === "sabado_trabalho" && w !== 6) return setMsg("Sábado de trabalho precisa ser um sábado.");
    if (novoTipo === "folga_compensatoria" && (w === 0 || w === 6)) return setMsg("A folga compensatória é num dia útil.");
    const avisos = alertasPrazo({ data: nova, divulgado_em: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10) });
    const mesmo = (d?.escala_mes || []).filter((x) => x.data.slice(0, 7) === nova.slice(0, 7));
    if (novoTipo === "sabado_trabalho" && mesmo.filter((x) => x.tipo === "sabado_trabalho").length >= 2) avisos.push("já há 2 sábados escalados neste mês (limite combinado)");
    if (novoTipo === "sabado_trabalho" && mesmo.filter((x) => x.tipo === "folga_compensatoria").length <= mesmo.filter((x) => x.tipo === "sabado_trabalho").length) avisos.push("lance também a folga compensatória no mesmo mês");
    if (novoTipo === "sabado_trabalho" && avisos.some((a) => a.includes("menos de 10 dias"))) avisos.push("SEM a concordância escrita do vendedor, este sábado vale como REPOUSO TRABALHADO (pago em dobro). Depois de lançar, anexe a foto do papel assinado em \"Anexar concordância\".");
    if (avisos.length && !confirm("Atenção:\n• " + avisos.join("\n• ") + "\n\nLançar mesmo assim?")) return;
    try { await pontoEscalaMes({ user_id: Number(uid), data: nova, tipo: novoTipo }); setNova(""); setBump((b) => b + 1); } catch (e) { setMsg(e.message); }
  };
  return <div>
    <div style={card}>
      <div style={tit}>Pedidos de ajuste do empregado</div>
      {erro && <div style={{ color: S.dng, fontSize: 13 }}>{erro}</div>}
      {sol && !sol.length && <div style={{ fontSize: 13, color: S.ts }}>Nenhum pedido em aberto.</div>}
      {(sol || []).map((s) => <div key={s.id} style={{ borderTop: `1px solid ${S.brd}`, padding: "10px 0" }}>
        <div style={{ fontSize: 13.5, color: S.txt }}><b>{s.user_nome || nomeDe(s.user_id)}</b> · {ddmmaa(s.data)}{s.tipo ? ` · ${ROTULO_TIPO[s.tipo]}` : ""}{s.hora_informada ? ` · hora informada ${s.hora_informada}` : ""}</div>
        <div style={{ fontSize: 13, color: S.t2, margin: "3px 0 6px", whiteSpace: "pre-wrap" }}>{s.texto}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {s.anexo && <button style={{ ...btnS, height: 32, fontSize: 12.5 }} onClick={() => verAnexo(s.anexo)}>Ver anexo</button>}
          <button style={{ ...btnS, height: 32, fontSize: 12.5 }} onClick={() => abrirAcao(s, "ajuste")}>Ajustar marcação</button>
          <button style={{ ...btnS, height: 32, fontSize: 12.5 }} onClick={() => abrirAcao(s, "abono")}>Abonar</button>
          <button style={{ ...btnS, height: 32, fontSize: 12.5, color: S.dng }} onClick={async () => { const r = prompt("Motivo da recusa:"); if (r == null) return; await pontoResponder({ id: s.id, status: "recusada", resposta: r }); setBump((b) => b + 1); }}>Recusar</button>
        </div>
      </div>)}
    </div>

    <div style={card}>
      <div style={tit}>Início do controle de ponto — {nomeDe(uid)}</div>
      <div style={{ fontSize: 12.5, color: S.ts, marginBottom: 8 }}>Antes desta data nenhum dia é apurado (sem falta, atraso ou alerta). Troque se o comunicado de ciência for assinado depois.
        {d && d.inicio ? ` Hoje: ${ddmmaa(d.inicio.data)}${d.inicio.origem === "padrão" ? " (valor inicial)" : d.inicio.por ? ` — por ${d.inicio.por}` : ""}.` : " Sem data: todos os dias são apurados."}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <DateField value={ini} onChange={setIni} today={todayLocal()} placeholder="Data" style={{ flex: "1 1 150px" }} />
        <button style={btnP} onClick={salvarInicio}>Salvar início</button>
        {msgIni && <span style={{ fontSize: 13, color: msgIni === "Salvo." ? S.acc : S.dng }}>{msgIni}</span>}
      </div>
    </div>

    <div style={card}>
      <div style={{ ...tit, display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1 }}>Escala mensal — {nomeDe(uid)}</span>
        <button aria-label="Mês anterior" style={{ ...btnS, width: 34, height: 32, padding: 0 }} onClick={() => setComp(mesMais(comp, -1))}><ChevronLeft size={16} /></button>
        <span style={{ fontSize: 13, textTransform: "capitalize", minWidth: 120, textAlign: "center" }}>{nomeMes(comp)}</span>
        <button aria-label="Próximo mês" style={{ ...btnS, width: 34, height: 32, padding: 0 }} onClick={() => setComp(mesMais(comp, 1))}><ChevronRight size={16} /></button>
      </div>
      <div style={{ fontSize: 12.5, color: S.ts, marginBottom: 8 }}>Até 2 sábados por mês, 08:00–12:00. Divulgar até o dia 20 do mês anterior (regra interna) e com pelo menos 10 dias de antecedência. Com menos de 10 dias, o sábado só vale como escalado com a concordância escrita do vendedor. Cada sábado dá 1 dia útil de folga no mesmo mês.</div>
      {(d?.escala_mes || []).filter((x) => x.data.slice(0, 7) === comp).map((x) => <div key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${S.brd}`, fontSize: 13 }}>
        <span style={{ flex: 1, color: S.txt }}><b>{DOWc[diaSemana(x.data)]} {ddmmaa(x.data)}</b> · {x.tipo === "sabado_trabalho" ? "Sábado de trabalho (08:00–12:00)" : "Folga compensatória"} <i style={{ color: S.ts }}>· divulgado {ddmm(dataDe(x.divulgado_em))}</i>
          {x.tipo === "sabado_trabalho" && alertasPrazo(x).some((a) => a.includes("menos de 10 dias")) && (x.concordancia_anexo
            ? <span style={{ color: S.acc }}> · com concordância ({x.concordancia_por}) <button style={{ border: "none", background: "transparent", color: S.pl, cursor: "pointer", fontSize: 12.5, padding: 0 }} onClick={() => verAnexo(x.concordancia_anexo)}>ver</button></span>
            : <span style={{ color: S.dng }}> · menos de 10 dias, sem concordância: vale como repouso trabalhado</span>)}</span>
        {x.tipo === "sabado_trabalho" && !x.concordancia_anexo && alertasPrazo(x).some((a) => a.includes("menos de 10 dias")) &&
          <label style={{ ...btnS, height: 28, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}><Paperclip size={13} />Anexar concordância
            <input type="file" accept="image/*,application/pdf" style={{ display: "none" }} onChange={(e) => e.target.files[0] && anexarConcordancia(x.id, e.target.files[0])} /></label>}
        <button style={{ ...btnS, height: 28, fontSize: 12 }} onClick={async () => { if (confirm("Cancelar este lançamento?")) { await pontoEscalaMesCancelar(x.id); setBump((b) => b + 1); } }}>Cancelar</button>
      </div>)}
      {ap && ap.alertas.length > 0 && <div style={{ marginTop: 6 }}>{ap.alertas.map((a) => <div key={a} style={{ fontSize: 12.5, color: S.gold }}>⚠ {a}</div>)}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
        <DateField value={nova} onChange={setNova} today={todayLocal()} placeholder="Data" style={{ flex: "1 1 150px" }} />
        <select value={novoTipo} onChange={(e) => setNovoTipo(e.target.value)} style={{ ...inp, flex: "1 1 200px", width: "auto" }}><option value="sabado_trabalho">Sábado de trabalho</option><option value="folga_compensatoria">Folga compensatória</option></select>
        <button style={btnP} onClick={lancar}>Lançar</button>
      </div>
      {msg && <div style={{ color: S.dng, fontSize: 13, marginTop: 6 }}>{msg}</div>}
    </div>
    <div style={{ ...card, fontSize: 12.5, color: S.ts }}>
      Escala vigente: seg a sex 08:00–12:00 e 13:00–17:24 (8h24), sábado e domingo repouso, 42 h por semana, desde 16/12/2026. Vendedor novo herda essa escala.
      O limite de 40 h a partir de 16/12/2027 entra como nova vigência quando a escala for definida.
    </div>
    {anexoVer && <Modal titulo="Anexo" onFechar={() => setAnexoVer(null)} largura={720}>{anexoVer.startsWith("data:application/pdf") ? <iframe title="Anexo" src={anexoVer} style={{ width: "100%", height: "70vh", border: "none" }} /> : <img alt="Anexo do pedido" src={anexoVer} style={{ width: "100%" }} />}</Modal>}
    {acaoSol?.tipo === "ajuste" && <AjusteModal dia={acaoSol.dia} uid={acaoSol.s.user_id} solicitacao={acaoSol.s} onFechar={() => setAcaoSol(null)} onFeito={() => { setAcaoSol(null); setBump((b) => b + 1); }} />}
    {acaoSol?.tipo === "abono" && <AbonoModal data={acaoSol.s.data} uid={acaoSol.s.user_id} solicitacao={acaoSol.s} onFechar={() => setAcaoSol(null)} onFeito={() => { setAcaoSol(null); setBump((b) => b + 1); }} />}
  </div>;
}

// ───────────────────────── PDF do espelho (janela de impressão) ─────────────────────────
function imprimirEspelho({ ap, d, nome, comp, ciencia, admin }) {
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const cel = (x, t) => (x.marcacoes || []).filter((m) => m.tipo === t || (m.original && m.original.tipo === t)).map((m) =>
    `${m.desconsiderada ? "<s>" : ""}${horaDe(m.ts)}${m.desconsiderada ? "</s>" : ""}${m.offline ? "ᵒ" : ""}${m.original && m.original.ts !== m.ts ? `<br><small>orig. ${horaDe(m.original.ts)}</small>` : ""}${m.incluida ? "<br><small>incluída</small>" : ""}${m.ajuste ? "*" : ""}`).join("<br>") || "—";
  const n = (m) => (m ? m : "");
  const linhas = ap.dias.map((x) => `<tr${x.futuro || x.antes_inicio ? ' class="fut"' : ""}><td>${DOWc[diaSemana(x.data)]} ${ddmm(x.data)}</td><td>${esc(x.escala?.tipo === "util" ? escalaTxt(x.escala) : x.escala?.tipo === "ferias" ? "Férias" : (x.escala?.feriado || ROT_DIA[x.escala?.tipo]))}</td>
    ${TIPOS.map((t) => `<td class="c">${cel(x, t)}</td>`).join("")}<td class="c">${x.trabalhado_min ? hm(x.trabalhado_min) : ""}</td><td class="c">${n(x.atraso_min)}</td><td class="c">${n(x.saida_antecipada_min)}</td><td class="c">${n(x.excedente_min)}</td><td class="c">${n(x.excedente_100_min)}</td><td>${esc(situacao(x))}</td></tr>`).join("");
  const ajustes = (d.ajustes || []).map((a) => `<li>${esc(a.feito_em ? ddmmaa(dataDe(a.feito_em)) : "")} — ${esc(a.acao)} ${a.tipo ? esc(ROTULO_TIPO[a.tipo]) : ""} ${a.ts_novo ? ddmm(dataDe(a.ts_novo)) + " " + horaDe(a.ts_novo) : ""}: ${esc(a.motivo)} (${esc(a.feito_por)})</li>`).join("");
  const t = ap.totais;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Espelho de ponto — ${esc(nome)} — ${nomeMes(comp)}</title>
<style>body{font-family:"Segoe UI",system-ui,sans-serif;color:#0B2538;margin:16px;font-size:10.5px}h1{font-size:15px;margin:0 0 2px}h2{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#4C6B82;margin:12px 0 5px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #9EC4DC;padding:3px 4px;vertical-align:top}th{background:#E3EEF5;font-size:9.5px}.c{text-align:center;white-space:nowrap}.fut{color:#9AB}small{color:#4C6B82}
.kv{display:grid;grid-template-columns:repeat(5,1fr);gap:5px}.kv div{border:1px solid #C6DCEB;padding:4px}.kv b{display:block;font-size:13px}.ass{margin-top:34px;display:grid;grid-template-columns:1fr 1fr;gap:40px}.ass div{border-top:1px solid #0B2538;padding-top:4px;text-align:center}
@page{size:A4 landscape;margin:9mm}</style></head><body>
<h1>Espelho de ponto — ${nomeMes(comp)}</h1>
<div>${esc(EMPRESA)}</div><div>Empregado: <b>${esc(nome)}</b> · Período: ${ddmmaa(ap.de)} a ${ddmmaa(ap.ate)} · Jornada: seg a sex 08:00–12:00 e 13:00–17:24 (sáb e dom repouso, 42 h/semana)</div>
${ap.inicio && ap.inicio > ap.de ? `<div>Início do controle de ponto: <b>${ddmmaa(ap.inicio)}</b> (dias anteriores não apurados)</div>` : ""}<h2>Totais do mês</h2><div class="kv"><div>Trabalhado<b>${hm(t.trabalhado_min)}</b></div><div>Previsto<b>${hm(t.previsto_min)}</b></div><div>Atrasos<b>${hm(t.atraso_min)}</b></div><div>Saídas antecipadas<b>${hm(t.saida_antecipada_min)}</b></div><div>Excedente<b>${hm(t.excedente_min)}</b></div>
<div>Domingo/feriado<b>${hm(t.excedente_100_min)}</b></div><div>Intervalo reduzido<b>${hm(t.intervalo_reduzido_min)}</b></div><div>Faltas<b>${t.faltas}</b></div><div>Dias abonados<b>${t.abonados}</b></div><div>Dias de férias<b>${t.ferias || 0}</b></div><div>Marcações incompletas<b>${t.pendentes}</b></div></div>
<h2>Marcações e apuração</h2><table><thead><tr><th>Dia</th><th>Escala</th><th>Entrada</th><th>Saída int.</th><th>Retorno</th><th>Saída</th><th>Trab.</th><th>Atraso (min)</th><th>Saída ant. (min)</th><th>Excedente (min)</th><th>Dom/fer. (min)</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table>
<p><small>Tolerância (CLT art. 58, § 1º): até 5 min por marcação e 10 min no dia; passou disso, conta todo o tempo de variação. * = marcação ajustada pela empresa (original mantida) · ᵒ = marcada sem internet (hora do aparelho).</small></p>
${ajustes ? `<h2>Ajustes da empresa</h2><ul>${ajustes}</ul>` : ""}
${ap.alertas.length ? `<h2>Alertas</h2><ul>${ap.alertas.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
${ciencia ? `<p>Resposta do empregado no app: <b>${ciencia.resposta === "conferi" ? "Conferi" : "Discordo"}</b> em ${ddmmaa(dataDe(ciencia.respondido_em))} às ${horaDe(ciencia.respondido_em)}${ciencia.texto ? ` — "${esc(ciencia.texto)}"` : ""}</p>` : ""}
<div class="ass"><div>${esc(nome)}<br>Empregado</div><div>Jordan Representações Comerciais<br>Empresa</div></div>
<script>window.onload=()=>setTimeout(()=>window.print(),200)</script></body></html>`;
  const w = window.open("", "_blank"); if (!w) { alert("O navegador bloqueou a janela do PDF."); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

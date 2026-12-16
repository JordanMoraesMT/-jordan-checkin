// TeamCheck v138 — Relatório: jornada trabalhada × jornada IDEAL (lei do fim da escala 6×1).
// Trabalhado = lib.jornadaDia (regra v112, igual ao Dashboard v342 e à Íris). Ideal = jornadaIdeal.js (tabela por vigência).
import { useMemo } from "react";
import { S, toLocalDate, todayLocal, jornadaDia } from "../lib";
import { idealDia, idealPeriodo, cargaSemanal, descreverDias, segundaDa, addDias, inicioDoMes, fimDoMes } from "../jornadaIdeal";

const pad = (n) => String(n).padStart(2, "0");
export const hm = (m) => (m == null ? "—" : `${Math.floor(Math.abs(m) / 60)}h${pad(Math.abs(m) % 60)}`);
export const dif = (m) => (m === 0 ? "0h00" : (m > 0 ? "+" : "−") + hm(m));
const horasSemana = (m) => (m % 60 ? hm(m) : `${m / 60} h`);
const ddmm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const ddmmaa = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// trabalhado por dia (minutos) a partir das visitas JÁ filtradas por usuário e sem duplicatas
export function trabalhadoPorDia(visitas) {
  const g = {};
  for (const v of visitas || []) { if (!v || !v.checkinTime) continue; const k = toLocalDate(v.checkinTime); (g[k] = g[k] || []).push(v); }
  const out = {};
  for (const [k, l] of Object.entries(g)) { const sr = [...l].sort((a, b) => new Date(a.checkinTime) - new Date(b.checkinTime)); out[k] = { min: jornadaDia(sr).liquida, visitas: l.length }; }
  return out;
}

const th = { textAlign: "right", padding: "6px 8px", fontSize: 11, color: "var(--text-muted)" };
const td = { textAlign: "right", padding: "6px 8px", fontSize: 13, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
const corDif = (m) => (m > 0 ? S.acc : m < 0 ? S.dng : S.ts);

function Tabela({ cab, linhas, rotulo }) {
  return <>{cab.length > 4 && <p className="jc-dica-rola">Deslize a tabela para o lado para ver todas as colunas →</p>}<div className="jc-rola-x" style={{ overflowX: "auto", marginBottom: 14 }}>
    <table style={{ width: "100%", borderCollapse: "collapse", minWidth: cab.length > 4 ? 420 : 300 }}>
      <thead><tr>{cab.map((c, i) => <th key={i} style={{ ...th, textAlign: i ? "right" : "left" }}>{c}</th>)}</tr></thead>
      <tbody>{linhas}</tbody>
    </table>
    {rotulo}
  </div></>;
}

export function JornadaIdealCard({ visitasUsuario, sd, ed, pontoMin = null }) {
  const hoje = todayLocal();
  // v152: dia com ponto completo usa o PONTO (entrada → saída − intervalo); os outros seguem pelas visitas
  const trab = useMemo(() => { const t = trabalhadoPorDia(visitasUsuario); if (pontoMin) for (const [k, m] of Object.entries(pontoMin)) t[k] = { min: m, visitas: (t[k] && t[k].visitas) || 0, ponto: true }; return t; }, [visitasUsuario, pontoMin]);
  const tDe = (a, b, lim = null) => { let t = 0; const fim = lim && lim < b ? lim : b; for (let s = a; s <= fim; s = addDias(s, 1)) t += (trab[s] && trab[s].min) || 0; return t; };
  const de = sd <= ed ? sd : ed, ate = sd <= ed ? ed : sd;

  const dias = useMemo(() => {
    const L = [];
    for (let s = ate; s >= de; s = addDias(s, -1)) {
      const i = idealDia(s); const t = trab[s] ? trab[s].min : null;
      if (!i.min && t == null && (!i.feriado || i.domingo)) continue; // sem ideal e sem trabalho (domingo, sábado na tabela de 40 h)
      L.push({ s, i, t, futuro: s > hoje });
      if (L.length > 400) break;
    }
    return L;
  }, [de, ate, trab, hoje]);

  const semanas = useMemo(() => {
    const L = []; for (let a = segundaDa(de); a <= ate; a = addDias(a, 7)) { const b = addDias(a, 6); L.push({ a, b, t: tDe(a, b), ih: idealPeriodo(a, b, hoje), it: idealPeriodo(a, b) }); if (L.length > 60) break; }
    return L.reverse();
  }, [de, ate, trab, hoje]); // eslint-disable-line
  const meses = useMemo(() => {
    const L = []; for (let a = inicioDoMes(de); a <= ate; a = addDias(fimDoMes(a), 1)) { const b = fimDoMes(a); L.push({ a, b, t: tDe(a, b), ih: idealPeriodo(a, b, hoje), it: idealPeriodo(a, b) }); if (L.length > 24) break; }
    return L.reverse();
  }, [de, ate, trab, hoje]); // eslint-disable-line

  const c = cargaSemanal(hoje);
  const resumoLinha = (r, rot) => <tr key={r.a}>
    <td style={{ ...td, textAlign: "left", fontWeight: 600, color: S.txt }}>{rot}</td>
    <td style={{ ...td, fontWeight: 700, color: S.txt }}>{hm(r.t)}</td>
    <td style={{ ...td, color: S.t2 }}>{hm(r.ih)}</td>
    <td style={{ ...td, color: S.ts, fontStyle: "italic" }}>{hm(r.it)}</td>
    <td style={{ ...td, fontWeight: 600, color: corDif(r.t - r.ih) }}>{dif(r.t - r.ih)}</td>
  </tr>;

  return <div style={{ background: S.card, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", padding: "12px 14px", marginBottom: 16 , boxShadow: "var(--card-shadow)"}} data-jornada-ideal>
    <div style={{ fontSize: 14, fontWeight: 600, color: S.txt }}>Jornada × ideal</div>
    <div style={{ fontSize: 12, color: S.ts, fontStyle: "italic", margin: "2px 0 12px" }} data-carga>
      Carga vigente: <b style={{ fontStyle: "normal", color: S.t2 }}>{horasSemana(c.min)} por semana</b> ({descreverDias(c.dias)})
      {c.proxima ? <> · passa a <b style={{ fontStyle: "normal", color: S.t2 }}>{horasSemana(c.proxima.min)} por semana</b> em {ddmmaa(c.proxima.desde)}{c.proxima.min < c.min ? " (fim da escala 6×1)" : ""}</> : null}
      . Feriado tem ideal 0.
    </div>

    <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: S.ts, marginBottom: 4 }}>Por mês</div>
    <Tabela cab={["Mês", "Trabalhado", "Ideal até hoje", "Ideal do mês", "Diferença"]}
      linhas={meses.map((r) => resumoLinha(r, `${MES[Number(r.a.slice(5, 7)) - 1]}/${r.a.slice(2, 4)}`))} />

    <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: S.ts, marginBottom: 4 }}>Por semana (seg a dom)</div>
    <Tabela cab={["Semana", "Trabalhado", "Ideal até hoje", "Ideal da semana", "Diferença"]}
      linhas={semanas.map((r) => resumoLinha(r, `${ddmm(r.a)} a ${ddmm(r.b)}`))} />

    <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: S.ts, marginBottom: 4 }}>Por dia</div>
    <Tabela cab={["Dia", "Trabalhado", "Ideal", "Diferença"]}
      linhas={dias.map(({ s, i, t, futuro }) => <tr key={s} data-dia={s}>
        <td style={{ ...td, textAlign: "left", color: S.t2 }}><span style={{ fontWeight: 600 }}>{DOW[new Date(s + "T00:00:00Z").getUTCDay()]} {ddmm(s)}</span>{i.feriado ? <i style={{ display: "block", fontSize: 11, color: S.ts, whiteSpace: "normal" }}>{i.feriado}</i> : null}</td>
        <td style={{ ...td, fontWeight: 700, color: S.txt }}>{t == null ? (futuro ? "" : "—") : hm(t)}{trab[s] && trab[s].ponto ? <span title="pelo ponto" style={{ fontSize: 10, fontWeight: 600, color: S.acc, marginLeft: 4 }}>ponto</span> : null}</td>
        <td style={{ ...td, color: S.t2 }}>{hm(i.min)}</td>
        <td style={{ ...td, fontWeight: 600, color: futuro ? S.ts : corDif((t || 0) - i.min) }}>{futuro ? "" : dif((t || 0) - i.min)}</td>
      </tr>)} />
    <div style={{ fontSize: 11.5, color: S.ts, fontStyle: "italic" }}>{pontoMin && Object.keys(pontoMin).length ? "Dias com ponto completo: trabalhado = entrada → saída − intervalo do ponto. Demais dias: " : "Trabalhado = "}1º check-in → último check-out − intervalo real (sem intervalo medido e atravessando o almoço, desconta 1 h). Mesma regra do Dashboard e da Íris.</div>
  </div>;
}

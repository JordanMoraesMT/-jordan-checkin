// Testes da seção 6 da instrução (escala 08:00 / 12:00 / 13:00 / 17:24). Rodar: node tests/pontoApuracao.test.mjs
import { apurarDia, escalaDoDia, apurarPeriodo } from "../src/shared/pontoApuracao.js";
import { feriadoDe as feriadoDeCom, feriadosAno } from "../src/shared/feriados.js";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";

const util = escalaDoDia("2026-12-17", { userId: 743347 }); // quinta
const M = (e, si, r, s) => [["entrada", e], ["saida_intervalo", si], ["retorno_intervalo", r], ["saida", s]].filter((x) => x[1]).map(([tipo, hora]) => ({ tipo, hora }));
const campos = (r) => ({ atraso_min: r.atraso_min, saida_antecipada_min: r.saida_antecipada_min, excedente_min: r.excedente_min, excedente_100_min: r.excedente_100_min,
  intervalo_min: r.intervalo_min, intervalo_reduzido_min: r.intervalo_reduzido_min, falta: r.falta, abonado: r.abonado, pendente: r.pendente, alertas: r.alertas });

const casos = [
  ["A", "08:04 / 12:00 / 13:00 / 17:24", apurarDia({ data: "2026-12-17", marcacoes: M("08:04", "12:00", "13:00", "17:24"), escalaDia: util }), { atraso_min: 0, saida_antecipada_min: 0, excedente_min: 0 }],
  ["B", "08:06 / 12:00 / 13:00 / 17:24", apurarDia({ data: "2026-12-17", marcacoes: M("08:06", "12:00", "13:00", "17:24"), escalaDia: util }), { atraso_min: 6 }],
  ["C", "08:04 / 12:00 / 13:04 / 17:24", apurarDia({ data: "2026-12-17", marcacoes: M("08:04", "12:00", "13:04", "17:24"), escalaDia: util }), { atraso_min: 0, saida_antecipada_min: 0, excedente_min: 0 }],
  ["D", "08:05 / 11:57 / 13:03 / 17:24", apurarDia({ data: "2026-12-17", marcacoes: M("08:05", "11:57", "13:03", "17:24"), escalaDia: util }), { atraso_min: 8, saida_antecipada_min: 3 }],
  ["E", "08:00 / 12:00 / 13:00 / 17:40", apurarDia({ data: "2026-12-17", marcacoes: M("08:00", "12:00", "13:00", "17:40"), escalaDia: util }), { excedente_min: 16 }],
  ["F", "08:00 / 12:00 / 12:40 / 17:24", apurarDia({ data: "2026-12-17", marcacoes: M("08:00", "12:00", "12:40", "17:24"), escalaDia: util }), { excedente_min: 20, intervalo_reduzido_min: 20, alerta: "intervalo menor que 60 min" }],
  ["G", "dia útil sem marcação, sem abono", apurarDia({ data: "2026-12-17", marcacoes: [], escalaDia: util }), { falta: true }],
  ["H", "sábado 19/12/2026 trabalhado sem escala (08:00 / 12:00)", apurarDia({ data: "2026-12-19", marcacoes: M("08:00", null, null, "12:00"), escalaDia: escalaDoDia("2026-12-19", { userId: 743347 }) }), { alerta: "repouso trabalhado sem folga" }],
  ["I", "só a entrada (08:00)", apurarDia({ data: "2026-12-17", marcacoes: M("08:00"), escalaDia: util }), { pendente: true, atraso_min: 0, saida_antecipada_min: 0, alerta: "marcação incompleta" }],
];

let falhas = 0;
for (const [id, desc, r, esp] of casos) {
  const erros = [];
  for (const [k, v] of Object.entries(esp)) {
    if (k === "alerta") { if (!r.alertas.includes(v)) erros.push(`alerta "${v}" ausente`); }
    else if (r[k] !== v) erros.push(`${k}=${r[k]} (esperado ${v})`);
  }
  if (erros.length) falhas++;
  console.log(`${erros.length ? "FALHOU" : "OK    "} ${id} · ${desc}\n        ${JSON.stringify(campos(r))}${erros.length ? "\n        " + erros.join("; ") : ""}`);
}

// extras: escala mensal, domingo/feriado e DSR (v153: sábado lançado 4 dias antes, sem concordância, vira repouso)
const esc = [{ user_id: 743347, data: "2027-01-09", tipo: "sabado_trabalho", divulgado_em: "2027-01-05" }];
const p = apurarPeriodo({ userId: 743347, de: "2027-01-04", ate: "2027-01-10", escalaMes: esc,
  marcacoes: [{ id: 1, tipo: "entrada", ts: "2027-01-10T12:00:00Z" }, { id: 2, tipo: "saida", ts: "2027-01-10T16:00:00Z" }], feriadoDe: () => null });
const dom = p.dias.find((d) => d.data === "2027-01-10");
const ok1 = dom.excedente_100_min === 240 && p.alertas.some((a) => a.includes("menos de 10 dias") && a.includes("sem concordância")) && p.semanas[0].risco_dsr === true;
if (!ok1) falhas++;
console.log(`${ok1 ? "OK    " : "FALHOU"} extra · domingo trabalhado 4 h → excedente_100 ${dom.excedente_100_min} · alertas ${JSON.stringify(p.alertas)} · risco_dsr ${p.semanas[0].risco_dsr} (faltas seg–sex)`);
const ab = apurarDia({ data: "2026-12-17", marcacoes: M("08:30", "12:00", "13:00", "17:24"), escalaDia: util, abonos: [{ tipo: "atestado", minutos: 30 }] });
const ok2 = ab.atraso_min === 0 && ab.abonado;
if (!ok2) falhas++;
console.log(`${ok2 ? "OK    " : "FALHOU"} extra · atraso 30 min com abono de 30 min → atraso ${ab.atraso_min}, abonado ${ab.abonado}`);

// ───── v153: casos J a R (instrução "RH — ajustes do ponto v2") ─────
const FER = [{ ini: "2026-12-22", fim: "2027-01-10" }];
const fer = feriadoDeCom([]);
const N4 = (d, e, si, r, s2) => [["entrada", e], ["saida_intervalo", si], ["retorno_intervalo", r], ["saida", s2]].filter((x) => x[1]).map(([tipo, h], i) => ({ id: d + i, tipo, ts: new Date(Date.parse(d + "T" + h + ":00-04:00")).toISOString() }));
const semanaUtil = (seg) => [0, 1, 2, 3, 4].flatMap((k) => { const d = new Date(Date.parse(seg + "T12:00:00Z") + k * 86400000).toISOString().slice(0, 10); return N4(d, "08:00", "12:00", "13:00", "17:24"); });
const v2 = [];
{ const r = apurarPeriodo({ userId: 743347, de: "2026-12-23", ate: "2026-12-23", ferias: FER, feriadoDe: fer, hoje: "2026-12-31" }); const d = r.dias[0];
  v2.push(["J", "23/12/2026, férias do Alisson, sem marcação", { tipo_dia: d.tipo_dia, falta: d.falta, risco_dsr: r.semanas[0].risco_dsr, alertas: d.alertas }, d.tipo_dia === "ferias" && !d.falta && !r.semanas[0].risco_dsr && !d.alertas.length]); }
{ const r = apurarPeriodo({ userId: 743347, de: "2026-12-16", ate: "2026-12-16", inicio: "2026-12-17", feriadoDe: fer, hoje: "2026-12-31",
    marcacoes: N4("2026-12-16", null, null, "14:00", "17:24").map((m, i) => ({ ...m, id: "k" + i })) }); const d = r.dias[0];
  v2.push(["K", "16/12/2026, sem marcação de manhã, início = 17/12", { antes_inicio: d.antes_inicio, falta: d.falta, pendente: d.pendente, atraso_min: d.atraso_min, alertas: d.alertas, risco_dsr: r.semanas[0].risco_dsr }, d.antes_inicio && !d.falta && !d.pendente && !d.alertas.length && !r.semanas[0].risco_dsr]); }
{ const e = escalaDoDia("2027-12-08", { userId: 743347, feriadoDe: fer }); const d = apurarDia({ data: "2027-12-08", marcacoes: [], escalaDia: e });
  let igualDash = "Dashboard v399 não disponível aqui";
  const dashSrc = "/home/claude/dash399/src/shared/comissaoVendedor.js";
  if (existsSync(dashSrc)) { const m = await import(dashSrc); igualDash = [2026, 2027, 2028, 2029, 2030].every((y) => JSON.stringify([...m.feriadosAno(y)]) === JSON.stringify([...feriadosAno(y)])) ? "igual ao Dashboard v399 (2026–2030)" : "DIFERENTE do Dashboard"; }
  v2.push(["L", "08/12/2027 (quarta), sem marcação", { tipo_dia: d.tipo_dia, feriado: e.feriado, falta: d.falta, dashboard: igualDash }, d.tipo_dia === "feriado" && !d.falta && !igualDash.startsWith("DIFERENTE")]); }
{ const d = apurarDia({ data: "2026-12-17", marcacoes: [], escalaDia: util, abonos: [{ tipo: "dispensa_empresa", minutos: null, motivo: "liberado" }] });
  const r = apurarPeriodo({ userId: 743347, de: "2026-12-17", ate: "2026-12-17", abonos: [{ data: "2026-12-17", tipo: "dispensa_empresa", minutos: null }], feriadoDe: fer, hoje: "2026-12-31", inicio: "2026-12-17" });
  v2.push(["M", "dia útil com abono dispensa_empresa de dia inteiro", { falta: d.falta, abonado: d.abonado, abono_tipo: d.abono_tipo, risco_dsr: r.semanas[0].risco_dsr }, !d.falta && d.abono_tipo === "dispensa_empresa" && !r.semanas[0].risco_dsr]); }
{ const d = apurarDia({ data: "2026-12-17", marcacoes: M("08:00", "12:00", "12:57", "17:24"), escalaDia: util });
  v2.push(["N", "intervalo 12:00–12:57 (3 min a menos)", { intervalo_min: d.intervalo_min, intervalo_reduzido_min: d.intervalo_reduzido_min, excedente_min: d.excedente_min, alertas: d.alertas }, d.intervalo_reduzido_min === 0 && d.alertas.includes("intervalo reduzido dentro da tolerância (TST Tema 14)")]); }
{ const d = apurarDia({ data: "2026-12-17", marcacoes: M("08:00", "12:00", "12:54", "17:24"), escalaDia: util });
  v2.push(["O", "intervalo 12:00–12:54 (6 min a menos)", { intervalo_min: d.intervalo_min, intervalo_reduzido_min: d.intervalo_reduzido_min, excedente_min: d.excedente_min, alertas: d.alertas }, d.intervalo_reduzido_min === 6]); }
{ const em = [{ user_id: 743347, data: "2027-01-09", tipo: "sabado_trabalho", divulgado_em: "2026-12-18" }, { user_id: 743347, data: "2027-01-22", tipo: "folga_compensatoria", divulgado_em: "2026-12-18" }];
  const r = apurarPeriodo({ userId: 743347, de: "2027-01-04", ate: "2027-01-10", escalaMes: em, feriadoDe: fer, hoje: "2027-01-31", marcacoes: [...semanaUtil("2027-01-04"), ...N4("2027-01-09", "08:00", null, null, "12:00")] });
  v2.push(["P", "semana 04–10/01/2027: seg–sex 8h24 + sábado escalado 4 h, folga em 22/01", { trabalhado_semana: r.semanas[0].trabalhado_min, alertas_semana: r.semanas[0].alertas, sabado: r.dias[5].tipo_dia }, r.semanas[0].trabalhado_min > 2520 && !r.semanas[0].alertas.length && r.dias[5].tipo_dia === "sabado_trabalho"]); }
for (const [id, conc] of [["Q", null], ["R", "ponto:anexo:00000000-0000-0000-0000-000000000000"]]) {
  const em = [{ user_id: 743347, data: "2027-01-09", tipo: "sabado_trabalho", divulgado_em: "2027-01-05", concordancia_anexo: conc }, { user_id: 743347, data: "2027-01-22", tipo: "folga_compensatoria", divulgado_em: "2027-01-05" }];
  const r = apurarPeriodo({ userId: 743347, de: "2027-01-09", ate: "2027-01-09", escalaMes: em, feriadoDe: fer, hoje: "2027-01-31", marcacoes: N4("2027-01-09", "08:00", null, null, "12:00") }); const d = r.dias[0];
  const ok = id === "Q" ? d.tipo_dia === "repouso" && d.excedente_min === 240 && d.alertas.some((a) => a.includes("repouso trabalhado")) : d.tipo_dia === "sabado_trabalho" && d.excedente_min === 0 && !d.alertas.length;
  v2.push([id, `sábado 09/01/2027 lançado em 05/01 (4 dias antes), ${conc ? "com" : "sem"} concordância`, { tipo_dia: d.tipo_dia, excedente_min: d.excedente_min, alertas_dia: d.alertas, alertas_mes: r.alertas }, ok]);
}
for (const [id, desc, res, ok] of v2) { if (!ok) falhas++; console.log(`${ok ? "OK    " : "FALHOU"} ${id} · ${desc}\n        ${JSON.stringify(res)}`); }

// hashes dos arquivos compartilhados com o Dashboard
for (const f of ["src/shared/pontoApuracao.js", "src/shared/feriados.js"]) console.log(`SHA-256 ${f}: ${createHash("sha256").update(readFileSync(new URL("../" + f, import.meta.url))).digest("hex")}`);
console.log(falhas ? `\n${falhas} teste(s) falharam` : "\nTodos os testes passaram");
process.exit(falhas ? 1 : 0);

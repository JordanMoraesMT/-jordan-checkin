// Testes da seção 6 da instrução (escala 08:00 / 12:00 / 13:00 / 17:24). Rodar: node tests/pontoApuracao.test.mjs
import { apurarDia, escalaDoDia, apurarPeriodo } from "../src/shared/pontoApuracao.js";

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

// extras: escala mensal, domingo/feriado e DSR
const esc = [{ user_id: 743347, data: "2027-01-09", tipo: "sabado_trabalho", divulgado_em: "2027-01-05" }];
const p = apurarPeriodo({ userId: 743347, de: "2027-01-04", ate: "2027-01-10", escalaMes: esc,
  marcacoes: [{ id: 1, tipo: "entrada", ts: "2027-01-10T12:00:00Z" }, { id: 2, tipo: "saida", ts: "2027-01-10T16:00:00Z" }], feriadoDe: () => null });
const dom = p.dias.find((d) => d.data === "2027-01-10");
const ok1 = dom.excedente_100_min === 240 && p.alertas.some((a) => a.includes("sem folga compensatória")) && p.alertas.some((a) => a.includes("menos de 10 dias")) && p.semanas[0].risco_dsr === true;
if (!ok1) falhas++;
console.log(`${ok1 ? "OK    " : "FALHOU"} extra · domingo trabalhado 4 h → excedente_100 ${dom.excedente_100_min} · alertas ${JSON.stringify(p.alertas)} · risco_dsr ${p.semanas[0].risco_dsr} (faltas seg–sex e sábado escalado)`);
const ab = apurarDia({ data: "2026-12-17", marcacoes: M("08:30", "12:00", "13:00", "17:24"), escalaDia: util, abonos: [{ tipo: "atestado", minutos: 30 }] });
const ok2 = ab.atraso_min === 0 && ab.abonado;
if (!ok2) falhas++;
console.log(`${ok2 ? "OK    " : "FALHOU"} extra · atraso 30 min com abono de 30 min → atraso ${ab.atraso_min}, abonado ${ab.abonado}`);

console.log(falhas ? `\n${falhas} teste(s) falharam` : "\nTodos os testes passaram");
process.exit(falhas ? 1 : 0);

// TeamCheck v138 — jornada IDEAL (lei que acaba com a escala 6×1). v152: escala 5×2 desde 16/12/2026.
// O cálculo da jornada trabalhada NÃO muda (lib.jornadaDia, regra v112 = Dashboard v342).
// Aqui fica só a jornada ideal, para comparar trabalhado × ideal no Relatório.
//
// Tabela por vigência — cada dia usa a linha em vigor na SUA data (a semana que cruza 16/12/2027 mistura as duas):
//   até 15/12/2027 → 42 h por semana: seg a sex 8 h, sábado 2 h, domingo 0
//   desde 16/12/2027 → 40 h por semana (fim da escala 6×1): seg a sex 8 h, sábado 0, domingo 0
// Feriado tem ideal 0 — mesma lista do Dashboard (feriadosAno em comissaoVendedor.js, com o Aniversário de Cuiabá).
//
// Trocar a divisão sem nova versão: um cadastro em config_catalogo com tipo "jornada_ideal" (ativo) e, em "extra",
// o JSON [{"desde":"AAAA-MM-DD","dias":[dom,seg,ter,qua,qui,sex,sab] em minutos}, …]. O app lê no sync
// (lib.loadCatalogos → definirJornadaIdeal). Sem cadastro, vale a tabela abaixo.

// v152 (instrução "RH — escala 5x2 do Alisson", 16/12/2026): desde 16/12/2026 a escala é 5x2 — seg a sex 8h24
// (08:00–12:00 e 13:00–17:24), sábado e domingo repouso, 42 h. A divisão antiga (seg a sex 8 h + sábado 2 h) vale só
// para as datas anteriores. O limite de 40 h desde 16/12/2027 ainda não tem escala definida pelo Jordan: quando ele
// definir, entra aqui (ou no cadastro jornada_ideal) com "desde": "2027-12-16".
export const JORNADA_IDEAL_PADRAO = [
  { desde: "2000-01-01", dias: [0, 480, 480, 480, 480, 480, 120] }, // 42 h (6×1: seg a sex 8 h, sáb 2 h)
  { desde: "2026-12-16", dias: [0, 504, 504, 504, 504, 504, 0] },   // 42 h (5×2: seg a sex 8h24, sáb 0)
];

const RX_DATA = /^\d{4}-\d{2}-\d{2}$/;
let TABELA = JORNADA_IDEAL_PADRAO;
let ORIGEM = "padrão";

// valida e aplica uma tabela vinda da configuração; inválida → mantém a padrão
export function definirJornadaIdeal(t, origem = "configuração") {
  const ok = Array.isArray(t) && t.length && t.every((e) => e && RX_DATA.test(String(e.desde || "")) && Array.isArray(e.dias) && e.dias.length === 7 && e.dias.every((m) => Number.isFinite(Number(m)) && Number(m) >= 0 && Number(m) <= 1440));
  if (!ok) { TABELA = JORNADA_IDEAL_PADRAO; ORIGEM = "padrão"; return false; }
  TABELA = t.map((e) => ({ desde: String(e.desde), dias: e.dias.map(Number) })).sort((a, b) => a.desde.localeCompare(b.desde));
  ORIGEM = origem; return true;
}
export const tabelaJornadaIdeal = () => TABELA;
export const origemJornadaIdeal = () => ORIGEM;

// ---- feriados (cópia fiel de feriadosAno do Dashboard) ----
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
function pascoa(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
}
const somaDias = (dt, n) => { const d = new Date(dt.getTime()); d.setUTCDate(d.getUTCDate() + n); return d; };
const isoDe = (dt) => dt.toISOString().slice(0, 10);
const _fer = new Map();
export function feriadosAno(y) {
  if (_fer.has(y)) return _fer.get(y);
  const p = pascoa(y);
  const m = new Map([
    [ymd(y, 1, 1), "Confraternização Universal"],
    [isoDe(somaDias(p, -2)), "Sexta-feira Santa"],
    [ymd(y, 4, 8), "Aniversário de Cuiabá"],
    [ymd(y, 4, 21), "Tiradentes"],
    [ymd(y, 5, 1), "Dia do Trabalho"],
    [isoDe(somaDias(p, 60)), "Corpus Christi"],
    [ymd(y, 9, 7), "Independência"],
    [ymd(y, 10, 12), "Nossa Senhora Aparecida"],
    [ymd(y, 11, 2), "Finados"],
    [ymd(y, 11, 15), "Proclamação da República"],
    [ymd(y, 11, 20), "Consciência Negra"],
    [ymd(y, 12, 25), "Natal"],
  ]);
  _fer.set(y, m); return m;
}

// ---- datas "AAAA-MM-DD" sem fuso ----
export const diaSemana = (s) => new Date(s + "T00:00:00Z").getUTCDay();
export const addDias = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const segundaDa = (s) => addDias(s, -((diaSemana(s) + 6) % 7)); // semana de segunda a domingo
export const fimDoMes = (s) => { const [y, m] = s.split("-").map(Number); return ymd(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate()); };
export const inicioDoMes = (s) => s.slice(0, 8) + "01";

const linhaEm = (s) => { let r = TABELA[0]; for (const e of TABELA) if (e.desde <= s) r = e; return r; };

// ideal de um dia: { min, feriado }
export function idealDia(s) {
  const fer = feriadosAno(Number(s.slice(0, 4))).get(s) || null;
  const w = diaSemana(s);
  return { min: fer ? 0 : linhaEm(s).dias[w], feriado: fer, domingo: w === 0 };
}
// soma do ideal de [de, ate] (inclusive); com "ateHoje", só conta até a data hoje
export function idealPeriodo(de, ate, hoje = null) {
  let t = 0; const lim = hoje && hoje < ate ? hoje : ate;
  for (let s = de; s <= lim; s = addDias(s, 1)) t += idealDia(s).min;
  return t;
}
// carga semanal em vigor na data e a próxima mudança
export function cargaSemanal(s) {
  const l = linhaEm(s);
  const prox = TABELA.find((e) => e.desde > s) || null;
  return { min: l.dias.reduce((a, b) => a + b, 0), dias: l.dias, desde: l.desde, proxima: prox ? { desde: prox.desde, min: prox.dias.reduce((a, b) => a + b, 0), dias: prox.dias } : null };
}
const NOMES = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const h = (m) => (m % 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m / 60} h`);
// "seg a sex 8 h, sáb 2 h"
export function descreverDias(dias) {
  const uteis = dias.slice(1, 6);
  const partes = [];
  if (uteis.every((m) => m === uteis[0])) { if (uteis[0]) partes.push(`seg a sex ${h(uteis[0])}`); }
  else uteis.forEach((m, i) => { if (m) partes.push(`${NOMES[i + 1]} ${h(m)}`); });
  if (dias[6]) partes.push(`sáb ${h(dias[6])}`);
  if (dias[0]) partes.push(`dom ${h(dias[0])}`);
  return partes.join(", ");
}

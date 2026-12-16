// FERIADOS — lista única do TeamCheck e do Dashboard (instrução "RH — ajustes do ponto v2", 16/12/2026).
// CÓPIA IDÊNTICA nos dois repositórios (TeamCheck src/shared/feriados.js e Dashboard src/shared/feriados.js):
// o teste confere o SHA-256. Mudou aqui → copiar para o outro e atualizar o hash nos dois testes.
// Origem: feriadosAno do Dashboard v397 (src/shared/comissaoVendedor.js), com o 08/12 de Cuiabá.
// extras: [{data:"AAAA-MM-DD", nome}] — feriados_extras do cadastro do Dashboard (Regras › Calendário).

const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
function pascoa(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
}
const somaDias = (dt, n) => { const x = new Date(dt); x.setUTCDate(x.getUTCDate() + n); return x; };
const isoDe = (dt) => dt.toISOString().slice(0, 10);

export function feriadosAno(y, extras = []) {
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
    [ymd(y, 12, 8), "Nossa Senhora da Conceição (Cuiabá)"],   // v397 — feriado municipal (confirmado pelo Jordan: 08/12/2026)
    [ymd(y, 12, 25), "Natal"],
  ]);
  for (const e of extras || []) if (e && e.data && e.data.startsWith(String(y))) m.set(e.data, e.nome || "Feriado");
  return m;
}

// atalho para a apuração do ponto: feriadoDe(extras)("AAAA-MM-DD") → nome do feriado ou null
export const feriadoDe = (extras = []) => (d) => feriadosAno(Number(String(d).slice(0, 4)), extras).get(d) || null;

// TeamCheck v153 (v152 + ajustes v2) — PONTO: apuração de atrasos, saídas antecipadas, excedentes e faltas.
// FUNÇÃO PURA, sem React e sem rede: o Dashboard importa este MESMO arquivo para dar o mesmo número.
// Instrução "RH — escala 5x2 do Alisson" (16/12/2026). Nada de R$ aqui: valores são só do Dashboard.
//
// Regras (Jordan, 16/12/2026):
//  • Escala por vigência. Desde 16/12/2026: seg a sex 08:00–12:00 e 13:00–17:24 (8h24), sáb e dom repouso, 42 h/semana.
//  • Sábado extra (até 2/mês, 08:00–12:00, sem intervalo) só pela escala mensal; folga compensatória zera o dia útil.
//  • Tolerância (CLT art. 58, § 1º): cada variação ≤ 5 min E soma do dia ≤ 10 min → tudo zero.
//    Passou disso → conta TODO o tempo de variação do dia (sem abater 5 ou 10 min).
//  • Domingo ou feriado trabalhado → excedente_100_min. Sábado de repouso trabalhado sem escala → alerta.
//  • Marcação faltando → alerta "marcação incompleta" e NÃO apura desconto até o ajuste da empresa.
//  • Semana com atraso, saída ou falta não abonados → risco_dsr (Lei 605/1949, art. 6º). Quem decide é o Dashboard.
//
// Horário: marcações chegam em ISO (UTC) e são lidas no fuso de Cuiabá (UTC−4, sem horário de verão).
//
// v153 (instrução "RH — ajustes do ponto v2", 16/12/2026):
//  • Férias (cadastro do Dashboard) → tipo_dia "ferias": sem falta, sem risco_dsr, sem alerta. Abono "ferias" de dia inteiro dá o mesmo.
//  • Início do controle por vendedor: apurarPeriodo({inicio}) não apura os dias anteriores (antes_inicio: true).
//  • Abono "dispensa_empresa" (a empresa liberou; não é falta). Cada dia sai com abono_tipo (abono de dia inteiro).
//  • Intervalo: redução de até 5 min no total não conta (TST, Tema Repetitivo 14) → intervalo_reduzido_min = 0 + alerta.
//  • Semana com sábado escalado e folga lançada no mesmo mês: sem o alerta "mais de 42 h na semana".
//  • Sábado escalado com menos de 10 dias de antecedência e sem concordância escrita do vendedor → repouso trabalhado.
//    Depois do dia 20 do mês anterior, com 10 dias ou mais: vale normalmente (o alerta fica só como aviso).

export const TIPOS = ["entrada", "saida_intervalo", "retorno_intervalo", "saida"];
export const ROTULO_TIPO = { entrada: "Entrada", saida_intervalo: "Saída para intervalo", retorno_intervalo: "Retorno do intervalo", saida: "Saída" };
const CHAVE_ESCALA = { entrada: "ent", saida_intervalo: "sai_int", retorno_intervalo: "ret", saida: "sai" };
export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

export const TOL_MARCACAO = 5;   // min por marcação
export const TOL_DIA = 10;       // min no dia
export const INTERVALO_MIN = 60; // intervalo mínimo (CLT art. 71)
export const LIMITE_DIA = 624;   // 10h24 = 8h24 + 2 h
export const DIAS_SEGUIDOS_MAX = 6;
export const TOL_INTERVALO = 5; // TST Tema 14: redução eventual de até 5 min no total não gera o art. 71, § 4º
export const ANTECEDENCIA_MIN = 10; // dias de antecedência da escala mensal

// Escala do Alisson desde 16/12/2026. Vendedor novo herda (regra do Projeto). A tabela ponto_escala do D1 manda quando existir.
const UTIL = { ent: "08:00", sai_int: "12:00", ret: "13:00", sai: "17:24" };
export const ESCALA_PADRAO = [
  { desde: "2026-12-16", user_id: 743347, dias: { seg: UTIL, ter: UTIL, qua: UTIL, qui: UTIL, sex: UTIL, sab: null, dom: null }, semanal_min: 2520 },
];
export const SABADO_EXTRA = { ent: "08:00", sai: "12:00" };
export const USUARIO_MODELO = 743347; // Alisson

// ───────── utilidades ─────────
export const hhmmMin = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "").trim()); return m ? +m[1] * 60 + +m[2] : null; };
export const minHHMM = (m) => (m == null ? "—" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const _fmt = (() => { try { return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Cuiaba", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }); } catch { return null; } })();
// ISO → { data: "AAAA-MM-DD", min: minutos do dia } em Cuiabá
export function localCuiaba(iso) {
  const d = new Date(iso); if (isNaN(d)) return null;
  if (_fmt) {
    const p = Object.fromEntries(_fmt.formatToParts(d).map((x) => [x.type, x.value]));
    return { data: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
  }
  const x = new Date(d.getTime() - 4 * 3600000); // reserva: UTC−4 fixo
  return { data: x.toISOString().slice(0, 10), min: x.getUTCHours() * 60 + x.getUTCMinutes() };
}
export const diaSemana = (s) => new Date(s + "T00:00:00Z").getUTCDay();
export const addDias = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const segundaDa = (s) => addDias(s, -((diaSemana(s) + 6) % 7));
const difDias = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

// ───────── escala do dia ─────────
// escalas: [{desde, user_id, dias:{seg..dom}, semanal_min}] · escalaMes: [{user_id, data, tipo, divulgado_em}]
// feriadoDe(data) → nome do feriado ou null
export function escalaVigente(escalas, userId, data) {
  const lista = (escalas && escalas.length ? escalas : ESCALA_PADRAO);
  const doUser = lista.filter((e) => String(e.user_id) === String(userId));
  const base = doUser.length ? doUser : lista.filter((e) => String(e.user_id) === String(USUARIO_MODELO)); // herda do Alisson
  let r = null; for (const e of [...base].sort((a, b) => a.desde.localeCompare(b.desde))) if (e.desde <= data) r = e;
  return r;
}
// ferias: [{ini, fim}] (cadastro do Dashboard) · o sábado escalado com menos de 10 dias e sem concordância vira repouso
export const emFerias = (data, ferias) => (ferias || []).some((p) => p && p.ini && p.fim && data >= p.ini && data <= p.fim);
export function sabadoValido(x) {
  if (!x || !x.divulgado_em) return true;
  return difDias(String(x.divulgado_em).slice(0, 10), x.data) >= ANTECEDENCIA_MIN || !!x.concordancia_anexo;
}
export function escalaDoDia(data, { escalas, escalaMes, feriadoDe, userId, ferias } = {}) {
  const w = diaSemana(data); const nome = DIAS[w];
  const vig = escalaVigente(escalas, userId, data);
  const feriado = feriadoDe ? feriadoDe(data) || null : null;
  const mes = (escalaMes || []).filter((x) => x.data === data && (userId == null || String(x.user_id) === String(userId)));
  const base = { data, dia: nome, feriado, vigente: vig ? vig.desde : null, semanal_min: vig ? vig.semanal_min : null };
  if (emFerias(data, ferias)) return { ...base, tipo: "ferias", marcas: null, previsto_min: 0 };
  if (!vig) return { ...base, tipo: "sem_escala", marcas: null, previsto_min: 0 };
  if (mes.some((x) => x.tipo === "folga_compensatoria")) return { ...base, tipo: "folga", marcas: null, previsto_min: 0 };
  const sab = mes.find((x) => x.tipo === "sabado_trabalho");
  if (sab && !feriado) {
    if (sabadoValido(sab)) return { ...base, tipo: "sabado_trabalho", marcas: { ...SABADO_EXTRA }, previsto_min: previsto(SABADO_EXTRA), concordancia: !!sab.concordancia_anexo };
    return { ...base, tipo: "repouso", marcas: null, previsto_min: 0, sabado_sem_antecedencia: true }; // < 10 dias sem concordância
  }
  if (feriado) return { ...base, tipo: "feriado", marcas: null, previsto_min: 0 };
  const m = vig.dias ? vig.dias[nome] : null;
  if (!m) return { ...base, tipo: w === 0 ? "domingo" : "repouso", marcas: null, previsto_min: 0 };
  return { ...base, tipo: "util", marcas: { ...m }, previsto_min: previsto(m) };
}
function previsto(m) {
  const e = hhmmMin(m.ent), s = hhmmMin(m.sai);
  if (e == null || s == null) return 0;
  const si = hhmmMin(m.sai_int), r = hhmmMin(m.ret);
  return s - e - (si != null && r != null ? r - si : 0);
}

// ───────── marcações efetivas (original + ajustes) ─────────
// marcacoes: [{id, tipo, ts (ISO efetivo), offline, ...}] · ajustes: [{id, marcacao_id|null, acao:'alterar'|'incluir'|'desconsiderar', tipo, ts_novo, feito_em}]
// A marcação original NUNCA some: a saída traz "original" quando um ajuste mudou a hora.
export function marcacoesEfetivas(marcacoes, ajustes) {
  const aj = [...(ajustes || [])].sort((a, b) => String(a.feito_em || "").localeCompare(String(b.feito_em || "")) || (a.id || 0) - (b.id || 0));
  const ult = new Map();
  for (const a of aj) if (a.marcacao_id != null) ult.set(String(a.marcacao_id), a);
  const out = [];
  for (const m of marcacoes || []) {
    const a = ult.get(String(m.id));
    if (a && a.acao === "desconsiderar") { out.push({ ...m, desconsiderada: true, ajuste: a }); continue; }
    if (a) out.push({ ...m, tipo: a.tipo || m.tipo, ts: a.ts_novo || m.ts, original: { tipo: m.tipo, ts: m.ts }, ajuste: a });
    else out.push({ ...m });
  }
  for (const a of aj) if (a.marcacao_id == null && (a.acao || "incluir") === "incluir") out.push({ id: "aj" + a.id, tipo: a.tipo, ts: a.ts_novo, incluida: true, ajuste: a });
  return out.filter((m) => m.ts).sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}

// intervalo menor que 60 min: até 5 min no total não conta (TST Tema 14); acima disso conta todo o tempo que faltou
function intervaloReduzido(R, alerta) {
  const falta = INTERVALO_MIN - R.intervalo_min;
  if (falta <= TOL_INTERVALO) { R.intervalo_reduzido_min = 0; alerta("intervalo reduzido dentro da tolerância (TST Tema 14)"); }
  else { R.intervalo_reduzido_min = falta; alerta("intervalo menor que 60 min"); }
}

// ───────── apuração do DIA ─────────
// marcacoes: [{tipo, min}] (min = minutos do dia) ou [{tipo, hora:"08:04"}] ou [{tipo, ts}] — desconsideradas ficam fora
// abonos: [{tipo:'atestado'|'ausencia_legal'|'saida_autorizada', minutos|null (null = dia inteiro), motivo}]
export function apurarDia({ data, marcacoes = [], escalaDia, abonos = [] }) {
  const R = { data, tipo_dia: escalaDia ? escalaDia.tipo : "sem_escala", previsto_min: escalaDia ? escalaDia.previsto_min : 0,
    atraso_min: 0, saida_antecipada_min: 0, excedente_min: 0, excedente_100_min: 0, intervalo_min: null, intervalo_reduzido_min: 0,
    trabalhado_min: 0, falta: false, abonado: false, abono_tipo: null, pendente: false, variacoes: [], alertas: [] };
  const alerta = (t) => { if (!R.alertas.includes(t)) R.alertas.push(t); };
  const ms = (marcacoes || []).filter((m) => m && !m.desconsiderada).map((m) => ({ tipo: m.tipo,
    min: m.min != null ? m.min : m.hora ? hhmmMin(m.hora) : m.ts ? (localCuiaba(m.ts) || {}).min : null })).filter((m) => m.min != null && TIPOS.includes(m.tipo));
  // 1 por tipo: entrada/intervalo = a primeira; saída = a última. Repetida → alerta.
  const por = {};
  for (const t of TIPOS) { const l = ms.filter((m) => m.tipo === t).sort((a, b) => a.min - b.min); if (l.length > 1) alerta(`marcação repetida (${ROTULO_TIPO[t]})`); if (l.length) por[t] = t === "saida" ? l[l.length - 1] : l[0]; }
  const abDia = (abonos || []).find((a) => a.minutos == null || a.minutos === "");
  if (abDia) R.abono_tipo = abDia.tipo;
  if (R.tipo_dia === "ferias" || (abDia && abDia.tipo === "ferias")) { // férias: nada é apurado
    R.tipo_dia = "ferias"; R.previsto_min = 0; R.ferias = true;
    if (marcacoes && marcacoes.length) R.trabalhado_min = 0;
    return R;
  }
  const abMin = (abonos || []).filter((a) => a.minutos != null && a.minutos !== "");
  const temAlguma = Object.keys(por).length > 0;
  const marcas = escalaDia && escalaDia.marcas;
  const tipo = R.tipo_dia;

  // tempo trabalhado (só com par entrada/saída)
  const span = () => {
    if (!por.entrada || !por.saida) return null;
    let t = por.saida.min - por.entrada.min;
    if (por.saida_intervalo && por.retorno_intervalo) { R.intervalo_min = por.retorno_intervalo.min - por.saida_intervalo.min; t -= R.intervalo_min; }
    return Math.max(0, t);
  };
  const completo = (esperados) => esperados.every((t) => por[t]) && (!por.saida_intervalo === !por.retorno_intervalo);

  // ── dia SEM escala (repouso, domingo, feriado, folga) ──
  if (!marcas) {
    if (!temAlguma) return R;
    const esperados = por.saida_intervalo || por.retorno_intervalo ? TIPOS : ["entrada", "saida"];
    if (!completo(esperados)) { R.pendente = true; alerta("marcação incompleta"); return R; }
    const t = span(); R.trabalhado_min = t;
    if (tipo === "domingo" || tipo === "feriado") R.excedente_100_min = t;
    else if (escalaDia && escalaDia.sabado_sem_antecedencia) { R.excedente_min = t; alerta("sábado escalado com menos de 10 dias, sem concordância: repouso trabalhado"); }
    else {
      R.excedente_min = t;
      if (tipo === "repouso") alerta("repouso trabalhado sem folga");
      else if (tipo === "folga") alerta("trabalho em dia de folga compensatória");
      else alerta("trabalho sem escala cadastrada");
    }
    if (R.intervalo_min != null && R.intervalo_min < INTERVALO_MIN && t > 360) intervaloReduzido(R, alerta);
    if (t > LIMITE_DIA) alerta("mais de 10h24 no dia");
    return R;
  }

  // ── dia ESCALADO ──
  const esperados = TIPOS.filter((t) => marcas[CHAVE_ESCALA[t]]);
  if (!temAlguma) {
    if (abDia) { R.abonado = true; R.abono = abDia.tipo; return R; }
    R.falta = true; return R;
  }
  if (!completo(esperados)) { R.pendente = true; alerta("marcação incompleta"); return R; }

  // variação de cada marcação × escala
  for (const t of esperados) {
    const prev = hhmmMin(marcas[CHAVE_ESCALA[t]]); const real = por[t].min; const d = real - prev; // + depois, − antes
    let classe = null;
    if (d > 0) classe = t === "entrada" || t === "retorno_intervalo" ? "atraso" : "excedente";
    else if (d < 0) classe = t === "entrada" || t === "retorno_intervalo" ? "excedente" : "saida_antecipada";
    R.variacoes.push({ tipo: t, previsto: marcas[CHAVE_ESCALA[t]], real: minHHMM(real), min: Math.abs(d), classe });
  }
  const soma = R.variacoes.reduce((a, v) => a + v.min, 0);
  const dentro = R.variacoes.every((v) => v.min <= TOL_MARCACAO) && soma <= TOL_DIA;
  R.tolerancia = dentro ? "dentro" : "fora";
  if (!dentro) for (const v of R.variacoes) {
    if (v.classe === "atraso") R.atraso_min += v.min;
    else if (v.classe === "saida_antecipada") R.saida_antecipada_min += v.min;
    else if (v.classe === "excedente") R.excedente_min += v.min;
  }
  R.trabalhado_min = span() || 0;
  if (R.intervalo_min != null && R.intervalo_min < INTERVALO_MIN) intervaloReduzido(R, alerta);
  if (R.trabalhado_min > LIMITE_DIA) alerta("mais de 10h24 no dia");

  // abonos
  if (abDia) { R.abonado = true; R.abono = abDia.tipo; R.atraso_min = 0; R.saida_antecipada_min = 0; }
  else if (abMin.length) {
    for (const a of abMin) {
      let n = Math.max(0, Number(a.minutos) || 0);
      const ordem = a.tipo === "saida_autorizada" ? ["saida_antecipada_min", "atraso_min"] : ["atraso_min", "saida_antecipada_min"];
      for (const k of ordem) { const u = Math.min(n, R[k]); R[k] -= u; n -= u; }
    }
    R.abonado = R.atraso_min === 0 && R.saida_antecipada_min === 0;
    R.abono = abMin.map((a) => a.tipo).join(",");
  }
  return R;
}

// ───────── apuração do PERÍODO (mês do espelho) ─────────
// marcacoes: as do usuário (com ts efetivo) · ajustes, abonos [{data,...}], escalas, escalaMes, feriadoDe, hoje (dias futuros não apuram)
// v153: ferias [{ini,fim}] (cadastro do Dashboard) · inicio "AAAA-MM-DD" (início do controle do ponto; antes dele nada é apurado)
export function apurarPeriodo({ userId, de, ate, marcacoes = [], ajustes = [], abonos = [], escalas, escalaMes = [], feriadoDe, hoje = null, ferias = [], inicio = null }) {
  const efet = marcacoesEfetivas(marcacoes, ajustes).map((m) => ({ ...m, _l: localCuiaba(m.ts) })).filter((m) => m._l);
  const porDia = {}; for (const m of efet) (porDia[m._l.data] = porDia[m._l.data] || []).push(m);
  const dias = [];
  const limite = hoje && hoje < ate ? hoje : ate;
  for (let s = de; s <= ate; s = addDias(s, 1)) {
    const esc = escalaDoDia(s, { escalas, escalaMes, feriadoDe, userId, ferias });
    const lista = porDia[s] || [];
    const futuro = s > limite;
    if (inicio && s < inicio) { // antes do início do controle: não apura (sem falta, atraso ou alerta)
      dias.push({ data: s, tipo_dia: esc.tipo, previsto_min: 0, antes_inicio: true, atraso_min: 0, saida_antecipada_min: 0, excedente_min: 0, excedente_100_min: 0, intervalo_min: null, intervalo_reduzido_min: 0, trabalhado_min: 0, falta: false, abonado: false, abono_tipo: null, pendente: false, variacoes: [], alertas: [], escala: esc, marcacoes: lista });
      continue;
    }
    const ap = futuro ? { data: s, tipo_dia: esc.tipo, previsto_min: esc.previsto_min, futuro: true, atraso_min: 0, saida_antecipada_min: 0, excedente_min: 0, excedente_100_min: 0, intervalo_min: null, intervalo_reduzido_min: 0, trabalhado_min: 0, falta: false, abonado: false, abono_tipo: null, pendente: false, variacoes: [], alertas: [] }
      : apurarDia({ data: s, marcacoes: lista.filter((m) => !m.desconsiderada).map((m) => ({ tipo: m.tipo, min: m._l.min })), escalaDia: esc, abonos: abonos.filter((a) => a.data === s) });
    if (s === limite && hoje && s === hoje && !futuro && (ap.falta || ap.pendente)) { ap.falta = false; ap.pendente = false; ap.alertas = ap.alertas.filter((x) => x !== "marcação incompleta"); ap.em_andamento = true; } // hoje ainda não acabou
    dias.push({ ...ap, escala: esc, marcacoes: lista });
  }
  // dias seguidos com trabalho (olha 6 dias antes de "de" só se vierem marcações; senão conta dentro do período)
  let seguidos = 0;
  for (const d of dias) {
    const trabalhou = (d.marcacoes || []).some((m) => !m.desconsiderada);
    seguidos = trabalhou ? seguidos + 1 : 0;
    if (seguidos > DIAS_SEGUIDOS_MAX && !d.alertas.includes("mais de 6 dias seguidos de trabalho")) d.alertas.push("mais de 6 dias seguidos de trabalho");
  }
  // semanas (segunda a domingo)
  const semanas = [];
  for (let a = segundaDa(de); a <= ate; a = addDias(a, 7)) {
    const b = addDias(a, 6); const ds = dias.filter((d) => d.data >= a && d.data <= b);
    const trab = ds.reduce((x, d) => x + (d.trabalhado_min || 0), 0);
    const lim = (ds.find((d) => d.escala && d.escala.semanal_min) || {}).escala?.semanal_min || 2520;
    const risco = ds.some((d) => !d.abonado && !d.antes_inicio && d.tipo_dia !== "ferias" && (d.falta || d.atraso_min > 0 || d.saida_antecipada_min > 0));
    // v153: semana com sábado escalado e folga compensatória lançada no mesmo mês → sem o alerta (a média do mês fica em 42 h)
    const sabComFolga = ds.some((d) => d.tipo_dia === "sabado_trabalho" && folgaNoMes(escalaMes, userId, d.data));
    const al = []; if (trab > lim && !sabComFolga) al.push(`mais de ${Math.round(lim / 60)} h na semana`);
    semanas.push({ de: a, ate: b, trabalhado_min: trab, limite_min: lim, risco_dsr: risco, alertas: al, parcial: a < de || b > ate });
  }
  // escala mensal: prazo e folga do sábado
  const alertas = [];
  for (const x of escalaMes.filter((x) => x.data >= de && x.data <= ate && (userId == null || String(x.user_id) === String(userId)))) {
    if (x.tipo === "sabado_trabalho" && sabadoValido(x)) {
      const folgas = escalaMes.filter((f) => f.tipo === "folga_compensatoria" && f.data.slice(0, 7) === x.data.slice(0, 7) && String(f.user_id) === String(x.user_id)).length;
      const sabs = escalaMes.filter((f) => f.tipo === "sabado_trabalho" && sabadoValido(f) && f.data.slice(0, 7) === x.data.slice(0, 7) && String(f.user_id) === String(x.user_id)).length;
      if (folgas < sabs) alertas.push(`sábado ${x.data} sem folga compensatória no mesmo mês`);
      if (sabs > 2) alertas.push(`mais de 2 sábados escalados em ${x.data.slice(0, 7)}`);
    }
    for (const t of alertasPrazo(x)) alertas.push(t);
  }
  const soma = (k) => dias.reduce((a, d) => a + (d[k] || 0), 0);
  const totais = {
    atraso_min: soma("atraso_min"), saida_antecipada_min: soma("saida_antecipada_min"), excedente_min: soma("excedente_min"),
    excedente_100_min: soma("excedente_100_min"), intervalo_reduzido_min: soma("intervalo_reduzido_min"),
    trabalhado_min: soma("trabalhado_min"), previsto_min: dias.filter((d) => !d.futuro).reduce((a, d) => a + (d.previsto_min || 0), 0),
    faltas: dias.filter((d) => d.falta).length, abonados: dias.filter((d) => d.abonado).length, pendentes: dias.filter((d) => d.pendente).length,
    semanas_risco_dsr: semanas.filter((s) => s.risco_dsr).length,
    ferias: dias.filter((d) => d.tipo_dia === "ferias").length,
  };
  return { user_id: userId, de, ate, inicio, dias, semanas, totais, alertas: [...new Set(alertas)] };
}

// sábado escalado tem folga compensatória no mesmo mês? (folgas ≥ sábados válidos do mês)
function folgaNoMes(escalaMes, userId, data) {
  const doMes = (escalaMes || []).filter((f) => f.data.slice(0, 7) === data.slice(0, 7) && (userId == null || String(f.user_id) === String(userId)));
  return doMes.filter((f) => f.tipo === "folga_compensatoria").length >= doMes.filter((f) => f.tipo === "sabado_trabalho" && sabadoValido(f)).length;
}

// prazo da escala mensal. v153: depois do dia 20 do mês anterior = só aviso (regra interna);
// menos de 10 dias = alerta com "com concordância" / "sem concordância" (sem concordância, o sábado vira repouso trabalhado)
export function alertasPrazo(x) {
  const out = []; if (!x || !x.data || !x.divulgado_em) return out;
  const div = String(x.divulgado_em).slice(0, 10);
  const [y, m] = x.data.split("-").map(Number); const ant = m === 1 ? `${y - 1}-12-20` : `${y}-${String(m - 1).padStart(2, "0")}-20`;
  const curta = difDias(div, x.data) < ANTECEDENCIA_MIN;
  if (div > ant && !curta) out.push(`${x.data}: aviso — escala divulgada depois do dia 20 do mês anterior (vale normalmente)`);
  if (curta) out.push(`${x.data}: escala com menos de 10 dias de antecedência — ${x.concordancia_anexo ? "com concordância" : "sem concordância"}`);
  return out;
}

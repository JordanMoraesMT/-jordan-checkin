// agendor-proxy v23 (16/12/2026) — ajustes v2 do ponto: férias lidas do D1 (só as datas), início do controle (KV
//   ponto:inicio:<user_id>), feriados extras (só data e nome), abono "dispensa_empresa", concordância escrita do sábado.
// agendor-proxy v22 — PONTO do vendedor (4 marcações), ajustes, abonos, escala e ciência do espelho.
// Instrução "RH — escala 5x2 do Alisson" (16/12/2026).
//
// TRAVA: as tabelas só são criadas depois do OK do Jordan ao esquema (RETORNO_TEAMCHECK_ponto_jornada_descontos.md).
// Enquanto a variável PONTO_LIBERADO não for "1" (wrangler.toml), toda rota /api/ponto/* responde 503 e NADA é criado no D1.
// Ao liberar: backup não se aplica (tabelas novas); só CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS. Nunca DROP.
// Marcação NUNCA é apagada nem alterada: correção é sempre por ajuste (tabela própria, com quem fez e quando).

export const ESQUEMA_PONTO = [
  "CREATE TABLE IF NOT EXISTS ponto_marcacao (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT UNIQUE, user_id INTEGER NOT NULL, user_nome TEXT, tipo TEXT NOT NULL, ts_servidor TEXT NOT NULL, ts_aparelho TEXT, offline INTEGER NOT NULL DEFAULT 0, ts_efetivo TEXT NOT NULL, lat REAL, lng REAL, precisao REAL, sem_localizacao INTEGER NOT NULL DEFAULT 0, nsr INTEGER UNIQUE, user_agent TEXT, criado_em TEXT DEFAULT (datetime('now')))",
  "CREATE INDEX IF NOT EXISTS ix_ponto_marc_user ON ponto_marcacao (user_id, ts_efetivo)",
  "CREATE TABLE IF NOT EXISTS ponto_ajuste (id INTEGER PRIMARY KEY AUTOINCREMENT, marcacao_id INTEGER, user_id INTEGER NOT NULL, acao TEXT NOT NULL, tipo TEXT, ts_novo TEXT, motivo TEXT NOT NULL, solicitacao_id INTEGER, feito_por TEXT NOT NULL, feito_em TEXT DEFAULT (datetime('now')))",
  "CREATE INDEX IF NOT EXISTS ix_ponto_ajuste_user ON ponto_ajuste (user_id, ts_novo)",
  "CREATE INDEX IF NOT EXISTS ix_ponto_ajuste_marc ON ponto_ajuste (marcacao_id)",
  "CREATE TABLE IF NOT EXISTS ponto_abono (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, data TEXT NOT NULL, tipo TEXT NOT NULL, minutos INTEGER, motivo TEXT NOT NULL, anexo TEXT, feito_por TEXT NOT NULL, feito_em TEXT DEFAULT (datetime('now')), cancelado_por TEXT, cancelado_em TEXT)",
  "CREATE INDEX IF NOT EXISTS ix_ponto_abono_user ON ponto_abono (user_id, data)",
  "CREATE TABLE IF NOT EXISTS ponto_escala (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, desde TEXT NOT NULL, json_dias TEXT NOT NULL, semanal_min INTEGER NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT DEFAULT (datetime('now')))",
  "CREATE INDEX IF NOT EXISTS ix_ponto_escala_user ON ponto_escala (user_id, desde)",
  "CREATE TABLE IF NOT EXISTS ponto_escala_mes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, data TEXT NOT NULL, tipo TEXT NOT NULL, divulgado_em TEXT NOT NULL, criado_por TEXT NOT NULL, cancelado_por TEXT, cancelado_em TEXT, concordancia_anexo TEXT, concordancia_por TEXT, concordancia_em TEXT)",
  "CREATE INDEX IF NOT EXISTS ix_ponto_escmes_user ON ponto_escala_mes (user_id, data)",
  "CREATE TABLE IF NOT EXISTS ponto_solicitacao (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, user_nome TEXT, data TEXT NOT NULL, tipo TEXT, hora_informada TEXT, texto TEXT NOT NULL, anexo TEXT, status TEXT NOT NULL DEFAULT 'aberta', resposta TEXT, resolvido_por TEXT, resolvido_em TEXT, criado_em TEXT DEFAULT (datetime('now')))",
  "CREATE INDEX IF NOT EXISTS ix_ponto_solic_user ON ponto_solicitacao (user_id, data)",
  "CREATE TABLE IF NOT EXISTS ponto_espelho_ciencia (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, competencia TEXT NOT NULL, resposta TEXT NOT NULL, texto TEXT, respondido_em TEXT DEFAULT (datetime('now')))",
  "CREATE INDEX IF NOT EXISTS ix_ponto_ciencia_user ON ponto_espelho_ciencia (user_id, competencia)",
];

const TIPOS = ["entrada", "saida_intervalo", "retorno_intervalo", "saida"];
const ABONOS = ["atestado", "ausencia_legal", "saida_autorizada", "dispensa_empresa"]; // v23: dispensa pela empresa
// v23: início do controle. Sem valor no KV vale este padrão (Alisson: 17/12/2026 — o ponto entrou no ar em 16/12 às 13:56).
const INICIO_PADRAO = { 743347: "2026-12-17" };

// v23: férias do cadastro do Dashboard (vend_comissao_config id 'geral', ferias.<nome>.gozos e .programacao.periodos).
// Lê SÓ as datas ini/fim, direto no SQL: nenhum outro campo dessa configuração sai do servidor (comissão é interna).
async function feriasDe(DB, uid) {
  const u = await DB.prepare("SELECT nome FROM config_catalogo WHERE tipo='usuario' AND agendor_id=?").bind(uid).first();
  if (!u || !u.nome) return [];
  const { results } = await DB.prepare(
    "SELECT json_extract(p.value,'$.ini') AS ini, json_extract(p.value,'$.fim') AS fim FROM vend_comissao_config c, json_each(c.json, '$.ferias') f, " +
    "json_each(json_array(json_extract(f.value,'$.gozos'), json_extract(f.value,'$.programacao.periodos'))) g, json_each(g.value) p " +
    "WHERE c.id='geral' AND f.key=? AND g.type='array'"
  ).bind(u.nome).all();
  const vistos = new Set(); const out = [];
  for (const r of results || []) {
    if (!RX_DATA.test(String(r.ini || "")) || !RX_DATA.test(String(r.fim || ""))) continue;
    const [ini, fim] = r.ini <= r.fim ? [r.ini, r.fim] : [r.fim, r.ini];
    if (!vistos.has(ini + fim)) { vistos.add(ini + fim); out.push({ ini, fim }); }
  }
  return out;
}
// v23: feriados extras do cadastro do Dashboard (só data e nome)
async function feriadosExtras(DB) {
  const { results } = await DB.prepare("SELECT json_extract(e.value,'$.data') AS data, json_extract(e.value,'$.nome') AS nome FROM vend_comissao_config c, json_each(c.json, '$.feriados_extras') e WHERE c.id='geral'").all();
  return (results || []).filter((r) => RX_DATA.test(String(r.data || ""))).map((r) => ({ data: r.data, nome: String(r.nome || "Feriado").slice(0, 80) }));
}
async function inicioDe(env, uid) {
  try { const v = await env.SYNC_KV.get("ponto:inicio:" + uid); if (v) { const o = JSON.parse(v); if (o && RX_DATA.test(o.data || "")) return { data: o.data, por: o.por || null, em: o.em || null, origem: "cadastro" }; } } catch {}
  return INICIO_PADRAO[uid] ? { data: INICIO_PADRAO[uid], por: null, em: null, origem: "padrão" } : null;
}
const RX_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RX_HORA = /^\d{2}:\d{2}$/;
const ANEXO_MAX = 1.5 * 1024 * 1024; // foto já reduzida no aparelho (data URL)

let _pronto = false;
async function garantir(env) {
  if (_pronto) return;
  for (const s of ESQUEMA_PONTO) await env.DASHBOARD_DB.prepare(s).run();
  _pronto = true;
}
const iso = (d = new Date()) => d.toISOString();
const txt = (v, n) => (v == null || v === "" ? null : String(v).slice(0, n));
const num = (v) => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));
const quem = (u) => String(u.name || u.email || "?").slice(0, 120);
// "AAAA-MM-DD" (Cuiabá) → faixa UTC [de 04:00, ate+1 04:00)
const faixaUtc = (de, ate) => [de + "T04:00:00.000Z", new Date(Date.parse(ate + "T04:00:00Z") + 86400000).toISOString()];

async function guardarAnexo(env, dataUrl) {
  if (!dataUrl) return null;
  const s = String(dataUrl);
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(s) && !/^data:application\/pdf;base64,/.test(s)) throw new Error("anexo: só foto (JPG/PNG) ou PDF");
  if (s.length > ANEXO_MAX) throw new Error("anexo grande demais (máx. ~1 MB)");
  const k = "ponto:anexo:" + crypto.randomUUID();
  await env.SYNC_KV.put(k, s);
  return k;
}

export async function rotaPonto(request, env, url, u, json, cors) {
  if (String(env.PONTO_LIBERADO || "") !== "1")
    return json({ ok: false, erro: "O ponto ainda não foi liberado: o esquema do banco aguarda o OK do Jordan." }, cors, 503);
  await garantir(env);
  const DB = env.DASHBOARD_DB;
  const path = url.pathname;
  const admin = u.role === "admin";
  const eu = Number(u.userId) || null;
  const body = async () => { try { return await request.json(); } catch { return null; } };
  const alvo = (v) => { const id = parseInt(v, 10); if (!id || id === eu) return eu; return admin ? id : -1; };

  // ── marcar (vendedor ou admin, sempre para si) ──
  if (path === "/api/ponto/marcar" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    if (!eu) return json({ ok: false, erro: "usuário sem id" }, cors, 400);
    const tipo = String(b.tipo || ""); if (!TIPOS.includes(tipo)) return json({ ok: false, erro: "tipo de marcação inválido" }, cors, 400);
    const agora = iso();
    const offline = b.offline ? 1 : 0;
    let tsAp = txt(b.ts_aparelho, 40); if (tsAp && isNaN(Date.parse(tsAp))) tsAp = null;
    if (offline && !tsAp) return json({ ok: false, erro: "marcação offline sem hora do aparelho" }, cors, 400);
    if (tsAp && Date.parse(tsAp) > Date.now() + 10 * 60000) return json({ ok: false, erro: "hora do aparelho no futuro — confira o relógio" }, cors, 400);
    const efetivo = offline ? new Date(Date.parse(tsAp)).toISOString() : agora; // offline: vale a hora do aparelho (marcada para conferência)
    const lat = num(b.lat), lng = num(b.lng), prec = num(b.precisao);
    const semLoc = lat == null || lng == null ? 1 : 0;
    const cid = txt(b.client_id, 64) || crypto.randomUUID();
    await DB.prepare(
      "INSERT OR IGNORE INTO ponto_marcacao (client_id, user_id, user_nome, tipo, ts_servidor, ts_aparelho, offline, ts_efetivo, lat, lng, precisao, sem_localizacao, nsr, user_agent) " +
      "SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, COALESCE(MAX(nsr),0)+1, ?13 FROM ponto_marcacao"
    ).bind(cid, eu, txt(u.name, 120), tipo, agora, tsAp, offline, efetivo, lat, lng, prec, semLoc, txt(request.headers.get("User-Agent"), 200)).run();
    const m = await DB.prepare("SELECT * FROM ponto_marcacao WHERE client_id=?").bind(cid).first();
    return json({ ok: true, marcacao: m }, cors);
  }

  // ── dados do período (espelho, tela de ponto, relatório) ──
  if (path === "/api/ponto/dados" && request.method === "GET") {
    const uid = alvo(url.searchParams.get("user_id")); if (uid === -1) return json({ ok: false, erro: "só o administrador vê o ponto de outra pessoa" }, cors, 403);
    const de = String(url.searchParams.get("de") || ""), ate = String(url.searchParams.get("ate") || "");
    if (!RX_DATA.test(de) || !RX_DATA.test(ate) || ate < de) return json({ ok: false, erro: "período inválido" }, cors, 400);
    const [a, z] = faixaUtc(de, ate);
    const q = async (sql, ...bs) => (await DB.prepare(sql).bind(...bs).all()).results || [];
    const marcacoes = await q("SELECT id, user_id, user_nome, tipo, ts_servidor, ts_aparelho, offline, ts_efetivo AS ts, lat, lng, precisao, sem_localizacao, nsr FROM ponto_marcacao WHERE user_id=? AND ts_efetivo>=? AND ts_efetivo<? ORDER BY ts_efetivo", uid, a, z);
    const ajustes = await q("SELECT * FROM ponto_ajuste WHERE user_id=? AND ((ts_novo>=? AND ts_novo<?) OR marcacao_id IN (SELECT id FROM ponto_marcacao WHERE user_id=? AND ts_efetivo>=? AND ts_efetivo<?)) ORDER BY feito_em, id", uid, a, z, uid, a, z);
    const abonos = await q("SELECT id, user_id, data, tipo, minutos, motivo, anexo, feito_por, feito_em FROM ponto_abono WHERE user_id=? AND data>=? AND data<=? AND cancelado_em IS NULL ORDER BY data", uid, de, ate);
    const escalas = (await q("SELECT * FROM ponto_escala ORDER BY desde")).map((e) => { let d = null; try { d = JSON.parse(e.json_dias); } catch {} return { id: e.id, user_id: e.user_id, desde: e.desde, dias: d, semanal_min: e.semanal_min }; });
    const escala_mes = await q("SELECT id, user_id, data, tipo, divulgado_em, criado_por, concordancia_anexo, concordancia_por, concordancia_em FROM ponto_escala_mes WHERE user_id=? AND substr(data,1,7)>=substr(?,1,7) AND substr(data,1,7)<=substr(?,1,7) AND cancelado_em IS NULL ORDER BY data", uid, de, ate);
    const solicitacoes = await q("SELECT id, user_id, user_nome, data, tipo, hora_informada, texto, anexo, status, resposta, resolvido_por, resolvido_em, criado_em FROM ponto_solicitacao WHERE user_id=? AND data>=? AND data<=? ORDER BY criado_em DESC", uid, de, ate);
    const ciencia = await q("SELECT * FROM ponto_espelho_ciencia WHERE user_id=? AND competencia>=substr(?,1,7) AND competencia<=substr(?,1,7) ORDER BY respondido_em DESC", uid, de, ate);
    let ferias = [], feriados_extras = [];
    try { ferias = await feriasDe(DB, uid); } catch {}
    try { feriados_extras = await feriadosExtras(DB); } catch {}
    const inicio = await inicioDe(env, uid);
    return json({ ok: true, user_id: uid, de, ate, agora: iso(), marcacoes, ajustes, abonos, escalas, escala_mes, solicitacoes, ciencia, ferias, feriados_extras, inicio }, cors);
  }

  // ── comprovantes do vendedor (últimos 60) ──
  if (path === "/api/ponto/comprovantes" && request.method === "GET") {
    const { results } = await DB.prepare("SELECT id, tipo, ts_servidor, ts_aparelho, offline, ts_efetivo AS ts, sem_localizacao, nsr FROM ponto_marcacao WHERE user_id=? ORDER BY id DESC LIMIT 60").bind(eu).all();
    return json({ ok: true, comprovantes: results || [] }, cors);
  }

  // ── vendedor: "Informar esquecimento ou erro" ──
  if (path === "/api/ponto/solicitacao" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const data = String(b.data || ""); if (!RX_DATA.test(data)) return json({ ok: false, erro: "data inválida" }, cors, 400);
    const texto = txt(b.texto, 2000); if (!texto || texto.length < 5) return json({ ok: false, erro: "escreva a justificativa" }, cors, 400);
    const tipo = b.tipo && TIPOS.includes(b.tipo) ? b.tipo : null;
    const hora = RX_HORA.test(String(b.hora || "")) ? b.hora : null;
    let anexo = null; try { anexo = await guardarAnexo(env, b.anexo); } catch (e) { return json({ ok: false, erro: e.message }, cors, 400); }
    const r = await DB.prepare("INSERT INTO ponto_solicitacao (user_id, user_nome, data, tipo, hora_informada, texto, anexo) VALUES (?,?,?,?,?,?,?)").bind(eu, txt(u.name, 120), data, tipo, hora, texto, anexo).run();
    return json({ ok: true, id: r.meta && r.meta.last_row_id }, cors);
  }

  // ── anexo (dono ou admin) ──
  if (path === "/api/ponto/anexo" && request.method === "GET") {
    const k = String(url.searchParams.get("k") || "");
    if (!/^ponto:anexo:[0-9a-f-]{36}$/.test(k)) return json({ ok: false, erro: "anexo" }, cors, 400);
    if (!admin) {
      const s = await DB.prepare("SELECT 1 FROM ponto_solicitacao WHERE anexo=? AND user_id=? UNION SELECT 1 FROM ponto_abono WHERE anexo=? AND user_id=? UNION SELECT 1 FROM ponto_escala_mes WHERE concordancia_anexo=? AND user_id=?").bind(k, eu, k, eu, k, eu).first();
      if (!s) return json({ ok: false, erro: "sem acesso" }, cors, 403);
    }
    const v = await env.SYNC_KV.get(k); if (!v) return json({ ok: false, erro: "não encontrado" }, cors, 404);
    return json({ ok: true, dataUrl: v }, cors);
  }

  // ── espelho: Conferi / Discordo ──
  if (path === "/api/ponto/ciencia" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const comp = String(b.competencia || ""); if (!/^\d{4}-\d{2}$/.test(comp)) return json({ ok: false, erro: "competência inválida" }, cors, 400);
    const resp = String(b.resposta || ""); if (!["conferi", "discordo"].includes(resp)) return json({ ok: false, erro: "resposta inválida" }, cors, 400);
    const texto = txt(b.texto, 2000); if (resp === "discordo" && !texto) return json({ ok: false, erro: "escreva o motivo da discordância" }, cors, 400);
    const r = await DB.prepare("INSERT INTO ponto_espelho_ciencia (user_id, competencia, resposta, texto, respondido_em) VALUES (?,?,?,?,?)").bind(eu, comp, resp, texto, iso()).run();
    return json({ ok: true, id: r.meta && r.meta.last_row_id }, cors);
  }

  // ───────── só administrador (Jordan, Kenia) ─────────
  if (!admin) return json({ ok: false, erro: "só o administrador" }, cors, 403);
  const quemFez = quem(u);

  if (path === "/api/ponto/ajuste" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const motivo = txt(b.motivo, 1000); if (!motivo) return json({ ok: false, erro: "a justificativa do ajuste é obrigatória" }, cors, 400);
    const acao = String(b.acao || ""); if (!["alterar", "incluir", "desconsiderar"].includes(acao)) return json({ ok: false, erro: "ação inválida" }, cors, 400);
    const uid = parseInt(b.user_id, 10); if (!uid) return json({ ok: false, erro: "usuário" }, cors, 400);
    let mid = null;
    if (acao !== "incluir") {
      mid = parseInt(b.marcacao_id, 10);
      const m = mid ? await DB.prepare("SELECT id FROM ponto_marcacao WHERE id=? AND user_id=?").bind(mid, uid).first() : null;
      if (!m) return json({ ok: false, erro: "marcação não encontrada" }, cors, 404);
    }
    const tipo = b.tipo ? String(b.tipo) : null; if (tipo && !TIPOS.includes(tipo)) return json({ ok: false, erro: "tipo inválido" }, cors, 400);
    if (acao === "incluir" && !tipo) return json({ ok: false, erro: "informe o tipo da marcação" }, cors, 400);
    const ts = b.ts_novo ? new Date(Date.parse(b.ts_novo)) : null;
    if (acao !== "desconsiderar" && (!ts || isNaN(ts))) return json({ ok: false, erro: "informe data e hora" }, cors, 400);
    const sid = parseInt(b.solicitacao_id, 10) || null;
    const r = await DB.prepare("INSERT INTO ponto_ajuste (marcacao_id, user_id, acao, tipo, ts_novo, motivo, solicitacao_id, feito_por, feito_em) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(mid, uid, acao, tipo, ts && !isNaN(ts) ? ts.toISOString() : null, motivo, sid, quemFez, iso()).run();
    if (sid) await DB.prepare("UPDATE ponto_solicitacao SET status='resolvida', resposta=?, resolvido_por=?, resolvido_em=? WHERE id=? AND status='aberta'").bind("Ajuste feito: " + motivo, quemFez, iso(), sid).run();
    return json({ ok: true, id: r.meta && r.meta.last_row_id }, cors);
  }

  if (path === "/api/ponto/abono" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const uid = parseInt(b.user_id, 10); const data = String(b.data || ""); const tipo = String(b.tipo || "");
    if (!uid || !RX_DATA.test(data) || !ABONOS.includes(tipo)) return json({ ok: false, erro: "usuário, data e motivo (atestado, ausência legal ou saída autorizada) obrigatórios" }, cors, 400);
    const motivo = txt(b.motivo, 1000); if (!motivo) return json({ ok: false, erro: "descreva o motivo" }, cors, 400);
    const min = b.minutos === "" || b.minutos == null ? null : Math.max(1, Math.min(1440, parseInt(b.minutos, 10) || 0));
    let anexo = null; try { anexo = await guardarAnexo(env, b.anexo); } catch (e) { return json({ ok: false, erro: e.message }, cors, 400); }
    const sid = parseInt(b.solicitacao_id, 10) || null;
    const r = await DB.prepare("INSERT INTO ponto_abono (user_id, data, tipo, minutos, motivo, anexo, feito_por, feito_em) VALUES (?,?,?,?,?,?,?,?)").bind(uid, data, tipo, min, motivo, anexo, quemFez, iso()).run();
    if (sid) await DB.prepare("UPDATE ponto_solicitacao SET status='resolvida', resposta=?, resolvido_por=?, resolvido_em=? WHERE id=? AND status='aberta'").bind("Abono: " + motivo, quemFez, iso(), sid).run();
    return json({ ok: true, id: r.meta && r.meta.last_row_id }, cors);
  }
  if (path === "/api/ponto/abono-cancelar" && request.method === "POST") {
    const b = await body(); const id = parseInt(b && b.id, 10); if (!id) return json({ ok: false, erro: "id" }, cors, 400);
    await DB.prepare("UPDATE ponto_abono SET cancelado_por=?, cancelado_em=? WHERE id=? AND cancelado_em IS NULL").bind(quemFez, iso(), id).run();
    return json({ ok: true }, cors);
  }

  if (path === "/api/ponto/escala-mes" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const uid = parseInt(b.user_id, 10); const data = String(b.data || ""); const tipo = String(b.tipo || "");
    if (!uid || !RX_DATA.test(data) || !["sabado_trabalho", "folga_compensatoria"].includes(tipo)) return json({ ok: false, erro: "dados da escala inválidos" }, cors, 400);
    if (tipo === "sabado_trabalho" && new Date(data + "T00:00:00Z").getUTCDay() !== 6) return json({ ok: false, erro: "sábado de trabalho precisa cair num sábado" }, cors, 400);
    let anexo = null; try { anexo = await guardarAnexo(env, b.concordancia_anexo); } catch (e) { return json({ ok: false, erro: e.message }, cors, 400); }
    const agora = iso();
    const r = await DB.prepare("INSERT INTO ponto_escala_mes (user_id, data, tipo, divulgado_em, criado_por, concordancia_anexo, concordancia_por, concordancia_em) VALUES (?,?,?,?,?,?,?,?)")
      .bind(uid, data, tipo, agora, quemFez, anexo, anexo ? quemFez : null, anexo ? agora : null).run();
    return json({ ok: true, id: r.meta && r.meta.last_row_id }, cors);
  }
  // v23: concordância escrita do vendedor (foto do papel assinado) para um sábado lançado com menos de 10 dias
  if (path === "/api/ponto/escala-mes-concordancia" && request.method === "POST") {
    const b = await body(); const id = parseInt(b && b.id, 10); if (!id) return json({ ok: false, erro: "id" }, cors, 400);
    if (!b.anexo) return json({ ok: false, erro: "anexe a concordância assinada pelo vendedor" }, cors, 400);
    let anexo = null; try { anexo = await guardarAnexo(env, b.anexo); } catch (e) { return json({ ok: false, erro: e.message }, cors, 400); }
    await DB.prepare("UPDATE ponto_escala_mes SET concordancia_anexo=?, concordancia_por=?, concordancia_em=? WHERE id=? AND cancelado_em IS NULL").bind(anexo, quemFez, iso(), id).run();
    return json({ ok: true }, cors);
  }
  // v23: início do controle do ponto por vendedor (KV ponto:inicio:<user_id>)
  if (path === "/api/ponto/inicio" && request.method === "POST") {
    const b = await body(); const uid = parseInt(b && b.user_id, 10); const data = String((b && b.data) || "");
    if (!uid || !RX_DATA.test(data)) return json({ ok: false, erro: "usuário e data obrigatórios" }, cors, 400);
    await env.SYNC_KV.put("ponto:inicio:" + uid, JSON.stringify({ data, por: quemFez, em: iso() }));
    return json({ ok: true, inicio: await inicioDe(env, uid) }, cors);
  }
  if (path === "/api/ponto/escala-mes-cancelar" && request.method === "POST") {
    const b = await body(); const id = parseInt(b && b.id, 10); if (!id) return json({ ok: false, erro: "id" }, cors, 400);
    await DB.prepare("UPDATE ponto_escala_mes SET cancelado_por=?, cancelado_em=? WHERE id=? AND cancelado_em IS NULL").bind(quemFez, iso(), id).run();
    return json({ ok: true }, cors);
  }

  if (path === "/api/ponto/escala" && request.method === "POST") {
    const b = await body(); if (!b) return json({ ok: false, erro: "corpo inválido" }, cors, 400);
    const uid = parseInt(b.user_id, 10); const desde = String(b.desde || "");
    if (!uid || !RX_DATA.test(desde) || !b.dias || typeof b.dias !== "object") return json({ ok: false, erro: "usuário, vigência e dias obrigatórios" }, cors, 400);
    const sem = parseInt(b.semanal_min, 10); if (!sem || sem > 2640) return json({ ok: false, erro: "carga semanal inválida" }, cors, 400);
    await DB.prepare("INSERT INTO ponto_escala (user_id, desde, json_dias, semanal_min, criado_por) VALUES (?,?,?,?,?)").bind(uid, desde, JSON.stringify(b.dias), sem, quemFez).run();
    return json({ ok: true }, cors);
  }

  if (path === "/api/ponto/solicitacoes" && request.method === "GET") {
    const { results } = await DB.prepare("SELECT id, user_id, user_nome, data, tipo, hora_informada, texto, anexo, status, resposta, resolvido_por, resolvido_em, criado_em FROM ponto_solicitacao WHERE status='aberta' ORDER BY criado_em LIMIT 200").all();
    return json({ ok: true, solicitacoes: results || [] }, cors);
  }
  if (path === "/api/ponto/solicitacao-responder" && request.method === "POST") {
    const b = await body(); const id = parseInt(b && b.id, 10); if (!id) return json({ ok: false, erro: "id" }, cors, 400);
    const st = b.status === "recusada" ? "recusada" : "resolvida";
    await DB.prepare("UPDATE ponto_solicitacao SET status=?, resposta=?, resolvido_por=?, resolvido_em=? WHERE id=? AND status='aberta'").bind(st, txt(b.resposta, 1000), quemFez, iso(), id).run();
    return json({ ok: true }, cors);
  }

  return json({ ok: false, erro: "rota do ponto não encontrada" }, cors, 404);
}

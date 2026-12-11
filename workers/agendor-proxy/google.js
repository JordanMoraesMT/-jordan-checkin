// google.js — TeamCheck → Google Agenda (agendor-proxy v20, 11/dez/2026)
// v20 (adendo da sessão da Juvina, 11/12 12h45): espelha também as tarefas que a Juvina grava (origem 'agente-whatsapp')
//   e as antigas 'teamcheck' — o mesmo que a Agenda do TeamCheck mostra. Lembrete explícito de 1 hora antes (decisão do
//   Jordan): agenda nova criada por API não traz lembrete padrão. Tarefa concluída não avisa.
// v19 (alinhamento com a sessão da Juvina, 11/12 12h30): o TeamCheck NÃO é agente de IA — espelho automático por regra
//   fixa, pela API REST, com projeto/cliente OAuth próprios ("TeamCheck Agenda", sem a marca de agente). As rotas só
//   atendem o app no navegador (Origin do TeamCheck); chamada de servidor (Juvina, Íris, outro robô) recebe 403.
//   Evento gravado com horário de Cuiabá (-04:00) + timeZone America/Cuiaba. Erro do Google vira motivo legível no status.
// Guia "TeamCheck + Google Agenda: passo a passo" (Opção A). Cada usuário que conectar ganha uma agenda
// própria chamada "TeamCheck" na conta Google dele, e o Worker espelha nela as tarefas com prazo do D1
// (crm_atividade, origem 'tarefa' ou 'particular'): criar, adiar, concluir (✔ no título) e excluir.
// Escopo mínimo: calendar.app.created (só enxerga a agenda que ele mesmo criou; nada dos outros compromissos).
// Segredos (NUNCA no código): GOOGLE_CLIENT_SECRET e GOOGLE_TOKEN_KEY, via "wrangler secret put".
// Sem eles (ou sem GOOGLE_CLIENT_ID), as rotas respondem "não configurado" e o cron não faz nada.
const ESCOPOS = "https://www.googleapis.com/auth/calendar.app.created";
const TZ = "America/Cuiaba";
const CAL = "https://www.googleapis.com/calendar/v3";
const ORIGENS_TAREFA = ["tarefa", "particular", "agente-whatsapp", "teamcheck"];
const LEMBRETE_MIN = 60; // aviso no celular 1 hora antes (Jordan, 11/12)
const LIMITE_RODADA = 40; // chamadas ao Google por execução (o resto vai na próxima rodada de 5 min)

export function googleConfigurado(env) {
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_TOKEN_KEY && env.GOOGLE_REDIRECT_URI && env.DASHBOARD_DB);
}

let _tabelas = false;
export async function garantirGoogle(env) {
  if (_tabelas || !env.DASHBOARD_DB) return;
  await env.DASHBOARD_DB.prepare(
    "CREATE TABLE IF NOT EXISTS google_conta (user_id INTEGER PRIMARY KEY, user_nome TEXT, refresh_token_cifrado TEXT NOT NULL, " +
    "agenda_id TEXT, conectado_em TEXT DEFAULT (datetime('now')), erro TEXT)"
  ).run();
  await env.DASHBOARD_DB.prepare(
    "CREATE TABLE IF NOT EXISTS google_evento (atividade_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, evento_id TEXT NOT NULL, " +
    "hash TEXT NOT NULL, sincronizado_em TEXT)"
  ).run();
  _tabelas = true;
}

// ---------- cifra do refresh token (AES-GCM, chave de 32 bytes em base64) ----------
async function chave(env) {
  const raw = Uint8Array.from(atob(env.GOOGLE_TOKEN_KEY), c => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function cifrar(env, texto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chave(env), new TextEncoder().encode(texto)));
  const junto = new Uint8Array(12 + dados.length);
  junto.set(iv); junto.set(dados, 12);
  let s = ""; for (const b of junto) s += String.fromCharCode(b);
  return btoa(s);
}
async function decifrar(env, b64) {
  const junto = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: junto.slice(0, 12) }, await chave(env), junto.slice(12));
  return new TextDecoder().decode(claro);
}
async function sha256hex(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function formPost(url, campos) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(campos) });
}
async function gapi(token, metodo, caminho, corpo) {
  const r = await fetch(CAL + caminho, {
    method: metodo,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 204) return null;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error?.message || "HTTP " + r.status); e.status = r.status; throw e; }
  return d;
}

// ---------- motivo legível dos erros do Google (vai para google_conta.erro como "reconectar|<motivo>") ----------
export function motivoGoogle(e) {
  const m = String(e?.message || e || "");
  if (/has not been used|is disabled|accessNotConfigured|API.*(not|não).*(enabled|ativad)/i.test(m)) return "a Google Calendar API não está ativada no projeto TeamCheck Agenda";
  if (/insufficient|scope|ACCESS_TOKEN_SCOPE/i.test(m)) return "a permissão da agenda não foi marcada na tela do Google";
  if (/invalid_grant/i.test(m)) return "o acesso venceu ou foi retirado na conta Google";
  if (/invalid_client|unauthorized_client/i.test(m)) return "o ID ou a chave secreta do cliente no Cloudflare não confere com o Google Cloud";
  if (/redirect_uri/i.test(m)) return "o endereço de retorno no Google Cloud não é https://teamcheck-api.jordanmt.com/api/google/callback";
  if (/not ?found/i.test(m)) return "a agenda TeamCheck foi apagada no Google";
  return m.slice(0, 140) || "erro do Google";
}
async function marcaReconectar(env, userId, motivo) {
  await env.DASHBOARD_DB.prepare("UPDATE google_conta SET erro=? WHERE user_id=?").bind("reconectar|" + motivo, userId).run();
}

// ---------- 1) início do login Google (state aleatório, 10 min, uso único) ----------
export async function iniciarConexao(env, u) {
  const state = crypto.randomUUID();
  await env.SYNC_KV.put("gstate:" + state, JSON.stringify({ userId: u.userId, nome: u.name || "" }), { expirationTtl: 600 });
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: ESCOPOS,
    access_type: "offline",   // garante o refresh token
    prompt: "consent",        // devolve refresh token também ao reconectar
    include_granted_scopes: "true",
    state,
  });
  if (u.email) p.set("login_hint", u.email);
  return "https://accounts.google.com/o/oauth2/v2/auth?" + p;
}

// ---------- 2) retorno do Google ----------
export async function callback(request, env) {
  const url = new URL(request.url);
  const destino = env.TEAMCHECK_URL || "https://teamcheck.jordanmt.com";
  const volta = (q, motivo) => Response.redirect(destino + "/?google=" + q + (motivo ? "&motivo=" + encodeURIComponent(motivo) : ""), 302);
  if (!googleConfigurado(env)) return volta("falhou");
  if (url.searchParams.get("error")) return volta("recusado");
  const state = url.searchParams.get("state") || "";
  if (!/^[0-9a-f-]{36}$/.test(state)) return volta("expirado");
  const raw = await env.SYNC_KV.get("gstate:" + state);
  if (!raw) return volta("expirado");
  await env.SYNC_KV.delete("gstate:" + state);
  const { userId, nome } = JSON.parse(raw);
  try {
    const r = await formPost("https://oauth2.googleapis.com/token", {
      code: url.searchParams.get("code") || "",
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      grant_type: "authorization_code",
    });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.refresh_token || !t.access_token) { console.warn("gcal callback token", r.status, t.error || ""); return volta("falhou", motivoGoogle(t.error || t.error_description || r.status)); }
    await garantirGoogle(env);
    const DB = env.DASHBOARD_DB;
    const atual = await DB.prepare("SELECT agenda_id FROM google_conta WHERE user_id=?").bind(userId).first();
    let agendaId = atual?.agenda_id || null;
    if (agendaId) { // reconexão: confere se a agenda "TeamCheck" ainda existe (pode ter sido apagada à mão)
      try { await gapi(t.access_token, "GET", `/calendars/${encodeURIComponent(agendaId)}`); }
      catch (e) { if (e.status === 404 || e.status === 403) { agendaId = null; await DB.prepare("DELETE FROM google_evento WHERE user_id=?").bind(userId).run(); } else throw e; }
    }
    if (!agendaId) {
      const cal = await gapi(t.access_token, "POST", "/calendars", { summary: "TeamCheck", description: "Tarefas com prazo do TeamCheck (Jordan Representações). Altere pelo TeamCheck.", timeZone: TZ });
      agendaId = cal.id;
    }
    await DB.prepare(
      "INSERT INTO google_conta (user_id,user_nome,refresh_token_cifrado,agenda_id,conectado_em,erro) VALUES (?,?,?,?,datetime('now'),NULL) " +
      "ON CONFLICT(user_id) DO UPDATE SET user_nome=excluded.user_nome, refresh_token_cifrado=excluded.refresh_token_cifrado, " +
      "agenda_id=excluded.agenda_id, conectado_em=excluded.conectado_em, erro=NULL"
    ).bind(userId, nome, await cifrar(env, t.refresh_token), agendaId).run();
    return volta("ok");
  } catch (e) {
    console.warn("gcal callback", e.status || "", e.message);
    return volta("falhou", motivoGoogle(e));
  }
}

// ---------- token de acesso (vale 1 hora; não é guardado) ----------
async function tokenAcesso(env, conta) {
  const r = await formPost("https://oauth2.googleapis.com/token", {
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: await decifrar(env, conta.refresh_token_cifrado),
    grant_type: "refresh_token",
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (t.error === "invalid_grant" || t.error === "invalid_client" || t.error === "unauthorized_client") // precisa reconectar (ou corrigir as chaves)
      await marcaReconectar(env, conta.user_id, motivoGoogle(t.error));
    throw new Error("token: " + (t.error || r.status));
  }
  return t.access_token;
}

// ---------- evento a partir da tarefa (due_em no D1: "2026-12-09T09:00:00-04:00") ----------
function dataCuiaba(s) {
  let t = String(s).trim().replace(" ", "T");
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(t)) return new Date(t);
  if (t.length === 10) t += "T09:00:00";   // só data: 09h
  return new Date(t + "-04:00");            // Cuiabá, sem horário de verão
}
// "2026-12-12T10:00:00-04:00" (Cuiabá, sem horário de verão) — nunca UTC solto
function isoCuiaba(d) {
  const l = new Date(d.getTime() - 4 * 3600000).toISOString().slice(0, 19);
  return l + "-04:00";
}
function montarEvento(a) {
  const inicio = dataCuiaba(a.due_em);
  const fim = new Date(inicio.getTime() + 60 * 60000); // 1 hora
  const particular = a.origem === "particular";
  const titulo = (a.concluida ? "✔ " : "") +
    (particular ? "🔒 " + String(a.texto || "").slice(0, 60) : `${a.tipo || "Tarefa"} — ${a.org_nome || ""}`);
  return {
    summary: titulo,
    description: (a.texto || "") + "\n\nCriado pelo TeamCheck. Altere no TeamCheck: mudanças feitas aqui são sobrescritas.",
    location: particular ? undefined : (a.org_nome || undefined),
    start: { dateTime: isoCuiaba(inicio), timeZone: TZ },
    end: { dateTime: isoCuiaba(fim), timeZone: TZ },
    status: "confirmed",
    reminders: a.concluida ? { useDefault: false, overrides: [] } : { useDefault: false, overrides: [{ method: "popup", minutes: LEMBRETE_MIN }] },
    extendedProperties: { private: { teamcheck_id: String(a.id) } },
  };
}

// ---------- 3) sincroniza um usuário (orc = { resta: n } compartilhado na rodada) ----------
export async function sincronizarUsuario(env, conta, orc = { resta: LIMITE_RODADA }) {
  await garantirGoogle(env);
  if (orc.resta <= 1) return 0;
  const token = await tokenAcesso(env, conta); orc.resta--;
  const DB = env.DASHBOARD_DB;
  const base = `/calendars/${encodeURIComponent(conta.agenda_id)}/events`;
  const { results } = await DB.prepare(
    "SELECT a.id, a.tipo, a.texto, a.org_nome, a.due_em, a.concluida, a.excluido, a.origem, g.evento_id, g.hash " +
    "FROM crm_atividade a LEFT JOIN google_evento g ON g.atividade_id = CAST(a.id AS TEXT) " +
    "WHERE (a.user_id = ? OR (a.user_id IS NULL AND a.user_nome = ?)) " +
    `AND a.origem IN (${ORIGENS_TAREFA.map(() => "?").join(",")}) AND a.due_em IS NOT NULL ` +
    "AND a.due_em >= date('now','-7 days') AND a.due_em < date('now','+90 days') " +
    "ORDER BY a.due_em LIMIT 400"
  ).bind(conta.user_id, conta.user_nome || "", ...ORIGENS_TAREFA).all();

  let feitos = 0;
  for (const a of results || []) {
    if (orc.resta <= 0) break;
    const chaveId = String(a.id);
    const eventoId = "tc" + (await sha256hex(chaveId)).slice(0, 30); // id fixo por tarefa: nunca duplica
    try {
      if (a.excluido) {
        if (a.evento_id) {
          orc.resta--;
          await gapi(token, "DELETE", `${base}/${eventoId}`).catch(e => { if (e.status !== 404 && e.status !== 410) throw e; });
          await DB.prepare("DELETE FROM google_evento WHERE atividade_id=?").bind(chaveId).run();
          feitos++;
        }
        continue;
      }
      const h = await sha256hex(JSON.stringify([a.tipo, a.texto, a.org_nome, a.due_em, a.concluida, a.origem]));
      if (a.evento_id && a.hash === h) continue; // nada mudou
      const ev = montarEvento(a);
      orc.resta--;
      if (a.evento_id) {
        try { await gapi(token, "PATCH", `${base}/${eventoId}`, ev); }
        catch (e) { if (e.status === 404) { orc.resta--; await gapi(token, "POST", base, { ...ev, id: eventoId }); } else throw e; }
      } else {
        try { await gapi(token, "POST", base, { ...ev, id: eventoId }); }
        catch (e) { if (e.status === 409) { orc.resta--; await gapi(token, "PATCH", `${base}/${eventoId}`, ev); } else throw e; }
      }
      await DB.prepare(
        "INSERT INTO google_evento (atividade_id,user_id,evento_id,hash,sincronizado_em) VALUES (?,?,?,?,datetime('now')) " +
        "ON CONFLICT(atividade_id) DO UPDATE SET evento_id=excluded.evento_id, hash=excluded.hash, sincronizado_em=excluded.sincronizado_em"
      ).bind(chaveId, conta.user_id, eventoId, h).run();
      feitos++;
    } catch (e) {
      console.warn("gcal tarefa", chaveId, e.status || "", e.message);
      // acesso perdido, API desligada, permissão faltando ou agenda apagada: para e pede para reconectar, com o motivo
      if (e.status === 401 || e.status === 403 || e.status === 404) {
        await marcaReconectar(env, conta.user_id, motivoGoogle(e));
        break;
      }
    }
  }
  return feitos;
}

// ---------- 4) cron: todos os conectados ----------
export async function sincronizarTodos(env) {
  if (!googleConfigurado(env)) return;
  await garantirGoogle(env);
  const { results } = await env.DASHBOARD_DB.prepare("SELECT * FROM google_conta WHERE erro IS NULL AND agenda_id IS NOT NULL").all();
  const orc = { resta: LIMITE_RODADA };
  for (const c of results || []) {
    if (orc.resta <= 1) break;
    try { await sincronizarUsuario(env, c, orc); } catch (e) { console.warn("gcal usuario", c.user_id, e.message); }
  }
}

export async function statusConta(env, userId) {
  if (!googleConfigurado(env)) return { configurado: false, conectado: false };
  await garantirGoogle(env);
  const c = await env.DASHBOARD_DB.prepare("SELECT conectado_em, erro FROM google_conta WHERE user_id=?").bind(userId).first();
  const n = c ? await env.DASHBOARD_DB.prepare("SELECT count(*) n, max(sincronizado_em) ult FROM google_evento WHERE user_id=?").bind(userId).first() : null;
  const [erro, motivo] = String(c?.erro || "").split("|");
  return c ? { configurado: true, conectado: !c.erro, desde: c.conectado_em, erro: erro || null, motivo: motivo || null, eventos: n?.n || 0, ultima: n?.ult || null } : { configurado: true, conectado: false };
}

export async function desconectar(env, userId) {
  await garantirGoogle(env);
  const DB = env.DASHBOARD_DB;
  const c = await DB.prepare("SELECT refresh_token_cifrado FROM google_conta WHERE user_id=?").bind(userId).first();
  if (!c) return;
  try { await formPost("https://oauth2.googleapis.com/revoke", { token: await decifrar(env, c.refresh_token_cifrado) }); } catch {}
  await DB.prepare("DELETE FROM google_conta WHERE user_id=?").bind(userId).run();
  await DB.prepare("DELETE FROM google_evento WHERE user_id=?").bind(userId).run();
}

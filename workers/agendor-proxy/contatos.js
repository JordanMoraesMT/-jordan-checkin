// contatos.js — Contatos das indústrias (agendor-proxy v21, 13/dez/2026)
// Instrução da sessão "Máquina da Íris" (13/12, 22h): o TeamCheck lê e grava na tabela industria_contato do D1
// (fonte única, a mesma que a Juvina usa em conhecimento.js, agenda.js, industria.js e cadastroindustria.js).
//   GET   /api/industria-contatos  (sessão)  → { contatos, areas, admin }  — ativos e inativos (histórico)
//   POST  /api/industria-contatos  (admin)   → cria contato
//   PATCH /api/industria-contatos  (admin)   → { id, acao:"editar", ...campos } desativa a linha antiga e cria a nova
//                                              { id, acao:"desativar" } | { id, acao:"reativar" }
// Regras: nunca apaga (ativo=0); WhatsApp só dígitos com 55; e-mail em minúsculas; sem repetido ativo na mesma
// indústria; a área "Comissões" é só do administrador — o vendedor nem recebe essas linhas do servidor.
// Não cria coluna nova: os INSERTs da Juvina continuam iguais.

export const AREAS = [
  "Coordenação comercial", "Gerência comercial", "Assistente comercial", "Back-office / Cadastro", "Fiscal",
  "Marketing", "Cobrança / Financeiro", "Comissões", "Logística", "Outros",
];
export const AREA_SO_ADMIN = "Comissões";

const sem = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Texto livre antigo → grupo fixo mais parecido. Só para mostrar: o texto gravado não muda.
export function grupoDaArea(txt) {
  const t = sem(txt).trim();
  const exato = AREAS.find(a => sem(a) === t);
  if (exato) return exato;
  if (/comiss/.test(t)) return "Comissões";
  if (/coorden/.test(t)) return "Coordenação comercial";
  if (/gerent|gerenc/.test(t)) return "Gerência comercial";
  if (/assistent/.test(t)) return "Assistente comercial";
  if (/cadastr|back.?office|pedido/.test(t)) return "Back-office / Cadastro";
  if (/fiscal|nf-?e|tribut/.test(t)) return "Fiscal";
  if (/marketing|trade|merchand/.test(t)) return "Marketing";
  if (/financ|cobran|credito|contas a|receber|pagar/.test(t)) return "Cobrança / Financeiro";
  if (/logist|transport|frete|expedi|entrega/.test(t)) return "Logística";
  return "Outros";
}

// WhatsApp: só dígitos; 10 ou 11 dígitos (DDD + número) ganham o 55; menos de 12 depois disso é recusado.
export function normWhats(v) {
  const d = String(v || "").replace(/\D/g, "");
  if (!d) return { ok: true, valor: null };
  const n = (d.length === 10 || d.length === 11) ? "55" + d : d;
  if (n.length < 12) return { ok: false, erro: "WhatsApp incompleto: informe DDD e número (ex.: 65 99212-3170)." };
  if (n.length > 15) return { ok: false, erro: "WhatsApp longo demais." };
  return { ok: true, valor: n };
}
export function normEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  if (!e) return { ok: true, valor: null };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 160) return { ok: false, erro: "E-mail inválido (formato nome@dominio)." };
  return { ok: true, valor: e };
}

const lim = (v, n) => { const s = String(v ?? "").trim(); return s ? s.slice(0, n) : null; };

export async function listar(env, admin) {
  const { results } = await env.DASHBOARD_DB.prepare(
    "SELECT id,industria,area,nome,cargo,email,whatsapp,obs,ativo,registrado_por,criado_em FROM industria_contato ORDER BY industria, ativo DESC, id"
  ).all();
  let contatos = (results || []).map(c => ({ ...c, grupo: grupoDaArea(c.area) }));
  if (!admin) contatos = contatos.filter(c => c.grupo !== AREA_SO_ADMIN);
  return { contatos, areas: admin ? AREAS : AREAS.filter(a => a !== AREA_SO_ADMIN), admin: !!admin };
}

// Valida e monta a linha. areaAntiga: texto livre da linha que está sendo editada (pode ser mantido como está).
async function montar(env, b, ignorarId, areaAntiga) {
  const industria = lim(b.industria, 60);
  const nome = lim(b.nome, 120);
  const area = lim(b.area, 80);
  if (!industria) return { erro: "Escolha a indústria." };
  if (!nome) return { erro: "Informe o nome." };
  if (!area || !(AREAS.includes(area) || (areaAntiga && area === areaAntiga))) return { erro: "Escolha a área." };
  const w = normWhats(b.whatsapp); if (!w.ok) return { erro: w.erro };
  const e = normEmail(b.email); if (!e.ok) return { erro: e.erro };
  if (!w.valor && !e.valor) return { erro: "Informe o WhatsApp ou o e-mail." };
  // Repetido: mesma indústria e mesmo WhatsApp ou e-mail entre os ATIVOS (compara normalizado, inclusive linhas antigas sem 55)
  const { results } = await env.DASHBOARD_DB.prepare(
    "SELECT id,nome,email,whatsapp FROM industria_contato WHERE ativo=1 AND lower(trim(industria))=lower(?)"
  ).bind(industria).all();
  for (const r of results || []) {
    if (ignorarId && Number(r.id) === Number(ignorarId)) continue;
    const rw = normWhats(r.whatsapp).valor || String(r.whatsapp || "").replace(/\D/g, "") || null;
    const re = String(r.email || "").trim().toLowerCase() || null;
    if (w.valor && rw && rw === w.valor) return { erro: `Já existe contato ativo da ${industria} com este WhatsApp: ${r.nome}.` };
    if (e.valor && re && re === e.valor) return { erro: `Já existe contato ativo da ${industria} com este e-mail: ${r.nome}.` };
  }
  return { linha: { industria, area, nome, cargo: lim(b.cargo, 80), email: e.valor, whatsapp: w.valor, obs: lim(b.obs, 500) } };
}

const INS = "INSERT INTO industria_contato (industria,area,nome,cargo,email,whatsapp,obs,ativo,registrado_por) VALUES (?,?,?,?,?,?,?,1,?)";
const vals = (l, quem) => [l.industria, l.area, l.nome, l.cargo, l.email, l.whatsapp, l.obs, quem];

export async function criar(env, b, quem) {
  const m = await montar(env, b, null, null);
  if (m.erro) return { status: 400, body: { ok: false, erro: m.erro } };
  const r = await env.DASHBOARD_DB.prepare(INS).bind(...vals(m.linha, quem)).run();
  return { status: 200, body: { ok: true, id: r.meta?.last_row_id ?? null } };
}

export async function alterar(env, b, quem) {
  const id = Number(b.id);
  if (!id) return { status: 400, body: { ok: false, erro: "id obrigatório" } };
  const DB = env.DASHBOARD_DB;
  const atual = await DB.prepare("SELECT * FROM industria_contato WHERE id=?").bind(id).first();
  if (!atual) return { status: 404, body: { ok: false, erro: "contato não encontrado" } };
  const acao = b.acao || "editar";
  if (acao === "desativar") {
    await DB.prepare("UPDATE industria_contato SET ativo=0 WHERE id=?").bind(id).run();
    return { status: 200, body: { ok: true } };
  }
  if (acao === "reativar") {
    if (atual.ativo) return { status: 200, body: { ok: true } };
    const m = await montar(env, { ...atual }, id, atual.area); // confere repetido antes de voltar
    if (m.erro) return { status: 400, body: { ok: false, erro: m.erro } };
    await DB.prepare("UPDATE industria_contato SET ativo=1 WHERE id=?").bind(id).run();
    return { status: 200, body: { ok: true } };
  }
  if (acao !== "editar") return { status: 400, body: { ok: false, erro: "ação desconhecida" } };
  if (!atual.ativo) return { status: 400, body: { ok: false, erro: "Este contato já está inativo. Reative antes de editar." } };
  const m = await montar(env, { industria: atual.industria, ...b }, id, atual.area);
  if (m.erro) return { status: 400, body: { ok: false, erro: m.erro } };
  // Histórico: a linha antiga fica inativa e a nova entra no lugar (mesma transação)
  const res = await DB.batch([
    DB.prepare("UPDATE industria_contato SET ativo=0 WHERE id=? AND ativo=1").bind(id),
    DB.prepare(INS).bind(...vals(m.linha, quem)),
  ]);
  return { status: 200, body: { ok: true, id: res[1]?.meta?.last_row_id ?? null } };
}

// TeamCheck v152 — PONTO: cliente da API (agendor-proxy /api/ponto/*) e fila offline.
// Hora oficial = a do servidor. Sem internet: a marcação fica na fila deste aparelho com a hora do aparelho,
// vai marcada como "offline" quando a rede voltar (a empresa confere). GPS é tentado, mas nunca bloqueia.
import { API, sL, sS, sessaoAtualPonto } from "./lib";
import { feriadoDe as feriadoDeCom } from "./shared/feriados.js";

const FILA = "jc:ponto-fila";
// v153: feriados = lista única (src/shared/feriados.js, igual ao Dashboard) + feriados extras do cadastro do Dashboard
export const feriadoDe = feriadoDeCom([]);
export const feriadoDeDados = (d) => feriadoDeCom((d && d.feriados_extras) || []);
// parâmetros da apuração a partir da resposta de /api/ponto/dados (férias, início do controle, feriados extras)
export const paramsApuracao = (d) => ({ marcacoes: d.marcacoes, ajustes: d.ajustes, abonos: d.abonos, escalas: d.escalas, escalaMes: d.escala_mes,
  feriadoDe: feriadoDeDados(d), ferias: d.ferias || [], inicio: (d.inicio && d.inicio.data) || null });

async function req(path, { method = "GET", body = null } = {}) {
  const tok = sessaoAtualPonto();
  const r = await fetch(`${API}${path}`, { method, cache: "no-store", headers: { "X-Session": tok, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let d = null; try { d = await r.json(); } catch {}
  if (!r.ok || !d || d.ok === false) { const e = new Error((d && (d.erro || d.error)) || `Erro ${r.status}`); e.status = r.status; throw e; }
  return d;
}
export const pontoDados = (userId, de, ate) => req(`/api/ponto/dados?user_id=${userId || ""}&de=${de}&ate=${ate}`);
export const pontoComprovantes = () => req("/api/ponto/comprovantes");
export const pontoSolicitar = (b) => req("/api/ponto/solicitacao", { method: "POST", body: b });
export const pontoCiencia = (b) => req("/api/ponto/ciencia", { method: "POST", body: b });
export const pontoAnexo = (k) => req(`/api/ponto/anexo?k=${encodeURIComponent(k)}`);
export const pontoAjuste = (b) => req("/api/ponto/ajuste", { method: "POST", body: b });
export const pontoAbono = (b) => req("/api/ponto/abono", { method: "POST", body: b });
export const pontoAbonoCancelar = (id) => req("/api/ponto/abono-cancelar", { method: "POST", body: { id } });
export const pontoEscalaMes = (b) => req("/api/ponto/escala-mes", { method: "POST", body: b });
export const pontoEscalaMesCancelar = (id) => req("/api/ponto/escala-mes-cancelar", { method: "POST", body: { id } });
export const pontoSolicitacoes = () => req("/api/ponto/solicitacoes");
export const pontoResponder = (b) => req("/api/ponto/solicitacao-responder", { method: "POST", body: b });
export const pontoInicio = (b) => req("/api/ponto/inicio", { method: "POST", body: b });
export const pontoConcordancia = (b) => req("/api/ponto/escala-mes-concordancia", { method: "POST", body: b });

// GPS em até 8 s; sem permissão ou sem sinal → null (a marcação segue "sem localização")
export function gpsRapido() {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    let feito = false; const fim = (v) => { if (!feito) { feito = true; ok(v); } };
    setTimeout(() => fim(null), 8000);
    try { navigator.geolocation.getCurrentPosition((p) => fim({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) }), () => fim(null), { enableHighAccuracy: true, timeout: 7500, maximumAge: 60000 }); } catch { fim(null); }
  });
}

const novoId = () => { try { return crypto.randomUUID(); } catch { return Date.now().toString(36) + Math.random().toString(36).slice(2); } };
export const filaPonto = () => sL(FILA, []);
const gravaFila = (l) => sS(FILA, l);

// marca agora. Devolve { marcacao } (do servidor) ou { pendente } (ficou na fila offline).
export async function marcarPonto(tipo, user) {
  const item = { client_id: novoId(), tipo, ts_aparelho: new Date().toISOString(), user_id: user?.id || null };
  const g = await gpsRapido(); if (g) Object.assign(item, g);
  try {
    const d = await req("/api/ponto/marcar", { method: "POST", body: { ...item, offline: false } });
    return { marcacao: d.marcacao };
  } catch (e) {
    if (e.status) throw e; // o servidor respondeu com erro (ex.: ainda não liberado) — não guarda
    gravaFila([...filaPonto(), { ...item, offline: true }]);
    return { pendente: { ...item, offline: true } };
  }
}
// reenvia a fila (ao abrir o app, ao voltar a rede e de tempos em tempos)
let _enviando = false;
export async function enviarFilaPonto() {
  if (_enviando) return { ok: 0, falha: 0 };
  _enviando = true; let ok = 0, falha = 0;
  try {
    for (const it of filaPonto()) {
      try { await req("/api/ponto/marcar", { method: "POST", body: it }); gravaFila(filaPonto().filter((x) => x.client_id !== it.client_id)); ok++; }
      catch (e) { falha++; if (!e.status || e.status === 401 || e.status === 503) break; if (e.status === 400) gravaFila(filaPonto().map((x) => x.client_id === it.client_id ? { ...x, erro: e.message } : x)); }
    }
  } finally { _enviando = false; }
  return { ok, falha };
}
export function ligarReenvioPonto() {
  const f = () => { if (filaPonto().length) enviarFilaPonto().catch(() => {}); };
  window.addEventListener("online", f); const iv = setInterval(f, 60000); f();
  return () => { window.removeEventListener("online", f); clearInterval(iv); };
}

// foto do atestado: reduz para no máx. 1280 px, JPEG ~70% (cabe no limite do servidor)
export function reduzirFoto(file) {
  return new Promise((ok, erro) => {
    if (!file) return ok(null);
    if (file.type === "application/pdf") { if (file.size > 1000000) return erro(new Error("PDF maior que 1 MB")); const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => erro(new Error("não li o arquivo")); fr.readAsDataURL(file); return; }
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.7)); };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error("não consegui abrir a foto")); };
    img.src = url;
  });
}

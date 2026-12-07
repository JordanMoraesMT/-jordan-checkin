// v143 — Gravação do atendimento do vendedor, COM AVISO (instrução da sessão "Juvina — Inventário e Retomada", 06/12/2026).
// Quem transcreve e avalia é a Juvina (juvina.jordanmt.com/atendimento/*). O TeamCheck só grava, do check-in ao check-out,
// depois de o vendedor marcar que avisou o cliente. Regras:
//  • só grava com a função ligada na Juvina (/atendimento/situacao → ligado) e com a caixa do aviso marcada;
//  • grava em partes de 60 s, cada uma um arquivo completo (fecha e reabre o MediaRecorder);
//  • as partes vão para uma fila no IndexedDB do aparelho e são APAGADAS assim que a Juvina recebe;
//    sem internet, ficam na fila até a rede voltar; o /fim só vai depois da última parte;
//  • nada de nota ou resumo para o vendedor; o áudio não fica no aparelho depois de enviado.
export const JUVINA = "https://juvina.jordanmt.com";
// 60 s por parte (o teste local encurta com localStorage "jc:gravParteMs"; nunca menos de 2 s)
const PARTE_MS = (() => { try { const v = +localStorage.getItem("jc:gravParteMs"); return v >= 2000 ? v : 60 * 1000; } catch { return 60 * 1000; } })();
const MAX_PARTES = 180;
const MAX_TENT = 3;
const CHAVE_LS = "jc:gravacao";

// ---------- IndexedDB (fila) ----------
let _db = null;
function db() {
  if (_db) return _db;
  _db = new Promise((ok, erro) => {
    try {
      const r = indexedDB.open("jc-gravacao", 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("partes")) d.createObjectStore("partes"); if (!d.objectStoreNames.contains("fins")) d.createObjectStore("fins"); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    } catch (e) { erro(e); }
  });
  return _db;
}
async function op(store, modo, fn) {
  const d = await db();
  return new Promise((ok, erro) => { const t = d.transaction(store, modo); const s = t.objectStore(store); const r = fn(s); t.oncomplete = () => ok(r && "result" in r ? r.result : undefined); t.onerror = () => erro(t.error); t.onabort = () => erro(t.error); });
}
const put = (store, k, v) => op(store, "readwrite", s => s.put(v, k));
const del = (store, k) => op(store, "readwrite", s => s.delete(k));
const todas = async (store) => { const d = await db(); return new Promise((ok, erro) => { const out = []; const t = d.transaction(store, "readonly"); const c = t.objectStore(store).openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push({ k: cur.key, v: cur.value }); cur.continue(); } }; t.oncomplete = () => ok(out); t.onerror = () => erro(t.error); }); };
const chaveParte = (id, n) => `${id}:${String(n).padStart(4, "0")}`;

// ---------- estado observável ----------
let st = { fase: "ocioso", id: null, n: 0, inicio: 0, erro: "", fila: 0, aviso: "", chave: null };
const ouvintes = new Set();
const emite = (p) => { st = { ...st, ...p }; ouvintes.forEach(f => { try { f(st); } catch {} }); };
export const estado = () => st;
export const ouvir = (f) => { ouvintes.add(f); return () => ouvintes.delete(f); };

const salvaLS = () => { try { if (st.fase === "gravando" && st.id) localStorage.setItem(CHAVE_LS, JSON.stringify({ id: st.id, n: st.n, chave: st.chave, tok: _tok })); else localStorage.removeItem(CHAVE_LS); } catch {} };
export const gravacaoInterrompida = () => { try { return JSON.parse(localStorage.getItem(CHAVE_LS) || "null"); } catch { return null; } };

// ---------- API da Juvina ----------
const H = (tok, extra = {}) => ({ "X-Session": tok, ...extra });
export async function situacao(tok) {
  try { const r = await fetch(`${JUVINA}/atendimento/situacao`, { headers: H(tok), cache: "no-store" }); if (!r.ok) return null; return await r.json(); } catch { return null; }
}

// ---------- gravação ----------
let _tok = "", _stream = null, _rec = null, _timer = null, _wake = null, _mime = "", _parando = false;
function escolheMime() {
  const MR = window.MediaRecorder; if (!MR) return null;
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2"]) { try { if (MR.isTypeSupported(m)) return m; } catch {} }
  return "";
}
async function pedeTelaLigada() { try { if ("wakeLock" in navigator && document.visibilityState === "visible") { _wake = await navigator.wakeLock.request("screen"); _wake.addEventListener?.("release", () => { _wake = null; }); } } catch { _wake = null; } }
function soltaTela() { try { _wake?.release?.(); } catch {} _wake = null; }
function soltaMicrofone() { try { _stream?.getTracks().forEach(t => t.stop()); } catch {} _stream = null; }

function novaParte() {
  if (!_stream) return;
  const partes = [];
  let rec;
  try { rec = _mime ? new MediaRecorder(_stream, { mimeType: _mime }) : new MediaRecorder(_stream); } catch (e) { emite({ erro: "O gravador do aparelho falhou: " + (e?.message || e) }); return; }
  _rec = rec;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) partes.push(e.data); };
  rec.onstop = async () => {
    const tipo = (rec.mimeType || _mime || "audio/webm").split(";")[0];
    const blob = new Blob(partes, { type: tipo });
    if (blob.size && st.id) {
      const n = st.n + 1;
      emite({ n }); salvaLS();
      try { await put("partes", chaveParte(st.id, n), { id: st.id, n, blob, tok: _tok, tent: 0 }); } catch {}
      processaFila();
    }
    if (!_parando && st.fase === "gravando" && st.n < MAX_PARTES) novaParte();
    else if (st.n >= MAX_PARTES && !_parando) parar();
  };
  rec.start();
  clearTimeout(_timer);
  _timer = setTimeout(() => { try { if (rec.state !== "inactive") rec.stop(); } catch {} }, PARTE_MS);
}

// Começa (ou retoma, depois de recarregar a página na mesma visita) a gravação.
export async function iniciar(tok, { cnpj, cliente, checkinId, chave, retomar = null }) {
  if (st.fase === "gravando" || st.fase === "iniciando") return;
  _tok = tok; _parando = false;
  const mime = escolheMime();
  if (mime === null || !navigator.mediaDevices?.getUserMedia) { emite({ fase: "erro", erro: "Este navegador não grava áudio. A visita segue normal, sem gravar." }); return; }
  _mime = mime;
  emite({ fase: "iniciando", erro: "" });
  let id = retomar?.id || null, n = retomar?.n || 0;
  if (!id) {
    try {
      const r = await fetch(`${JUVINA}/atendimento/iniciar`, { method: "POST", headers: H(tok, { "Content-Type": "application/json" }), body: JSON.stringify({ cliente_avisado: true, cnpj, cliente, checkin_id: checkinId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.id) { emite({ fase: "erro", erro: d.erro || `A Juvina não abriu a gravação (${r.status}). A visita segue normal.` }); return; }
      id = d.id;
    } catch { emite({ fase: "erro", erro: "Sem internet para abrir a gravação. A visita segue normal, sem gravar." }); return; }
  }
  try { _stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) {
    // a gravação foi aberta na Juvina mas o microfone não liberou: encerra para não ficar pendurada
    if (!retomar) { try { await put("fins", String(id), { id, tok }); } catch {} processaFila(); }
    emite({ fase: "erro", erro: "O microfone não foi liberado. A visita segue normal, sem gravar." }); return;
  }
  emite({ fase: "gravando", id, n, inicio: retomar?.inicio || Date.now(), chave });
  salvaLS();
  pedeTelaLigada();
  novaParte();
}

// Para: fecha a última parte, solta o microfone e a tela, e põe o /fim na fila (vai depois da última parte).
export function parar() {
  if (st.fase !== "gravando") return;
  _parando = true;
  clearTimeout(_timer);
  const id = st.id, tok = _tok;
  const fecha = async () => {
    soltaMicrofone(); soltaTela();
    try { await put("fins", String(id), { id, tok }); } catch {}
    emite({ fase: "encerrado" }); salvaLS();
    processaFila();
  };
  try {
    if (_rec && _rec.state !== "inactive") { const r = _rec; const antigo = r.onstop; r.onstop = async (e) => { await antigo?.(e); fecha(); }; r.stop(); }
    else fecha();
  } catch { fecha(); }
}

// Encerra uma gravação que ficou aberta (página recarregada e a visita já acabou).
export async function encerrarInterrompida(salvo) {
  if (!salvo?.id) return;
  try { await put("fins", String(salvo.id), { id: salvo.id, tok: salvo.tok || _tok }); } catch {}
  try { localStorage.removeItem(CHAVE_LS); } catch {}
  processaFila();
}

// ---------- fila ----------
let _proc = false;
export async function processaFila() {
  if (_proc) return; _proc = true;
  try {
    for (;;) {
      let partes = [];
      try { partes = (await todas("partes")).sort((a, b) => String(a.k).localeCompare(String(b.k))); } catch { break; }
      emite({ fila: partes.length });
      if (!partes.length) break;
      if (typeof navigator !== "undefined" && navigator.onLine === false) break;
      const { k, v } = partes[0];
      let r = null;
      try { r = await fetch(`${JUVINA}/atendimento/parte?id=${encodeURIComponent(v.id)}&n=${v.n}`, { method: "POST", headers: H(v.tok, { "Content-Type": v.blob.type || "application/octet-stream" }), body: v.blob }); }
      catch { break; } // sem rede: tenta quando voltar
      if (r.ok || [400, 403, 404, 413].includes(r.status)) { await del("partes", k).catch(() => {}); continue; } // recebida, ou recusada de vez (o áudio não fica no aparelho)
      if (r.status === 401) { emite({ erro: "Sessão vencida: entre de novo no TeamCheck para terminar de enviar a gravação." }); break; }
      const tent = (v.tent || 0) + 1; // 502 ou outro erro: até 3 tentativas
      if (tent >= MAX_TENT) await del("partes", k).catch(() => {});
      else { await put("partes", k, { ...v, tent }).catch(() => {}); await new Promise(ok => setTimeout(ok, 2000 * tent)); }
    }
    // /fim só das gravações que não têm mais parte na fila
    let fins = [], partes = [];
    try { fins = await todas("fins"); partes = await todas("partes"); } catch {}
    for (const { k, v } of fins) {
      if (partes.some(p => String(p.v.id) === String(v.id))) continue;
      if (st.fase === "gravando" && String(st.id) === String(v.id)) continue;
      try {
        const r = await fetch(`${JUVINA}/atendimento/fim`, { method: "POST", headers: H(v.tok, { "Content-Type": "application/json" }), body: JSON.stringify({ id: v.id }) });
        if (r.ok || [400, 403, 404].includes(r.status)) await del("fins", k).catch(() => {});
      } catch { break; }
    }
    try { emite({ fila: (await todas("partes")).length }); } catch {}
  } finally { _proc = false; }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => processaFila());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { if (st.fase === "gravando" && !_wake) pedeTelaLigada(); processaFila(); }
    else if (st.fase === "gravando") emite({ segundoPlano: true });
  });
  setTimeout(() => processaFila(), 3000);
}

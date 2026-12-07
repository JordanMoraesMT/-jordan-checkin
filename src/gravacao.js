// v144 — Gravação do atendimento do vendedor NO AUTOMÁTICO, com aviso (instrução da sessão "Juvina — Inventário e Retomada",
// versão 2 de 06/12/2026, 21h20). Quem transcreve e avalia é a Juvina (juvina.jordanmt.com/atendimento/*).
// O TeamCheck só grava, do check-in ao check-out. Regras:
//  • só grava com a função ligada na Juvina (/atendimento/situacao → ligado) e dentro de um check-in;
//  • começa sozinha no check-in e para sozinha no check-out; "Cliente não quer" cancela (/atendimento/cancelar);
//  • nada escondido: o selo vermelho fica visível em todas as telas enquanto grava;
//  • grava em partes de 60 s, cada uma um arquivo completo (fecha e reabre o MediaRecorder);
//  • as partes vão para uma fila no IndexedDB do aparelho e são APAGADAS assim que a Juvina recebe;
//    sem internet, ficam na fila até a rede voltar; o /fim só vai depois da última parte;
//  • se a tela sai do TeamCheck e o aparelho pausa o microfone, ao voltar fecha a parte e reabre, continuando a numeração;
//  • nada de nota ou resumo para o vendedor; o áudio não fica no aparelho depois de enviado.
export const JUVINA = "https://juvina.jordanmt.com";
// 60 s por parte (o teste local encurta com localStorage "jc:gravParteMs"; nunca menos de 2 s)
const PARTE_MS = (() => { try { const v = +localStorage.getItem("jc:gravParteMs"); return v >= 2000 ? v : 60 * 1000; } catch { return 60 * 1000; } })();
export const MAX_PARTES = 180; // 3 h, o limite da Juvina
const MAX_TENT = 3;
// v146: qualidade de voz (32 kbps) em vez dos ~128 kbps padrão do navegador: ~14 MB por hora de visita, e não ~55 MB
const BITS = 32000;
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
// fase: ocioso | iniciando | gravando | encerrado | cancelado | erro
let st = { fase: "ocioso", id: null, n: 0, inicio: 0, erro: "", fila: 0, chave: null, pausa: null };
const ouvintes = new Set();
const emite = (p) => { st = { ...st, ...p }; ouvintes.forEach(f => { try { f(st); } catch {} }); };
export const estado = () => st;
export const ouvir = (f) => { ouvintes.add(f); return () => ouvintes.delete(f); };

const salvaLS = () => { try { if (st.fase === "gravando" && st.id) localStorage.setItem(CHAVE_LS, JSON.stringify({ id: st.id, n: st.n, chave: st.chave, inicio: st.inicio, tok: _tok })); else localStorage.removeItem(CHAVE_LS); } catch {} };
export const gravacaoInterrompida = () => { try { return JSON.parse(localStorage.getItem(CHAVE_LS) || "null"); } catch { return null; } };

// ---------- API da Juvina ----------
const H = (tok, extra = {}) => ({ "X-Session": tok, ...extra });
export async function situacao(tok) {
  try { const r = await fetch(`${JUVINA}/atendimento/situacao`, { headers: H(tok), cache: "no-store" }); if (!r.ok) return null; return await r.json(); } catch { return null; }
}

// ---------- gravação ----------
let _tok = "", _stream = null, _rec = null, _timer = null, _wake = null, _mime = "";
let _parando = false, _segura = false, _descarta = false, _reabrindo = false;
let _oculta = 0, _pausouEm = null; // quando a tela saiu do TeamCheck; quando o microfone parou com a tela fora
function escolheMime() {
  const MR = window.MediaRecorder; if (!MR) return null;
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2"]) { try { if (MR.isTypeSupported(m)) return m; } catch {} }
  return "";
}
async function pedeTelaLigada() { try { if (!_wake && "wakeLock" in navigator && document.visibilityState === "visible") { _wake = await navigator.wakeLock.request("screen"); _wake.addEventListener?.("release", () => { _wake = null; }); } } catch { _wake = null; } }
function soltaTela() { try { _wake?.release?.(); } catch {} _wake = null; }
function soltaMicrofone() { try { _stream?.getTracks().forEach(t => { t.onmute = t.onended = null; t.stop(); }); } catch {} _stream = null; }
const abreMicrofone = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });

// Vigia o microfone: com a tela fora do TeamCheck o sistema pode pausá-lo (mute) ou encerrá-lo (ended)
function vigia(stream) {
  const tr = stream?.getAudioTracks?.()[0]; if (!tr) return;
  tr.onmute = () => { if (document.visibilityState !== "visible" && _pausouEm == null) _pausouEm = Date.now(); };
  tr.onended = () => {
    if (st.fase !== "gravando" || _parando) return;
    if (document.visibilityState !== "visible") { if (_pausouEm == null) _pausouEm = Date.now(); }
    else reabre(null); // perdeu o microfone com a tela na frente (ligação, outro app): tenta reabrir já
  };
}

function novaParte() {
  if (!_stream) return;
  const pedacos = [];
  let rec;
  try { rec = new MediaRecorder(_stream, _mime ? { mimeType: _mime, audioBitsPerSecond: BITS } : { audioBitsPerSecond: BITS }); } catch (e) { emite({ erro: "O gravador do aparelho falhou: " + (e?.message || e) }); return; }
  _rec = rec;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) pedacos.push(e.data); };
  rec._fim = new Promise(fim => {
    rec.onstop = async () => {
      let guarda = null;
      if (!_descarta) {
        const tipo = (rec.mimeType || _mime || "audio/webm").split(";")[0];
        const blob = new Blob(pedacos, { type: tipo });
        if (blob.size && st.id) { const n = st.n + 1; emite({ n }); salvaLS(); guarda = { id: st.id, n, blob, tok: _tok, tent: 0 }; }
      }
      // v146: abre a parte seguinte ANTES de guardar esta (menos buraco entre partes; e a tela que volta
      // nesse instante não confunde a troca de parte com uma pausa do aparelho)
      const segue = !_parando && !_segura && st.fase === "gravando" && st.n < MAX_PARTES;
      if (segue) novaParte();
      if (guarda) { try { await put("partes", chaveParte(guarda.id, guarda.n), guarda); } catch {} processaFila(); }
      fim();
      if (!segue && st.n >= MAX_PARTES && !_parando) parar();
    };
  });
  try { rec.start(); } catch (e) { emite({ erro: "O gravador do aparelho falhou: " + (e?.message || e) }); return; }
  clearTimeout(_timer);
  _timer = setTimeout(() => { try { if (rec.state !== "inactive") rec.stop(); } catch {} }, PARTE_MS);
}
// Fecha a parte atual (vai para a fila) sem abrir outra
async function fechaParte() {
  clearTimeout(_timer);
  const r = _rec;
  if (r && r.state !== "inactive") { _segura = true; try { r.stop(); } catch {} await r._fim; _segura = false; }
}

// Tela voltou (ou o microfone caiu): fecha a parte, reabre o microfone e continua a numeração
async function reabre(fora) {
  if (_reabrindo || st.fase !== "gravando") return;
  _reabrindo = true;
  try {
    await fechaParte();
    soltaMicrofone();
    try { _stream = await abreMicrofone(); vigia(_stream); novaParte(); emite({ pausa: { quando: Date.now(), fora, voltou: true } }); }
    catch { emite({ pausa: { quando: Date.now(), fora, voltou: false }, erro: "O microfone não voltou. Toque em \"Voltar a gravar\"." }); }
  } finally { _reabrindo = false; }
}
export const voltarAGravar = () => reabre(null);

// Começa a gravação no check-in. A Juvina devolve o mesmo id se o mesmo check-in chamar de novo
// (rede, tela recarregada): aí a numeração continua de onde o aparelho parou.
export async function iniciar(tok, { cnpj, cliente, checkinId, chave }) {
  if (st.fase === "gravando" || st.fase === "iniciando") return;
  _tok = tok; _parando = false; _descarta = false; _pausouEm = null;
  const mime = escolheMime();
  if (mime === null || !navigator.mediaDevices?.getUserMedia) { emite({ fase: "erro", chave, erro: "Este navegador não grava áudio." }); return; }
  _mime = mime;
  emite({ fase: "iniciando", chave, erro: "", pausa: null });
  let id = null, ja = false;
  try {
    const r = await fetch(`${JUVINA}/atendimento/iniciar`, { method: "POST", headers: H(tok, { "Content-Type": "application/json" }), body: JSON.stringify({ modo: "automatico", checkin_id: checkinId, cnpj, cliente }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 403) { emite({ fase: "ocioso", chave: null }); return; } // função desligada: não grava
    if (!r.ok || !d.id) { emite({ fase: "erro", erro: d.erro || `A Juvina não abriu a gravação (${r.status}).` }); return; }
    id = d.id; ja = !!d.ja_gravando;
  } catch { emite({ fase: "erro", erro: "Sem internet para abrir a gravação." }); return; }
  // "Cliente não quer" ou check-out enquanto abria: cancela/encerra e não liga o microfone
  if (st.fase !== "iniciando" || st.chave !== chave) { try { await put("fins", String(id), { id, tok, acao: st.fase === "cancelado" ? "cancelar" : undefined }); } catch {} processaFila(); return; }
  const salvo = gravacaoInterrompida();
  const cont = salvo && String(salvo.id) === String(id) ? salvo : null;
  try { _stream = await abreMicrofone(); }
  catch {
    // a gravação foi aberta na Juvina mas o microfone não liberou: encerra para não ficar pendurada (só se for nova)
    if (!ja) { try { await put("fins", String(id), { id, tok }); } catch {} processaFila(); }
    emite({ fase: "erro", erro: "O microfone não foi liberado." }); return;
  }
  if (st.fase !== "iniciando" || st.chave !== chave) { soltaMicrofone(); try { await put("fins", String(id), { id, tok, acao: st.fase === "cancelado" ? "cancelar" : undefined }); } catch {} processaFila(); return; }
  vigia(_stream);
  emite({ fase: "gravando", id, n: cont?.n || 0, inicio: cont?.inicio || Date.now(), chave });
  salvaLS();
  pedeTelaLigada();
  novaParte();
}

// Check-out: fecha a última parte, solta o microfone e a tela, e põe o /fim na fila (vai depois da última parte).
export async function parar() {
  if (st.fase === "iniciando") { emite({ fase: "encerrado" }); return; } // check-out antes de o microfone abrir
  if (st.fase !== "gravando") return;
  _parando = true;
  const id = st.id, tok = _tok;
  try { await fechaParte(); } catch {}
  soltaMicrofone(); soltaTela();
  try { await put("fins", String(id), { id, tok }); } catch {}
  emite({ fase: "encerrado", pausa: null }); salvaLS();
  processaFila();
}

// "Cliente não quer": descarta a parte atual, apaga da fila o que não foi enviado e pede à Juvina para cancelar
// (ela apaga o texto já transcrito). Não grava mais nesta visita.
export async function cancelar() {
  if (st.fase !== "gravando" && st.fase !== "iniciando") return;
  const id = st.id, tok = _tok;
  _parando = true; _descarta = true;
  try { await fechaParte(); } catch {}
  soltaMicrofone(); soltaTela();
  emite({ fase: "cancelado", pausa: null }); salvaLS();
  if (id != null) {
    try { for (const { k, v } of await todas("partes")) if (String(v.id) === String(id)) await del("partes", k); } catch {}
    try { await put("fins", String(id), { id, tok, acao: "cancelar" }); } catch {}
  }
  _descarta = false;
  processaFila();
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
      if (r.ok || [400, 404, 413].includes(r.status)) { await del("partes", k).catch(() => {}); continue; } // recebida, ou recusada de vez (o áudio não fica no aparelho)
      if (r.status === 403) { // função desligada no meio da visita: para de gravar e descarta o resto
        await del("partes", k).catch(() => {});
        if (st.fase === "gravando" && String(st.id) === String(v.id)) parar();
        continue;
      }
      if (r.status === 401) { emite({ erro: "Sessão vencida: entre de novo no TeamCheck para terminar de enviar a gravação." }); break; }
      const tent = (v.tent || 0) + 1; // 502 (transcrição falhou) ou outro erro: até 3 tentativas
      if (tent >= MAX_TENT) await del("partes", k).catch(() => {});
      else { await put("partes", k, { ...v, tent }).catch(() => {}); await new Promise(ok => setTimeout(ok, 2000 * tent)); }
    }
    // /fim (ou /cancelar) só das gravações que não têm mais parte na fila
    let fins = [], partes = [];
    try { fins = await todas("fins"); partes = await todas("partes"); } catch {}
    for (const { k, v } of fins) {
      const cancela = v.acao === "cancelar";
      if (!cancela && partes.some(p => String(p.v.id) === String(v.id))) continue;
      if (!cancela && st.fase === "gravando" && String(st.id) === String(v.id)) continue;
      try {
        const r = await fetch(`${JUVINA}/atendimento/${cancela ? "cancelar" : "fim"}`, { method: "POST", headers: H(v.tok, { "Content-Type": "application/json" }), body: JSON.stringify({ id: v.id }) });
        if (r.ok || [400, 403, 404].includes(r.status)) await del("fins", k).catch(() => {});
      } catch { break; }
    }
    try { emite({ fila: (await todas("partes")).length }); } catch {}
  } finally { _proc = false; }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => processaFila());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (st.fase === "gravando") { _oculta = Date.now(); _pausouEm = null; } return; }
    // voltou para o TeamCheck
    if (st.fase === "gravando") {
      pedeTelaLigada();
      const tr = _stream?.getAudioTracks?.()[0];
      const parou = _pausouEm != null || !tr || tr.readyState !== "live" || tr.muted || !_rec || _rec.state !== "recording";
      const fora = _pausouEm != null && _oculta ? Math.max(0, Math.round((_pausouEm - _oculta) / 1000)) : null;
      _pausouEm = null;
      if (parou) reabre(fora);
    }
    processaFila();
  });
  setTimeout(() => processaFila(), 3000);
}

// TeamCheck v137 — barra do topo igual à do Dashboard v377 (INSTRUCAO_TEAMCHECK_design_enterprise_e_celular.md).
// Computador (>1024): logo oficial 148×36, grupos Campo · CRM · Gestão · Sistema como listas suspensas com "Recentes",
// Íris, tema, usuário e Sair à direita. Tablet (641–1024): a mesma barra numa linha só, sem o atalho da Íris e sem a palavra "Sair".
// Celular (≤640): logo + Menu (painel com a largura da tela − 24 px) e, embaixo, a barra de atalhos (BarraCelular).
import { useState, useEffect, useRef } from "react";
import { ChevronDown, ExternalLink, Sun, Moon, LogOut, Plus, RefreshCw } from "lucide-react";

const REC_KEY = "jc:navRecentes";
const lerRecentes = () => { try { return JSON.parse(localStorage.getItem(REC_KEY) || "{}") || {}; } catch { return {}; } };
const horaRec = t => { const d = new Date(t), h = new Date();
  return d.toDateString() === h.toDateString() ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };
export const guardarRecente = (grupo, id) => { const r = lerRecentes(); const l = (r[grupo] || []).filter(x => x.id !== id); l.unshift({ id, t: Date.now() }); r[grupo] = l.slice(0, 3);
  try { localStorage.setItem(REC_KEY, JSON.stringify(r)); } catch {} return r; };

function Item({ it, atual, onIr, extra }) {
  if (it.externo) return <a role="menuitem" className="tb-item" data-nav={it.id} href="#" onClick={e => { e.preventDefault(); onIr(it); }}>
    <span style={{ flex: 1, textAlign: "left" }}>{it.l}</span><ExternalLink size={13} strokeWidth={1.8} style={{ color: "var(--text-muted)" }} />{extra}</a>;
  return <button type="button" role="menuitem" className={"tb-item" + (atual ? " tb-atual" : "")} data-nav={it.id} aria-current={atual ? "page" : undefined} onClick={() => onIr(it)}>
    <span style={{ flex: 1, textAlign: "left" }}>{it.l}</span>{it.admin && <span className="tb-tag">admin</span>}{extra}</button>;
}

// painel do celular: todos os itens à vista, separados por grupo, com tema / usuário / Sair no fim
export function PainelMenu({ grupos, tab, onIr, baixo, rodape, onFechar }) {
  return <div className="tb-veu" onMouseDown={e => { if (e.target === e.currentTarget) { e.stopPropagation(); onFechar && onFechar(); } }}>
  <div className={"tb-lista tb-painel" + (baixo ? " tb-painel-baixo" : "")} role="menu" aria-label="Menu">
    {grupos.map(g => <div key={g.grp}>
      <div className="tb-sec">{g.grp}</div>
      {g.itens.map(it => <Item key={it.id} it={it} atual={!it.externo && it.id === tab} onIr={onIr} />)}
    </div>)}
    {rodape}
  </div></div>;
}

export function TopBar({ grupos, tab, onIr, isAdmin, nome, tema, trocarTema, sair, saindo, onNovo, onSync, syncing, syncTitulo, syncErro, onIris, menuMob, setMenuMob, rodapeMenu }) {
  const [aberto, setAberto] = useState(null);
  const [rec, setRec] = useState(lerRecentes);
  const ref = useRef(null); const gat = useRef({});
  useEffect(() => { const fora = e => { if (ref.current && !ref.current.contains(e.target)) { setAberto(null); if (menuMob === "topo") setMenuMob(null); } };
    document.addEventListener("mousedown", fora); return () => document.removeEventListener("mousedown", fora); }, [menuMob, setMenuMob]);
  const grupoAtual = grupos.findIndex(g => g.itens.some(it => it.id === tab));
  const ir = (g, it) => { setAberto(null); setMenuMob(null); onIr(it); if (g && g.recentes && !it.externo) setRec(guardarRecente(g.grp, it.id)); };
  const tecla = (e, gi) => { const itens = [...document.querySelectorAll(`[data-grupo="${gi}"] [role=menuitem]`)]; const i = itens.indexOf(document.activeElement);
    if (e.key === "Escape") { setAberto(null); gat.current[gi] && gat.current[gi].focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); if (aberto !== gi) { setAberto(gi); setTimeout(() => { const l = [...document.querySelectorAll(`[data-grupo="${gi}"] [role=menuitem]`)]; l[0] && l[0].focus(); }, 0); } else (itens[i + 1] || itens[0])?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); (itens[i - 1] || itens[itens.length - 1])?.focus(); }
    else if (e.key === "Tab") setAberto(null); };
  return (
    <header ref={ref} className="tb" data-topbar>
      <button type="button" className="tb-logo" onClick={() => ir(null, { id: "pdvs" })} title="Início" aria-label="Jordan — ir para PDVs">
        <img src="/logo-jordan.png" alt="Jordan" />
      </button>
      <nav className="tb-grupos" aria-label="Menu principal">
        {grupos.map((g, gi) => {
          const r = g.recentes ? (rec[g.grp] || []).map(x => ({ x, it: g.itens.find(i => i.id === x.id) })).filter(o => o.it) : [];
          return <div key={g.grp} data-grupo={gi} style={{ position: "relative" }} onKeyDown={e => tecla(e, gi)}>
            <button type="button" ref={el => { gat.current[gi] = el; }} className={"tb-gat" + (grupoAtual === gi ? " tb-ativo" : "")} aria-haspopup="menu" aria-expanded={aberto === gi}
              onClick={() => setAberto(a => a === gi ? null : gi)}>{g.grp}<ChevronDown size={14} strokeWidth={2} style={{ opacity: .85 }} /></button>
            {aberto === gi && <div role="menu" className="tb-lista" aria-label={g.grp}>
              {g.itens.map(it => <Item key={it.id} it={it} atual={!it.externo && it.id === tab} onIr={x => ir(g, x)} />)}
              {r.length > 0 && <>
                <div className="tb-sec" style={{ borderTop: "1px solid var(--border-subtle)", marginTop: 5 }}>Recentes</div>
                {r.map(o => <Item key={"r" + o.it.id} it={o.it} atual={false} onIr={x => ir(g, x)} extra={<i style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 10 }}>{horaRec(o.x.t)}</i>} />)}
              </>}
            </div>}
          </div>;
        })}
      </nav>
      <div className="tb-mob" style={{ position: "relative" }}>
        <button type="button" className="tb-gat" aria-expanded={menuMob === "topo"} aria-haspopup="menu" onClick={() => setMenuMob(m => m === "topo" ? null : "topo")}>Menu<ChevronDown size={14} strokeWidth={2} /></button>
        {menuMob === "topo" && <PainelMenu grupos={grupos} tab={tab} onIr={it => ir(grupos.find(g => g.itens.includes(it)), it)} rodape={rodapeMenu} onFechar={() => setMenuMob(null)} />}
      </div>
      <span style={{ flex: 1 }} />
      <span id="jc-grav-slot" style={{ display: "contents" }} />
      <button type="button" className="tb-acao tb-acao-cheio" onClick={onNovo} title="Adicionar / buscar cliente" aria-label="Novo cliente"><Plus size={16} strokeWidth={2.2} /><span className="tb-so-desktop">Cliente</span></button>
      <button type="button" className="tb-acao" onClick={onSync} disabled={syncing} title={syncTitulo} aria-label="Sincronizar">
        <RefreshCw size={15} strokeWidth={1.9} className={syncing ? "spin" : ""} />{syncErro && <span className="tb-ponto" />}</button>
      <a className="tb-acao tb-so-desktop" href="#" onClick={e => { e.preventDefault(); onIris(); }} title="Abrir a Íris (página própria)">Íris<ExternalLink size={13} strokeWidth={1.9} /></a>
      <button type="button" className="tb-acao tb-fora-celular" onClick={trocarTema} title={tema === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"} aria-label={tema === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"}>{tema === "dark" ? <Sun size={15} strokeWidth={1.9} /> : <Moon size={15} strokeWidth={1.9} />}</button>
      <div className="tb-user tb-fora-celular"><span className="tb-nome">{nome}</span><span className="tb-badge">{isAdmin ? "Admin" : "Vendedor"}</span></div>
      <button type="button" className="tb-acao tb-fora-celular" onClick={sair} disabled={saindo} title="Sair" aria-label="Sair"><LogOut size={15} strokeWidth={1.9} /><span className="tb-so-desktop">{saindo ? "Saindo…" : "Sair"}</span></button>
    </header>
  );
}

// barra de atalhos do celular (≤640): cor lisa, área segura, itens ≥ 56×48, no máximo 6
export function BarraCelular({ itens, ativo, onIr, menuAberto, onMenu, painel }) {
  return <nav className="bb" aria-label="Atalhos">
    {painel}
    {itens.map(t => { const act = ativo(t.id); return <button key={t.id} type="button" data-id={t.id} className={"bb-item" + (act ? " bb-ativo" : "")} aria-current={act ? "page" : undefined} onClick={() => onIr(t)}>
      <t.I size={21} strokeWidth={act ? 2.1 : 1.7} /><span>{t.l}</span></button>; })}
    <button type="button" className={"bb-item" + (menuAberto ? " bb-ativo" : "")} aria-expanded={menuAberto} aria-haspopup="menu" onClick={onMenu}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>Menu</span></button>
  </nav>;
}

export const CSS_TOPO = `
.jc-app{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;background:var(--bg-canvas);color:var(--text-primary)}
.tb{position:relative;flex:none;z-index:45;height:calc(var(--height-topbar) + env(safe-area-inset-top));padding-top:env(safe-area-inset-top)!important;display:flex;align-items:center;gap:8px;padding:0 16px;padding-left:max(16px,env(safe-area-inset-left));padding-right:max(16px,env(safe-area-inset-right));background:var(--bg-topbar);border-bottom:1px solid rgba(255,255,255,.16);color:var(--text-topbar)}
.tb-logo{width:148px;height:36px;flex:none;margin-right:6px;padding:0;border:0;background:none;cursor:pointer;display:flex;align-items:center;border-radius:var(--r-ctl);min-height:0;min-width:0}
.tb-logo img{max-width:100%;max-height:100%;object-fit:contain;object-position:left center;display:block}
.tb-grupos{display:flex;gap:2px;flex:none}
.tb-mob{display:none}
.tb-gat{height:34px;padding:0 13px;border:0;border-radius:var(--r-pill);background:transparent;color:#FFFFFF;font-size:13px;font-weight:400;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.tb-gat:hover{background:var(--bg-topbar-hover)}
.tb-gat[aria-expanded="true"]{background:var(--bg-topbar-hover);box-shadow:inset 0 0 0 1px rgba(255,255,255,.55)}
.tb-gat.tb-ativo{background:var(--bg-topbar-active);font-weight:600}
.tb .tb-gat:focus-visible,.tb .tb-acao:focus-visible,.tb .tb-logo:focus-visible{outline:2px solid #FFFFFF;outline-offset:-2px}
.tb-lista{position:absolute;top:40px;left:0;min-width:245px;z-index:150;background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:var(--r-menu);box-shadow:var(--shadow-dropdown);padding:6px;color:var(--text-primary)}
.tb-sec{padding:9px 14px 3px;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--text-muted)}
.tb-item{width:100%;text-decoration:none;min-height:34px;display:flex;align-items:center;gap:8px;padding:7px 11px;border:0;border-radius:var(--r-menu-item);border-left:3px solid transparent;background:transparent;color:var(--text-primary);font-size:13px;line-height:19px;cursor:pointer;white-space:nowrap}
.tb-item:hover,.tb-item:focus-visible{background:var(--bg-surface-hover);border-left-color:var(--brand-primary);outline:none}
.tb-item.tb-atual{background:var(--bg-surface-subtle);border-left-color:var(--brand-primary);font-weight:600;color:var(--brand-primary)}
.tb-tag{font-size:11px;color:var(--text-muted)}
.tb-acao{position:relative;text-decoration:none;height:34px;min-width:34px;padding:0 10px;border:1px solid rgba(255,255,255,.28);border-radius:var(--r-pill);background:transparent;color:#FFFFFF;font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;flex:none}
.tb-acao:hover{background:var(--bg-topbar-hover)}
.tb-acao:disabled{opacity:.7}
.tb-acao-cheio{background:rgba(255,255,255,.14)}
.tb-ponto{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:#FFB8B8}
.tb-user{display:flex;align-items:center;gap:8px;font-size:13px;white-space:nowrap;padding:0 4px}
.tb-badge{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:var(--r-pill);background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3)}
.tb-painel-rodape{border-top:1px solid var(--border-subtle);margin-top:6px;padding:10px 14px 6px;display:flex;flex-direction:column;gap:8px}
.bb{display:none}
.tb-veu{display:contents}
@media (pointer:coarse){.tb-gat,.tb-acao{height:44px;min-width:44px}.tb-logo{height:44px}.tb-logo img{max-height:36px}.tb-item{min-height:44px}}
.jc-topo{bottom:calc(20px + env(safe-area-inset-bottom));right:max(16px,env(safe-area-inset-right))!important}
.jc-flutua{bottom:calc(20px + env(safe-area-inset-bottom))}
@media (max-width:1180px){.tb-nome{display:none}}
@media (max-width:1024px){.tb{gap:6px;padding-left:max(10px,env(safe-area-inset-left));padding-right:max(10px,env(safe-area-inset-right))}.tb-so-desktop{display:none!important}.tb-logo{width:96px}.tb-gat{padding:0 8px}.tb-nome{display:none}}
@media (max-width:800px){.tb-user{display:none}}
@media (max-width:700px){.tb-gat{padding:0 6px}}
@media (max-width:640px){
  .tb-badge{font-size:11px}
  .jc-main:not([data-embutida]){padding:12px max(12px,env(safe-area-inset-right)) 76px max(12px,env(safe-area-inset-left))!important}
  .jc-topo,.jc-flutua{bottom:calc(var(--height-bottombar) + env(safe-area-inset-bottom) + 12px)}
  .tb-grupos{display:none}.tb-mob{display:block}.tb-fora-celular{display:none!important}
  .tb-logo{width:88px}
  .tb-gat,.tb-acao{height:44px;min-width:44px}
  .tb-veu{display:block;position:fixed;left:0;right:0;top:calc(var(--height-topbar) + env(safe-area-inset-top));bottom:calc(var(--height-bottombar) + env(safe-area-inset-bottom));background:rgba(1,20,31,.45);z-index:46}
  .tb-painel{position:fixed;top:calc(var(--height-topbar) + env(safe-area-inset-top) + 6px);left:12px;width:calc(100vw - 24px);max-height:calc(100dvh - var(--height-topbar) - var(--height-bottombar) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 12px);overflow:auto;overscroll-behavior:contain}
  .tb-painel-baixo{top:auto;bottom:calc(var(--height-bottombar) + env(safe-area-inset-bottom) + 6px)}
  .tb-painel .tb-item{min-height:44px;font-size:15px;white-space:normal}
  .bb{flex:none;position:relative;z-index:45;display:flex;gap:2px;padding:4px max(4px,env(safe-area-inset-right)) calc(4px + env(safe-area-inset-bottom)) max(4px,env(safe-area-inset-left));background:var(--bg-topbar);border-top:1px solid rgba(255,255,255,.16)}
  .bb-item{flex:1 1 0;min-width:0;min-height:50px;border:0;border-radius:var(--r-ctl);background:transparent;color:var(--text-topbar);padding:4px 0 3px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:11px;line-height:13px}
  .bb-item span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .bb-item.bb-ativo{background:var(--bg-topbar-active);font-weight:600}
}
@media (max-width:300px){.tb-mob{display:none}.bb{gap:0;padding-left:0;padding-right:0}.bb-item[data-id="agenda"]{display:none}}
`;

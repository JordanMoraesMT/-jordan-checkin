// TeamCheck v152 — atalho do PONTO no topo dos PDVs (arquivo leve; a tela do ponto carrega só quando abre)
import { useState, useEffect } from "react";
import { Clock } from "lucide-react";
import { S, todayLocal } from "../lib";
import { TIPOS, ROTULO_TIPO, escalaDoDia, marcacoesEfetivas } from "../shared/pontoApuracao.js";
import { pontoDados, filaPonto, feriadoDeDados } from "../ponto.js";
const CHAVE = { entrada: "ent", saida_intervalo: "sai_int", retorno_intervalo: "ret", saida: "sai" };

// v152: cartão de atalho no topo dos PDVs — próxima marcação do dia (não bloqueia nada)
export function PontoAtalho({ user, onAbrir }) {
  const [txt, setTxt] = useState(null);
  useEffect(() => { let vivo = true; const hoje = todayLocal();
    pontoDados(user.id, hoje, hoje).then((d) => { if (!vivo) return;
      const e = escalaDoDia(hoje, { escalas: d.escalas, escalaMes: d.escala_mes, feriadoDe: feriadoDeDados(d), userId: user.id, ferias: d.ferias }); if (!e.marcas) return setTxt(null);
      const feitos = new Set(marcacoesEfetivas(d.marcacoes, d.ajustes).filter((m) => !m.desconsiderada).map((m) => m.tipo)); filaPonto().forEach((f) => feitos.add(f.tipo));
      const prox = TIPOS.filter((t) => e.marcas[CHAVE[t]]).find((t) => !feitos.has(t));
      setTxt(prox ? `${ROTULO_TIPO[prox]} · previsto ${e.marcas[CHAVE[prox]]}` : null);
    }).catch(() => {});
    return () => { vivo = false; }; }, [user.id]);
  if (!txt) return null;
  return <button onClick={onAbrir} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", minHeight: 48, marginBottom: 14, border: `1px solid ${S.brd}`, borderRadius: "var(--r-card)", background: S.card, textAlign: "left", cursor: "pointer", boxShadow: "var(--card-shadow)" }}>
    <Clock size={18} color={S.pri} /><span style={{ flex: 1, fontSize: 13.5, color: S.txt }}>Ponto — próxima marcação: <b>{txt}</b></span><span style={{ fontSize: 12.5, color: S.pl, fontWeight: 600 }}>Marcar ›</span>
  </button>;
}

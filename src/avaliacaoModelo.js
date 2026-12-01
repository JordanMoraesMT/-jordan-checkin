// TeamCheck v139 — Avaliação de rota (coaching de campo). Modelo "rota-2026".
// Base: FORMULÁRIO COACHING 2024 — Jordan Representações (15 itens, marcação por PDV, pontuação 1/5, escala 59/64/69/70).
// Melhorias 2026 (marcadas como novo:true), tiradas do que a equipe já aprendeu e do que a Juvina aprendeu:
//   • base comercial da Juvina (SPIN, acordo de avanço, Pedido Perfeito/Regra 1+1, blindagem da carteira, follow-up);
//   • aprendizados de conferência de pedidos (embalagem fechada × avulso, origem CD/VP, prazo, mínimo, promoção na embalagem);
//   • ferramentas do próprio TeamCheck (diagnóstico "Priorizar visita", recompra, registro na hora).
// Regras da ficha 2024 mantidas: "não se aplica" conta como realizado; item vale 5 (ponto forte) se os "não" forem
// menos que os realizados, senão 1 (ponto a desenvolver). Itens "do dia" são avaliados uma vez só.

export const MODELO = "rota-2026";

export const ETAPAS = [
  { id: "plan", nome: "Planejamento" },
  { id: "pdv", nome: "Ação no PDV" },
  { id: "neg", nome: "Negociação" },
  { id: "fec", nome: "Fechamento" },
  { id: "res", nome: "Resultado e registro" },
];

// dia:true = uma vez por rota · orig:true = item da ficha 2024 (entra na pontuação 15–75) · blind:true = questão de blindagem
export const ITENS = [
  { id: "P1", etapa: "plan", passo: "Foco", dia: true, orig: true, txt: "Verifica as metas do dia (volume financeiro, clientes a atender, positivação)?" },
  { id: "P2", etapa: "plan", passo: "Foco", orig: true, txt: "Checa as metas do cliente antes de entrar (volume, itens novos, cadastro de produtos e outros)?" },
  { id: "P3", etapa: "plan", passo: "Foco", orig: true, txt: "Elabora ações com base nos recursos disponíveis (calendário promocional, potencial do cliente, necessidade do dia)?" },
  { id: "P4", etapa: "plan", passo: "Rota", dia: true, novo: true, txt: "Montou a rota no TeamCheck priorizando os clientes de \"Priorizar visita\", recompra e atrasados?" },

  { id: "A1", etapa: "pdv", passo: "Cumprimento e catálogo", orig: true, txt: "Ao entrar, cumprimenta colaboradores/clientes e apresenta o catálogo ao responsável pelas compras?" },
  { id: "A2", etapa: "pdv", passo: "Leitura de loja", orig: true, blind: true, txt: "O PDV tem a presença do mix padrão das representadas?" },
  { id: "A3", etapa: "pdv", passo: "Leitura de loja", orig: true, blind: true, txt: "Verifica oportunidades entre o mix da concorrência e o das representadas?" },
  { id: "A4", etapa: "pdv", passo: "Leitura de loja", orig: true, blind: true, txt: "Verifica espaço (pontos fixos e extras, expositores) e rupturas dos produtos?" },
  { id: "A5", etapa: "pdv", passo: "Leitura de loja", orig: true, blind: true, txt: "Verifica se os produtos estão precificados corretamente (preço negociado, encarte, concorrência)?" },
  { id: "A6", etapa: "pdv", passo: "Verificar potencial", orig: true, txt: "Preparou o pré-pedido de acordo com a leitura de loja?" },
  { id: "A7", etapa: "pdv", passo: "Abastecer", orig: true, blind: true, txt: "Verifica se os produtos estão expostos em condições ideais para venda?" },

  { id: "N1", etapa: "neg", passo: "Diagnóstico", novo: true, txt: "Diagnostica antes de ofertar: pergunta sobre situação, problema e impacto (SPIN) e escuta o comprador?" },
  { id: "N2", etapa: "neg", passo: "Ato da negociação", orig: true, txt: "Usa o planejamento e a leitura de loja como argumento para aumentar volume e mix e ajustar o PPC fora da banda?" },
  { id: "N3", etapa: "neg", passo: "Tratar objeções", orig: true, txt: "Trata as objeções ressaltando os diferenciais dos produtos (características e benefícios)?" },
  { id: "N4", etapa: "neg", passo: "Tratar objeções", orig: true, txt: "Trata as objeções com matemática comercial (markup e margem)?" },
  { id: "N5", etapa: "neg", passo: "Pedido perfeito", novo: true, txt: "Propõe ao menos um item novo ou complementar, com motivo (Pedido Perfeito / Regra 1+1)?" },

  { id: "F1", etapa: "fec", passo: "Fechar o pedido", orig: true, txt: "Detalha o pedido (entrega, quantidade, valor) e combina a data da próxima visita, tornando o serviço da representação perceptível?" },
  { id: "F2", etapa: "fec", passo: "Conferir o pedido", novo: true, txt: "Confere o pedido antes de enviar: embalagem/caixa, origem (CD/VP), prazo, pedido mínimo e promoção só na embalagem da campanha?" },
  { id: "F3", etapa: "fec", passo: "Acordo de avanço", novo: true, txt: "Quando não fecha, combina o próximo passo (o quê, quem, até quando) e marca a etiqueta da cotação?" },

  { id: "R1", etapa: "res", passo: "Registrar", novo: true, txt: "Registra a visita no TeamCheck na hora (check-in/out, anotação útil e tarefa de retorno)?" },
  { id: "R2", etapa: "res", passo: "Checar resultados", dia: true, orig: true, txt: "Analisa os resultados durante e ao final da rota?" },
];

// Direcionamento por item: o que estudar/treinar. Fonte entre parênteses (material que a equipe e a Juvina já usam).
export const DIRECIONA = {
  P1: "Antes de sair: meta do dia em clientes, positivação e R$. Revisão curta no fim: 3 aprendizados, 2 decisões, 1 ação (Ciclo dos 7 As, base da Juvina).",
  P2: "Abrir a ficha do cliente antes de entrar: última compra, recompra, itens que faltam (Análise de visitas e ficha do TeamCheck).",
  P3: "Levar a campanha do mês e o potencial do cliente para a visita (mapa de descontos, tabloides, Matriz RFV do Dashboard).",
  P4: "Planejar a rota com o diagnóstico \"Priorizar visita\" e a recompra do TeamCheck; clientes A/B primeiro.",
  A1: "Abordagem em 3 passos: observar, valorizar, afirmar (Tramontina Educa+, Módulo 08).",
  A2: "Checklist de mix padrão por representada; fotos da gôndola no TeamCheck (módulos de expositores e mix regional).",
  A3: "Comparar a gôndola com a concorrência e anotar oportunidades por linha (Pado: Como se diferenciar na venda).",
  A4: "Contar pontos fixos, pontas e expositores; ruptura vira argumento de pedido (expositores Tramontina/Pado).",
  A5: "Conferir preço de gôndola × negociado × encarte × concorrente; preço fora da banda é argumento de PPC.",
  A6: "Montar o pré-pedido com a leitura de loja e o histórico do cliente antes de falar com o comprador.",
  A7: "Organizar e abastecer a exposição; produto escondido não gira.",
  N1: "SPIN: situação → problema → implicação → necessidade; escuta ativa e paráfrase (base da Juvina, 5.1 a 5.3).",
  N2: "Comunicar valor na língua do lojista: giro, margem, ruptura e risco (base da Juvina, 5.4).",
  N3: "Biblioteca de objeções e diferenciais por linha (base da Juvina 5.5; Pado: Como se diferenciar na venda).",
  N4: "Treinar markup, margem e preço de prateleira com casos reais da carteira (15 min por semana).",
  N5: "Pedido Perfeito (core, complemento, acelerador, proteção, expansão) e Regra 1+1; usar a etiqueta REVISÃO DE MIX.",
  F1: "Fechar com resumo e alternativa (\"2 ou 3 caixas?\"); sempre combinar a próxima visita (base da Juvina, 6.2).",
  F2: "Aprendizados de conferência: caixa fechada × avulso muda o desconto; origem CD/VP; prazo igual em todos os pedidos; mínimo R$ 1.000; promoção só na embalagem da campanha.",
  F3: "Acordo de avanço: próximo passo, responsável, prazo e critério; micro-decisões e etiqueta COTAÇÃO / PV TRANSFORMAR (base da Juvina, 6.4 a 6.6).",
  R1: "Registrar na hora: anotação útil, tarefa de retorno e follow-up D+2 / D+14 / D+45 (base da Juvina, 7.3). Sem registro, a Juvina e a Íris perdem o contexto.",
  R2: "Fechar o dia no Relatório (jornada × ideal, visitas com venda) e anotar o que muda na próxima rota.",
};

// faixas da ficha 2024 (pontos 15–75) e equivalentes em % (60/75, 65/75, 70/75)
export const FAIXAS = [
  { min: 70 / 75 * 100, pts: 70, nome: "Cumpre com excelência", acao: "Atingiu a melhor rotina de vendas", txt: "Avaliar o potencial de desenvolvimento.", cor: "acc" },
  { min: 65 / 75 * 100, pts: 65, nome: "Cumpre a rotina de vendas", acao: "Manter a evolução", txt: "Cuidar dos detalhes para atingir o mais alto patamar de execução nos PDVs.", cor: "pri" },
  { min: 60 / 75 * 100, pts: 60, nome: "Cumpre parcialmente a rotina", acao: "Identificar os pontos de melhoria e treinar", txt: "Exerce o domínio da rotina, precisa aprimorar tópicos específicos.", cor: "gold" },
  { min: 0, pts: 0, nome: "Ainda não cumpre a rotina", acao: "Reavaliar e treinar", txt: "Domínio parcial do processo da rotina de vendas; precisa de mais empenho e estudo da rotina.", cor: "dng" },
];
export const faixaPorNota = (n) => (n == null ? null : FAIXAS.find((f) => n >= f.min - 1e-9));
export const faixaPorPontos = (p) => (p == null ? null : FAIXAS.find((f) => p >= f.pts));

// células de um item: dia → ["dia"], senão uma por PDV
const chaves = (it, pdvs) => (it.dia ? ["dia"] : pdvs.map((p) => p.k));

export function estatItem(it, pdvs, resp) {
  const r = (resp && resp[it.id]) || {};
  const cel = chaves(it, pdvs).map((k) => r[k]).filter(Boolean);
  const nao = cel.filter((v) => v === "n").length, feito = cel.filter((v) => v === "s" || v === "na").length;
  const obs = nao + feito;
  return { obs, nao, feito, exec: obs ? feito / obs : null, pts: obs ? (nao >= feito ? 1 : 5) : null };
}

export function calcular(pdvs, resp) {
  const porItem = {};
  ITENS.forEach((it) => (porItem[it.id] = estatItem(it, pdvs, resp)));
  const media = (l) => { const v = l.filter((x) => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length) * 100 : null; };
  const nota = media(ITENS.map((it) => porItem[it.id].exec));
  const etapas = {};
  ETAPAS.forEach((e) => (etapas[e.id] = media(ITENS.filter((it) => it.etapa === e.id).map((it) => porItem[it.id].exec))));
  const orig = ITENS.filter((it) => it.orig);
  const faltam2024 = orig.filter((it) => porItem[it.id].pts == null).map((it) => it.id);
  const pontos2024 = orig.reduce((a, it) => a + (porItem[it.id].pts || 0), 0);
  // blindagem: no máximo uma resposta "não" nas questões de blindagem (com pelo menos 3 observadas)
  const blind = ITENS.filter((it) => it.blind);
  const blindagem = pdvs.map((p) => {
    const v = blind.map((it) => (resp[it.id] || {})[p.k]).filter(Boolean);
    const n = v.filter((x) => x === "n").length;
    return { k: p.k, obs: v.length, nao: n, blindado: v.length >= 3 ? n <= 1 : null };
  });
  const observados = ITENS.filter((it) => porItem[it.id].obs).length;
  return { porItem, nota, etapas, pontos2024: faltam2024.length ? null : pontos2024, pontos2024Parcial: pontos2024, faltam2024, blindagem, observados };
}

// leitura do comportamento: padrões entre etapas + indicadores do TeamCheck
export function leitura(calc, ind) {
  const e = calc.etapas, L = [];
  const baixo = (x) => x != null && x < 60, alto = (x) => x != null && x >= 80;
  if (baixo(e.plan) && alto(e.pdv)) L.push("Executa bem dentro da loja, mas chega sem plano. Direcionar para a rotina de planejamento antes da rota (metas do dia e do cliente).");
  if (alto(e.pdv) && baixo(e.neg)) L.push("Faz boa leitura de loja, mas não transforma o que viu em argumento. Treinar diagnóstico (SPIN) e comunicação de valor.");
  if (alto(e.neg) && baixo(e.fec)) L.push("Negocia bem e não fecha nem combina o próximo passo. Treinar fechamento e acordo de avanço.");
  if (baixo(e.pdv) && alto(e.neg)) L.push("Vende na conversa, mas pula a leitura de loja: risco de pedido sem base e de ruptura não vista.");
  if (baixo(e.res)) L.push("Registro e revisão fracos: o histórico se perde e o follow-up depende de memória.");
  const bl = calc.blindagem.filter((b) => b.blindado != null);
  if (bl.length && bl.filter((b) => b.blindado).length / bl.length < 0.5) L.push(`Carteira exposta à concorrência: ${bl.filter((b) => !b.blindado).length} de ${bl.length} PDVs avaliados não estão blindados.`);
  if (ind && ind.dia) {
    const d = ind.dia, b = ind.base;
    if (d.tempoMedio != null && d.tempoMedio < 15 && baixo(e.neg)) L.push(`Visitas curtas (média de ${Math.round(d.tempoMedio)} min no PDV) com negociação fraca: pouco tempo para diagnóstico e argumento.`);
    if (d.visitas && d.pctNota != null && d.pctNota < 0.5) L.push(`Só ${Math.round(d.pctNota * 100)}% das visitas do dia têm anotação útil no TeamCheck.`);
    if (b && b.visitasDia && d.visitas && d.visitas < b.visitasDia * 0.7) L.push(`Visitou ${d.visitas} PDVs no dia, abaixo da própria média de 30 dias (${b.visitasDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}).`);
    if (d.jornada != null && d.ideal) { const dif = d.jornada - d.ideal; if (dif < -60) L.push(`Jornada do dia ${(Math.round(-dif / 60 * 10) / 10).toLocaleString("pt-BR")} h abaixo do ideal da lei (${Math.round(d.ideal / 60)} h).`); }
  }
  if (!L.length && calc.nota != null) L.push(calc.nota >= 86.7 ? "Rotina consistente entre as etapas. Direcionar para desafios de crescimento: mix, clientes A e expansão de linha." : "Sem um padrão único: trabalhar os itens a desenvolver listados abaixo, um por vez.");
  return L;
}

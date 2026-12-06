// v141 — CNPJ com letras (Receita Federal, inscrições a partir de 31/07/2026).
// 14 posições: as 12 primeiras aceitam 0-9 e A-Z; as 2 últimas (dígito verificador) só números.
// Os dois formatos valem ao mesmo tempo. Convenção comum ao TeamCheck, Dashboard e Juvina:
// chave = 14 caracteres, sem pontuação, letras em maiúsculas. CNPJ só de números fica igual a antes.
// Telefone, CEP, NF e pedido continuam só com números (não usar estas funções neles).

const FORMATO = /^[0-9A-Z]{12}[0-9]{2}$/;

// Normaliza: maiúsculas e só 0-9/A-Z. Se sobrar letra sem formar um CNPJ de 14 posições
// (ex.: "CNPJ: 12.345.678/0001-90", "isento"), cai na regra antiga (só números) — assim
// nenhum valor que existia antes muda de chave.
export function cnpjLimpo(x) {
  const s = String(x ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (/[A-Z]/.test(s) && !FORMATO.test(s)) return s.replace(/\D/g, "");
  return s;
}

// Chave de 14 posições (completa com zeros à esquerda o CNPJ numérico gravado sem eles, como já se fazia).
export const cnpjChave = (x) => { const c = cnpjLimpo(x); return c ? c.padStart(14, "0") : ""; };

// Tem o formato de CNPJ (14 posições, 12 alfanuméricas + 2 números), sem conferir o dígito.
export const cnpjFormatoOk = (x) => FORMATO.test(cnpjLimpo(x));

// Dígito verificador: módulo 11, pesos 2..9 da direita para a esquerda; cada caractere vale ASCII − 48
// ('0'=0 … '9'=9, 'A'=17 … 'Z'=42).
export function cnpjValido(x) {
  const c = cnpjLimpo(x);
  if (!FORMATO.test(c) || /^(.)\1{13}$/.test(c)) return false;
  const dv = (n) => {
    let soma = 0, peso = 2;
    for (let i = n - 1; i >= 0; i--) { soma += (c.charCodeAt(i) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

// Máscara AA.AAA.AAA/AAAA-DV (só quando há 14 posições; senão devolve o que veio, limpo).
export function cnpjMascara(x) {
  const c = cnpjLimpo(x);
  if (c.length !== 14) return c;
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}

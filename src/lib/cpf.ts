/**
 * Conferência de CPF.
 *
 * A mesma conta existe no banco, em `cpf_valido` (migração 0005), e é lá
 * que ela vale: aqui é só para avisar a pessoa antes de ela tocar a
 * portaria, com o teclado ainda na mão. Quem confere de verdade é o banco,
 * porque o que roda no celular dá para contornar.
 *
 * O que isto pega: digitação errada e número inventado. O que não pega: se
 * o CPF existe mesmo na Receita e é de quem diz ser — para isso é preciso
 * consultar um serviço pago, e não é o caso aqui.
 */

/** Só os números, sem ponto nem traço. É assim que o banco guarda. */
export function somenteNumeros(entrada: string): string {
  return entrada.replace(/\D/g, "");
}

/** Vai pondo ponto e traço enquanto a pessoa digita: 529.982.247-25 */
export function formatarCpf(entrada: string): string {
  const n = somenteNumeros(entrada).slice(0, 11);
  if (n.length <= 3) return n;
  if (n.length <= 6) return `${n.slice(0, 3)}.${n.slice(3)}`;
  if (n.length <= 9) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`;
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`;
}

/** Calcula um dígito verificador a partir dos primeiros números. */
function digito(numeros: string, ate: number): number {
  let soma = 0;
  for (let i = 0; i < ate; i += 1) {
    soma += Number(numeros[i]) * (ate + 1 - i);
  }
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

export function cpfValido(entrada: string): boolean {
  const n = somenteNumeros(entrada);
  if (n.length !== 11) return false;
  // 111.111.111-11 e os outros repetidos passam na conta, mas não são de
  // ninguém — é o engano mais comum de quem quer inventar um número.
  if (/^(\d)\1{10}$/.test(n)) return false;
  return digito(n, 9) === Number(n[9]) && digito(n, 10) === Number(n[10]);
}

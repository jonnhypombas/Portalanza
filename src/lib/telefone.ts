/**
 * O telefone do visitante.
 *
 * Deixou de ser um campo qualquer na migração 0012: é a chave do limite de
 * chamadas por hora. Sem DDD, "99999-9999" de uma pessoa e de outra viram o
 * mesmo número e o limite pune quem não devia; com pontuação diferente, o
 * mesmo número vira dois e o limite não pune ninguém. Daí os dígitos.
 *
 * O banco confere a mesma coisa. Aqui é para avisar antes de a pessoa tocar
 * no botão, e não depois, com alguém esperando do outro lado.
 */

export function digitosDoTelefone(entrada: string): string {
  return (entrada ?? "").replace(/\D/g, "");
}

/** Fixo com DDD tem 10 dígitos; celular, 11. */
export function telefoneValido(entrada: string): boolean {
  const digitos = digitosDoTelefone(entrada);
  return digitos.length === 10 || digitos.length === 11;
}

/**
 * O modo demonstração está ligado nesta publicação?
 *
 * Telas de demonstração são telas que FINGEM funcionar, para dar de ver o
 * desenho antes do equipamento existir. São úteis em teste e perigosas no
 * endereço de verdade: /funcionario mostrava "Entrada liberada" para
 * qualquer matrícula de 4 dígitos, sem conferir nada e sem registrar
 * passagem nenhuma. Num portão, isso ensina a obra a confiar numa liberação
 * que não existe.
 *
 * Quem decide é `next.config.ts`, na hora de compilar: ligado em tudo menos
 * na publicação de produção da Vercel. O valor chega aqui já gravado no
 * código do navegador — por isso é `process.env` no topo, e não a leitura
 * por função que o resto do projeto usa para o que a Vercel pode trocar sem
 * publicar de novo.
 */
export const MODO_DEMONSTRACAO =
  process.env.NEXT_PUBLIC_MODO_DEMONSTRACAO === "1";

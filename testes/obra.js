/**
 * O que os testes do visitante precisam saber sobre a obra.
 *
 * Desde a migração 0012, a tela do visitante não chama ninguém sem o código
 * da obra — o que vem no QR colado no portão. Então os testes precisam dele
 * também, e ele NÃO fica escrito aqui de propósito: é dado de um banco
 * específico, e um teste com o código de produção cravado dentro é um teste
 * que passa num lugar e falha em todos os outros.
 *
 *   No Supabase:  select codigo from obras;
 *   Para rodar:   OBRA=xxxxxxxxxxxx node testes/foto-na-chamada.js
 *
 * ATENÇÃO AOS LIMITES AO RODAR MUITAS VEZES. O banco aceita 5 chamadas por
 * telefone por hora e 40 na obra por hora. Por isso `telefoneDoTeste()`
 * sorteia um número a cada execução: sem isso, da sexta rodada em diante os
 * testes falhariam com "muitas_do_telefone" e pareceria defeito do vídeo.
 * O limite da obra não tem como escapar — rodando a bateria inteira umas
 * três vezes na mesma hora, os últimos testes vão bater nele. Aí é esperar
 * ou apagar as visitas de teste.
 */

const FORMATO = /^[a-z0-9]{6,32}$/;

const DO_AMBIENTE = (process.env.OBRA || "").trim().toLowerCase();

/**
 * O código, conferido só na hora em que alguém pede.
 *
 * A conferência era feita ao carregar este arquivo, e isso derrubava os
 * testes que só querem `telefoneDoTeste()` — `visitante-sem-qr.js`, por
 * exemplo, que existe justamente para o caso de NÃO haver código. Agora
 * quem não usa o código não precisa dele.
 */
function codigoDaObra() {
  if (!FORMATO.test(DO_AMBIENTE)) {
    console.error(
      "\n  Falta o código da obra.\n\n" +
        "  No Supabase:  select codigo from obras;\n" +
        "  Para rodar:   OBRA=<codigo> node testes/<teste>.js\n",
    );
    process.exit(1);
  }
  return DO_AMBIENTE;
}

/** O endereço da tela do visitante, já com o código da obra. */
const telaDoVisitante = (base) => `${base}/visitante?obra=${codigoDaObra()}`;

/**
 * Um telefone diferente a cada execução, com DDD e 11 dígitos — o formato
 * que o banco exige desde a 0012. Sorteado para não gastar o limite de 5
 * por hora do mesmo número.
 */
const telefoneDoTeste = () => {
  const numero = String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0");
  return `(11) 9${numero.slice(0, 4)}-${numero.slice(4)}`;
};

module.exports = { telaDoVisitante, telefoneDoTeste };

// `OBRA` como propriedade calculada: quem lê recebe o código conferido,
// quem não lê não é obrigado a tê-lo no ambiente.
Object.defineProperty(module.exports, "OBRA", {
  enumerable: true,
  get: codigoDaObra,
});

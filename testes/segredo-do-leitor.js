/**
 * O segredo do leitor não sai do banco?
 *
 * A pergunta não é "a tela mostra?", é "a API entrega?". Um funcionário
 * logado tem token válido e pode consultar o Supabase direto, por fora do
 * site. Então é assim que se testa: entrando de verdade e pedindo a coluna.
 *
 * Quem segura isto é a permissão de coluna da migração 0008, não a visão
 * `leitores_do_painel` — a visão é só conveniência.
 *
 * Precisa de `testes/fixtures.sql` rodado antes, para existir algum leitor.
 */

const { execSync } = require("child_process");

const [URL, CHAVE] = execSync(
  "set -a && . /home/user/portalanza/.env.local && set +a && " +
    "echo $NEXT_PUBLIC_SUPABASE_URL && echo $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  { shell: "/bin/bash" },
)
  .toString()
  .trim()
  .split("\n");

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

async function entrar(email, senha) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: CHAVE, "content-type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  });
  const j = await r.json();
  return j.access_token ?? null;
}

async function buscar(caminho, token) {
  const r = await fetch(`${URL}/rest/v1/${caminho}`, {
    headers: {
      apikey: CHAVE,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  return { http: r.status, corpo: await r.text() };
}

(async () => {
  const token = await entrar("carlos@obra.com", "PortariaObra2026");
  checar("o funcionário consegue entrar", Boolean(token));
  if (!token) process.exit(1);

  // ------------------------------------------- o segredo, pedido de frente
  const direto = await buscar("leitores?select=segredo", token);
  checar(
    "funcionário logado NÃO lê a coluna segredo",
    direto.http === 403 || direto.http === 401,
    `http ${direto.http} ${direto.corpo.slice(0, 120)}`,
  );

  // ------------------------------------------- e pedido junto com o resto
  const tudo = await buscar("leitores?select=*", token);
  checar(
    "nem pedindo a tabela inteira (select=*)",
    tudo.http >= 400 || !tudo.corpo.includes("segredo"),
    `http ${tudo.http} ${tudo.corpo.slice(0, 120)}`,
  );

  // ------------------------------------- as colunas que ele pode ler, lê
  const permitido = await buscar("leitores?select=nome,portao,sentido", token);
  checar(
    "as outras colunas ele lê normalmente",
    permitido.http === 200,
    `http ${permitido.http} ${permitido.corpo.slice(0, 80)}`,
  );

  const visao = await buscar("leitores_do_painel?select=*", token);
  checar(
    "a visão do painel responde e não traz segredo",
    visao.http === 200 && !visao.corpo.includes("segredo"),
    `http ${visao.http} ${visao.corpo.slice(0, 80)}`,
  );

  // -------------------------------------------------- e sem login nenhum
  const semLogin = await buscar("leitores?select=nome", null);
  checar(
    "sem login não lê nem o nome do leitor",
    semLogin.http >= 400 || semLogin.corpo.trim() === "[]",
    `http ${semLogin.http} ${semLogin.corpo.slice(0, 80)}`,
  );

  const visaoSemLogin = await buscar("leitores_do_painel?select=*", null);
  checar(
    "sem login não lê a visão",
    visaoSemLogin.http >= 400 || visaoSemLogin.corpo.trim() === "[]",
    `http ${visaoSemLogin.http} ${visaoSemLogin.corpo.slice(0, 80)}`,
  );

  // ------------------------------------- o CPF do trabalhador, de passagem
  // `trabalhadores` tem CPF e é lida por funcionário logado, de propósito:
  // é o RH que cadastra. O que não pode é a tabela entrar no Realtime.
  const publicacao = await buscar(
    "trabalhadores?select=cpf&limit=1",
    token,
  );
  checar(
    "o RH logado lê o CPF do trabalhador (isso é intencional)",
    publicacao.http === 200,
    `http ${publicacao.http}`,
  );

  const falhas = resultados.filter((r) => !r).length;
  console.log(
    `\n${resultados.length - falhas}/${resultados.length} verificações passaram`,
  );
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error("quebrou:", e.message);
  process.exit(1);
});

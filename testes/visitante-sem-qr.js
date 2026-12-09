/**
 * A obra aberta: o visitante escolhe o setor sem ler o QR.
 *
 * O Marcelo pediu para a tela do visitante já mostrar as pessoas, em vez de
 * travar pedindo o QR, "pelo menos para teste". Quem decide isso é o banco,
 * na coluna `obras.exige_codigo` (migração 0019) — não uma variável no site.
 * Então este teste confere as duas pontas: o que o banco aceita e o que a
 * tela mostra.
 *
 * ATENÇÃO AO QUE ESTE TESTE SIGNIFICA. Ele passa quando a obra está ABERTA,
 * que é o estado de hoje e é o estado menos seguro: qualquer um com o
 * endereço do site faz a portaria tocar. Voltando a exigir o QR
 * (`update obras set exige_codigo = true`), as três primeiras verificações
 * passam a falhar de propósito — e aí é o teste que está velho, não o site.
 *
 * COMO RODAR:
 *     npm run start -- --port 3100 &
 *     BASE=http://localhost:3100 node testes/visitante-sem-qr.js
 */

const { execSync } = require("child_process");
const { chromium, devices } = require("playwright");

const [URL, CHAVE] = execSync(
  "set -a && . /home/user/portalanza/.env.local && set +a && " +
    "echo $NEXT_PUBLIC_SUPABASE_URL && echo $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  { shell: "/bin/bash" },
)
  .toString()
  .trim()
  .split("\n");

const BASE = process.env.BASE || "http://localhost:3100";
const { telefoneDoTeste } = require("./obra");

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

async function funcao(nome, parametros) {
  const r = await fetch(`${URL}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: CHAVE, "content-type": "application/json" },
    body: JSON.stringify(parametros ?? {}),
  });
  const texto = await r.text();
  let dados = null;
  try {
    dados = JSON.parse(texto);
  } catch {
    // corpo de erro não é JSON
  }
  return { http: r.status, dados, texto };
}

async function visita(codigo) {
  const id = crypto.randomUUID();
  const r = await funcao("abrir_visita", {
    p_id: id,
    p_codigo_obra: codigo,
    p_nome: "Visita Sem QR",
    p_empresa: "Teste",
    p_telefone: telefoneDoTeste(),
    p_motivo: "teste da obra aberta",
    p_setor_id: "almoxarifado",
    p_cpf: "52998224725",
    p_tem_selfie: false,
  });
  return { ...r, id };
}

(async () => {
  // ------------------------------------------------------ o lado do banco
  const aberta = await funcao("obra_aberta");
  checar(
    "o banco diz que existe obra aceitando chamada sem QR",
    aberta.dados?.ok === true,
    aberta.texto.slice(0, 80),
  );
  checar(
    "e NÃO entrega o código da obra junto",
    !Object.keys(aberta.dados ?? {}).includes("codigo") &&
      !/[a-f0-9]{12}/.test(aberta.texto),
    aberta.texto.slice(0, 80),
  );

  const vazio = await visita("");
  checar(
    "chamada sem código entra na obra aberta",
    vazio.dados?.ok === true,
    vazio.texto.slice(0, 80),
  );
  // Cancela na hora: visita em "chamando" toca no painel de quem está com
  // a tela aberta, e teste não pode fazer a portaria de verdade tocar.
  if (vazio.dados?.ok) {
    await funcao("cancelar_visita", { p_id: vazio.id });
  }

  const errado = await visita("codigoquenaoexiste123");
  checar(
    "código ERRADO continua sendo recusado",
    errado.dados?.motivo === "obra_desconhecida",
    errado.texto.slice(0, 80),
  );

  // -------------------------------------------------------- o lado da tela
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ ...devices["iPhone 14"] });
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on("pageerror", (e) => erros.push(e.message));

  // Sem `?obra=` e sem nada guardado: é a situação do Marcelo abrindo o site.
  await pagina.goto(`${BASE}/visitante`, { waitUntil: "networkidle" });

  let mostrouSetores = false;
  try {
    await pagina.getByText("Almoxarifado").waitFor({ timeout: 12000 });
    mostrouSetores = true;
  } catch {
    mostrouSetores = false;
  }
  checar("a tela já mostra os setores, sem pedir QR", mostrouSetores);

  const pediuQr = await pagina
    .getByText("Leia o QR do portão")
    .isVisible()
    .catch(() => false);
  checar("a tela de 'leia o QR' não aparece", !pediuQr);

  // Os outros setores também, para não ser um acerto de um só.
  for (const nome of ["Engenharia", "Mestre de obras", "Segurança do trabalho"]) {
    const visivel = await pagina
      .getByText(nome, { exact: false })
      .first()
      .isVisible()
      .catch(() => false);
    checar(`o setor "${nome}" está na lista`, visivel);
  }

  // E dá para seguir: tocar num setor leva ao formulário.
  await pagina.getByText("Almoxarifado").first().click();
  let formulario = false;
  try {
    await pagina.getByLabel("Seu nome").waitFor({ timeout: 8000 });
    formulario = true;
  } catch {
    formulario = false;
  }
  checar("escolher o setor leva ao formulário", formulario);

  checar("nenhum erro de JavaScript", erros.length === 0, erros.join(" | "));

  await navegador.close();

  const falhas = resultados.filter((r) => !r).length;
  console.log(
    `\n${resultados.length - falhas}/${resultados.length} verificações passaram`,
  );
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error("quebrou:", e.message);
  process.exit(1);
});

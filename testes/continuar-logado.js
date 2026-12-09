/**
 * Fechar o aplicativo e abrir de novo mantém a pessoa logada?
 *
 * O Marcelo instalou o site no iPhone e disse que o aplicativo deslogava ao
 * fechar. Não deslogava — a sessão estava guardada no celular o tempo todo.
 * O que acontecia é que o aplicativo instalado **sempre abre em `/`**, e de
 * lá o único caminho visível para o painel passava pela tela de senha, que
 * mostrava o formulário sem nem olhar se havia sessão. Quem abria lia
 * "Entrar na sua conta" e concluía, com toda a razão, que tinha caído fora.
 *
 * Este teste reproduz o caminho exato do celular dele:
 *
 *   1. entra uma vez;
 *   2. FECHA a aba (como fechar o aplicativo), mantendo o armazenamento —
 *      é o que o iPhone faz com um site na tela de início;
 *   3. abre de novo em `/`, que é o `start_url` do manifesto;
 *   4. tem de chegar ao painel sem digitar senha, pelos dois caminhos: o
 *      atalho na raiz e a tela de senha, que agora devolve quem já entrou.
 *
 * Também confere o programinha dos avisos (`/sw.js`) e o cartão que liga as
 * notificações. O Chromium daqui não consegue assinar de verdade (precisa do
 * serviço de notificação do Google), então o que se mede é a tela: o cartão
 * aparece, com o botão certo. Quem prova o caminho inteiro do aviso é
 * `testes/avisos-no-celular.js`.
 *
 * COMO RODAR:
 *     npm run start -- --port 3100 &
 *     BASE=http://localhost:3100 node testes/continuar-logado.js
 */

const { chromium, devices } = require("playwright");

const BASE = process.env.BASE || "http://localhost:3100";
const SENHA = process.env.SENHA || "PortariaObra2026";

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

(async () => {
  const navegador = await chromium.launch();
  const erros = [];

  // O mesmo contexto do início ao fim: é ele que guarda o login, como o
  // armazenamento do iPhone guarda entre uma abertura e outra.
  const contexto = await navegador.newContext({ ...devices["iPhone 14"] });

  /*
   * O Chromium sem janela responde "denied" para notificação, sempre.
   *
   * Não tem como contornar de verdade: `grantPermissions` e
   * `clearPermissions` não mudam nada, porque o modo sem janela não tem
   * onde mostrar notificação nenhuma. Então aqui a resposta é trocada por
   * "default" ANTES de a página rodar, só para o cartão de ligar os avisos
   * aparecer e poder ser conferido.
   *
   * É um remendo, e é honesto dizer o que ele mede: a tela do painel no
   * estado "ainda não ligou". Ele não prova que a assinatura funciona —
   * isso é `testes/avisos-no-celular.js`, que manda o aviso de verdade e
   * desembaralha o conteúdo. O estado "bloqueado", que é o natural daqui,
   * continua sendo testado no fim, sem remendo nenhum.
   */
  await contexto.addInitScript(() => {
    try {
      Object.defineProperty(Notification, "permission", {
        get: () => "default",
        configurable: true,
      });
    } catch {
      // navegador que não deixa; o teste do cartão falha e avisa
    }
  });
  const aba = (titulo) => {
    const p = contexto.newPage();
    return p.then((pagina) => {
      pagina.on("pageerror", (e) => erros.push(`${titulo}: ${e.message}`));
      return pagina;
    });
  };

  // ------------------------------------------------- 1. o service worker
  const sw = await contexto.request.get(`${BASE}/sw.js`);
  checar("/sw.js é servido", sw.ok(), `http ${sw.status()}`);
  const corpoSw = await sw.text();
  checar(
    "o service worker trata o aviso que chega",
    corpoSw.includes('addEventListener("push"') &&
      corpoSw.includes("showNotification"),
  );
  checar(
    "e NÃO guarda cópia do site (nenhum fetch interceptado)",
    !corpoSw.includes('addEventListener("fetch"'),
  );

  const manifesto = await contexto.request.get(`${BASE}/manifest.webmanifest`);
  const m = await manifesto.json();
  checar(
    "o manifesto diz standalone (sem isso o iPhone não avisa)",
    m.display === "standalone",
    m.display,
  );

  // ----------------------------------------------------- 2. entra uma vez
  const primeira = await aba("primeira abertura");
  await primeira.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await primeira.getByLabel("E-mail").fill("carlos@obra.com");
  await primeira.getByLabel("Senha").fill(SENHA);
  await primeira.getByRole("button", { name: "Entrar" }).click();
  await primeira.waitForURL("**/painel", { timeout: 25000 });
  checar("entra na primeira vez", true);

  await primeira
    .getByText("Receber com o app fechado")
    .waitFor({ timeout: 10000 })
    .then(() => checar("o painel oferece ligar os avisos", true))
    .catch(() => checar("o painel oferece ligar os avisos", false));

  const botaoDeAvisos = await primeira
    .getByRole("button", { name: "Ligar os avisos" })
    .isVisible();
  checar("com um botão, que é o que o iPhone exige", botaoDeAvisos);

  // FECHA o aplicativo. O armazenamento fica, como no celular.
  await primeira.close();

  // ------------------------------- 3. abre de novo na raiz, como o ícone
  const segunda = await aba("segunda abertura");
  await segunda.goto(BASE, { waitUntil: "networkidle" });

  let atalho = false;
  try {
    await segunda
      .getByRole("link", { name: /Abrir meu painel/ })
      .waitFor({ timeout: 8000 });
    atalho = true;
  } catch {
    atalho = false;
  }
  checar("a raiz mostra 'Abrir meu painel' para quem está logado", atalho);

  if (atalho) {
    await segunda.getByRole("link", { name: /Abrir meu painel/ }).click();
    await segunda.waitForURL("**/painel", { timeout: 20000 });
    checar("o atalho leva ao painel, sem senha", true);
    await segunda
      .getByText("Carlos", { exact: false })
      .first()
      .waitFor({ timeout: 10000 });
    checar("e é a conta de antes, não uma nova", true);
  }
  await segunda.close();

  // --------------- 4. e a tela de senha devolve quem já está logado
  const terceira = await aba("tela de senha");
  await terceira.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  let voltou = false;
  try {
    await terceira.waitForURL("**/painel", { timeout: 20000 });
    voltou = true;
  } catch {
    voltou = false;
  }
  checar(
    "quem já entrou não vê o formulário de senha de novo",
    voltou,
    terceira.url().replace(BASE, ""),
  );

  // Era isto que fazia parecer deslogado: o formulário aparecia.
  const pediuSenha = await terceira
    .getByText("Entrar na sua conta")
    .isVisible()
    .catch(() => false);
  checar("o formulário não fica na frente dele", !pediuSenha);
  await terceira.close();

  // ------------------------- 5. o visitante não vê nada disso
  const visitante = await navegador.newContext({ ...devices["iPhone 14"] });
  const anonimo = await visitante.newPage();
  anonimo.on("pageerror", (e) => erros.push("visitante: " + e.message));
  await anonimo.goto(BASE, { waitUntil: "networkidle" });
  await anonimo.waitForTimeout(2500);
  const viuAtalho = await anonimo
    .getByRole("link", { name: /Abrir meu painel/ })
    .isVisible()
    .catch(() => false);
  checar("visitante no portão não vê atalho de painel nenhum", !viuAtalho);

  // ------------------ 6. e quem bloqueou os avisos recebe a saída certa
  const bloqueado = await navegador.newContext({ ...devices["iPhone 14"] });
  const semAvisos = await bloqueado.newPage();
  semAvisos.on("pageerror", (e) => erros.push("bloqueado: " + e.message));
  await semAvisos.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await semAvisos.getByLabel("E-mail").fill("carlos@obra.com");
  await semAvisos.getByLabel("Senha").fill(SENHA);
  await semAvisos.getByRole("button", { name: "Entrar" }).click();
  await semAvisos.waitForURL("**/painel", { timeout: 25000 });
  let explicou = false;
  try {
    await semAvisos
      .getByText(/Ajustes do celular/)
      .waitFor({ timeout: 10000 });
    explicou = true;
  } catch {
    explicou = false;
  }
  checar(
    "avisos bloqueados: a tela diz onde liberar, não 'não suportado'",
    explicou,
  );
  await semAvisos.close();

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

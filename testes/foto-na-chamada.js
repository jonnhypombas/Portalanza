/**
 * A foto do visitante aparece para quem atende?
 *
 * Este teste existe por causa de um bug que o teste anterior não pegava, e
 * a diferença é só a ORDEM:
 *
 *   - o teste antigo logava o almoxarife DEPOIS de a chamada existir, então
 *     a foto já estava no balde e a primeira busca achava na hora;
 *   - na obra o almoxarife já está com o painel aberto, esperando. A foto
 *     sobe um instante depois de a portaria começar a tocar, e é aí que o
 *     painel precisa insistir até ela chegar.
 *
 * O bug: o efeito que buscava a foto dependia dos objetos da visita, que o
 * tempo real recria a cada evento. O efeito rodava de novo, a limpeza matava
 * a cadeia de tentativas, e a execução nova desistia por achar que a foto já
 * tinha sido pedida. Só funcionava se a primeiríssima tentativa achasse o
 * arquivo — exatamente o caso do teste antigo.
 *
 * Então: aqui o almoxarife entra PRIMEIRO. Sempre.
 */

const { chromium, devices } = require("playwright");

const BASE = process.env.BASE || "http://localhost:3100";

const { telaDoVisitante, telefoneDoTeste } = require("./obra");
const SELO = Date.now().toString(36).slice(-4).toUpperCase();
const NOME = `Foto Na Ordem ${SELO}`;

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

(async () => {
  const navegador = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const erros = [];

  // ------------------------------------------- 1. o almoxarife chega antes
  const ctxAlmoxarife = await navegador.newContext({
    ...devices["Pixel 7"],
    permissions: ["microphone"],
  });
  const almoxarife = await ctxAlmoxarife.newPage();
  almoxarife.on("pageerror", (e) => erros.push("almoxarife: " + e.message));

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 25000 });
  checar("o almoxarife está no painel ANTES de a chamada chegar", true);

  // Deixa o painel assentar, para que a chamada chegue pelo tempo real e não
  // pela carga inicial da página. É essa a situação que quebrava.
  await almoxarife.waitForTimeout(3000);

  // ------------------------------------------- 2. o visitante chama agora
  const ctxVisitante = await navegador.newContext({
    ...devices["iPhone 13"],
    permissions: ["microphone", "camera"],
  });
  const visitante = await ctxVisitante.newPage();
  visitante.on("pageerror", (e) => erros.push("visitante: " + e.message));

  // ATRASA O ENVIO DA FOTO de propósito, uns 7 segundos.
  //
  // Sem isto o teste não serve para nada: aqui o envio termina em
  // milissegundos, a primeiríssima busca do painel já acha o arquivo, e a
  // teimosia do painel — que é o que este teste existe para medir — nunca
  // é exercitada. No 4G da obra, com o celular do visitante pendurado numa
  // antena distante, é o atraso que manda.
  const ATRASO_DO_ENVIO = 7000;
  await visitante.route(
    (url) => url.pathname.includes("/storage/v1/object/selfies"),
    async (rota) => {
      await new Promise((r) => setTimeout(r, ATRASO_DO_ENVIO));
      await rota.continue();
    },
  );

  await visitante.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await visitante.getByRole("button", { name: /Almoxarifado/ }).click();
  await visitante.getByLabel("Seu nome").fill(NOME);
  await visitante.getByLabel(/Empresa/).fill("Cimentos Vale");
  await visitante.getByLabel("Telefone").fill(telefoneDoTeste());
  await visitante.getByLabel("Motivo da visita").fill("Entrega de cimento e areia");
  await visitante.getByLabel("CPF").fill("52998224725");

  await visitante.getByRole("button", { name: "Tirar foto" }).click();
  await visitante.getByRole("button", { name: "Tirar a foto" }).waitFor({ timeout: 10000 });
  // a câmera falsa leva um instante para ter quadro
  await visitante.waitForTimeout(1200);
  await visitante.getByRole("button", { name: "Tirar a foto" }).click();
  await visitante.getByRole("button", { name: "Tirar outra" }).waitFor({ timeout: 10000 });
  await visitante.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();

  await visitante
    .getByRole("dialog", { name: /Chamando Almoxarifado/ })
    .waitFor({ timeout: 25000 });
  checar("a chamada saiu", true);

  // ------------------------------------- 3. a portaria toca no painel
  const tocando = almoxarife.getByText(NOME);
  await tocando.waitFor({ timeout: 25000 });
  checar("a chamada aparece no painel pelo tempo real", true);

  // ---------------------------------------------- 4. e a foto aparece
  const foto = almoxarife.getByAltText(`Foto de ${NOME}, tirada no portão`);
  let apareceu = true;
  try {
    // Prazo generoso de propósito: a foto sobe depois da chamada, e é a
    // insistência do painel que este teste mede.
    await foto.waitFor({ timeout: 30000 });
  } catch {
    apareceu = false;
  }
  checar("a FOTO do visitante aparece para quem atende", apareceu);

  if (apareceu) {
    await almoxarife
      .waitForFunction(
        () => {
          const img = document.querySelector('img[alt^="Foto de"]');
          return img && img.complete;
        },
        { timeout: 20000 },
      )
      .catch(() => {});
    const carregou = await foto.evaluate(
      (img) => img.complete && img.naturalWidth > 0,
    );
    checar(
      "a imagem carregou de verdade, não é moldura vazia",
      carregou,
      await foto.evaluate((img) => `${img.naturalWidth}x${img.naturalHeight}`),
    );

    const endereco = await foto.getAttribute("src");
    checar(
      "o endereço é assinado e temporário",
      /token=/.test(endereco || ""),
      (endereco || "").slice(0, 55) + "…",
    );
  }

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/foto-na-ordem.png",
    fullPage: true,
  });

  // --------------------------------------------- 5. arruma a casa
  // Recusa a visita, para não deixar ninguém "chamando" no painel real.
  const recusar = almoxarife.getByRole("button", { name: /Recusar/ });
  if (await recusar.isVisible().catch(() => false)) {
    await recusar.click();
    await almoxarife.waitForTimeout(1500);
  }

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

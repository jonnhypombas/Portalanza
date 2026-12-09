/**
 * A câmera falhar não pode derrubar a chamada.
 *
 * Voz é o que não pode faltar: é com ela que a pessoa no portão diz quem é
 * e o que quer. A câmera é bem-vinda e dispensável. Então este teste quebra
 * a câmera DE PROPÓSITO, no meio do caminho, e exige que a conversa aconteça
 * do mesmo jeito.
 *
 * O jeito de quebrar: a selfie do formulário usa a câmera e precisa
 * funcionar, senão não dá nem para chamar. Então só o SEGUNDO pedido de
 * câmera — o da chamada ao vivo — é recusado. Isso imita o caso real de o
 * aparelho entregar a câmera para a foto e depois ela ficar ocupada, ou a
 * pessoa tapar a lente, ou o navegador desistir.
 *
 * É também o teste que prova que pedir câmera e microfone em chamadas
 * separadas não foi preciosismo: num pedido só, a câmera falhando levaria o
 * microfone com ela.
 */

const { chromium, devices } = require("playwright");

const BASE = process.env.BASE || "http://localhost:3100";

const { telaDoVisitante, telefoneDoTeste } = require("./obra");
const SELO = Date.now().toString(36).slice(-4).toUpperCase();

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

  const ctxAlmoxarife = await navegador.newContext({
    ...devices["Pixel 7"],
    permissions: ["microphone"],
  });
  const almoxarife = await ctxAlmoxarife.newPage();
  almoxarife.on("pageerror", (e) => erros.push("almoxarife: " + e.message));

  const ctxVisitante = await navegador.newContext({
    ...devices["iPhone 13"],
    permissions: ["microphone", "camera"],
  });
  const visitante = await ctxVisitante.newPage();
  visitante.on("pageerror", (e) => erros.push("visitante: " + e.message));

  // A primeira câmera (a da selfie) passa. A segunda (a da chamada) falha.
  await visitante.addInitScript(() => {
    let pedidosDeVideo = 0;
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = function (restricoes) {
      if (restricoes && restricoes.video) {
        pedidosDeVideo += 1;
        if (pedidosDeVideo >= 2) {
          const erro = new Error("camera ocupada, de proposito");
          erro.name = "NotReadableError";
          return Promise.reject(erro);
        }
      }
      return original(restricoes);
    };
  });

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 25000 });
  await almoxarife.waitForTimeout(2000);

  const NOME = `Sem Camera ${SELO}`;
  await visitante.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await visitante.getByRole("button", { name: /Almoxarifado/ }).click();
  await visitante.getByLabel("Seu nome").fill(NOME);
  await visitante.getByLabel(/Empresa/).fill("Cimentos Vale");
  await visitante.getByLabel("Telefone").fill(telefoneDoTeste());
  await visitante.getByLabel("Motivo da visita").fill("Entrega de cimento");
  await visitante.getByLabel("CPF").fill("52998224725");
  await visitante.getByRole("button", { name: "Tirar foto" }).click();
  await visitante.getByRole("button", { name: "Tirar a foto" }).waitFor({ timeout: 10000 });
  await visitante.waitForTimeout(1200);
  await visitante.getByRole("button", { name: "Tirar a foto" }).click();
  await visitante.getByRole("button", { name: "Tirar outra" }).waitFor({ timeout: 10000 });
  checar("a foto do formulário funcionou (primeira câmera)", true);

  await visitante.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();
  await almoxarife.getByText(NOME).waitFor({ timeout: 25000 });
  await almoxarife.getByRole("button", { name: /Aceitar/ }).click();

  // ------------------------------------------------- a conversa acontece
  await almoxarife
    .getByRole("dialog", { name: new RegExp(`Conversa com ${NOME}`) })
    .waitFor({ timeout: 25000 });
  checar("a chamada foi atendida mesmo com a câmera ao vivo falhando", true);

  await visitante
    .getByRole("dialog", { name: /Em conversa com Almoxarifado/ })
    .waitFor({ timeout: 25000 });
  checar("o visitante entra na tela de conversa", true);

  // ------------------------------------------------- A VOZ é o que importa
  await almoxarife
    .waitForFunction(
      () => {
        const a = document.querySelector("audio");
        const s = a && a.srcObject;
        return s && s.getAudioTracks().some((t) => t.readyState === "live");
      },
      { timeout: 30000 },
    )
    .catch(() => {});
  const vozNoAlmoxarife = await almoxarife.evaluate(() => {
    const a = document.querySelector("audio");
    const s = a && a.srcObject;
    return s ? s.getAudioTracks().filter((t) => t.readyState === "live").length : 0;
  });
  checar(
    "quem atende recebe a VOZ do visitante",
    vozNoAlmoxarife > 0,
    `${vozNoAlmoxarife} faixa(s) viva(s)`,
  );

  const vozNoVisitante = await visitante.evaluate(() => {
    const a = document.querySelector("audio");
    const s = a && a.srcObject;
    return s ? s.getAudioTracks().filter((t) => t.readyState === "live").length : 0;
  });
  checar(
    "o visitante recebe a voz de quem atende",
    vozNoVisitante > 0,
    `${vozNoVisitante} faixa(s) viva(s)`,
  );

  // ------------------------------- e a tela não promete o que não existe
  const temAoVivo = await almoxarife
    .getByLabel(`Vídeo ao vivo de ${NOME}`)
    .isVisible()
    .catch(() => false);
  checar("quem atende NÃO vê selo de 'ao vivo' sem vídeo", !temAoVivo);

  // Com prazo, e não `isVisible()` na hora: aqui o almoxarife atende assim
  // que o nome aparece, então a foto ainda está subindo. Conferir na hora
  // reprovava o produto por um atraso que é de propósito — a chamada toca
  // antes de a foto terminar de subir, para a portaria não esperar upload.
  let temFoto = true;
  try {
    await almoxarife
      .getByAltText(`Foto de ${NOME}, tirada no portão`)
      .waitFor({ timeout: 30000 });
  } catch {
    temFoto = false;
  }
  checar(
    "mas vê a foto tirada no portão, que é o degrau de baixo",
    temFoto,
  );

  const avisoIndevido = await visitante
    .getByText(/sua câmera está ligada/i)
    .isVisible()
    .catch(() => false);
  checar("o visitante NÃO é avisado de câmera ligada", !avisoIndevido);

  const instrucaoDeOuvido = await visitante
    .getByText(/Encoste o celular no ouvido/i)
    .isVisible()
    .catch(() => false);
  checar(
    "e a instrução volta a ser 'encoste o celular no ouvido'",
    instrucaoDeOuvido,
  );

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/video-sem-camera.png",
    fullPage: true,
  });

  const encerrar = almoxarife.getByRole("button", { name: /Recusar|Encerrar/ });
  if (await encerrar.first().isVisible().catch(() => false)) {
    await encerrar.first().click();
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

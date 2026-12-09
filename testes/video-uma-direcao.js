/**
 * O vídeo vai do visitante para quem atende, e SÓ nessa direção.
 *
 * As duas metades importam igual:
 *
 *   - quem atende precisa VER o visitante;
 *   - quem atende NÃO PODE ser visto, e a câmera dele não deve nem acender.
 *     Quem trabalha na obra atende de dentro do barracão, almoçando, às
 *     vezes no banheiro. Se a câmera dele ligar, a função está errada,
 *     mesmo que a imagem não chegue a aparecer para ninguém.
 *
 * E a chamada tem que continuar funcionando sem câmera nenhuma, porque voz
 * é o que não pode faltar.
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

/** Conta quantas vezes a página pediu câmera ao navegador. */
const espiarCamera = (pagina) =>
  pagina.addInitScript(() => {
    window.__pedidosDeMidia = [];
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = function (restricoes) {
      window.__pedidosDeMidia.push({
        video: Boolean(restricoes && restricoes.video),
        audio: Boolean(restricoes && restricoes.audio),
      });
      return original(restricoes);
    };
  });

const pedidos = (pagina) => pagina.evaluate(() => window.__pedidosDeMidia || []);

// Quem quiser ver o que os dois lados combinaram no SDP: está em
// `video-no-iphone.js`, que espia isso sem o site precisar expor nada.
// Aqui havia uma função que lia uma variável global (`__conexaoParaTeste`)
// que o site nunca criou: nunca foi chamada e nunca teria funcionado.

async function chamar(visitante, nome) {
  await visitante.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await visitante.getByRole("button", { name: /Almoxarifado/ }).click();
  await visitante.getByLabel("Seu nome").fill(nome);
  await visitante.getByLabel(/Empresa/).fill("Cimentos Vale");
  await visitante.getByLabel("Telefone").fill(telefoneDoTeste());
  await visitante.getByLabel("Motivo da visita").fill("Entrega de cimento");
  await visitante.getByLabel("CPF").fill("52998224725");
  await visitante.getByRole("button", { name: "Tirar foto" }).click();
  await visitante.getByRole("button", { name: "Tirar a foto" }).waitFor({ timeout: 10000 });
  await visitante.waitForTimeout(1200);
  await visitante.getByRole("button", { name: "Tirar a foto" }).click();
  await visitante.getByRole("button", { name: "Tirar outra" }).waitFor({ timeout: 10000 });
  await visitante.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();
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
    permissions: ["microphone", "camera"],
  });
  const almoxarife = await ctxAlmoxarife.newPage();
  almoxarife.on("pageerror", (e) => erros.push("almoxarife: " + e.message));
  await espiarCamera(almoxarife);

  const ctxVisitante = await navegador.newContext({
    ...devices["iPhone 13"],
    permissions: ["microphone", "camera"],
  });
  const visitante = await ctxVisitante.newPage();
  visitante.on("pageerror", (e) => erros.push("visitante: " + e.message));
  await espiarCamera(visitante);

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 25000 });
  await almoxarife.waitForTimeout(2000);

  const NOME = `Video ${SELO}`;
  await chamar(visitante, NOME);
  await almoxarife.getByText(NOME).waitFor({ timeout: 25000 });

  // ------------------------------------------------------ atende a chamada
  await almoxarife.getByRole("button", { name: /Aceitar/ }).click();
  await almoxarife
    .getByRole("dialog", { name: new RegExp(`Conversa com ${NOME}`) })
    .waitFor({ timeout: 25000 });
  checar("a chamada foi atendida", true);

  // --------------------------------------- 1. quem atende VÊ o visitante
  const aoVivo = almoxarife.getByLabel(`Vídeo ao vivo de ${NOME}`);
  let apareceu = true;
  try {
    await aoVivo.waitFor({ timeout: 30000 });
  } catch {
    apareceu = false;
  }
  checar("quem atende vê o vídeo ao vivo do visitante", apareceu);

  if (apareceu) {
    // Esperar quadro de verdade: um <video> existe antes de receber imagem.
    await almoxarife
      .waitForFunction(
        () => {
          const v = document.querySelector('video[aria-label^="Vídeo ao vivo"]');
          return v && v.videoWidth > 0 && v.readyState >= 2;
        },
        { timeout: 25000 },
      )
      .catch(() => {});
    const medida = await aoVivo.evaluate((v) => ({
      largura: v.videoWidth,
      altura: v.videoHeight,
      pronto: v.readyState,
      pausado: v.paused,
    }));
    checar(
      "a imagem está chegando de verdade, com quadro",
      medida.largura > 0 && medida.altura > 0 && !medida.pausado,
      JSON.stringify(medida),
    );

    // O tamanho na tela é o ponto da função: num círculo de 112 pixels,
    // que era como estava, não se reconhece ninguém. Se alguém encolher
    // isto sem querer, é aqui que aparece.
    const caixa = await aoVivo.boundingBox();
    checar(
      "o vídeo ocupa a tela, e não um selinho",
      caixa && caixa.width >= 240 && caixa.height >= 200,
      caixa ? `${Math.round(caixa.width)}x${Math.round(caixa.height)} px` : "sem caixa",
    );

    // E o botão de decidir continua alcançável. Medido de verdade, pela
    // posição na tela: `isVisible()` não serve aqui, porque ele considera
    // visível um botão que está no ar mas abaixo da dobra — que é
    // exatamente o defeito que o vídeo grande poderia causar.
    const abrir = almoxarife.getByRole("button", {
      name: /Abrir portão e liberar entrada/,
    });
    const caixaBotao = await abrir.boundingBox();
    const alturaDaTela = almoxarife.viewportSize().height;
    checar(
      "o botão de abrir o portão cabe na tela sem rolar",
      caixaBotao &&
        caixaBotao.y >= 0 &&
        caixaBotao.y + caixaBotao.height <= alturaDaTela + 1,
      caixaBotao
        ? `botão em y=${Math.round(caixaBotao.y)}..${Math.round(
            caixaBotao.y + caixaBotao.height,
          )}, tela tem ${alturaDaTela}`
        : "sem caixa",
    );
  }

  // ------------------------- 2. a câmera de quem atende NÃO foi ligada
  const pedidosDoAlmoxarife = await pedidos(almoxarife);
  checar(
    "a câmera de quem atende nunca é pedida",
    pedidosDoAlmoxarife.every((p) => p.video === false),
    JSON.stringify(pedidosDoAlmoxarife),
  );

  const pedidosDoVisitante = await pedidos(visitante);
  checar(
    "a câmera do visitante é pedida à parte do microfone",
    pedidosDoVisitante.some((p) => p.video === true && p.audio === false) &&
      pedidosDoVisitante.some((p) => p.audio === true && p.video === false),
    JSON.stringify(pedidosDoVisitante),
  );

  // ------------------------------ 3. o visitante vê a própria imagem
  const minhaImagem = visitante.getByLabel("A sua imagem, como a obra está vendo");
  const vejoMeuRosto = await minhaImagem.isVisible().catch(() => false);
  checar("o visitante vê a própria imagem (sabe que está sendo filmado)", vejoMeuRosto);

  const avisoDaCamera = await visitante
    .getByText(/sua câmera está ligada/i)
    .isVisible()
    .catch(() => false);
  checar("e é avisado por escrito de que a câmera está ligada", avisoDaCamera);

  const instrucao = await visitante
    .getByText(/à frente do rosto/i)
    .isVisible()
    .catch(() => false);
  checar(
    "a instrução deixa de ser 'encoste no ouvido' quando há câmera",
    instrucao,
  );

  // -------------------------------------------- 4. a voz continua de pé
  const vozOk = await almoxarife
    .getByText(/Em conversa|Conectando a voz/)
    .isVisible()
    .catch(() => false);
  checar("a voz da chamada continua funcionando", vozOk);

  const audioDoVisitante = await visitante.evaluate(() => {
    const a = document.querySelector("audio");
    const s = a && a.srcObject;
    return s ? s.getAudioTracks().length : 0;
  });
  checar(
    "o visitante continua recebendo o áudio de quem atende",
    audioDoVisitante > 0,
    `${audioDoVisitante} faixa(s)`,
  );

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/video-almoxarife.png",
    fullPage: true,
  });
  await visitante.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/video-visitante.png",
    fullPage: true,
  });

  // ------------------------------------------------- arruma a casa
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

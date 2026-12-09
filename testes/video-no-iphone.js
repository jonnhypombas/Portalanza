/**
 * O vídeo do visitante tem que chegar quando um dos lados é iPhone.
 *
 * Este é o teste que faltava. O `video-uma-direcao.js` roda os dois lados no
 * Chromium e passa — passava até contra a produção — enquanto na obra, com
 * aparelho de verdade, quem atende via só a foto. A diferença não estava na
 * rede nem no servidor: estava no navegador.
 *
 * O WebKit é o motor do Safari e de TODO navegador no iPhone (no iPhone até
 * o Chrome é WebKit por baixo). Então o lado que roda nele é o lado que está
 * num iPhone. Qual lado é o do iPhone muda tudo, e por isso é escolhível:
 *
 *   IPHONE=visitante   o visitante no iPhone, quem atende no Android
 *   IPHONE=atende      quem atende no iPhone, o visitante no Android
 *   IPHONE=ambos       os dois no iPhone
 *
 * O que ele checa, e é só isto que importa: a IMAGEM CHEGA, com quadro de
 * verdade, na tela de quem atende. Também imprime o que foi combinado entre
 * os dois lados (as linhas de vídeo do SDP), porque quando isso quebra de
 * novo é esse pedaço que diz por quê.
 *
 * Rodar:
 *   node testes/video-no-iphone.js                       (local, porta 3100)
 *   BASE=https://portalanza.vercel.app node testes/...   (produção)
 */

const { chromium, webkit, devices } = require("playwright");

const BASE = process.env.BASE || "http://localhost:3100";

const { telaDoVisitante, telefoneDoTeste } = require("./obra");
const IPHONE = process.env.IPHONE || "visitante";
const SELO = Date.now().toString(36).slice(-4).toUpperCase();

if (!["visitante", "atende", "ambos"].includes(IPHONE)) {
  console.error(`IPHONE precisa ser visitante, atende ou ambos — veio "${IPHONE}"`);
  process.exit(1);
}
const atendeNoIphone = IPHONE === "atende" || IPHONE === "ambos";
const visitanteNoIphone = IPHONE === "visitante" || IPHONE === "ambos";

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

/**
 * Grava os SDP que a página gerou e recebeu, para o teste poder dizer o que
 * os dois lados combinaram. Fica só no teste: o site não ganha nada disso.
 */
const espiarCombinacao = (pagina) =>
  pagina.addInitScript(() => {
    window.__sdp = { gerado: [], recebido: [] };
    const P = window.RTCPeerConnection;
    if (!P) return;
    const local = P.prototype.setLocalDescription;
    const remoto = P.prototype.setRemoteDescription;
    P.prototype.setLocalDescription = function (d) {
      try {
        window.__sdp.gerado.push((d && d.sdp) || (this.localDescription || {}).sdp || "");
      } catch {}
      return local.apply(this, arguments);
    };
    P.prototype.setRemoteDescription = function (d) {
      try {
        window.__sdp.recebido.push((d && d.sdp) || "");
      } catch {}
      return remoto.apply(this, arguments);
    };
  });

/** As linhas de vídeo de um SDP, em uma linha de texto legível. */
const linhasDeVideo = (sdp) => {
  if (!sdp) return "(vazio)";
  const partes = sdp.split(/^m=/m).slice(1);
  const video = partes.find((p) => p.startsWith("video"));
  if (!video) return "SEM LINHA DE VÍDEO";
  const direcao =
    (video.match(/^a=(sendrecv|sendonly|recvonly|inactive)$/m) || [])[1] ||
    "sem direção";
  const msid = /^a=msid:/m.test(video) ? "com msid" : "sem msid";
  return `${direcao}, ${msid}`;
};

/** Lê as linhas de vídeo dos SDP guardados por uma das páginas. */
const combinacao = (pagina) =>
  pagina.evaluate(() => {
    const s = window.__sdp || { gerado: [], recebido: [] };
    return {
      gerado: s.gerado.map(window.linhasDeVideo),
      recebido: s.recebido.map(window.linhasDeVideo),
    };
  });

(async () => {
  console.log(`iPhone em: ${IPHONE}   site: ${BASE}\n`);

  const navChrome = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const navWebkit = await webkit.launch();

  const erros = [];

  const ctxAlmoxarife = await (atendeNoIphone ? navWebkit : navChrome).newContext({
    ...devices[atendeNoIphone ? "iPhone 13" : "Pixel 7"],
    permissions: ["microphone"],
  });
  const almoxarife = await ctxAlmoxarife.newPage();
  almoxarife.on("pageerror", (e) => erros.push("almoxarife: " + e.message));
  await espiarCombinacao(almoxarife);

  const ctxVisitante = await (visitanteNoIphone ? navWebkit : navChrome).newContext({
    ...devices[visitanteNoIphone ? "iPhone 13" : "Pixel 7"],
    permissions: ["microphone", "camera"],
  });
  const visitante = await ctxVisitante.newPage();
  visitante.on("pageerror", (e) => erros.push("visitante: " + e.message));
  await espiarCombinacao(visitante);

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 30000 });
  await almoxarife.waitForTimeout(2000);

  const NOME = `Iphone ${IPHONE[0].toUpperCase()}${SELO}`;
  await visitante.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await visitante.getByRole("button", { name: /Almoxarifado/ }).click();
  await visitante.getByLabel("Seu nome").fill(NOME);
  await visitante.getByLabel(/Empresa/).fill("Cimentos Vale");
  await visitante.getByLabel("Telefone").fill(telefoneDoTeste());
  await visitante.getByLabel("Motivo da visita").fill("Entrega de cimento");
  await visitante.getByLabel("CPF").fill("52998224725");

  await visitante.getByRole("button", { name: "Tirar foto" }).click();
  await visitante
    .getByRole("button", { name: "Tirar a foto" })
    .waitFor({ timeout: 20000 });
  await visitante.waitForTimeout(1500);
  await visitante.getByRole("button", { name: "Tirar a foto" }).click();
  await visitante
    .getByRole("button", { name: "Tirar outra" })
    .waitFor({ timeout: 20000 });
  checar("o visitante tira a selfie do formulário", true);

  await visitante.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();
  await almoxarife.getByText(NOME).waitFor({ timeout: 30000 });
  await almoxarife.getByRole("button", { name: /Aceitar/ }).click();

  await almoxarife
    .getByRole("dialog", { name: new RegExp(`Conversa com ${NOME}`) })
    .waitFor({ timeout: 30000 });
  checar("a chamada foi atendida", true);

  // ------------------------------------------- a voz, que é o essencial
  const voz = await almoxarife
    .waitForFunction(
      () => {
        const a = document.querySelector("audio");
        const s = a && a.srcObject;
        return s && s.getAudioTracks().some((t) => t.readyState === "live")
          ? s.getAudioTracks().length
          : false;
      },
      { timeout: 40000 },
    )
    .then((r) => r.jsonValue())
    .catch(() => 0);
  checar("quem atende recebe a voz do visitante", voz > 0, `${voz} faixa(s)`);

  // -------------------------------------- A IMAGEM: o que este teste existe
  const aoVivo = almoxarife.getByLabel(`Vídeo ao vivo de ${NOME}`);
  let apareceu = true;
  try {
    await aoVivo.waitFor({ timeout: 40000 });
  } catch {
    apareceu = false;
  }
  checar("quem atende vê o vídeo ao vivo do visitante", apareceu);

  let medida = null;
  if (apareceu) {
    await almoxarife
      .waitForFunction(
        () => {
          const v = document.querySelector('video[aria-label^="Vídeo ao vivo"]');
          return v && v.videoWidth > 0 && v.readyState >= 2;
        },
        { timeout: 30000 },
      )
      .catch(() => {});
    medida = await aoVivo.evaluate((v) => ({
      largura: v.videoWidth,
      altura: v.videoHeight,
      pronto: v.readyState,
      pausado: v.paused,
    }));
    checar(
      "a imagem chega com quadro de verdade",
      medida.largura > 0 && medida.altura > 0 && !medida.pausado,
      JSON.stringify(medida),
    );
  }

  // ------------------------------------------------- o que foi combinado
  console.log("\n  — o que os dois lados combinaram para o vídeo —");
  await almoxarife.evaluate(`window.linhasDeVideo = ${linhasDeVideo.toString()}`);
  await visitante.evaluate(`window.linhasDeVideo = ${linhasDeVideo.toString()}`);
  const sdpAlmoxarife = await combinacao(almoxarife);
  const sdpVisitante = await combinacao(visitante);
  console.log(`  oferta de quem atende:     ${sdpAlmoxarife.gerado.join(" | ") || "(nenhuma)"}`);
  console.log(`  oferta como o visitante viu:${sdpVisitante.recebido.join(" | ") || "(nenhuma)"}`);
  console.log(`  resposta do visitante:     ${sdpVisitante.gerado.join(" | ") || "(nenhuma)"}`);
  console.log(`  resposta como atende viu:  ${sdpAlmoxarife.recebido.join(" | ") || "(nenhuma)"}\n`);

  checar(
    "o visitante responde dizendo que ENVIA vídeo",
    sdpVisitante.gerado.some((l) => l.startsWith("sendonly") || l.startsWith("sendrecv")),
    sdpVisitante.gerado.join(" | "),
  );

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/iphone-almoxarife.png",
    fullPage: true,
  });
  await visitante.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/iphone-visitante.png",
    fullPage: true,
  });

  const encerrar = almoxarife.getByRole("button", { name: /Recusar|Encerrar/ });
  if (await encerrar.first().isVisible().catch(() => false)) {
    await encerrar.first().click();
    await almoxarife.waitForTimeout(1500);
  }

  checar("nenhum erro de JavaScript", erros.length === 0, erros.join(" | "));

  await navChrome.close();
  await navWebkit.close();

  const falhas = resultados.filter((r) => !r).length;
  console.log(
    `${resultados.length - falhas}/${resultados.length} verificações passaram`,
  );
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error("quebrou:", e.message);
  process.exit(1);
});

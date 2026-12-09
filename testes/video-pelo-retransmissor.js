/**
 * O vídeo tem que chegar quando a conversa passa pelo RETRANSMISSOR.
 *
 * Este é o buraco dos outros testes. Neles os dois navegadores estão na
 * mesma máquina, então a conexão se fecha pelo caminho direto e o
 * retransmissor da Cloudflare (TURN) nunca é usado. Na obra é o contrário:
 * dois celulares no 4G quase sempre precisam dele, porque a operadora põe
 * milhares de clientes atrás do mesmo endereço.
 *
 * E o retransmissor trata voz e vídeo como coisas separadas: cada um pode
 * precisar da sua própria reserva de canal. Voz passar não garante que
 * vídeo passe.
 *
 * O teste obriga os dois lados a usarem SÓ o retransmissor
 * (`iceTransportPolicy: "relay"`), que é o pior caso da obra. A troca é
 * feita por fora, no navegador do teste — o site não sabe que está sendo
 * testado e não ganha nenhum código para isso.
 *
 * Precisa rodar contra um site com TURN configurado:
 *   BASE=https://portalanza.vercel.app node testes/video-pelo-retransmissor.js
 */

const { chromium, devices } = require("playwright");

const BASE = process.env.BASE || "https://portalanza.vercel.app";

const { telaDoVisitante, telefoneDoTeste } = require("./obra");
const SELO = Date.now().toString(36).slice(-4).toUpperCase();

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

/**
 * Obriga a página a só aceitar caminho pelo retransmissor, e anota os tipos
 * de candidato que apareceram, para o teste poder dizer se havia TURN.
 */
const sóPeloRetransmissor = (pagina) =>
  pagina.addInitScript(() => {
    window.__rede = { host: 0, srflx: 0, relay: 0, estados: [], erros: [] };
    const Original = window.RTCPeerConnection;
    if (!Original) return;

    class PeloRetransmissor extends Original {
      constructor(config) {
        super({ ...(config || {}), iceTransportPolicy: "relay" });
        this.addEventListener("icecandidate", (e) => {
          const t = e.candidate && e.candidate.type;
          if (t && window.__rede[t] !== undefined) window.__rede[t] += 1;
        });
        this.addEventListener("icecandidateerror", (e) => {
          if (window.__rede.erros.length < 5) {
            window.__rede.erros.push(`${e.errorCode} ${e.errorText || ""}`.trim());
          }
        });
        this.addEventListener("connectionstatechange", () => {
          window.__rede.estados.push(this.connectionState);
        });
      }
    }
    window.RTCPeerConnection = PeloRetransmissor;
    window.webkitRTCPeerConnection = PeloRetransmissor;
  });

const rede = (pagina) => pagina.evaluate(() => window.__rede || null);

async function chamar(visitante, nome) {
  await visitante.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await visitante.getByRole("button", { name: /Almoxarifado/ }).click();
  await visitante.getByLabel("Seu nome").fill(nome);
  await visitante.getByLabel(/Empresa/).fill("Cimentos Vale");
  await visitante.getByLabel("Telefone").fill(telefoneDoTeste());
  await visitante.getByLabel("Motivo da visita").fill("Entrega de cimento");
  await visitante.getByLabel("CPF").fill("52998224725");
  await visitante.getByRole("button", { name: "Tirar foto" }).click();
  await visitante.getByRole("button", { name: "Tirar a foto" }).waitFor({ timeout: 15000 });
  await visitante.waitForTimeout(1200);
  await visitante.getByRole("button", { name: "Tirar a foto" }).click();
  await visitante.getByRole("button", { name: "Tirar outra" }).waitFor({ timeout: 15000 });
  await visitante.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();
}

(async () => {
  console.log(`só pelo retransmissor   site: ${BASE}\n`);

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
  await sóPeloRetransmissor(almoxarife);

  const ctxVisitante = await navegador.newContext({
    ...devices["iPhone 13"],
    permissions: ["microphone", "camera"],
  });
  const visitante = await ctxVisitante.newPage();
  visitante.on("pageerror", (e) => erros.push("visitante: " + e.message));
  await sóPeloRetransmissor(visitante);

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 30000 });
  await almoxarife.waitForTimeout(2000);

  const NOME = `Relay ${SELO}`;
  await chamar(visitante, NOME);
  await almoxarife.getByText(NOME).waitFor({ timeout: 30000 });
  await almoxarife.getByRole("button", { name: /Aceitar/ }).click();
  await almoxarife
    .getByRole("dialog", { name: new RegExp(`Conversa com ${NOME}`) })
    .waitFor({ timeout: 30000 });
  checar("a chamada foi atendida", true);

  // Sem candidato de retransmissor o teste não testa nada: avisa alto.
  await almoxarife.waitForTimeout(8000);
  const redeAlmoxarife = await rede(almoxarife);
  const redeVisitante = await rede(visitante);
  console.log(`  rede de quem atende: ${JSON.stringify(redeAlmoxarife)}`);
  console.log(`  rede do visitante:   ${JSON.stringify(redeVisitante)}\n`);
  checar(
    "o retransmissor respondeu aos dois lados",
    redeAlmoxarife.relay > 0 && redeVisitante.relay > 0,
    `atende=${redeAlmoxarife.relay} visitante=${redeVisitante.relay}`,
  );

  // ------------------------------------------------------------- a voz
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
  checar("a voz passa pelo retransmissor", voz > 0, `${voz} faixa(s)`);

  // ----------------------------------------------------------- a imagem
  let apareceu = true;
  try {
    await almoxarife
      .getByLabel(`Vídeo ao vivo de ${NOME}`)
      .waitFor({ timeout: 40000 });
  } catch {
    apareceu = false;
  }
  checar("o VÍDEO passa pelo retransmissor", apareceu);

  if (apareceu) {
    const comQuadro = await almoxarife
      .waitForFunction(
        () => {
          const v = document.querySelector('video[aria-label^="Vídeo ao vivo"]');
          return v && v.videoWidth > 0 && v.readyState >= 2;
        },
        { timeout: 30000 },
      )
      .then(() => true)
      .catch(() => false);
    checar("e chega com imagem de verdade, não quadro preto", comQuadro);
  }

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/retransmissor.png",
    fullPage: false,
  });

  // Recusar, e não "encerrar sem decidir": sem decidir, a visita de teste
  // fica "chamando" no banco de produção e continua tocando no painel da
  // portaria de verdade.
  const recusar = almoxarife.getByRole("button", { name: /^Recusar entrada$/ });
  if (await recusar.isVisible().catch(() => false)) {
    await recusar.click();
    await almoxarife.waitForTimeout(2500);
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

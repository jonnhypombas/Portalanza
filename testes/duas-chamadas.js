/**
 * A segunda chamada tem que funcionar igual à primeira.
 *
 * Por que isto merece teste próprio: a senha do retransmissor é guardada por
 * 45 minutos (`servidoresDeVoz`). Na PRIMEIRA chamada ela é buscada no
 * servidor, e essa busca leva uns décimos de segundo. Da segunda em diante
 * não há busca nenhuma.
 *
 * Isso muda o tempo de quem atende. Ele abre o canal de combinação e manda a
 * oferta logo depois. Mandar funciona de imediato, mas RECEBER só funciona
 * depois de o canal entrar no ar. Na primeira chamada a busca da senha dava
 * esse tempo de folga por acidente; na segunda, não dá. Se o visitante
 * responder antes de o canal de quem atende estar ouvindo, a resposta se
 * perde — o Realtime não guarda recado para quem chega depois.
 *
 * E o estrago é silencioso e enganoso: o visitante vê a própria câmera e
 * acha que está tudo bem, enquanto quem atende fica só com a foto e sem voz.
 * Era isso que acontecia na obra.
 *
 * Então o teste faz duas chamadas na MESMA tela de quem atende e exige que a
 * segunda entregue imagem e voz.
 *
 * Rodar:
 *   node testes/duas-chamadas.js
 *   BASE=https://portalanza.vercel.app node testes/duas-chamadas.js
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

async function abrirVisitante(navegador, nome) {
  const ctx = await navegador.newContext({
    ...devices["iPhone 13"],
    permissions: ["microphone", "camera"],
  });
  const pagina = await ctx.newPage();
  await pagina.goto(telaDoVisitante(BASE), { waitUntil: "networkidle" });
  await pagina.getByRole("button", { name: /Almoxarifado/ }).click();
  await pagina.getByLabel("Seu nome").fill(nome);
  await pagina.getByLabel(/Empresa/).fill("Cimentos Vale");
  await pagina.getByLabel("Telefone").fill(telefoneDoTeste());
  await pagina.getByLabel("Motivo da visita").fill("Entrega de cimento");
  await pagina.getByLabel("CPF").fill("52998224725");
  await pagina.getByRole("button", { name: "Tirar foto" }).click();
  await pagina.getByRole("button", { name: "Tirar a foto" }).waitFor({ timeout: 15000 });
  await pagina.waitForTimeout(1200);
  await pagina.getByRole("button", { name: "Tirar a foto" }).click();
  await pagina.getByRole("button", { name: "Tirar outra" }).waitFor({ timeout: 15000 });
  await pagina.getByRole("button", { name: /^Chamar Almoxarifado$/ }).click();
  return pagina;
}

/** Atende a chamada de `nome` e devolve o que chegou de imagem e de voz. */
async function atender(almoxarife, nome) {
  await almoxarife.getByText(nome).waitFor({ timeout: 30000 });
  await almoxarife.getByRole("button", { name: /Aceitar/ }).click();
  await almoxarife
    .getByRole("dialog", { name: new RegExp(`Conversa com ${nome}`) })
    .waitFor({ timeout: 30000 });

  let imagem = false;
  try {
    await almoxarife.getByLabel(`Vídeo ao vivo de ${nome}`).waitFor({ timeout: 25000 });
    await almoxarife.waitForFunction(
      () => {
        const v = document.querySelector('video[aria-label^="Vídeo ao vivo"]');
        return v && v.videoWidth > 0;
      },
      { timeout: 20000 },
    );
    imagem = true;
  } catch {
    imagem = false;
  }

  const voz = await almoxarife.evaluate(() => {
    const a = document.querySelector("audio");
    const s = a && a.srcObject;
    return s ? s.getAudioTracks().filter((t) => t.readyState === "live").length : 0;
  });

  return { imagem, voz };
}

/**
 * Fecha a visita RECUSANDO, nunca com "encerrar sem decidir".
 *
 * Encerrar sem decidir deixa a visita como "chamando" no banco, e o banco
 * é o de produção: a chamada de teste continuava tocando no painel da
 * portaria de verdade, na frente de quem está mesmo no portão. Recusar
 * resolve a visita e não deixa rastro tocando.
 */
async function encerrar(almoxarife) {
  const recusar = almoxarife.getByRole("button", { name: /^Recusar entrada$/ });
  if (await recusar.isVisible().catch(() => false)) {
    await recusar.click();
    await almoxarife.waitForTimeout(2500);
    return;
  }
  const semDecidir = almoxarife.getByRole("button", {
    name: /Encerrar a conversa sem decidir/,
  });
  if (await semDecidir.isVisible().catch(() => false)) {
    await semDecidir.click();
    await almoxarife.waitForTimeout(2000);
  }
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

  await almoxarife.goto(`${BASE}/entrar`, { waitUntil: "networkidle" });
  await almoxarife.getByLabel("E-mail").fill("carlos@obra.com");
  await almoxarife.getByLabel("Senha").fill("PortariaObra2026");
  await almoxarife.getByRole("button", { name: "Entrar" }).click();
  await almoxarife.waitForURL("**/painel", { timeout: 30000 });
  await almoxarife.waitForTimeout(2000);

  // ------------------------------------------------------ primeira chamada
  const NOME1 = `Duas A ${SELO}`;
  const visitante1 = await abrirVisitante(navegador, NOME1);
  const r1 = await atender(almoxarife, NOME1);
  checar("1ª chamada: a imagem chega", r1.imagem);
  checar("1ª chamada: a voz chega", r1.voz > 0, `${r1.voz} faixa(s)`);
  await encerrar(almoxarife);
  await visitante1.context().close();

  // ------------------------------- segunda chamada, com a senha já guardada
  const NOME2 = `Duas B ${SELO}`;
  const visitante2 = await abrirVisitante(navegador, NOME2);
  const r2 = await atender(almoxarife, NOME2);
  checar("2ª chamada: a imagem chega (era aqui que se perdia)", r2.imagem);
  checar("2ª chamada: a voz chega", r2.voz > 0, `${r2.voz} faixa(s)`);

  await almoxarife.screenshot({
    path: "/tmp/claude-0/s/988198294108/scratchpad/duas-chamadas.png",
    fullPage: true,
  });

  await encerrar(almoxarife);
  await visitante2.context().close();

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

/**
 * Um iDFace de mentira.
 *
 * Fala com a rota /api/acesso exatamente como o aparelho fala: POST em
 * `<caminho>/new_user_identified.fcgi`, corpo em x-www-form-urlencoded, e
 * espera de volta a "Mensagem de Retorno" com `result.event` e `actions`.
 *
 * O contrato veio de duas fontes que concordam: a documentação da Control iD
 * (controlid.com.br/docs/access-api-pt) e o emulador open source
 * victor-lis-bronzo/controlid-facial-emulator, que reproduz as mesmas rotas.
 */

const BASE = process.env.BASE || "http://localhost:3100";

const SEGREDO_ENTRADA_1 = "teste-segredo-entrada-p1-aaaaaa";
const SEGREDO_SAIDA_1 = "teste-segredo-saida-p1-aaaaaaa";
const SEGREDO_ENTRADA_2 = "teste-segredo-entrada-p2-aaaaaa";

/** Códigos dos trabalhadores de teste, no leitor do portão 1. */
const ANA_FORA_DO_HORARIO = 1;
const JOAO = 2;
const MARIA_SO_PORTAO_2 = 3;
const PEDRO_ASO_VENCIDO = 4;
const JOAO_NO_PORTAO_2 = 502;

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

let proximoEvento = 1;

/** Uma passada de rosto no leitor. */
async function passarRosto({
  segredo,
  codigo,
  deviceId,
  evento = null,
  confianca = 93.5,
  eventoDoAparelho = 7,
}) {
  const corpo = new URLSearchParams({
    device_id: deviceId,
    identifier_id: "0",
    event: String(eventoDoAparelho),
    user_id: String(codigo),
    user_name: "",
    portal_id: "1",
    time: String(Math.floor(Date.now() / 1000)),
    uuid: evento ?? `falso-${proximoEvento++}-${Date.now()}`,
    confidence: String(confianca),
    face_mask: "false",
  });

  const comecou = Date.now();
  const resposta = await fetch(
    `${BASE}/api/acesso/${encodeURIComponent(segredo)}/new_user_identified.fcgi`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    },
  );
  const levou = Date.now() - comecou;
  const texto = await resposta.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {
    /* fica null, e o teste reclama */
  }
  return { http: resposta.status, json, levou, texto };
}

function abriu(r) {
  return (
    r.json?.result?.event === 7 &&
    Array.isArray(r.json.result.actions) &&
    r.json.result.actions.length > 0
  );
}

function negou(r, motivoEsperado) {
  const negouMesmo =
    r.json?.result?.event === 6 &&
    Array.isArray(r.json.result.actions) &&
    r.json.result.actions.length === 0;
  if (!negouMesmo) return false;
  // Exigir o motivo e o que impede o teste de passar pelo motivo errado:
  // sem isto, um leitor travado por outro problema daria verde em tudo.
  if (!motivoEsperado) return true;
  return motivoEsperado.test(recado(r));
}

function recado(r) {
  return r.json?.result?.message ?? "";
}

(async () => {
  // ------------------------------------------------- a rota está no ar?
  const ping = await fetch(`${BASE}/api/acesso/qualquer/x`).then((r) => r.json());
  checar("a rota responde", ping?.pronto === true);

  // ---------------------------------------------- o que o aparelho manda
  const joaoEntra = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: JOAO,
    deviceId: "falso-entrada-1",
  });
  checar("João entra: o portão abre", abriu(joaoEntra), `http ${joaoEntra.http}`);
  checar(
    "a ação devolvida é a do iDFace (sec_box)",
    joaoEntra.json?.result?.actions?.[0]?.action === "sec_box",
    JSON.stringify(joaoEntra.json?.result?.actions),
  );
  checar(
    "o recado que vai para a tela do leitor traz o nome",
    /Bem-vindo/i.test(recado(joaoEntra)),
    recado(joaoEntra),
  );

  // --------------------------------------------- o prazo de 5 segundos
  checar(
    "respondeu dentro do prazo do aparelho (5 s)",
    joaoEntra.levou < 5000,
    `${joaoEntra.levou} ms`,
  );

  // ------------------------------------------------------- já está dentro
  const deNovo = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: JOAO,
    deviceId: "falso-entrada-1",
  });
  checar("João não entra duas vezes", negou(deNovo, /já está dentro/i), recado(deNovo));

  // ----------------------------------------------------------- ele sai
  const joaoSai = await passarRosto({
    segredo: SEGREDO_SAIDA_1,
    codigo: JOAO,
    deviceId: "falso-saida-1",
  });
  checar("João sai: a catraca libera", abriu(joaoSai), recado(joaoSai));

  const entraOutraVez = await passarRosto({
    segredo: SEGREDO_ENTRADA_2,
    codigo: JOAO_NO_PORTAO_2,
    deviceId: "falso-entrada-2",
  });
  checar(
    "depois de sair, entra pelo outro portão",
    abriu(entraOutraVez),
    recado(entraOutraVez),
  );

  // ------------------------------------------------ as regras da obra
  const pedro = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: PEDRO_ASO_VENCIDO,
    deviceId: "falso-entrada-1",
  });
  checar("ASO vencido é barrado", negou(pedro, /ASO vencido/i), recado(pedro));
  const maria = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: MARIA_SO_PORTAO_2,
    deviceId: "falso-entrada-1",
  });
  checar("quem só pode no portão 2 é barrado no 1", negou(maria, /não passa por este portão/i), recado(maria));

  const ana = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: ANA_FORA_DO_HORARIO,
    deviceId: "falso-entrada-1",
  });
  checar("fora do horário é barrado", negou(ana, /Fora do seu horário/i), recado(ana));

  // ------------------------------------- rosto que o aparelho não conheceu
  const ninguem = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: 0,
    deviceId: "falso-entrada-1",
    eventoDoAparelho: 3,
  });
  checar("rosto não reconhecido pelo aparelho é negado", negou(ninguem, /Não reconhecido/i), recado(ninguem));

  const desconhecido = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: 98765,
    deviceId: "falso-entrada-1",
  });
  checar("código fora do cadastro é negado", negou(desconhecido, /Não reconhecido/i), recado(desconhecido));

  // ------------------------------------------------ o leitor não é nosso
  const intruso = await passarRosto({
    segredo: "segredo-que-nao-existe-em-lugar-nenhum",
    codigo: JOAO,
    deviceId: "aparelho-de-fora",
  });
  checar(
    "leitor desconhecido: nega, mas responde 200",
    negou(intruso, /Leitor não autorizado/i) && intruso.http === 200,
    `http ${intruso.http} — ${recado(intruso)}`,
  );

  const clonado = await passarRosto({
    segredo: SEGREDO_ENTRADA_1,
    codigo: JOAO,
    deviceId: "aparelho-clonado",
  });
  checar("segredo em outro aparelho: nega", negou(clonado, /Aparelho não confere/i), recado(clonado));

  // --------------------------------------- o aparelho reenviando o evento
  const umUuid = `repetido-${Date.now()}`;
  const primeira = await passarRosto({
    segredo: SEGREDO_SAIDA_1,
    codigo: JOAO,
    deviceId: "falso-saida-1",
    evento: umUuid,
  });
  const segunda = await passarRosto({
    segredo: SEGREDO_SAIDA_1,
    codigo: JOAO,
    deviceId: "falso-saida-1",
    evento: umUuid,
  });
  checar(
    "evento reenviado recebe a mesma resposta",
    primeira.json?.result?.event === segunda.json?.result?.event &&
      recado(primeira) === recado(segunda),
    `${primeira.json?.result?.event}/${recado(primeira)} vs ${segunda.json?.result?.event}/${recado(segunda)}`,
  );

  // ---------------------------------------------- o aviso de "estou vivo"
  const vivo = await fetch(
    `${BASE}/api/acesso/${SEGREDO_ENTRADA_1}/device_is_alive.fcgi`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ access_logs: 0, device_id: 1, time: 1 }),
    },
  );
  checar(
    "o 'estou vivo' da contingência recebe sucesso",
    vivo.status >= 200 && vivo.status < 300,
    `http ${vivo.status}`,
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

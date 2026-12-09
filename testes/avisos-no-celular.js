/**
 * O aviso chega no celular quando o Portalanza está fechado?
 *
 * Não dá para testar com um iPhone de verdade daqui, mas dá para testar a
 * parte que é nossa — e é quase tudo. Este teste levanta um **serviço de
 * notificação falso**: um servidor local que faz o papel da Apple. O
 * aparelho falso tem um par de chaves de verdade, gerado aqui, e por isso o
 * teste consegue DESEMBARALHAR o aviso e conferir o texto exato que
 * apareceria na tela de bloqueio. Se este teste passa, o que falta do
 * caminho é só a Apple entregar a mensagem.
 *
 * O que ele prova:
 *   - só quem está logado consegue assinar, e assina em nome de si mesmo;
 *   - ninguém lê a tabela de assinaturas: nem visitante, nem funcionário;
 *   - a chave do servidor é conferida — chave errada não entrega endereço;
 *   - a chamada manda o aviso para o setor chamado, com o texto certo;
 *   - o aviso insiste (vem mais de uma vez, sozinho);
 *   - decidida a visita, a insistência para;
 *   - chamada de OUTRO setor não avisa este aparelho.
 *
 * COMO RODAR (precisa do `npm run build` feito antes):
 *     OBRA=<codigo> node testes/avisos-no-celular.js
 *
 * Ele levanta o site sozinho, numa porta própria, e derruba no fim. Com
 * BASE=... ele usa o site que já estiver de pé — mas aí a parte dos avisos
 * falha, pelo motivo do parágrafo seguinte.
 *
 * O CERTIFICADO. A biblioteca de avisos só fala https, sempre, sem opção de
 * desligar — e está certa: um aviso vai embaralhado para o aparelho, e deixar
 * cair para texto aberto não deveria ser um parâmetro que alguém pode passar
 * por engano. Então o serviço falso daqui também é https, com um certificado
 * gerado na hora em /tmp, e o site é levantado confiando SÓ nesse
 * certificado (NODE_EXTRA_CA_CERTS). Nada é afrouxado: a verificação de
 * certificado continua ligada, e nenhuma linha de código do site sabe que
 * isto é um teste.
 *
 * Demora ~45 segundos de propósito: boa parte do que ele mede é tempo (a
 * segunda insistência sai aos 12 segundos, e a terceira não deve sair).
 */

const { execSync, spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const https = require("https");
const ece = require("http_ece");

const [URL, CHAVE] = execSync(
  "set -a && . /home/user/portalanza/.env.local && set +a && " +
    "echo $NEXT_PUBLIC_SUPABASE_URL && echo $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  { shell: "/bin/bash" },
)
  .toString()
  .trim()
  .split("\n");

const { OBRA, telefoneDoTeste } = require("./obra");
const SENHA = process.env.SENHA || "PortariaObra2026";
/**
 * Porta sorteada a cada execução, e isto é um conserto.
 *
 * Era fixa. Quando o teste é interrompido (um `timeout`, um Ctrl-C), o
 * `next start` que ele subiu sobra rodando órfão — e a execução seguinte
 * encontrava aquela porta respondendo, concluía que o site estava de pé e
 * testava **a versão velha do código**. Levou um bom tempo para eu entender
 * por que uma correção que estava no arquivo não aparecia no resultado.
 */
const PORTA_DO_SITE = 3200 + Math.floor(Math.random() * 700);
const PASTA = "/tmp/portalanza-avisos";

const resultados = [];
function checar(nome, passou, extra = "") {
  resultados.push(passou);
  console.log(`${passou ? "ok  " : "FALHA"} ${nome}${extra ? ` — ${extra}` : ""}`);
}

async function entrar(email) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: CHAVE, "content-type": "application/json" },
    body: JSON.stringify({ email, password: SENHA }),
  });
  return (await r.json().catch(() => ({}))).access_token ?? null;
}

async function funcao(nome, token, parametros) {
  const r = await fetch(`${URL}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: {
      apikey: CHAVE,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
    },
    body: JSON.stringify(parametros ?? {}),
  });
  const texto = await r.text();
  let dados = null;
  try {
    dados = JSON.parse(texto);
  } catch {
    // corpo de erro não é JSON; `dados` fica nulo
  }
  return { http: r.status, dados, texto };
}

async function ler(caminho, token) {
  const r = await fetch(`${URL}/rest/v1/${caminho}`, {
    headers: {
      apikey: CHAVE,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  return { http: r.status, texto: await r.text() };
}

// ------------------------------------------------------- o aparelho falso

/**
 * Monta um "celular": o par de chaves com que o navegador real embaralharia
 * os avisos daquele aparelho, no mesmo formato (P-256, base64 de URL).
 */
function aparelhoFalso() {
  const chaves = crypto.createECDH("prime256v1");
  chaves.generateKeys();
  return {
    publica: chaves.getPublicKey().toString("base64url"),
    privada: chaves.getPrivateKey().toString("base64url"),
    segredo: crypto.randomBytes(16).toString("base64url"),
    _ecdh: chaves,
  };
}

/** Desembaralha o aviso, como o navegador faria antes de mostrá-lo. */
function abrirAviso(corpo, aparelho) {
  ece.keys = undefined; // a biblioteca guarda estado entre chamadas
  const texto = ece.decrypt(corpo, {
    version: "aes128gcm",
    privateKey: aparelho._ecdh,
    authSecret: Buffer.from(aparelho.segredo, "base64url"),
  });
  return JSON.parse(texto.toString("utf8"));
}

/**
 * Gera o certificado do serviço falso, e o pacote de confiança do site.
 *
 * O pacote junta as autoridades que o ambiente já usava com este
 * certificado novo: assim o site continua conseguindo falar com o Supabase
 * e com a Cloudflare, e passa a confiar também no 127.0.0.1 do teste.
 */
function prepararCertificado() {
  fs.mkdirSync(PASTA, { recursive: true });
  const chave = `${PASTA}/chave.pem`;
  const cert = `${PASTA}/cert.pem`;
  const confianca = `${PASTA}/confianca.pem`;

  if (!fs.existsSync(cert)) {
    execSync(
      `openssl req -x509 -newkey rsa:2048 -nodes -keyout ${chave} ` +
        `-out ${cert} -days 3650 -subj "/CN=portalanza-teste-de-avisos" ` +
        `-addext "subjectAltName=IP:127.0.0.1" ` +
        `-addext "basicConstraints=critical,CA:TRUE"`,
      { stdio: "ignore" },
    );
  }

  const deAntes = process.env.NODE_EXTRA_CA_CERTS;
  const pedacos = [];
  if (deAntes && fs.existsSync(deAntes)) pedacos.push(fs.readFileSync(deAntes));
  pedacos.push(fs.readFileSync(cert));
  fs.writeFileSync(confianca, Buffer.concat(pedacos));

  return { chave, cert, confianca };
}

/** Mata o site do teste e os filhos dele. */
function derrubar(processo) {
  if (!processo?.pid) return;
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    // já morreu
  }
}

/** Sobe o site numa porta própria, confiando no certificado do teste. */
async function subirOSite(confianca) {
  /*
   * `detached` para o teste poder matar o grupo inteiro no fim.
   *
   * `npx next start` abre neto: npx → next → next-server. Matando só o que
   * o spawn devolve, o next-server continua rodando, reparentado no init, e
   * ninguém mais sabe quem ele é. Com o grupo próprio, um sinal negativo
   * leva os três juntos.
   */
  const processo = spawn(
    "npx",
    ["next", "start", "--port", String(PORTA_DO_SITE)],
    {
      cwd: "/home/user/portalanza",
      env: { ...process.env, NODE_EXTRA_CA_CERTS: confianca },
      stdio: "ignore",
      detached: true,
    },
  );

  const base = `http://127.0.0.1:${PORTA_DO_SITE}`;
  for (let i = 0; i < 60; i += 1) {
    await esperar(500);
    try {
      const r = await fetch(base, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return { base, processo };
    } catch {
      // ainda subindo
    }
  }
  derrubar(processo);
  throw new Error(
    `o site não subiu na porta ${PORTA_DO_SITE}. Rodou \`npm run build\`?`,
  );
}

/** O serviço de notificação falso. Guarda tudo que chega. */
function servicoFalso(certificado) {
  const recebidos = [];
  const servidor = https.createServer(
    {
      key: fs.readFileSync(certificado.chave),
      cert: fs.readFileSync(certificado.cert),
    },
    (pedido, resposta) => {
      const pedacos = [];
      pedido.on("data", (p) => pedacos.push(p));
      pedido.on("end", () => {
        recebidos.push({
          caminho: pedido.url,
          cabecalhos: pedido.headers,
          corpo: Buffer.concat(pedacos),
          em: Date.now(),
        });
        // 201 é o que a Apple e a Google respondem quando aceitam.
        resposta.writeHead(201).end();
      });
    },
  );
  return new Promise((pronto) => {
    servidor.listen(0, "127.0.0.1", () =>
      pronto({ recebidos, porta: servidor.address().port, servidor }),
    );
  });
}

const esperar = (ms) => new Promise((p) => setTimeout(p, ms));

/** Abre a chamada pela rota do site, que é quem manda o aviso. */
async function chamar(base, setor, telefone) {
  const id = crypto.randomUUID();
  const r = await fetch(`${base}/api/chamar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id,
      obra: OBRA,
      nome: "Visitante Dos Avisos",
      empresa: "Teste Ltda",
      telefone,
      motivo: "teste dos avisos no celular",
      setor_id: setor,
      cpf: "52998224725",
      tem_selfie: false,
      turnstile: "",
    }),
  });
  return { id, resposta: await r.json().catch(() => ({})) };
}

(async () => {
  const [carlos, juliana] = await Promise.all([
    entrar("carlos@obra.com"),
    entrar("juliana@obra.com"),
  ]);
  checar("login do almoxarife (almoxarifado)", Boolean(carlos));
  checar("login da engenheira (engenharia)", Boolean(juliana));
  if (!carlos) process.exit(1);
  void juliana;

  const certificado = prepararCertificado();
  const { recebidos, porta, servidor } = await servicoFalso(certificado);
  const aparelho = aparelhoFalso();
  const endpoint = `https://127.0.0.1:${porta}/push/aparelho-de-teste`;

  // Com BASE=... usa o site que já está de pé; sem, sobe um só para cá.
  const deFora = process.env.BASE;
  const site = deFora
    ? { base: deFora, processo: null }
    : await subirOSite(certificado.confianca);
  const encerrar = () => {
    servidor.close();
    derrubar(site.processo);
  };
  if (deFora) {
    console.log(
      "    (usando o site de BASE; os avisos só chegam se ele tiver subido\n" +
        `     com NODE_EXTRA_CA_CERTS=${certificado.confianca})`,
    );
  }

  // --------------------------------------------------- quem pode assinar
  const semLogin = await funcao("guardar_assinatura", null, {
    p_endpoint: endpoint,
    p_p256dh: aparelho.publica,
    p_auth: aparelho.segredo,
  });
  checar(
    "visitante não assina avisos",
    semLogin.http >= 400,
    `http ${semLogin.http}`,
  );

  const assinou = await funcao("guardar_assinatura", carlos, {
    p_endpoint: endpoint,
    p_p256dh: aparelho.publica,
    p_auth: aparelho.segredo,
  });
  checar(
    "o almoxarife assina o aparelho dele",
    assinou.dados?.ok === true,
    assinou.texto.slice(0, 80),
  );

  const curta = await funcao("guardar_assinatura", carlos, {
    p_endpoint: "curto",
    p_p256dh: aparelho.publica,
    p_auth: aparelho.segredo,
  });
  checar(
    "assinatura malformada é recusada",
    curta.dados?.motivo === "assinatura_invalida",
    curta.texto.slice(0, 60),
  );

  // -------------------------------------------- ninguém lê a tabela
  const anonLe = await ler("assinaturas_push?select=endpoint", null);
  checar(
    "visitante não lê a tabela de assinaturas",
    anonLe.http >= 400,
    `http ${anonLe.http}`,
  );

  const carlosLe = await ler("assinaturas_push?select=endpoint", carlos);
  checar(
    "nem o funcionário logado lê a tabela",
    carlosLe.http >= 400,
    `http ${carlosLe.http}`,
  );

  const chavesLe = await ler("chaves_do_servidor?select=nome", carlos);
  checar(
    "nem a tabela das chaves do servidor",
    chavesLe.http >= 400,
    `http ${chavesLe.http}`,
  );

  // ------------------------------------------ a chave do servidor vale
  const comChaveErrada = await funcao("assinaturas_da_chamada", null, {
    p_visita: crypto.randomUUID(),
    p_chave: "chave-inventada-que-tem-mais-de-vinte-letras",
  });
  checar(
    "chave errada não entrega endereço nenhum",
    comChaveErrada.dados?.motivo === "chave_invalida",
    comChaveErrada.texto.slice(0, 60),
  );

  const semChave = await funcao("assinaturas_da_chamada", null, {
    p_visita: crypto.randomUUID(),
    p_chave: "",
  });
  checar(
    "sem chave, também não",
    semChave.dados?.motivo === "chave_invalida",
    semChave.texto.slice(0, 60),
  );

  // ----------------------------------------------- o aviso da chamada
  const inicio = Date.now();
  const { id: visita, resposta } = await chamar(
    site.base,
    "almoxarifado",
    telefoneDoTeste(),
  );
  checar("a chamada do visitante entrou", resposta.ok === true, resposta.motivo);

  // A resposta ao visitante não espera pelo aviso: ela sai antes.
  checar(
    "a resposta ao visitante sai na hora (menos de 3s)",
    Date.now() - inicio < 3000,
    `${Date.now() - inicio}ms`,
  );

  // O primeiro aviso sai logo depois da resposta.
  for (let i = 0; i < 50 && recebidos.length === 0; i += 1) await esperar(200);
  checar("o aviso chegou no aparelho", recebidos.length >= 1);

  if (recebidos.length >= 1) {
    const primeiro = recebidos[0];
    checar(
      "vence em 90 segundos (não acorda ninguém amanhã)",
      primeiro.cabecalhos.ttl === "90",
      `ttl ${primeiro.cabecalhos.ttl}`,
    );
    checar(
      "marcado como urgente",
      primeiro.cabecalhos.urgency === "high",
      `urgency ${primeiro.cabecalhos.urgency}`,
    );
    checar(
      "tem assunto, para a repetição substituir a anterior",
      typeof primeiro.cabecalhos.topic === "string" &&
        primeiro.cabecalhos.topic.length > 0,
      `topic ${primeiro.cabecalhos.topic}`,
    );
    checar(
      "vai embaralhado no formato novo",
      primeiro.cabecalhos["content-encoding"] === "aes128gcm",
      String(primeiro.cabecalhos["content-encoding"]),
    );

    let aviso = null;
    try {
      aviso = abrirAviso(primeiro.corpo, aparelho);
    } catch (e) {
      checar("o aparelho desembaralha o aviso", false, e.message);
    }
    if (aviso) {
      checar("o aparelho desembaralha o aviso", true);
      checar(
        "diz quem está no portão",
        aviso.titulo === "Visitante Dos Avisos está no portão",
        JSON.stringify(aviso.titulo),
      );
      checar(
        "diz a empresa e o setor chamado",
        aviso.corpo === "Teste Ltda · chamando Almoxarifado",
        JSON.stringify(aviso.corpo),
      );
      checar(
        "o toque abre o painel",
        aviso.url === "/painel" && aviso.visita === visita,
        JSON.stringify({ url: aviso.url }),
      );
      checar(
        "não leva CPF nem telefone para a tela de bloqueio",
        !JSON.stringify(aviso).includes("52998224725") &&
          !/\d{10,}/.test(JSON.stringify(aviso).replace(/[0-9a-f-]{36}/g, "")),
        JSON.stringify(aviso),
      );
    }
  }

  // ------------------------------------------------- a insistência
  console.log("    (esperando a segunda insistência, ~15s)");
  for (let i = 0; i < 90 && recebidos.length < 2; i += 1) await esperar(250);
  checar(
    "insiste sozinho, como telefone insiste",
    recebidos.length >= 2,
    `${recebidos.length} avisos`,
  );

  // Decidida a visita, a insistência tem de parar.
  const decidiu = await funcao("decidir_visita", carlos, {
    p_id: visita,
    p_decisao: "recusar",
  });
  checar("o almoxarife decidiu a visita", decidiu.dados?.ok === true, decidiu.texto.slice(0, 60));

  const antesDeParar = recebidos.length;
  console.log("    (conferindo que para de insistir, ~18s)");
  await esperar(18000);
  checar(
    "decidida a visita, para de avisar",
    recebidos.length === antesDeParar,
    `${recebidos.length - antesDeParar} aviso(s) depois da decisão`,
  );

  // ------------------------------------------- chamada de outro setor
  const antesDaEngenharia = recebidos.length;
  const engenharia = await chamar(site.base, "engenharia", telefoneDoTeste());
  checar(
    "a chamada da engenharia entrou",
    engenharia.resposta.ok === true,
    engenharia.resposta.motivo,
  );
  await esperar(4000);
  checar(
    "chamada de outro setor não avisa este aparelho",
    recebidos.length === antesDaEngenharia,
    `${recebidos.length - antesDaEngenharia} aviso(s) indevido(s)`,
  );
  // Cancela para não ficar tocando no painel de ninguém.
  await funcao("cancelar_visita", null, { p_id: engenharia.id });

  // ------------------------------------------------------- faxina
  const apagou = await funcao("apagar_assinatura", carlos, {
    p_endpoint: endpoint,
  });
  checar(
    "a assinatura sai quando a pessoa desliga",
    apagou.dados?.ok === true,
    apagou.texto.slice(0, 60),
  );

  const depoisDeApagar = recebidos.length;
  const ultima = await chamar(site.base, "almoxarifado", telefoneDoTeste());
  await esperar(3000);
  checar(
    "sem assinatura, nenhum aviso sai",
    recebidos.length === depoisDeApagar,
    `${recebidos.length - depoisDeApagar} aviso(s) para quem desligou`,
  );
  await funcao("cancelar_visita", null, { p_id: ultima.id });

  encerrar();

  const falhas = resultados.filter((r) => !r).length;
  console.log(
    `\n${resultados.length - falhas}/${resultados.length} verificações passaram`,
  );
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error("quebrou:", e.message);
  process.exit(1);
});

// Rede de segurança: o site subido pelo teste não pode sobrar rodando,
// aconteça o que acontecer com o teste. Ver o comentário de PORTA_DO_SITE.
process.on("exit", () => {
  try {
    execSync(`pkill -f "next.*--port ${PORTA_DO_SITE}"`, { stdio: "ignore" });
  } catch {
    // já tinha morrido
  }
});

/**
 * As regras de acesso do banco valem mesmo?
 *
 * A pergunta nunca é "a tela esconde o botão?". É "a API deixa?". Quem faz
 * login tem um token válido e pode falar com o Supabase direto, por fora do
 * site, com um `curl`. Então é assim que se testa: entrando de verdade,
 * como cada pessoa, e pedindo o que ela não deveria conseguir.
 *
 * Cobre as migrações 0009 a 0013:
 *
 *   0009  obra_id em tudo, e o visitante sem permissão em tabela nenhuma
 *   0010  só o administrador grava trabalhadores, leitor e rostos
 *   0011  decidir visita só do próprio setor, e sem UPDATE direto
 *   0012  código da obra e limite de chamadas por telefone
 *   0013  `fechar_o_dia` fora do alcance de quem faz login
 *
 * Precisa de `testes/fixtures.sql` rodado antes, para existir um leitor.
 * A senha sai de SENHA=... se as contas já tiverem senha nova.
 *
 * O QUE ELE DEIXA NO BANCO: 7 visitas de teste, todas canceladas ou
 * recusadas no fim (nenhuma fica tocando no painel). Elas contam para o
 * limite de 40 chamadas por hora da obra — rodando este teste umas cinco
 * vezes na mesma hora, as últimas chamadas falham por causa do limite, e
 * não por defeito.
 */

const { execSync } = require("child_process");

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
 * CPF válido e fixo, para o faxinão do começo poder apagar o que sobrou de
 * uma execução interrompida — `trabalhadores.cpf` é único, então um resto
 * atravessado faria o teste acusar a coisa errada.
 *
 * NÃO PODE SER NENHUM DOS CPFs DE `fixtures.sql`. A primeira versão usava
 * 52998224725, que é o do "TESTE Joao da Silva", e o faxinão apagava o João
 * das fixtures — calado, porque `passagens.trabalhador_id` é ON DELETE SET
 * NULL. Daí o `leitor-falso.js` rodado depois começava a falhar sem motivo
 * aparente, e as passagens dele viravam órfãs no registro da portaria.
 */
const CPF_DO_TESTE = "39053344705";
const NOME_DO_TESTE = "Trabalhador De Teste (apagar)";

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
  const j = await r.json().catch(() => ({}));
  return j.access_token ?? null;
}

function cabecalhos(token, extra = {}) {
  return {
    apikey: CHAVE,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function rest(metodo, caminho, token, corpo, extra = {}) {
  const r = await fetch(`${URL}/rest/v1/${caminho}`, {
    method: metodo,
    headers: cabecalhos(token, {
      "content-type": "application/json",
      ...extra,
    }),
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  return { http: r.status, corpo: await r.text() };
}

const ler = (caminho, token) => rest("GET", caminho, token);

/** Chama uma função do banco. Devolve o http e o corpo já interpretado. */
async function funcao(nome, token, parametros) {
  const r = await fetch(`${URL}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: cabecalhos(token, { "content-type": "application/json" }),
    body: JSON.stringify(parametros ?? {}),
  });
  const texto = await r.text();
  let dados = null;
  try {
    dados = JSON.parse(texto);
  } catch {
    // Deixa `dados` nulo: há casos em que o corpo é mensagem de erro.
  }
  return { http: r.status, dados, texto };
}

const uuid = () => crypto.randomUUID();

/** Abre uma visita como o visitante abriria: sem login, pela função. */
function abrirVisita(id, telefone, codigo = OBRA) {
  return funcao("abrir_visita", null, {
    p_id: id,
    p_codigo_obra: codigo,
    p_nome: "Visita De Teste",
    p_empresa: "Teste",
    p_telefone: telefone,
    p_motivo: "teste de seguranca do banco",
    p_setor_id: "almoxarifado",
    p_cpf: "52998224725",
    p_tem_selfie: false,
  });
}

(async () => {
  // ------------------------------------------------------------- os logins
  const [carlos, marcos, juliana] = await Promise.all([
    entrar("carlos@obra.com"),
    entrar("marcos@obra.com"),
    entrar("juliana@obra.com"),
  ]);

  checar(
    "as três contas entram",
    Boolean(carlos && marcos && juliana),
    carlos && marcos && juliana ? "" : "confira SENHA=...",
  );
  if (!carlos || !marcos || !juliana) process.exit(1);

  // --------------------------------------------------- 0010: quem é o papel
  const papeis = await ler("funcionarios?select=nome,papel,setor_id", carlos);
  const lista = JSON.parse(papeis.corpo || "[]");
  const admins = lista.filter((f) => f.papel === "administrador");
  checar(
    "existe exatamente um administrador na obra",
    admins.length === 1,
    admins.map((a) => a.nome).join(", ") || "nenhum",
  );
  checar(
    "o almoxarife NÃO é administrador",
    lista.some((f) => f.setor_id === "almoxarifado" && f.papel === "funcionario"),
  );

  // --------------------------------- 0010: gravar trabalhadores é do admin
  // Faxinão: se uma execução anterior morreu no meio, o CPF único ficaria
  // atravessado e o teste falharia dizendo a coisa errada.
  await rest(
    "DELETE",
    `trabalhadores?or=(cpf.eq.${CPF_DO_TESTE},nome.eq.${encodeURIComponent(NOME_DO_TESTE)})`,
    marcos,
  );

  const comoCarlos = await rest("POST", "trabalhadores", carlos, {
    nome: NOME_DO_TESTE,
    cpf: CPF_DO_TESTE,
  });
  checar(
    "almoxarife NÃO cadastra trabalhador",
    comoCarlos.http >= 400,
    `http ${comoCarlos.http} ${comoCarlos.corpo.slice(0, 90)}`,
  );

  const comoMarcos = await rest(
    "POST",
    "trabalhadores",
    marcos,
    { nome: NOME_DO_TESTE, cpf: CPF_DO_TESTE },
    { Prefer: "return=representation" },
  );
  const criado = JSON.parse(comoMarcos.corpo || "[]")[0] ?? null;
  checar(
    "administrador cadastra trabalhador",
    comoMarcos.http === 201 && Boolean(criado?.id),
    `http ${comoMarcos.http} ${comoMarcos.corpo.slice(0, 90)}`,
  );

  if (criado?.id) {
    // A pegadinha da migração 0003: UPDATE que a política não deixa achar a
    // linha responde SUCESSO e não muda nada. Então não basta olhar o http —
    // tem de pedir a linha de volta e ver que ela não voltou.
    const edicao = await rest(
      "PATCH",
      `trabalhadores?id=eq.${criado.id}`,
      carlos,
      { funcao: "mudei sem poder" },
      { Prefer: "return=representation" },
    );
    const mudou = JSON.parse(edicao.corpo || "[]").length > 0;
    checar(
      "almoxarife NÃO edita trabalhador (nem com resposta de sucesso)",
      !mudou,
      `http ${edicao.http} ${edicao.corpo.slice(0, 60)}`,
    );

    const apagar = await rest(
      "DELETE",
      `trabalhadores?id=eq.${criado.id}`,
      carlos,
      undefined,
      { Prefer: "return=representation" },
    );
    checar(
      "almoxarife NÃO apaga trabalhador",
      JSON.parse(apagar.corpo || "[]").length === 0,
      `http ${apagar.http}`,
    );

    // ------------------------------------------- 0010: o balde dos rostos
    const foto = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
      type: "image/jpeg",
    });

    const subir = async (token, caminho) => {
      const r = await fetch(`${URL}/storage/v1/object/rostos/${caminho}`, {
        method: "POST",
        headers: cabecalhos(token, { "content-type": "image/jpeg" }),
        body: foto,
      });
      return { http: r.status, corpo: (await r.text()).slice(0, 90) };
    };

    const rostoCarlos = await subir(carlos, `${criado.id}/rosto.jpg`);
    checar(
      "almoxarife NÃO manda foto para o balde rostos",
      rostoCarlos.http >= 400,
      `http ${rostoCarlos.http} ${rostoCarlos.corpo}`,
    );

    const rostoMarcos = await subir(marcos, `${criado.id}/rosto.jpg`);
    checar(
      "administrador manda foto do trabalhador da obra dele",
      rostoMarcos.http < 400,
      `http ${rostoMarcos.http} ${rostoMarcos.corpo}`,
    );

    const rostoSolto = await subir(marcos, `${uuid()}/rosto.jpg`);
    checar(
      "nem o administrador manda foto de trabalhador que não existe",
      rostoSolto.http >= 400,
      `http ${rostoSolto.http} ${rostoSolto.corpo}`,
    );

    // -------------------------------------- 0010: o cadastro no leitor
    const leitores = JSON.parse(
      (await ler("leitores?select=id&limit=1", marcos)).corpo || "[]",
    );
    if (leitores[0]?.id) {
      const noLeitorCarlos = await rest("POST", "trabalhadores_no_leitor", carlos, {
        leitor_id: leitores[0].id,
        trabalhador_id: criado.id,
        codigo: 999001,
      });
      checar(
        "almoxarife NÃO cadastra ninguém no leitor",
        noLeitorCarlos.http >= 400,
        `http ${noLeitorCarlos.http} ${noLeitorCarlos.corpo.slice(0, 80)}`,
      );

      const noLeitorMarcos = await rest("POST", "trabalhadores_no_leitor", marcos, {
        leitor_id: leitores[0].id,
        trabalhador_id: criado.id,
        codigo: 999001,
      });
      checar(
        "administrador cadastra no leitor",
        noLeitorMarcos.http === 201,
        `http ${noLeitorMarcos.http} ${noLeitorMarcos.corpo.slice(0, 80)}`,
      );
    } else {
      console.log("     (sem leitor cadastrado: rode testes/fixtures.sql)");
    }

    // Limpeza. O trabalhador sai e leva com ele a linha do leitor e a foto.
    await fetch(`${URL}/storage/v1/object/rostos/${criado.id}/rosto.jpg`, {
      method: "DELETE",
      headers: cabecalhos(marcos),
    });
    await rest("DELETE", `trabalhadores_no_leitor?trabalhador_id=eq.${criado.id}`, marcos);
    await rest("DELETE", `trabalhadores?id=eq.${criado.id}`, marcos);
  }

  // ------------------------------------ 0011: decidir visita, só do setor
  const idDaVisita = uuid();
  const aberta = await abrirVisita(idDaVisita, telefoneDoTeste());
  checar(
    "o visitante abre a chamada com o código da obra",
    aberta.dados?.ok === true,
    JSON.stringify(aberta.dados ?? aberta.texto.slice(0, 80)),
  );

  const direto = await rest(
    "PATCH",
    `visitas?id=eq.${idDaVisita}`,
    carlos,
    { status: "dentro" },
    { Prefer: "return=representation" },
  );
  checar(
    "não existe mais UPDATE direto na tabela visitas",
    direto.http >= 400,
    `http ${direto.http} ${direto.corpo.slice(0, 80)}`,
  );

  const outroSetor = await funcao("decidir_visita", juliana, {
    p_id: idDaVisita,
    p_decisao: "liberar",
  });
  checar(
    "a engenharia NÃO libera visita do almoxarifado",
    outroSetor.dados?.ok === false && outroSetor.dados?.motivo === "outro_setor",
    JSON.stringify(outroSetor.dados ?? outroSetor.texto.slice(0, 80)),
  );

  const semLogin = await funcao("decidir_visita", null, {
    p_id: idDaVisita,
    p_decisao: "liberar",
  });
  checar(
    "sem login não se decide nada",
    semLogin.http >= 400,
    `http ${semLogin.http} ${semLogin.texto.slice(0, 70)}`,
  );

  const doSetor = await funcao("decidir_visita", carlos, {
    p_id: idDaVisita,
    p_decisao: "recusar",
  });
  checar(
    "o almoxarifado decide a visita dele",
    doSetor.dados?.ok === true,
    JSON.stringify(doSetor.dados ?? doSetor.texto.slice(0, 80)),
  );

  const deNovo = await funcao("decidir_visita", carlos, {
    p_id: idDaVisita,
    p_decisao: "liberar",
  });
  checar(
    "e não decide duas vezes a mesma visita",
    deNovo.dados?.motivo === "status_nao_permite",
    JSON.stringify(deNovo.dados ?? deNovo.texto.slice(0, 80)),
  );

  // Confere que a assinatura é a do banco, e não a que o navegador mandasse.
  const assinada = JSON.parse(
    (await ler(
      `visitas?id=eq.${idDaVisita}&select=status,autorizada_por`,
      carlos,
    )).corpo || "[]",
  )[0];
  const euSou = JSON.parse(
    (await ler("funcionarios?select=id,setor_id", carlos)).corpo || "[]",
  ).find((f) => f.setor_id === "almoxarifado");
  checar(
    "quem assinou a decisão foi quem estava logado",
    assinada?.status === "recusada" && assinada?.autorizada_por === euSou?.id,
    `${assinada?.status} por ${String(assinada?.autorizada_por).slice(0, 8)}`,
  );

  // ----------------------------------------- 0012: o código e os limites
  const errado = await abrirVisita(uuid(), telefoneDoTeste(), "codigoerrado1");
  checar(
    "sem o código certo da obra, não chama",
    errado.dados?.motivo === "obra_desconhecida",
    JSON.stringify(errado.dados ?? errado.texto.slice(0, 80)),
  );

  const semDdd = await abrirVisita(uuid(), "99999");
  checar(
    "telefone sem DDD não chama (é a chave do limite)",
    semDdd.dados?.motivo === "telefone_invalido",
    JSON.stringify(semDdd.dados ?? semDdd.texto.slice(0, 80)),
  );

  // Cinco passam, a sexta não. Cada uma é cancelada na hora para nenhuma
  // ficar tocando no painel da portaria de verdade.
  //
  // O NÚMERO É SORTEADO A CADA EXECUÇÃO, e isso não é detalhe: com um
  // número fixo, a primeira rodada gastava as cinco e a segunda rodada na
  // mesma hora falhava em todas as cinco — o teste acusava defeito no
  // limite quando o limite estava funcionando. Aconteceu.
  const mesmoTelefone = telefoneDoTeste();
  const feitas = [];
  for (let i = 0; i < 5; i++) {
    const id = uuid();
    const r = await abrirVisita(id, mesmoTelefone);
    feitas.push(r.dados?.ok === true);
    await funcao("cancelar_visita", null, { p_id: id });
  }
  checar(
    "as cinco primeiras chamadas do mesmo telefone passam",
    feitas.every(Boolean),
    feitas.join(","),
  );

  const sexta = await abrirVisita(uuid(), mesmoTelefone);
  checar(
    "a sexta na mesma hora é recusada",
    sexta.dados?.motivo === "muitas_do_telefone",
    JSON.stringify(sexta.dados ?? sexta.texto.slice(0, 80)),
  );

  // --------------------------------- 0009: o visitante não encosta em nada
  const semLoginEm = async (caminho) => {
    const r = await ler(caminho, null);
    return r.http >= 400 || r.corpo.trim() === "[]";
  };

  checar("sem login não lê visitas", await semLoginEm("visitas?select=nome"));
  checar("sem login não lê funcionários", await semLoginEm("funcionarios?select=nome"));
  checar("sem login não lê o CPF do visitante", await semLoginEm("visitas_documento?select=cpf"));
  checar("sem login não lê trabalhadores", await semLoginEm("trabalhadores?select=nome"));
  checar("sem login não lê passagens", await semLoginEm("passagens?select=portao"));

  const cpfLogado = await ler("visitas_documento?select=cpf&limit=1", carlos);
  checar(
    "nem o funcionário logado lê a tabela do CPF",
    cpfLogado.http >= 400,
    `http ${cpfLogado.http} ${cpfLogado.corpo.slice(0, 70)}`,
  );

  // ------------------------------------- 0009: o código da obra não vaza
  const codigo = await ler("obras?select=codigo", carlos);
  checar(
    "o código da obra não sai pela API",
    codigo.http >= 400,
    `http ${codigo.http} ${codigo.corpo.slice(0, 70)}`,
  );

  const obraToda = await ler("obras?select=*", carlos);
  checar(
    "nem pedindo a tabela de obras inteira",
    obraToda.http >= 400 || !obraToda.corpo.includes("codigo"),
    `http ${obraToda.http} ${obraToda.corpo.slice(0, 70)}`,
  );

  const obraSemLogin = await ler("obras?select=nome", null);
  checar(
    "sem login não lê nem o nome da obra",
    obraSemLogin.http >= 400,
    `http ${obraSemLogin.http} ${obraSemLogin.corpo.slice(0, 70)}`,
  );

  // ------------------------------------------ 0013: o fim do dia é do cron
  const fecharCarlos = await funcao("fechar_o_dia", carlos);
  checar(
    "funcionário logado NÃO fecha o dia da obra inteira",
    fecharCarlos.http >= 400,
    `http ${fecharCarlos.http} ${fecharCarlos.texto.slice(0, 70)}`,
  );

  const fecharAdmin = await funcao("fechar_o_dia", marcos);
  checar(
    "nem o administrador",
    fecharAdmin.http >= 400,
    `http ${fecharAdmin.http} ${fecharAdmin.texto.slice(0, 70)}`,
  );

  // ------------------------------------------------- recado, não verificação
  //
  // A obra pode estar aberta — aceitando chamada sem o código do QR
  // (`obras.exige_codigo = false`, migração 0019). Isso é uma escolha, não
  // um defeito, então não reprova nada aqui. Mas quem roda a bateria de
  // segurança tem de sair sabendo em que estado o site está: aberta, o
  // código do QR não protege nada, e quem segura são só os limites por hora.
  const semQr = await funcao("obra_aberta", null);
  if (semQr.dados?.ok === true) {
    console.log(
      `\nATENÇÃO: a obra "${semQr.dados.nome}" está ABERTA — qualquer pessoa\n` +
        "com o endereço do site faz a portaria tocar, sem ler o QR. De pé\n" +
        "continuam o CPF válido, 5 chamadas por telefone/hora e 40 na obra/hora.\n" +
        "Para voltar a exigir o QR:\n" +
        "  update obras set exige_codigo = true where nome = '...';",
    );
  }

  const falhas = resultados.filter((r) => !r).length;
  console.log(
    `\n${resultados.length - falhas}/${resultados.length} verificações passaram`,
  );
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error("quebrou:", e.message);
  process.exit(1);
});

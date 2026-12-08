# Reconhecimento facial nos portões — como vamos fazer

Decisão registrada em dezembro de 2026. O Marcelo cuida da parte física
(catracas, portões, elétrica, rede). O Portalanza cuida do cadastro, da
decisão de liberar e do histórico.

## O arranjo

O leitor facial faz o reconhecimento. O Portalanza **decide**.

```
  funcionário            leitor no portão              Portalanza
      |                        |                           |
      | olha para a câmera     |                           |
      |----------------------->|                           |
      |                        | "é o usuário 42, portão 1, |
      |                        |  confiança 93%. Libero?"   |
      |                        |-------------------------->|
      |                        |                           | confere as regras
      |                        |                           | da obra
      |                        |   "libera, e escreve       |
      |                        |    'Bem-vindo, Fulano'"    |
      |                        |<--------------------------|
      |     catraca gira       |                           |
      |<-----------------------|                           |
```

Isso tem nome na documentação da Control iD: **Modo Pro**. São três modos,
e a escolha importa:

| Modo | Quem reconhece o rosto | Quem decide se libera |
|---|---|---|
| Standalone | o terminal | o terminal |
| **Pro** | **o terminal** | **o Portalanza** |
| Enterprise | o Portalanza | o Portalanza |

**Queremos o Pro**, não o Enterprise. No Pro o rosto é reconhecido dentro do
aparelho, que tem câmera infravermelha e foi feito para sol, poeira e
capacete — isso é melhor do que qualquer coisa que a gente faça por
software. E o aparelho manda para nós só o número do usuário, não o rosto:
menos dado biométrico circulando, o que é bom para a LGPD e bom para a
velocidade.

O Enterprise manda o template facial para o servidor a cada passagem. Mais
dado sensível na rede, mais lentidão, sem ganho nenhum para o nosso caso.

## Por que isso vale a pena (e não é só trocar de fornecedor)

Nenhum terminal sabe as regras da obra. O Portalanza sabe. Com a decisão no
nosso servidor, dá para barrar na catraca:

- ASO vencido
- treinamento NR-18 / NR-35 vencido
- funcionário de empreiteira sem liberação assinada
- fora do horário permitido daquela pessoa
- já está dentro (ninguém entra duas vezes sem ter saído)
- demitido hoje de manhã

E o motivo aparece **na tela do terminal**, para o próprio funcionário ler:
a resposta que o Portalanza manda tem um campo `message` que o aparelho
mostra. "Acesso negado — ASO vencido, procure o RH" resolve mais que uma
catraca travada sem explicação.

Esse é o produto. O reconhecimento facial é só a porta de entrada dele.

## O que comprar

**Control iD, linha iDFace.** Dois aparelhos, um por portão.

O motivo é simples: a Control iD publica a API inteira, aberta, em
português, no site (controlid.com.br/docs/access-api-pt). A Intelbras só
entrega SDK sob pedido pelo chatbot, sem documentação pública — o que
significa depender de liberação deles para o nosso sistema funcionar.

Preço de varejo, para referência: iDFace entre R$ 1.100 e R$ 2.100 por
aparelho, conforme o modelo (PRO, Max) e a loja.

### Confirmar com a Control iD antes de fechar a compra

Três perguntas, nessa ordem de importância:

1. **O Modo Pro exige licença paga, plano ou algum software obrigatório
   (iDSecure)?** A documentação técnica não menciona cobrança nenhuma, mas
   também não diz que é livre. Pergunte direto: *"quero usar o equipamento
   em Modo Pro, com a autorização no meu próprio servidor, sem o iDSecure.
   Preciso pagar alguma licença para isso?"*
2. **Qual versão de firmware vem no aparelho?** Os recursos faciais pedem
   V6 ou mais novo; alguns pedem V7/V8.
3. **Esse modelo faz facial e aceita modo online?** A documentação cita o
   iDFace nominalmente. O iDFace Max aparece com recursos faciais, mas a
   doc não confirma o modo online para ele.

## O que a parte física precisa ter

- **Internet no portão.** O terminal pergunta ao servidor a cada passagem,
  e espera no máximo 5 segundos pela resposta (`request_timeout`, limite de
  5000 ms). Nosso servidor está em São Paulo, então o tempo é de sobra —
  mas o link do portão precisa ser estável.
- **Contingência configurada.** Se a comunicação falhar três vezes
  seguidas, o aparelho entra em modo de contingência e passa a decidir
  sozinho, com o cadastro que ele tem guardado. É o que impede a obra de
  parar quando a internet cai. Enquanto está nesse modo ele fica chamando
  `device_is_alive.fcgi` até o servidor responder, e volta sozinho.
- O acionamento da catraca/portão no iDFace sai pela ação `sec_box`.

## O que o Portalanza vai ganhar

1. **Tela de cadastro de funcionário:** nome, CPF, foto, qual portão pode
   usar, horário, validade de ASO e treinamentos.
2. **Envio automático da foto para os dois terminais.** Cadastra uma vez no
   app, o app empurra para os dois portões (`user_set_image.fcgi`, a foto
   vai como JPEG binário no corpo, com `user_id` e `timestamp` na URL; em
   lote, `user_set_image_list.fcgi` com base64).
3. **A rota que decide:** recebe o `POST /new_user_identified.fcgi` do
   terminal (vem com `user_id`, `portal_id`, `confidence`, `user_name`,
   `time`, `device_id`) e responde o JSON com `result.event = 7` para
   conceder, mais `actions` com o acionamento e `message` com o texto da
   tela.
4. **Painel de quem está dentro da obra**, em tempo real — já temos o
   Realtime funcionando, é só ligar na nova fonte.
5. **Histórico com foto de cada passagem.**

## Pontos ainda em aberto

- **Como negar — resolvido, mas a confirmar no aparelho.** A documentação
  mostra o JSON de conceder e não o de negar. O código do emulador mostra
  que a resposta é a mesma estrutura com `event = 6` e `actions` vazio, e é
  isso que a rota manda hoje. Falta confirmar num iDFace de verdade.
- **Qual é a "ação padrão"** quando o servidor não responde dentro do
  prazo: a doc fala que existe, mas não diz se libera ou nega. Precisa ser
  testado e definido de propósito, porque é uma decisão de segurança da
  obra, não um detalhe técnico. Com portão travado, uma queda de internet
  prende todo mundo na rua; com portão liberado, entra qualquer rosto
  cadastrado, inclusive de quem foi demitido ontem. Minha recomendação é
  travado, com um funcionário no portão nesse período — mas a decisão é sua.
- **O número de cada pessoa dentro do aparelho.** Hoje existe a tabela
  `trabalhadores_no_leitor` justamente porque não dá para garantir que o
  mesmo trabalhador receba o mesmo número nos dois portões. Se na prática
  der para escolher o número no cadastro, aquela tabela sai e o desenho
  fica mais simples.
- **A região do servidor.** O aparelho espera no máximo 5 segundos. Hoje a
  resposta sai em cerca de 1 segundo rodando daqui, com folga, mas a função
  da Vercel está nos Estados Unidos e o banco em São Paulo. Se ficar
  apertado com os dois portões em uso, a função passa para a região de São
  Paulo e a ida e volta encurta.

## O que já está pronto e testado (dezembro de 2026)

Construído e provado contra um leitor de mentira, sem aparelho nenhum:

- **O cérebro.** `decidir_acesso`, no banco (migrações 0006 e 0007). Recebe
  "é o código 42 no portão 1, confiança 93%" e responde se libera, por quê,
  e qual texto mostrar na tela do leitor. Registra toda tentativa em
  `passagens`, liberada ou não.
- **A rota que o aparelho chama.** `src/app/api/acesso/[...caminho]`, que
  fala o formato exato do iDFace nas duas pontas.
- **As regras da obra**, todas funcionando: ASO vencido, NR-18 e NR-35
  vencidas, portão não permitido, fora do horário, cadastro inativo, código
  desconhecido, já está dentro, e saída sem entrada registrada.
- **Dois portões**, com código diferente para a mesma pessoa em cada leitor.
- **Evento reenviado** (o aparelho repete quando a resposta não chega)
  recebe a mesma resposta, e a passagem não conta duas vezes.
- **Segredo copiado para outro aparelho** para de funcionar.
- **`device_is_alive`**, que é a resposta que tira o aparelho da
  contingência.

O contrato foi conferido em duas fontes que concordam: a documentação da
Control iD e um emulador open source do equipamento, cujo código reproduz as
mesmas rotas e o mesmo formato de resposta.

Para rodar o teste: `testes/fixtures.sql` no editor do Supabase, depois
`node testes/leitor-falso.js` com o site rodando local, depois
`testes/fixtures-apagar.sql` para não deixar dado de teste em produção.

### O que falta, e é o próximo passo

- **Tela de cadastro do trabalhador** no Portalanza: nome, CPF, foto,
  portões, horário, vencimento de ASO e treinamentos. Hoje o cadastro só
  existe por SQL.
- **Empurrar a foto para os leitores** (`user_set_image.fcgi`, a foto como
  JPEG binário no corpo). Isso só dá para testar de verdade com um aparelho
  ou com o emulador rodando, porque a documentação oficial e o emulador
  divergem no formato: a doc diz corpo binário puro, o emulador aceita
  multipart. Vou seguir a documentação, que é o que o aparelho real faz.
- **Painel de quem está dentro da obra**, ligando a visão
  `trabalhadores_dentro` no Realtime que já existe.

## Não precisa comprar nada para começar

Existe um emulador do leitor facial da Control iD, em Docker, de código
aberto, que reproduz a API `.fcgi` e os webhooks. Foi lendo o código dele que
confirmei o formato da resposta de recusa, que a documentação oficial não
mostra. Quando os terminais chegarem, é configurar o IP e o endereço do
Portalanza.

## Sobre o ponto eletrônico

A decisão foi "acesso agora, ponto talvez depois". O registro que o Modo
Pro gera — pessoa, portão, horário, foto — é a matéria-prima do ponto, e
vou guardar de um jeito que não feche essa porta. Mas valer como prova de
jornada é outro assunto: a Portaria 671/2021 do MTE exige sistema
registrador com requisitos próprios. Controle de acesso não precisa disso;
ponto precisa. Quando for a hora, é uma pesquisa à parte antes de
construir.

## LGPD

Rosto é dado pessoal sensível (LGPD, art. 5º, II). Com funcionário é mais
delicado que com visitante, porque consentimento de empregado é
juridicamente frágil — ele não está livre para recusar o patrão. O pacote
que vai junto com a função:

- aviso por escrito, assinado no cadastro
- alternativa real para quem recusar (crachá ou a chamada normal do
  Portalanza)
- prazo de descarte definido
- o rosto não sai do Brasil (o Modo Pro ajuda: o template fica no aparelho)

## Fontes

- Control iD, Introdução aos Modos de Operação e Eventos de Identificação
  Online: https://www.controlid.com.br/docs/access-api-pt/
- Cadastro facial por fotos:
  https://www.controlid.com.br/docs/access-api-pt/reconhecimento-facial/cadastro-facial/
- Emulador Docker (não oficial):
  https://github.com/victor-lis-bronzo/controlid-facial-emulator
- Intelbras, solicitação de SDK/API: https://backend.intelbras.com/pt-br/node/30077

# Portalanza

## Forma de trabalho (definida pelo usuário)

O usuário se considera leigo em programação e pediu explicitamente:

- **Decida e execute sozinho.** Não peça confirmação para decisões técnicas comuns
  (nomes, estrutura de pastas, bibliotecas, configuração de deploy, publicação).
- **Prefira sempre o caminho que não dependa dele.** Quando houver duas formas de
  fazer algo, escolha a que você consegue concluir sem a participação dele.
- **Só envolva o usuário quando não existir alternativa.** Na prática isso é:
  criação de credenciais/tokens e autorizações que só acontecem no navegador dele.
- Quando precisar envolvê-lo, explique em linguagem simples e com passos numerados.
- Explique conceitos técnicos sem jargão quando ele perguntar como algo funciona.

Exceções em que ainda vale avisar antes: gastar dinheiro (mudar de plano pago),
expor dados privados publicamente e apagar coisas de forma irreversível.

## Stack

- Next.js 16.5 (App Router) + React 19.3 + TypeScript
- Tailwind CSS 4
- `lucide-react` para os ícones
- ESLint (`eslint-config-next`)
- Node.js 20.9 ou superior
- Código em `src/`, import alias `@/*`

## Visual

- **Use as peças de `src/components/ui.tsx`** (`Botao`, `Cartao`, `Campo`,
  `AreaTexto`, `Aviso`, `Desfecho`, `TituloSecao`, `Vazio`, `Avatar`,
  `Etiqueta`) em vez de escrever listas de classes na página. Elas existem
  justamente porque cada tela tinha a sua versão e as telas foram ficando
  diferentes entre si. Mexeu lá, mudou no site inteiro.
- Cores e sombras vêm dos tokens de `src/app/globals.css`: `brand`,
  `brand-dark`, `brand-claro`, `superficie`, `suave`, `noite`, e as sombras
  `shadow-cartao`, `shadow-botao`, `shadow-flutuante`. Não escreva cor
  literal (`bg-[#0b1726]`) numa página.
- **Nunca sobreponha classes da mesma propriedade CSS** (`bg-superficie` do
  `Cartao` com um `bg-noite` por fora, por exemplo): no Tailwind quem ganha
  é a ordem da folha de estilo, não a ordem no `className`, e o resultado é
  imprevisível. Para um cartão de outra cor, escreva as classes inteiras ou
  use `estiloCartao` como base sem a parte conflitante.
- Alvo de toque com no mínimo 48px de altura: quem usa está de luva, no sol,
  com o celular numa mão só.
- Ícone dos setores: `src/components/IconeSetor.tsx`, a partir do campo
  `icone` de cada setor em `src/lib/setores.ts`.
- A marca é a cancela levantada de `src/components/Marca.tsx`, em SVG. Os
  ícones do app em `public/` saem do mesmo desenho — para regerar depois de
  mudar a marca, rode o script `gera-icones.js` (está no scratchpad da
  sessão; ele desenha o SVG numa página e tira print nos quatro tamanhos).

## Comandos

```bash
npm run dev     # desenvolvimento em http://localhost:3000
npm run build   # build de produção
npm run lint    # ESLint
npx tsc --noEmit  # checagem de tipos
```

Antes de considerar uma alteração pronta: `npx tsc --noEmit`, `npm run lint` e
`npm run build` precisam passar.

## Deploy

- Hospedado na Vercel, projeto `portalanza`, time `seguranza` (plano hobby).
- Produção: <https://portalanza.vercel.app> — público, sem proteção de acesso.
  Não reative `ssoProtection` nem `passwordProtection`: o site precisa abrir para
  visitantes e trabalhadores da obra sem login.
- O repositório está conectado à Vercel: **todo push na `main` publica
  automaticamente.** Não é preciso deploy manual.
- Deploy manual, se necessário:
  `npx vercel@latest deploy --prod --yes --token proxyinjecteddummyvalue --scope seguranza`
  (o token é injetado pelo proxy da sessão; o valor passado é só um placeholder,
  e a CLI rejeita valores com hífen).

## Banco de dados

- Supabase, projeto `portalanza` (ref `hzhgtagyqucualwbfpxk`), região `sa-east-1`.
- Esquema e políticas de acesso em `supabase/migrations/0001_portaria.sql`.
  Toda alteração de estrutura entra como migração nova nessa pasta e é aplicada
  com `apply_migration`, nunca direto no banco sem registrar aqui.
- Duas tabelas: `funcionarios` (ligada a `auth.users`) e `visitas`.
  Uma visita passa por `chamando` → `dentro` ou `recusada`, e de `dentro` para
  `saiu` quando alguém libera a saída. Quem está na obra é quem está `dentro`.
  Se o visitante desiste antes de atenderem, vira `cancelada`.
- O visitante **não tem login**. Ele só pode inserir uma visita com status
  `chamando`, e acompanha a própria pela função `status_da_visita`, que devolve
  só o status. Nunca dê a `anon` permissão de leitura na tabela `visitas`:
  é por isso que o id da visita é sorteado no aparelho do visitante, em vez de
  pedir o registro de volta ao banco depois de gravar.
- Pelo mesmo motivo, **toda ação do visitante no banco passa por função**, nunca
  por política de RLS: o Postgres só deixa um `UPDATE` com `WHERE` alterar
  linhas que o usuário também consegue ler, então uma política de update para
  `anon` responde 204 e não muda nada (foi o que aconteceu em
  `0003_politica_cancelar_visita.sql`, corrigido em `0004`). Hoje são quatro
  funções `security definer`: `status_da_visita`, `cancelar_visita`,
  `abrir_visita` e `selfie_permitida`.
- **`grant` de coluna só vale depois de `revoke all`.** O Supabase tem
  privilégio padrão para tabela nova em `public`: no instante do
  `create table`, `anon` e `authenticated` já ganharam tudo. Um
  `grant select (a, b)` depois disso SOMA, não substitui — a tabela segue
  inteira aberta. Foi o que aconteceu com `obras` na 0009 e consertou-se na
  0014: o comentário dizia que o `codigo` ficava de fora, e a API entregava.
  Em tabela nova, o `revoke` não é opcional.
- **`TRUNCATE` não passa por política nenhuma.** Quem tem a permissão limpa a
  tabela, RLS ligada ou não. A 0009 tirou de `anon` e `authenticated` em
  todas as tabelas; não devolva.
- O estado das permissões hoje (depois das 0009, 0011, 0014 e 0016):
  `anon` não tem permissão em tabela nenhuma — só executa funções.
  `authenticated` lê `visitas`, `funcionarios`, `passagens`, as duas visões,
  quatro colunas de `obras` e nove de `leitores`; escreve apenas em
  `trabalhadores` e `trabalhadores_no_leitor`, e lá a política exige
  administrador. Em `visitas_documento` (o CPF) ninguém tem permissão: só as
  funções `security definer` chegam nele.

## Obra, papéis e decisões (migrações 0009 a 0019)

Esta leva de migrações respondeu a seis furos. `testes/seguranca-do-banco.js`
confere todos eles pela API, entrando de verdade com cada conta — a pergunta
nunca é "a tela esconde o botão?", é "a API deixa?". Foi ele que achou dois
defeitos que o código não mostrava: o código da obra vazando (0014) e o
portão inteiro parado (0015).

### Uma obra por canteiro (0009)

`obras` com `obra_id` em `visitas`, `funcionarios`, `trabalhadores`,
`leitores` e `passagens`, e toda política de leitura comparando com
`minha_obra()`. Sem isso, duas obras no mesmo banco significam o almoxarife
de um canteiro lendo o cadastro do outro.

- `minha_obra()`, `sou_administrador()` e `obra_do_leitor()` são
  `security definer` **porque a tabela de funcionários tem política por
  obra**: lidas como o usuário, as consultas se morderiam a cauda.
- `funcionarios`, `trabalhadores` e `leitores` têm `default obra_padrao()`,
  que é a obra ativa mais antiga. Quando existir uma segunda obra, "a mais
  antiga" deixa de ser a resposta certa e esses `default` têm de sair.
- `visitas` e `passagens` NÃO têm padrão de propósito: quem grava ali é
  função, e função que não soube a obra deve falhar, não chutar.
- **Função nova que grava em tabela com coluna nova tem de ser atualizada na
  mesma migração.** A 0009 pôs `obra_id not null` em `passagens` e esqueceu
  `decidir_acesso`: todo rosto reconhecido no portão passou a dar 503, o que
  joga o aparelho em contingência — ou seja, a obra abrindo o portão pelo
  cadastro de ontem, com o banco "funcionando". Consertado na 0015.

### Papel de administrador (0010)

`funcionarios.papel` é `funcionario` ou `administrador`. Só administrador
grava em `trabalhadores`, em `trabalhadores_no_leitor` e no balde `rostos`.
Antes, qualquer funcionário logado editava o ASO de qualquer um e trocava a
foto que o leitor usa para reconhecer.

- Não existe papel de Postgres que resolva isto: no Supabase todo mundo que
  faz login é o mesmo papel do banco, `authenticated`. Quem diferencia as
  pessoas é a tabela `funcionarios`.
- **Quem é administrador é dado, não estrutura.** Começa na segurança do
  trabalho (`marcos@obra.com`), que é quem responde por ASO, NR-18 e NR-35 —
  exatamente o que a tabela guarda. Muda com um UPDATE.
- A foto em `rostos/<id do trabalhador>/...` exige que o trabalhador já
  exista e seja da obra de quem envia (`rosto_da_minha_obra`). Consequência:
  cadastra primeiro, manda o rosto depois.

### Decisão de visita só do próprio setor (0011)

Não existe mais UPDATE direto em `visitas`: nem política, nem permissão. Tudo
passa por `decidir_visita(id, 'liberar' | 'recusar' | 'saida' |
'desistencia')`.

- **O navegador não manda mais o id de quem decide.** Quem descobre é o banco,
  por `auth.uid()`. Antes, `autorizarEntrada(id, funcionarioId)` mandava o id
  do aparelho: trocando o número, a liberação aparecia no nome de outra
  pessoa. Num registro de portaria isso é o pior defeito possível — o papel
  fica certo e a assinatura, errada.
- A função também confere o status: liberar e recusar só valem em `chamando`,
  saída só em `dentro`. Antes, dois toques gravavam duas vezes.
- O painel continua MOSTRANDO as chamadas dos outros setores (é de propósito,
  para alguém poder avisar), mas o botão de liberar saída só aparece para o
  setor que recebeu a visita. Botão que o banco vai recusar é pior que botão
  nenhum: quem toca acha que registrou e vai embora.

### Freio na tela do visitante (0012)

Antes, /visitante aberto de qualquer lugar do mundo tocava a portaria, sem
limite. Agora são três camadas, e vale saber a força de cada uma:

1. **Código da obra**, no QR colado no portão, conferido pelo banco. Não é
   senha — está impresso num cartaz. Garante que, para chamar, foi preciso
   estar no portão alguma vez. Fica guardado no `localStorage` de propósito
   (`src/lib/obra.ts`): o visitante que volta amanhã não vai procurar o
   cartaz de novo.
2. **5 chamadas por telefone por hora e 40 na obra por hora**, no banco. O
   telefone é normalizado só para dígitos — sem isso, mudar a pontuação
   driblava o limite. Por isso o telefone passou a exigir DDD (10 ou 11
   dígitos): sem DDD, números de pessoas diferentes viram o mesmo e o limite
   pune quem não devia.
3. **Cloudflare Turnstile**, em `/api/chamar`. **É a camada mais fraca, e é
   honesto dizer por quê:** a chave publicável do Supabase está no HTML do
   site, então quem souber ler a página chama `abrir_visita` direto, sem
   passar pela rota. O Turnstile encarece o programa automático que usa a
   tela normal; quem segura de verdade são as duas camadas de cima.
   E a rota é TOLERANTE com a ficha ausente: ficha inválida é recusada, ficha
   nenhuma passa. Se o script da Cloudflare não baixar no 4G da obra, a
   campainha tem de funcionar — mesma escolha da selfie, que também não
   segura a chamada quando falha.

### A obra pode dispensar o código do QR (0019)

**Estado de hoje: a obra está ABERTA** (`obras.exige_codigo = false`), a
pedido do Marcelo, para poder testar sem o cartaz do portão. Quem abre
`/visitante` já vê os setores.

Isso desfaz, enquanto estiver assim, a barreira da 0012: qualquer pessoa com
o endereço do site faz a portaria tocar, de onde estiver. Continuam de pé o
CPF válido, as 5 chamadas por telefone por hora, as 40 na obra por hora e o
Turnstile (quando houver chaves). O risco é incômodo, não vazamento.

Para voltar a exigir o QR, uma linha no SQL Editor:

```sql
update obras set exige_codigo = true where nome = 'Obra principal';
```

Por que uma coluna no banco e não uma variável de ambiente no site: com
variável, o código da obra iria para o HTML — público para sempre — e voltar
atrás exigiria publicar o site de novo. Na coluna, o código continua só no
banco e a chave é um UPDATE. A tela pergunta a `obra_aberta()`, que devolve
**o nome da obra, nunca o código**; e `abrir_visita` com código vazio cai na
obra aberta, se houver exatamente uma. Exatamente uma, e não "pelo menos
uma": com duas obras abertas não há como saber para qual portaria a chamada
deveria ir, e tocar a portaria errada é pior do que pedir o QR.

`exige_codigo` nasce `true`: obra nova exige código, e quem quiser abrir
desliga explicitamente. `seguranca-do-banco.js` imprime um aviso no fim
enquanto houver obra aberta, para quem roda a bateria não sair achando que
está tudo fechado.

### Modo demonstração desligado em produção (0010 do lado do site)

`next.config.ts` calcula `NEXT_PUBLIC_MODO_DEMONSTRACAO` na hora de compilar:
ligado em tudo, menos quando `VERCEL_ENV=production`. Dá para forçar com
`PORTALANZA_DEMONSTRACAO=1` ou `=0`.

Em produção, /funcionario perde o formulário de matrícula — que aceitava
qualquer número de 4 dígitos e mostrava "Entrada liberada" sem conferir nada
e sem registrar passagem alguma. Numa obra, isso ensina todo mundo a confiar
numa liberação que não existe, e que não deixa rastro para descobrir depois
quem entrou.

`SeloDemonstracao` também não desenha nada com o modo desligado, como rede de
segurança — mas o selo sozinho não basta: a tela que finge tem de desaparecer
também, e não só o aviso de que ela finge.

### Saída automática no fim do dia (0013)

`fechar_o_dia()`, agendada com `pg_cron` para 02:50 UTC (23:50 de Brasília),
tira de dentro quem ficou:

- visitante vira `saiu` com `saida_automatica = true`. A marca existe para o
  registro não mentir: ninguém liberou essa saída. "Não sabemos" tem de ser
  diferente de "o Carlos liberou".
- trabalhador ganha passagem de saída com motivo `fim_do_dia`, no mesmo
  portão da entrada e com `leitor_id` nulo.

Sem isso, trabalhador cuja última passagem foi uma entrada fica dentro para
sempre, e no dia seguinte `decidir_acesso` recusa a entrada dele com "Você já
está dentro" — o portão travando na cara de quem vem trabalhar. 23:50 e não
18:00 porque hora extra em obra é comum, e tirar alguém de dentro enquanto
ele trabalha cria o defeito inverso: ele tenta sair e ouve "sem registro de
entrada".

Desde a **0018** ela também cancela as chamadas presas em `chamando` há mais
de uma hora. O visitante cujo celular morre antes de desistir deixa a linha
em `chamando` para sempre: o painel para de mostrar depois de 90 segundos
(`aindaTocando`), mas o banco segue dizendo que a pessoa está chamando.
Encontrei três assim, uma do dia anterior. Uma hora de folga para nunca
encostar numa chamada que esteja tocando de verdade na virada.

`fechar_o_dia` é revogada de `public`, `anon` e `authenticated`: tira todo
mundo de dentro de uma vez, não é para ficar na mão de quem faz login. Só a
tarefa agendada, que roda como `postgres`, a chama. Rodar duas vezes seguidas
não faz nada na segunda.

### Avisos no celular com o app fechado (0017)

O painel só toca com a tela aberta, e na obra ele fica fechado — o engenheiro
está medindo parede, não olhando celular. Então o visitante toca, espera 60
segundos e vai embora. A única forma de um site avisar alguém estando fechado
é Web Push: o aparelho assina um endereço no serviço do próprio fabricante
(Apple, Google) e o nosso servidor manda a mensagem para lá.

**O QUE O IPHONE DÁ E O QUE NÃO DÁ.** Dá aviso na tela de bloqueio, com som
de notificação, com o aplicativo fechado. **Não dá para tocar como uma
ligação**: som próprio, toque contínuo e a tela cheia de "chamada recebida"
são coisas que o iPhone entrega só a aplicativo nativo, pela porta que o
WhatsApp usa. Site instalado não alcança essa porta, em nenhuma versão do
iOS, com truque nenhum. Isso não é falta de tentar — é o teto da tecnologia,
e qualquer promessa diferente é mentira. O jeito de chegar perto é insistir.

**E só funciona instalado na tela de início.** A Apple não manda notificação
para site aberto em aba do Safari. É por isso que `src/lib/avisos.ts` tem o
estado `instalar-primeiro` em vez de dizer "não suportado": dizer "não
suportado" ali manda a pessoa desistir de algo que funciona.

Como está montado:

- `public/sw.js` — o programinha que fica acordado. **Não guarda cópia do
  site de propósito**: um service worker com cache faria o painel instalado
  passar dias numa versão velha do programa, e já é difícil o bastante saber
  em qual versão cada celular está (é para isso que existe o "versão ..." no
  pé do painel). Não há `fetch` ali.
- `assinaturas_push` — endereço do aparelho, as duas chaves dele e o
  funcionário. **Sem permissão nenhuma para ninguém**, nem anon nem
  funcionário logado: tudo passa por função. O setor **não** está guardado
  junto, de propósito — ele muda, e uma cópia velha faria o almoxarife que
  virou engenheiro continuar recebendo as chamadas do almoxarifado. O setor
  é lido de `funcionarios` na hora de avisar.
- `guardar_assinatura` / `apagar_assinatura` — só com login, e o funcionário
  sai de `auth.uid()`, nunca de parâmetro. `on conflict (endpoint)` porque o
  endereço é do aparelho, não da pessoa: quem entrar depois naquele celular
  assume a assinatura.
- `chaves_do_servidor` + `chave_do_servidor_vale` — a rota do site fala com o
  banco com a chave publicável, que é a de visitante, e precisa ler endereços
  que visitante nenhum pode ler. Então apresenta uma chave, como o leitor
  facial faz com `leitores.segredo`. **O banco guarda só o SHA-256 dela**: a
  tabela aparece em qualquer cópia de segurança, e cópia de banco circula por
  mais mãos do que variável de ambiente. A chave mesma só existe na Vercel,
  em `PORTALANZA_CHAVE_DO_SERVIDOR`.
- `src/lib/servidor/avisos.ts` — manda o aviso. **Quatro vezes, em 0, 12, 25
  e 40 segundos**, perguntando ao banco antes de cada repetição se a visita
  ainda está `chamando`: atendida, recusada ou desistida, para na hora. Os
  avisos **vencem em 90 segundos** (`TTL`), porque celular sem sinal faz o
  serviço da Apple guardar a mensagem e entregar depois — e "tem alguém no
  portão" entregue meia hora depois não é informação, é armadilha. Vão com
  `urgency: high` e um `topic` por visita, para a repetição substituir a
  anterior que ainda não foi entregue.
- Três variáveis, **já configuradas na Vercel e em `.env.local`** (o Marcelo
  não precisa fazer nada): `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (pública, vai no
  HTML mesmo), `VAPID_PRIVATE_KEY` e `PORTALANZA_CHAVE_DO_SERVIDOR`. As duas
  últimas **não podem ser `NEXT_PUBLIC_`**: com a chave privada do VAPID
  qualquer um manda notificação em nome do Portalanza para os aparelhos
  assinados. As chaves foram sorteadas aqui e gravadas pela API da Vercel —
  nunca passaram por conversa nenhuma.
- `/api/chamar` usa `after()`: a resposta sai para o visitante em meio
  segundo e o aviso continua insistindo depois disso. Daí o
  `export const maxDuration = 60` na rota — sem ele a Vercel cortaria a
  função e só o primeiro aviso sairia.
- No painel, o cartão de ligar os avisos (`src/components/Avisos.tsx`).
  **Tem de ser um botão**: o iPhone só mostra o pedido de permissão em
  resposta a um toque, e chamado de um efeito o pedido é descartado em
  silêncio — gastando a única chance, porque negado uma vez ele não pergunta
  mais e só volta pelos Ajustes do aparelho.
- O que o aviso diz: nome, empresa e setor chamado. **Sem CPF e sem
  telefone** — aquilo aparece na tela de bloqueio, que qualquer um que pegue
  o celular lê.

O que ainda não dá para fazer, e por quê: **retirar o aviso quando a chamada
termina**. Toda mensagem que chega tem de virar um aviso visível, senão a
Apple cancela a permissão do site depois de algumas vezes. Então mandar um
"já encerrou" faria barulho de novo, o que é pior do que o aviso velho ficar
lá. Quem toca nele cai no painel, que mostra a situação de verdade.

### O "ele sai da conta quando eu fecho o app" (não saía)

O Marcelo instalou o site no iPhone e disse que o aplicativo deslogava ao
fechar. Não deslogava: a sessão estava no celular o tempo todo. Eram três
coisas somadas:

1. **o aplicativo instalado sempre abre em `start_url`, que é `/`.** De lá o
   único caminho visível para o painel passava por `/entrar`, que mostrava o
   formulário de senha sem nem olhar se havia sessão guardada. Quem abria lia
   "Entrar na sua conta" e concluía, com razão, que tinha sido desconectado.
   Agora `/entrar` manda para `/painel` quando já há sessão, e
   `AtalhoDoPainel` mostra "Abrir meu painel" na raiz — e, aberto pelo ícone
   da tela de início, leva direto ao painel (uma vez por abertura, guardado
   em `sessionStorage`, senão não haveria como ver a tela do visitante);
2. **`funcionarioAtual()` devolvia `null` para duas coisas diferentes**:
   "ninguém está logado" e "o banco não respondeu". O painel mandava os dois
   para a tela de senha. No subsolo da obra, onde o 4G cai, isso aparecia
   como deslogar sozinho. Virou `sessaoAtual()`, que devolve `sem-login`,
   `sem-resposta` ou `sem-funcionario` — e **só `sem-login` manda digitar
   senha**, que é a única das três que o próprio celular responde sem
   internet. `sem-resposta` tenta cinco vezes de 3 segundos antes de
   reclamar, e reclama dizendo "você continua logado, isto é sinal";
3. `sem-funcionario` não pode redirecionar, ou vira laço com o item 1.

A sessão do Supabase já estava com `persistSession: true` desde o começo.
Nunca foi o armazenamento.

### Rodar os testes depois disto

`testes/obra.js` guarda o que os testes do visitante precisam saber. O código
da obra **não está escrito em arquivo nenhum do repositório**, de propósito:
é dado de um banco específico.

```bash
# no Supabase: select codigo from obras;
OBRA=<codigo> node testes/seguranca-do-banco.js
OBRA=<codigo> BASE=http://localhost:3100 node testes/foto-na-chamada.js

# os avisos no celular: sobe o site sozinho, precisa de `npm run build` antes
OBRA=<codigo> node testes/avisos-no-celular.js

# continuar logado ao fechar e abrir o aplicativo
BASE=http://localhost:3100 node testes/continuar-logado.js

# a tela do visitante sem QR (só passa com a obra aberta)
BASE=http://localhost:3100 node testes/visitante-sem-qr.js
```

`testes/obra.js` confere o `OBRA=` só quando alguém lê o código, e não ao
carregar o arquivo: `visitante-sem-qr.js` existe justamente para o caso de
não haver código, e a conferência adiantada o derrubava na partida.

`avisos-no-celular.js` merece explicação. Ele levanta um **serviço de
notificação falso** — um servidor local no papel da Apple — com um par de
chaves de verdade, e por isso consegue **desembaralhar o aviso** e conferir o
texto exato que apareceria na tela de bloqueio. Duas coisas aprendidas
escrevendo ele:

- a biblioteca `web-push` só fala https, sempre, sem opção de desligar — e
  está certa. Então o serviço falso também é https, com certificado gerado na
  hora em `/tmp`, e o site é levantado confiando só nele
  (`NODE_EXTRA_CA_CERTS`). Nada é afrouxado e nenhuma linha do site sabe que
  aquilo é teste;
- `urgency` e `topic` são **opções** de `sendNotification`, não cabeçalhos.
  Postos à mão em `headers`, a biblioteca escreve `Urgency` por cima no fim e
  o valor some sem avisar. O aparelho falso recebia "normal"; foi o teste que
  contou.
- a porta do site é sorteada a cada execução. Era fixa, e quando o teste é
  interrompido o `next start` sobra rodando órfão — a execução seguinte achava
  aquela porta respondendo e testava **a versão velha do código**. Levei um
  tempo bom para entender por que uma correção que estava no arquivo não
  aparecia no resultado.

- O telefone de teste é sorteado a cada execução. Com número fixo, a primeira
  rodada gastava as 5 do limite e a segunda falhava em todas — o teste
  acusando defeito no limite que estava funcionando.
- O limite de 40 por hora da obra não tem como escapar: rodando a bateria
  inteira umas três vezes na mesma hora, as últimas chamadas batem nele.
- `seguranca-do-banco.js` cria e apaga um trabalhador. O CPF dele
  (`39053344705`) **não pode coincidir com nenhum de `fixtures.sql`**: a
  primeira versão usava o CPF do "TESTE Joao da Silva" e a limpeza apagava o
  João calado, porque `passagens.trabalhador_id` é `ON DELETE SET NULL`.

## CPF e foto do visitante (migração 0005)

- **O CPF não fica em `visitas`.** Ele mora em `visitas_documento`, uma
  tabela sem nenhuma política de leitura: nem o funcionário logado nem o
  Realtime conseguem buscar. Não é a tela que esconde — é o banco que não
  entrega. Quem precisar (polícia, processo) lê pelo painel do Supabase,
  com a chave de serviço. **Nunca mova o CPF para `visitas`**: a tabela é
  transmitida inteira pelo Realtime para quem está logado.
- Quem confere o CPF é `cpf_valido` no banco; `src/lib/cpf.ts` tem a mesma
  conta só para avisar a pessoa enquanto ela digita. Confere os dígitos
  verificadores e recusa os repetidos (111.111.111-11). **Não diz se o CPF
  existe na Receita** — isso exigiria serviço pago.
- A visita é aberta por `abrir_visita`, que grava visita e CPF na mesma
  transação. O INSERT direto em `visitas` foi fechado: era por onde passaria
  uma visita sem documento.
- A foto vai para o balde `selfies`, privado, em `<id da visita>/selfie.jpg`.
  O visitante só consegue enviar se aquele id for de uma visita `chamando`
  (função `selfie_permitida`) — é o que impede usarem o balde como
  hospedagem. Só funcionário logado lê, e por endereço assinado.
- **Não use `upsert` ao enviar a foto.** Ele faz o armazenamento exigir
  permissão de alteração, que o visitante não tem nem deve ter; com ela,
  daria para trocar a foto de uma visita já aberta. O id é sorteado, então
  o caminho nunca se repete.
- A foto sobe depois de a visita existir, porque é a visita que autoriza o
  envio. Isso não atrasa a portaria: quem faz tocar é a linha no banco. O
  painel busca a foto com algumas tentativas e, não vindo, mostra as
  iniciais, como era antes.
- Chaves no código: `NEXT_PUBLIC_SUPABASE_URL` e
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, já configuradas na Vercel e em
  `.env.local`. São publicáveis de propósito; quem protege os dados é o RLS.

## Acesso por reconhecimento facial (migrações 0006 e 0007)

O leitor facial do portão reconhece o rosto com a câmera dele e **pergunta ao
Portalanza** se libera. É o "Modo Pro" da Control iD. O desenho completo, o
que comprar e o que falta confirmar estão em `RECONHECIMENTO-FACIAL.md`.

- **`trabalhadores` não é `funcionarios`.** `funcionarios` são as cinco
  pessoas com login que atendem a chamada do visitante. `trabalhadores` é
  quem passa na catraca: pessoal da obra e das empreiteiras, sem login
  nenhum. A primeira tentativa da migração 0006 quebrou exatamente por
  tentar usar o nome já ocupado.
- A tabela `trabalhadores` **não entra no Realtime**: tem CPF, e o Realtime
  transmite a linha inteira. Mesmo motivo de `visitas_documento`.
- Quem decide é `decidir_acesso`, `security definer`. O leitor se autentica
  com o `segredo` da tabela `leitores`, e esse segredo **não serve para ler
  nada** — só para perguntar se um código pode passar. Leitor novo é
  cadastrado à mão no painel do Supabase, na hora de instalar, que é quando
  o segredo é gerado.
- **A coluna `leitores.segredo` não tem permissão de leitura para ninguém**
  (migração 0008): é permissão de coluna do Postgres, então nem
  `select=*` de funcionário logado a traz — vem 403. Antes isso era feito
  por uma visão `security definer`, que funcionava mas furava o RLS da
  tabela e só se entendia raciocinando sobre dono de visão. Se precisar
  expor mais uma coluna, acrescente ao `grant select (...)`; nunca dê
  `grant select` na tabela toda.
- Um segredo vazado **não abre portão**: quem abre é o leitor, agindo sobre
  a resposta ao pedido dele. Chamando `decidir_acesso` direto, o que se
  consegue é gravar passagem falsa e sujar a conta de quem está dentro —
  chato, não perigoso. É por isso que o `device_id` fica preso.
- O segredo fica preso ao primeiro `device_id` que aparecer. Copiado para
  outro aparelho, para de funcionar.
- **"A última passagem" se descobre por `passagens.ordem`, nunca por
  `ocorrido_em`.** `ocorrido_em` já foi `now()`, que é a hora da transação, e
  duas passagens empatavam: quem acabara de sair era barrado na entrada com
  "você já está dentro". `ordem` é uma sequência e não empata. Foi o conserto
  da migração 0007.
- A rota é `src/app/api/acesso/[...caminho]/route.ts`, curinga de propósito:
  o aparelho acrescenta o nome do evento ao caminho configurado nele, então
  o pedido chega em `/api/acesso/<segredo>/new_user_identified.fcgi`. Precisa
  do `await connection()` no começo, como `/api/turn`.
- **Recusa responde 200, não erro.** Com um erro, o aparelho conta falha de
  comunicação e, depois de três, entra em contingência: passa a decidir
  sozinho com o cadastro guardado nele, ou seja, volta a ABRIR o portão por
  conta própria. Negando com 200 o portão fica fechado e alguém reclama em
  dez minutos. A exceção é o banco não responder: aí a resposta é 503 de
  propósito, porque não sabemos a resposta e a contingência com o cadastro
  de ontem é melhor que um palpite.
- `device_is_alive.fcgi` precisa receber sucesso: é essa resposta que tira o
  aparelho da contingência.
- Testar sem aparelho: `testes/fixtures.sql` no editor do Supabase, depois
  `node testes/leitor-falso.js` com o `next dev -p 3100` rodando, depois
  `testes/fixtures-apagar.sql`. O banco é o mesmo de produção, então **apague
  as fixturas no fim** — leitor de teste é um segredo a mais circulando.

## Chamada de voz

- Visitante e funcionário conversam por voz direto entre os aparelhos
  (WebRTC, em `src/lib/chamada.ts`). O banco só serve para os dois se
  encontrarem: a combinação passa por um canal do Supabase Realtime chamado
  `chamada-<id da visita>`.
- O microfone do visitante é pedido no toque do botão "Chamar", para a voz já
  estar pronta quando atenderem. Negar não impede a chamada.
- **O vídeo vai só numa direção**: o visitante mostra o rosto, quem atende
  não mostra nada. Quem trabalha na obra atende de dentro do barracão,
  almoçando, às vezes no banheiro. Quem atende é o ofertante e abre um
  canal de vídeo `recvonly`; o visitante encaixa a câmera dele na resposta.
  A câmera de quem atende **nunca** é pedida — tem teste para isso.
- **A câmera do visitante entra por `encaixarCamera`, depois de
  `setRemoteDescription` e antes de `createAnswer`** — nunca por `addTrack`
  dentro de `criarConexao`. Encaixando no canal que a oferta abriu, não há
  o que o navegador adivinhar. De quebra a câmera deixou de atrasar a
  combinação: antes a resposta esperava o `getUserMedia` da câmera, que num
  celular leva segundos.
- **`ontrack` monta um `MediaStream` quando `evento.streams` vem vazio.**
  Vem vazio quando o outro lado mandou a faixa sem dizer a que grupo ela
  pertence, que é o caso de `replaceTrack`. Antes a faixa era descartada em
  silêncio: a imagem chegava e ninguém mostrava.
- **O canal de combinação segura as mensagens até entrar no ar**
  (`abrirCanal`). O Realtime deixa mandar na hora, por outro caminho, mas só
  deixa receber depois de o canal estar de pé, e não guarda recado para quem
  chega atrasado. Quem atende abre o canal e manda a oferta no instante
  seguinte; sem essa espera, uma resposta rápida do visitante se perdia — e o
  estrago engana, porque o visitante vê a própria câmera e acha que está
  conversando enquanto quem atende fica só com a foto e sem voz.
- O painel **ignora resposta que chega fora de hora** (`signalingState !==
  "have-local-offer"`): uma segunda resposta derrubaria a chamada já de pé.
- **Câmera e microfone são pedidos em chamadas separadas do navegador**, e
  isso não é preciosismo: num `getUserMedia` só, a câmera falhando (tapada,
  ocupada, negada) voltaria **sem microfone também**, e a pessoa ficaria no
  portão sem conseguir falar. Voz é o que não pode faltar; câmera é
  dispensável. `pedirCamera()` devolve `null` sem drama, e quem chama não
  deve tratar isso como erro.
- Não mexa em `pedirMicrofone()` para acrescentar vídeo. A ordem das linhas
  lá dentro é o que faz o iPhone liberar o microfone, e já quebrou uma vez.
- O vídeo é limitado a 250 kbps (`BANDA_DO_VIDEO`), via `setParameters` no
  remetente. Importa por dois motivos: passa pelo retransmissor da
  Cloudflare, que cobra por giga depois de 1 TB, e o navegador sozinho é
  otimista demais sobre o que o 4G do portão aguenta — a imagem engasga e a
  voz sofre junto.
- A tela do visitante **muda de texto** quando a câmera liga: "encoste o
  celular no ouvido" e "mostre o rosto" são posições opostas do mesmo
  aparelho. Com câmera, pede viva-voz à frente do rosto.
- O visitante **vê a própria imagem** enquanto fala, com o aviso "sua câmera
  está ligada". Isso não é enfeite: ninguém deve ser filmado sem perceber.
- Em `TelaChamada`, `Identificacao` tem três degraus, nessa ordem: vídeo ao
  vivo, foto do portão, iniciais do nome. A tela de **toque** não recebe
  vídeo de propósito — a chamada ainda não conectou e não existe imagem.
- **O vídeo ao vivo é grande** (largura toda até 20rem, no máximo 40% da
  altura), não do tamanho da foto: o serviço da tela é decidir se abre o
  portão olhando para a pessoa, e num círculo de 112px não se reconhece
  ninguém. Por isso o bloco de botões da tela de conversa é `sticky
  bottom-0`: com o vídeo grande o conteúdo não cabe em celular pequeno, e o
  botão de abrir o portão não pode ficar abaixo da dobra. Há teste medindo a
  posição do botão na tela — `isVisible()` não serve, porque considera
  visível o que está no ar mas fora do campo de visão.
- O `<video>` tenta `play()` de novo a cada `loadedmetadata`/`canplay`: no
  iPhone a primeira tentativa pode ser recusada por ainda não haver imagem, e
  uma recusa engolida deixa o quadro preto para sempre.
- **O rodapé do painel mostra a versão publicada** (`NEXT_PUBLIC_VERSAO`,
  montada no `next.config.ts` a partir do commit da Vercel). Quando a
  portaria disser que uma função nova não funciona, a primeira coisa a
  conferir é se aquele aparelho está no código novo: painel instalado na
  tela inicial fica dias aberto sem rebuscar nada.
- **A busca da foto no painel depende do ID em texto, não do objeto da
  visita.** Os objetos são recriados a cada evento do tempo real; dependendo
  deles, o efeito rodava de novo, a limpeza matava a cadeia de tentativas e
  a foto só aparecia se a primeiríssima busca achasse o arquivo. Ver
  `testes/foto-na-chamada.js`, que atrasa o envio de propósito — sem o
  atraso o teste passa até com o código quebrado.
- **Teste de chamada em dois navegadores diferentes**: `testes/
  video-no-iphone.js`, com `IPHONE=visitante|atende|ambos`. O WebKit é o
  motor do Safari e de todo navegador no iPhone, e rodar os dois lados no
  Chromium escondia qualquer diferença de navegador. Ele também imprime o
  que os dois lados combinaram para o vídeo (direção e msid de cada SDP),
  que é por onde se começa quando a imagem não chega. Precisa do WebKit
  instalado: `npx playwright install-deps webkit && npx playwright install
  webkit` (não rode `playwright install` sem nome, que troca o Chromium).
- `testes/duas-chamadas.js` faz duas chamadas na mesma tela de quem atende.
  A segunda é diferente da primeira: a senha do TURN fica guardada 45
  minutos, então a oferta sai sem a busca que na primeira dava folga de
  tempo ao canal de combinação.
- O painel toca e vibra enquanto houver chamada para o setor da pessoa logada
  (`src/lib/toque.ts`, sobre `src/lib/som.ts`).
- **Nunca faça som com a Web Audio API neste projeto.** No iPhone a chavinha
  do silencioso cala tudo que sai pela Web Audio, e ninguém na obra lembra de
  tirar o celular do silencioso — foi assim que o primeiro teste em campo
  voltou com `SOM:FALHOU`. `src/lib/som.ts` monta um WAV na memória e toca
  por um `<audio>`, que o iPhone trata como mídia e deixa passar. Também
  declara `navigator.audioSession.type` (Safari 17+).
- **`marcarMicrofoneEmUso(true)` vem ANTES de `getUserMedia`, nunca depois.**
  Uma página declarada como `playback` está dizendo ao iPhone "eu só toco
  som, não gravo", e o iPhone então **nega o microfone sem mostrar nenhuma
  janela de autorização**. Foi assim que o teste de voz quebrou em campo: quem
  tocava o apito antes não conseguia mais testar o microfone, e a tela ainda
  acusava a pessoa de ter negado. Quem cuida disso é `pedirMicrofone`; se a
  captura falhar, ela volta a sessão para `false`. Não mexa em
  `audioSession.type` fora de som.ts.
- **Peça o microfone só por `pedirMicrofone`** (`src/lib/chamada.ts`). Ela
  guarda o fluxo autorizado num módulo e devolve o mesmo enquanto as faixas
  estiverem vivas, então a página não pergunta duas vezes. Devolve também um
  `motivo` (`negado`, `sem-aparelho`, `ocupado`, `indisponivel`, `falhou`),
  porque "não liberou o microfone" não diz à pessoa o que fazer.
  `autorizacaoDoMicrofone()` consulta a Permissions API e serve para avisar
  antes de chamar; `liberarMicrofone()` desliga e esquece.
- Os passos para liberar o microfone mudam em cada celular, então ficam em
  `src/components/AutorizarMicrofone.tsx`, que descobre o aparelho e mostra
  só o caminho dele — com os nomes dos botões como aparecem na tela. Lá
  também fica a dica de instalar na tela de início, que é o único jeito de o
  iPhone guardar a autorização entre sessões do Safari. Os dois hooks do
  arquivo se chamam `useAparelho`/`useInstalado`, em inglês, porque o ESLint
  do React só reconhece hook cujo nome começa com "use".
- Em `chamar()`, na tela do visitante, **não desestruture `{ motivo }` do
  microfone**: há um `motivo` de estado que é o motivo da visita, e o local
  esconde o do formulário — o banco chegou a receber `"ok"` como motivo.
- O celular só libera áudio para uma página que já recebeu um toque da
  pessoa. O painel chama `prepararSomNaPrimeiraInteracao` ao abrir, e as duas
  telas chamam `desbloquearSom` dentro do clique que inicia ou atende.
- A chamada toma a tela inteira **dos dois lados**
  (`src/components/TelaChamada.tsx`), como um telefone:
  - funcionário: `ChamadaRecebida` (nome, empresa, motivo, tempo tocando,
    botões redondos de aceitar e recusar) → `ChamadaEmAndamento` (conversa,
    com o botão de abrir o portão dentro dela);
  - visitante: `ChamadaSaindo` (setor chamado, "chamando há", botão vermelho de
    cancelar, com o "tuut… tuut" de `tocarChamando`) → `ConversaVisitante`
    ("{setor} atendeu", tempo, mudo, encerrar).
  Havendo duas chamadas, a mais antiga ocupa a tela e as outras esperam.
- Desligar vale para os dois aparelhos: quem desliga manda o sinal `encerrada`
  pelo canal, e a tela do outro sai da conversa junto. Quando é o visitante que
  desliga, ele também marca a visita como `cancelada`, e o painel guarda o id em
  `desistiram` para não voltar a tocar enquanto o banco não confirma.
- **O servidor TURN é o da Cloudflare Realtime**, e sem ele a voz não
  conecta com os dois celulares no 4G: o STUN só diz a cada aparelho qual é
  o próprio endereço público, e no 4G brasileiro milhares de clientes
  dividem o mesmo IP (CGNAT). Sem TURN a conexão fica em `connecting` e
  depois `failed`, mesmo com o microfone autorizado.
  - Duas variáveis na Vercel ligam tudo: `CLOUDFLARE_TURN_TOKEN` (o **Turn
    Token**, que identifica a chave) e `CLOUDFLARE_API_TOKEN` (o **API
    Token**, que é o segredo). Os nomes repetem de propósito os rótulos do
    painel da Cloudflare: na primeira tentativa foi colado o App ID do SFU,
    que é outro produto, e a Cloudflare respondeu `cannot find specified
    key`. **Nenhuma das duas é `NEXT_PUBLIC_`**, e não pode ser: quem tem o
    API Token usa o retransmissor da Cloudflare para passar qualquer
    tráfego, na conta do dono. Sem elas, só STUN, e tudo continua
    funcionando no mesmo Wi-Fi.
  - O TURN fica em `dash.cloudflare.com/?to=/:account/realtime/turn`. O
    `/realtime/sfu` ao lado é o outro produto, o que mostra App ID e App
    Secret — não serve aqui.
  - Quando a Cloudflare recusa com 404, a rota tenta de novo com os dois
    valores trocados só para saber se é esse o engano, e conta no campo
    `detalhe` — que só vai para funcionário logado, nunca para a internet
    aberta. Ela não usa os valores trocados: a configuração tem que ficar
    certa.
  - Quem fala com a Cloudflare é `src/app/api/turn/route.ts`, no servidor.
    O navegador recebe só uma senha temporária de uma hora, por
    `servidoresDeVoz()` em `src/lib/chamada.ts`, que guarda a resposta.
  - **A rota não entrega credencial para qualquer um.** Exige o id de uma
    visita que esteja mesmo acontecendo (`chamando` ou `dentro`) ou o token
    de um funcionário logado. Uma visita cancelada deixa de autorizar na
    hora. Esse é o motivo de `criarConexao` receber `servidores` em vez de
    montar a lista sozinha.
  - A rota precisa de `await connection()` (de `next/server`) na primeira
    linha. Sem isso o Next pré-gera a resposta no build e serve para sempre
    a mesma senha temporária, que nasce vencida. `export const dynamic` não
    serve aqui: com `cacheComponents` ligado no next.config, o build falha.
  - Dentro da rota, leia as variáveis por `ler("NOME")`, com o nome em
    parâmetro. Escrito como `process.env.NOME`, o empacotador grava o valor
    do build e trocar a chave na Vercel não teria efeito.
  - Teste rápido que dispensa TURN: os dois celulares no **mesmo Wi-Fi**. Se
    funcionar ali e falhar no 4G, o que falta é o TURN.
- **Autoplay do iPhone:** `ligarAudio` tenta tocar e devolve false quando o
  navegador recusa; as telas então mostram o botão "Toque aqui para ouvir".
  Nunca chame `audio.play()` sem tratar a recusa.
- **iPhone joga o áudio de WebRTC no fone de ouvido do aparelho**, não no
  alto-falante. Por isso a tela do visitante manda encostar o celular no
  ouvido: segurando longe do rosto, parece que não tem som.
- `/teste-de-voz` é a página de diagnóstico para rodar no celular de quem está
  com problema: alto-falante, microfone (com medidor de nível) e rede (conta
  candidatos ICE `host`/`srflx`/`relay`). No fim dá um código curto no formato
  `SOM:ok MIC:ok REDE:2/1/0 TURN:nao SES:play-and-record` para a pessoa
  repassar. `MIC:` traz o motivo da falha, e `SES:` o tipo da sessão de áudio
  — foi a falta desse campo que escondeu a causa do bug do microfone.
- O painel aberto toca sozinho. Com o aplicativo fechado, quem avisa é a
  notificação (Web Push) — ver "Avisos no celular com o app fechado (0017)".
  Aviso com som, sim; toque contínuo de ligação, não, e isso é teto do
  iPhone.

### Pendências de segurança conhecidas

- As contas de funcionário foram criadas com a senha inicial
  `PortariaObra2026`, igual para todas. Precisa ser trocada antes do uso real.
- A proteção contra senhas vazadas (HaveIBeenPwned) está desligada no projeto
  Supabase e só pode ser ligada no painel, pelo dono da conta.
- O Cloudflare Turnstile só funciona com as duas chaves configuradas
  (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` na Vercel e `TURNSTILE_SECRET_KEY` no
  servidor). Sem elas o desafio simplesmente não aparece e a chamada segue —
  é inerte, não quebrado, igual às credenciais do retransmissor de voz.
- O Turnstile é contornável por quem chama `abrir_visita` direto com a chave
  publicável, que está no HTML do site. **Fechar isso ficou barato com a
  0017**: já existe `PORTALANZA_CHAVE_DO_SERVIDOR` na Vercel e
  `chave_do_servidor_vale` no banco, então bastaria `abrir_visita` passar a
  exigir a chave e ser revogada de `anon` — o site já chama tudo por
  `/api/chamar`, nada na tela quebraria. Não foi feito porque é decisão do
  Marcelo e ele ainda não respondeu; enquanto não for, os limites por hora
  são a barreira de verdade.
- O verificador do Supabase aponta sete funções `security definer`
  executáveis sem login: `abrir_visita`, `cancelar_visita`,
  `status_da_visita`, `selfie_permitida`, `decidir_acesso` e, desde a 0017,
  `assinaturas_da_chamada` e `assinatura_falhou`. Todas são de propósito — o
  visitante não tem login, o leitor do portão também não, e as duas dos
  avisos são chamadas pelo servidor do site, que fala com o banco com a
  chave publicável. As duas últimas **não devolvem nada sem a chave do
  servidor**: sem ela, a resposta é `chave_invalida` e ponto.
  `cancelar_visita` e `status_da_visita` precisam continuar executáveis por
  `authenticated` também: o cliente do Supabase é compartilhado, então quem
  está logado no painel e abre /visitante no mesmo navegador chama essas
  funções como `authenticated`, não como `anon`.

## Público-alvo

O site será acessado principalmente **pelo celular** de visitantes e de pessoas
da obra. Toda tela deve ser pensada primeiro para telas pequenas, com áreas de
toque grandes e pouco texto digitado. Não há aplicativo: é um site aberto no
navegador do celular.

### Onde o servidor roda

- **`vercel.json` fixa a região em `gru1` (São Paulo).** Sem isso a Vercel
  punha as funções em `iad1` (Washington) enquanto o banco Supabase está em
  São Paulo: cada chamada ao banco atravessava o Atlântico duas vezes.
  Medido na rota do leitor facial, antes: mediana 0,57 s, pior caso 1,86 s.
  Importa de verdade porque o leitor facial dá um prazo curto para o
  servidor responder — e o Hikvision dá só 1,5 s, que o pior caso estourava
  sozinho, sem nem contar a rede da obra.

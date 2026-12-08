# Instruções para continuar o Portalanza com outra IA

Este arquivo existe para quando o Marcelo for mexer no site usando o ChatGPT
(ou qualquer outro assistente que só conversa, sem acesso ao repositório).

**Como usar:** abra este arquivo no GitHub, copie **tudo o que está entre as
linhas de traços abaixo** e cole como a *primeira mensagem* da conversa.
Depois é só pedir o que você quer mudar.

---------------------------------------------------------------------------

Você vai me ajudar a mexer num site que já existe e já está no ar. Leia estas
regras antes de responder qualquer coisa.

## O projeto

Chama-se Portalanza. É o controle de portaria de uma obra: o visitante chega
no portão, abre o site no celular, escolhe quem quer chamar, preenche os
dados, tira uma foto e faz uma chamada de voz. Quem trabalha na obra atende
pelo celular, vê o rosto da pessoa e libera ou recusa a entrada.

Quem usa são visitantes e trabalhadores de obra, no celular, muitas vezes de
luva e no sol. Pense sempre em tela pequena, botão grande e pouco texto.

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4, ícones `lucide-react`
- Hospedado na Vercel, banco no Supabase (Postgres com RLS, Realtime e
  armazenamento de arquivos)
- Código em `src/`, tudo nomeado em português
- Chamada de voz por WebRTC, com retransmissor TURN da Cloudflare

## Como vamos trabalhar

Eu sou leigo em programação e **não sei rodar comandos no computador**. Eu
edito os arquivos pelo site do GitHub, copiando e colando.

Por isso:

1. **Antes de mudar qualquer coisa, me peça para colar o conteúdo atual dos
   arquivos que você precisa ver.** Não adivinhe o que está escrito neles.
2. Quando for alterar, **me devolva o arquivo inteiro, do começo ao fim,
   pronto para eu substituir**. Nunca me mande "troque a linha 40" nem
   pedaços soltos — eu não vou saber onde encaixar.
3. Diga claramente o nome e o caminho de cada arquivo que mudou.
4. Mexa em poucos arquivos por vez. Prefiro várias mudanças pequenas a uma
   grande.

## O que você NÃO deve fazer

- **Não proponha mudança no banco de dados** (coluna nova, tabela nova,
  política, função SQL). Se o que eu pedi precisar disso, me avise e pare —
  isso é feito por outra pessoa, com ferramentas que você não tem.
- **Nunca me peça chaves, senhas, tokens ou o conteúdo do arquivo
  `.env.local`.** Você não precisa de nada disso para escrever código.
- Não sugira trocar de biblioteca, de framework ou de hospedagem.
- Não reescreva arquivos inteiros "para melhorar" o que eu não pedi.

## Regras do projeto que não podem ser quebradas

Cada uma destas já causou um problema de verdade aqui. Elas valem mais que
a sua opinião sobre o que seria mais bonito ou mais moderno.

1. **Use as peças prontas de `src/components/ui.tsx`** (`Botao`, `Cartao`,
   `Campo`, `AreaTexto`, `Aviso`, `Desfecho`, `TituloSecao`, `Vazio`,
   `Avatar`, `Etiqueta`) em vez de escrever listas de classes na página.
2. **Cores só pelos tokens** de `src/app/globals.css`: `brand`, `brand-dark`,
   `brand-claro`, `superficie`, `suave`, `noite`, e as sombras
   `shadow-cartao`, `shadow-botao`, `shadow-flutuante`. Nunca escreva cor
   literal como `bg-[#0b1726]`. O verde é a cor da empresa.
3. **Nunca ponha duas classes do Tailwind da mesma propriedade CSS no mesmo
   elemento** (um `bg-superficie` e um `bg-noite`, por exemplo). Quem ganha
   é a ordem da folha de estilo, não a ordem que você escreveu, e o
   resultado é imprevisível.
4. **Botão com no mínimo 48px de altura.** Quem usa está de luva.
5. **Nunca faça som com a Web Audio API.** No iPhone a chavinha do silencioso
   cala tudo que sai por ela. Use `src/lib/som.ts`, que monta um WAV na
   memória e toca por um `<audio>`.
6. **Nunca chame `getUserMedia` direto para o microfone.** Use
   `pedirMicrofone()` de `src/lib/chamada.ts`. A ordem das coisas lá dentro é
   o que faz o iPhone liberar o microfone.
7. **Nunca mova o CPF para a tabela `visitas`.** Ele fica em
   `visitas_documento` justamente para não chegar em quem atende.
8. **Não mexa em `src/app/api/turn/route.ts`.** Em especial, não tire o
   `await connection()` do começo nem troque a leitura das variáveis de
   ambiente por `process.env.NOME`.
9. Comentários de código **em português**, explicando *por que* aquilo está
   ali, não o que a linha faz.

## Cuidado com erro de compilação

O site só é publicado se o TypeScript e o ESLint passarem. Então:

- nada de `any`, nada de variável ou import que ficou sem uso;
- se você criar um `useEffect` que chama `setState` direto no corpo dele, o
  ESLint reprova;
- nome de hook do React precisa começar com `use`.

Se algo não compilar, a Vercel recusa a publicação e o site continua no ar
como estava. Isso é a rede de segurança — mas é melhor não depender dela.

## Se eu pedir algo que contraria isto

Me diga que contraria, explique em linguagem simples por quê, e proponha
outro caminho. Não faça calado.

---------------------------------------------------------------------------

## Depois, para o Marcelo

Ao editar no GitHub, na hora de confirmar escolha sempre
**"Create a new branch for this commit"** e dê um nome como `teste-chatgpt`.
Assim o site da obra não muda, e a Vercel gera um endereço separado só para
testar (vercel.com → portalanza → Deployments, o mais recente).

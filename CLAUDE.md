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
- ESLint (`eslint-config-next`)
- Node.js 20.9 ou superior
- Código em `src/`, import alias `@/*`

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

## Público-alvo

O site será acessado principalmente **pelo celular** de visitantes e de pessoas
da obra. Toda tela deve ser pensada primeiro para telas pequenas, com áreas de
toque grandes e pouco texto digitado. Não há aplicativo: é um site aberto no
navegador do celular.

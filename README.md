# Portalanza

Aplicação web construída com [Next.js](https://nextjs.org) (App Router), TypeScript e [Tailwind CSS](https://tailwindcss.com).

## Requisitos

- Node.js 20 ou superior
- npm

## Como rodar localmente

```bash
npm install
npm run dev
```

A aplicação sobe em [http://localhost:3000](http://localhost:3000). A página inicial fica em `src/app/page.tsx` e recarrega sozinha quando você salva o arquivo.

## Scripts

| Comando         | O que faz                                      |
| --------------- | ---------------------------------------------- |
| `npm run dev`   | Servidor de desenvolvimento com hot reload     |
| `npm run build` | Build de produção                              |
| `npm start`     | Sobe o build de produção                       |
| `npm run lint`  | Roda o ESLint                                  |

## Estrutura

```
src/
  app/
    layout.tsx    # layout raiz, fontes e metadata
    page.tsx      # página inicial (rota /)
    globals.css   # estilos globais e tema do Tailwind
public/           # arquivos estáticos (imagens, ícones)
```

Para criar uma nova rota, adicione uma pasta em `src/app` com um `page.tsx` dentro — por exemplo, `src/app/sobre/page.tsx` responde em `/sobre`.

## Variáveis de ambiente

Coloque as variáveis locais em `.env.local` (já ignorado pelo git). Variáveis que o navegador precisa ler devem começar com `NEXT_PUBLIC_`.

## Primeiros passos

Se você nunca rodou um projeto Node no seu computador, siga o guia passo a passo em [COMO-RODAR.md](COMO-RODAR.md).

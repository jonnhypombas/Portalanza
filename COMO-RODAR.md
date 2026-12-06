# Como rodar o Portalanza no seu computador (Windows)

Guia do zero, sem pressupor conhecimento prévio. Você faz isso **uma vez**; depois é só o passo 5.

## O que é cada coisa

| Nome | O que é |
| --- | --- |
| **Node.js** | O programa que executa o código do site no seu computador. Sem ele nada roda. |
| **npm** | Vem junto com o Node. Serve para baixar as peças prontas que o projeto usa. |
| **Git** | Guarda o histórico do código e conversa com o GitHub. |
| **Terminal (PowerShell)** | A janela preta onde você digita comandos. No Windows, abra pelo menu Iniciar escrevendo `PowerShell`. |
| **`localhost:3000`** | Endereço do site rodando **no seu próprio computador**. Ninguém de fora acessa. |

## Passo 1 — Instalar o Node.js

1. Abra <https://nodejs.org>
2. Baixe a versão **LTS** (é a recomendada; precisa ser 20.9 ou superior).
3. Instale clicando "Next" até o fim, sem mudar nada.
4. **Feche e abra o PowerShell de novo** (ele só enxerga o Node depois de reiniciar).

Para conferir, digite no PowerShell:

```powershell
node -v
```

Tem que aparecer algo como `v22.x.x`. Se aparecer erro, o Node não instalou ou o terminal não foi reiniciado.

## Passo 2 — Instalar o Git

1. Abra <https://git-scm.com/download/win> (o download começa sozinho).
2. Instale clicando "Next" até o fim.
3. Feche e abra o PowerShell novamente.

Conferir:

```powershell
git --version
```

## Passo 3 — Baixar o projeto

Escolha onde guardar. O comando abaixo cria a pasta na sua área de Documentos:

```powershell
cd ~\Documents
```

```powershell
git clone https://github.com/jonnhypombas/Portalanza.git
```

Como o repositório é **privado**, o Git vai pedir login do GitHub — uma janela do navegador abre para você autorizar. Isso acontece só na primeira vez.

## Passo 4 — Entrar na pasta e instalar as dependências

```powershell
cd ~\Documents\Portalanza
```

```powershell
npm install
```

Demora de 1 a 3 minutos e baixa uns 300 MB na pasta `node_modules`. É normal aparecer aviso amarelo; o que importa é não aparecer `ERR!` em vermelho.

## Passo 5 — Rodar

```powershell
npm run dev
```

Vai aparecer:

```
▲ Next.js 16.5.0
- Local: http://localhost:3000
✓ Ready in 1.2s
```

Abra <http://localhost:3000> no navegador. Pronto, o site está rodando.

- Enquanto esse comando estiver rodando, **o terminal fica travado** — isso é o certo, é o servidor trabalhando.
- Para **parar**, clique no terminal e aperte `Ctrl + C`.
- Salvou um arquivo do projeto? A página se atualiza sozinha no navegador.

## Ver no celular ainda em desenvolvimento

Com o PC e o celular na **mesma rede Wi-Fi**:

1. Descubra o IP do PC:

```powershell
ipconfig
```

Procure a linha `Endereço IPv4`, algo como `192.168.0.15`.

2. Rode liberando o acesso pela rede:

```powershell
npm run dev -- -H 0.0.0.0
```

3. No celular, abra o navegador e digite `http://192.168.0.15:3000` (troque pelo seu IP).

Na primeira vez o Windows pode mostrar um aviso de firewall — autorize em "Redes privadas".

## Problemas comuns

| Mensagem | O que fazer |
| --- | --- |
| `node não é reconhecido` | Node não instalado, ou terminal não reiniciado após instalar. |
| `Port 3000 is already in use` | Já tem um servidor rodando. Feche o outro terminal ou use `npm run dev -- -p 3001`. |
| `Cannot find module` | Faltou o `npm install`, ou ele falhou. Rode de novo. |
| Página em branco no celular | Faltou o `-H 0.0.0.0`, ou firewall bloqueou, ou não estão na mesma Wi-Fi. |

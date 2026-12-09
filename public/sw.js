/*
 * O ajudante que fica acordado quando o aplicativo está fechado.
 *
 * Isto não é parte da tela: é um programinha que o navegador guarda e
 * executa sozinho, mesmo com o Portalanza fechado. É a única forma de um
 * site avisar alguém sem estar aberto. Quando a portaria toca, o servidor
 * manda uma mensagem, o celular acorda este arquivo, e ele mostra o aviso.
 *
 * ELE NÃO GUARDA CÓPIA DO SITE DE PROPÓSITO. Um "service worker" costuma
 * servir para o site funcionar sem internet, guardando os arquivos. Aqui
 * isso seria um tiro no pé: o painel instalado na tela inicial passaria dias
 * mostrando uma versão velha do programa, e já é difícil o bastante
 * descobrir em qual versão cada celular está (é para isso que existe o
 * "versão ..." no pé do painel). Então aqui não há `fetch`: nada é
 * interceptado, nada é guardado, a tela vem sempre da internet.
 *
 * QUALQUER MENSAGEM QUE CHEGA TEM DE VIRAR UM AVISO VISÍVEL. Não é estilo,
 * é regra do iPhone: receber a mensagem e não mostrar nada faz a Apple
 * cancelar a permissão do site depois de algumas vezes. Por isso o `catch`
 * aqui embaixo ainda mostra um aviso genérico — mostrar algo errado é menos
 * pior do que perder a permissão de avisar.
 */

// Assume o controle sem esperar a pessoa fechar e abrir o aplicativo.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) =>
  evento.waitUntil(self.clients.claim()),
);

/** Tudo de uma mesma visita leva esta marca, para o aviso novo substituir o velho. */
function marca(visita) {
  return `visita-${visita || "sem-id"}`;
}

async function mostrar(dados) {
  const etiqueta = marca(dados.visita);

  /*
   * Fecha o aviso anterior desta mesma visita antes de mostrar o novo.
   *
   * O servidor manda a mesma chamada três vezes, espaçadas, para insistir
   * como um telefone insiste. Se os três ficassem na tela, viravam três
   * avisos empilhados do mesmo visitante. E se o novo apenas substituísse o
   * velho silenciosamente, não faria som na segunda e na terceira vez —
   * que é justamente o que a insistência precisa fazer. Fechando e abrindo,
   * fica um aviso só, e ele soa de novo.
   */
  const abertos = await self.registration.getNotifications({ tag: etiqueta });
  for (const aviso of abertos) aviso.close();

  await self.registration.showNotification(dados.titulo, {
    body: dados.corpo,
    tag: etiqueta,
    renotify: true,
    icon: "/icone-192.png",
    badge: "/icone-192.png",
    data: { url: dados.url || "/painel" },
    // Vibra junto onde o navegador deixa (Android). O iPhone ignora e usa
    // o padrão dele.
    vibrate: [400, 150, 400, 150, 400],
  });
}

self.addEventListener("push", (evento) => {
  evento.waitUntil(
    (async () => {
      try {
        const dados = evento.data ? evento.data.json() : {};
        await mostrar({
          titulo: dados.titulo || "Chamada na portaria",
          corpo: dados.corpo || "Alguém está no portão.",
          visita: dados.visita,
          url: dados.url,
        });
      } catch {
        // Ver o comentário do alto: calar aqui custa a permissão de avisar.
        await self.registration.showNotification("Chamada na portaria", {
          body: "Abra o Portalanza para ver quem está no portão.",
          icon: "/icone-192.png",
          data: { url: "/painel" },
        });
      }
    })(),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL(
    (evento.notification.data && evento.notification.data.url) || "/painel",
    self.location.origin,
  ).href;

  evento.waitUntil(
    (async () => {
      /*
       * Reaproveita a janela que já existe em vez de abrir outra.
       *
       * `includeUncontrolled` é necessário: as telas abertas antes deste
       * arquivo existir não estão sob o controle dele, e sem isso a lista
       * voltaria vazia — o toque abriria um segundo Portalanza por cima do
       * primeiro, e quem atende acabaria com duas chamadas na mão.
       */
      const janelas = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const janela of janelas) {
        if ("focus" in janela) {
          await janela.focus();
          // navigate() falha em janela que não controlamos; focar já serve,
          // porque o painel atualiza sozinho pelo tempo real.
          if ("navigate" in janela) {
            await janela.navigate(destino).catch(() => {});
          }
          return;
        }
      }

      await self.clients.openWindow(destino);
    })(),
  );
});

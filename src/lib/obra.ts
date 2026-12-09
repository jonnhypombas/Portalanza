/**
 * O código da obra, que vem no QR colado no portão.
 *
 * Por que isto existe: sem ele, /visitante aberto de qualquer lugar do mundo
 * fazia a portaria tocar. O código é o que liga a chamada ao portão — para
 * ter o código, foi preciso estar lá e ler o QR alguma vez.
 *
 * NÃO É SENHA, e tratar como senha seria se enganar: está impresso num
 * cartaz que qualquer um que passe pelo portão lê. Quem já leu uma vez fica
 * com ele guardado no navegador, de propósito — o visitante que volta amanhã
 * não vai querer procurar o cartaz de novo. O que o código resolve é o site
 * aberto para o mundo; quem já esteve no portão continua podendo chamar, e
 * para esse caso existem os limites por hora, que o banco impõe.
 *
 * Fica guardado no navegador porque o endereço se perde: a pessoa lê o QR,
 * entra em /visitante?obra=xxxx, toca em "Voltar ao início" e volta para
 * /visitante sem o endereço. Sem guardar, ela não conseguiria chamar de novo
 * sem levantar e ler o cartaz outra vez.
 */

const CHAVE = "portalanza.obra";

/** Mesmo formato do `check` da coluna `obras.codigo`, na migração 0009. */
const FORMATO = /^[a-z0-9]{6,32}$/;

/** O código guardado neste navegador, se houver um válido. */
function codigoGuardado(): string | null {
  try {
    const guardado = window.localStorage.getItem(CHAVE);
    return guardado && FORMATO.test(guardado) ? guardado : null;
  } catch {
    // Safari em navegação privada recusa o armazenamento e lança. Sem
    // guardar, a chamada ainda funciona enquanto o endereço tiver ?obra=.
    return null;
  }
}

/** O código no endereço (`?obra=`), se vier um válido. */
function codigoDoEndereco(): string | null {
  const doEndereco = new URLSearchParams(window.location.search).get("obra");
  const limpo = (doEndereco ?? "").trim().toLowerCase();
  return FORMATO.test(limpo) ? limpo : null;
}

/*
 * As duas funções abaixo são separadas de propósito: uma LÊ e a outra
 * GRAVA. Ler acontece durante o desenho da tela, e desenho não pode ter
 * efeito colateral — um desenho que o React descarta teria gravado no
 * navegador de qualquer jeito. Gravar acontece em efeito, depois.
 */

/**
 * O código que vale agora: o do endereço tem preferência, senão o guardado.
 * Não grava nada. Feita para `useSyncExternalStore`, por isso devolve
 * sempre o mesmo texto para o mesmo estado do navegador.
 */
export function codigoDaObraAgora(): string | null {
  if (typeof window === "undefined") return null;
  return codigoDoEndereco() ?? codigoGuardado();
}

/**
 * No servidor ninguém sabe ainda: não há endereço do navegador nem
 * armazenamento. `undefined` é "ainda não olhei", diferente de `null`, que
 * é "olhei e não tem". Sem essa diferença, a tela pisca "leia o QR" na cara
 * de quem tem o código guardado.
 */
export function codigoNoServidor(): string | null | undefined {
  return undefined;
}

/**
 * `useSyncExternalStore` exige uma inscrição. Aqui não há o que avisar: o
 * código não muda no meio da visita — se mudar, foi porque o endereço
 * mudou, e aí a página inteira recarregou.
 */
export function assinarObra(): () => void {
  return () => {};
}

/**
 * Guarda o `?obra=` do endereço. Chamada em efeito, nunca no desenho.
 *
 * Fica em /visitante e também na página inicial: o QR pode ter sido
 * impresso apontando para qualquer uma das duas.
 */
export function guardarCodigoDoEndereco(): void {
  if (typeof window === "undefined") return;
  const doEndereco = codigoDoEndereco();
  if (!doEndereco) return;
  try {
    window.localStorage.setItem(CHAVE, doEndereco);
  } catch {
    // Ver `codigoGuardado`.
  }
}

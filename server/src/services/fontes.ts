/** Official pages that the bot reads. Nothing else is reachable, whatever the model asks for. */
export const HOSTS = {
  api: 'platform.claude.com',
  claude_code: 'code.claude.com',
  novidades: 'claude.com',
} as const;

const PRAZO_MS = 8_000;
const MAXIMO_BYTES = 5_000_000;

export type Buscar = typeof fetch;

/** The page answered, but it is not there. Unlike a failure, trying later does not help. */
export class PaginaInexistente extends Error {}

async function lerCorpo(resposta: Response) {
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of resposta.body ?? []) {
    total += parte.length;
    if (total > MAXIMO_BYTES) throw new Error(`Página grande demais: ${resposta.url}`);
    partes.push(parte);
  }
  return Buffer.concat(partes).toString('utf8');
}

/** Follows no redirect, so that an official address cannot lead somewhere else. */
export async function baixar(buscar: Buscar, url: string, opcoes: RequestInit = {}) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !Object.values<string>(HOSTS).includes(hostname)) {
    throw new Error(`Endereço fora da lista: ${hostname}`);
  }
  const resposta = await buscar(url, {
    ...opcoes,
    redirect: 'error',
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  if (resposta.status === 404) throw new PaginaInexistente(url);
  if (!resposta.ok) throw new Error(`${hostname} respondeu ${resposta.status}`);
  return lerCorpo(resposta);
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export const semEntidades = (texto: string) =>
  texto
    .replace(/&#(x?)([\da-f]{1,6});/gi, (tudo, hexa: string, codigo: string) => {
      const numero = parseInt(codigo, hexa ? 16 : 10);
      return numero <= 0x10ffff ? String.fromCodePoint(numero) : tudo;
    })
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, nome: string) => ENTIDADES[nome]!);

export const semHtml = (html: string) =>
  semEntidades(
    html
      .replace(/<(script|style|svg|button)\b[\s\S]*?<\/\1>/g, '')
      .replace(/<\/(p|li|h\d|div)>/g, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

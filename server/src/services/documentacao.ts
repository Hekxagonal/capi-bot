import { semAcento } from '@cbb/shared';
import { z } from 'zod';
import { baixar, HOSTS, PaginaInexistente, semHtml, type Buscar } from './fontes';

export type AreaDaDocumentacao = 'api' | 'claude_code';

export interface PaginaAchada {
  titulo: string;
  link: string;
  trecho: string;
}

export interface PaginaAberta {
  link: string;
  texto: string;
  /** Sections that were left out, so that the model knows what else the page has. */
  outrasSecoes: string[];
}

const MAXIMO_PAGINAS = 5;
const MAXIMO_TRECHO = 1_000;
const MAXIMO_LETRAS = 9_000;
const MAXIMO_OUTRAS = 25;

/** Public servers of the official docs, the same ones that Claude Code users connect to. */
const MCP: Record<AreaDaDocumentacao, { url: string; busca: string }> = {
  api: { url: `https://${HOSTS.api}/docs/mcp`, busca: 'search_docs' },
  claude_code: { url: `https://${HOSTS.claude_code}/docs/mcp`, busca: 'search_claude_code_docs' },
};

const respostaSchema = z.object({
  result: z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    isError: z.boolean().optional(),
  }),
});

const cortar = (texto: string, maximo: number) =>
  texto.length > maximo ? `${texto.slice(0, maximo)}…` : texto;

/** Only pages of the docs and of the changelog. Null for any other address. */
function lerLink(link: string) {
  const url = URL.canParse(link) ? new URL(link) : null;
  if (url?.protocol !== 'https:' || url.port || url.username) return null;
  const caminho = url.pathname.replace(/\/$/, '');
  if (!/^[\w./-]+$/.test(caminho)) return null;
  const pasta = url.hostname === HOSTS.novidades ? '/changelog/' : '/docs/';
  if (!Object.values<string>(HOSTS).includes(url.hostname) || !caminho.startsWith(pasta)) {
    return null;
  }
  return {
    host: url.hostname,
    pagina: `https://${url.hostname}${caminho.replace(/\.md$/, '')}`,
    ancora: url.hash.slice(1),
  };
}

interface Secao {
  titulo: string;
  ancora: string;
  texto: string;
}

const ancoraDe = (titulo: string) =>
  semAcento(titulo)
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');

/** A "#" inside a block of code is a comment, not a title. */
function dividir(texto: string): Secao[] {
  const secoes: Secao[] = [{ titulo: '', ancora: '', texto: '' }];
  let cerca = '';
  for (const linha of texto.split('\n')) {
    const marca = /^\s*(`{3,}|~{3,})/.exec(linha)?.[1];
    if (marca && !cerca) cerca = marca;
    else if (marca?.startsWith(cerca)) cerca = '';
    const titulo = cerca ? null : /^#{1,4} (.+)/.exec(linha)?.[1];
    if (titulo) secoes.push({ titulo, ancora: ancoraDe(titulo), texto: linha });
    else secoes.at(-1)!.texto += `\n${linha}`;
  }
  return secoes;
}

const palavrasDe = (texto: string) => [
  ...new Set((semAcento(texto).match(/[\p{L}\p{N}_-]+/gu) ?? []).filter((p) => p.length > 2)),
];

/** Pages can have 300 thousand letters: only the sections about the subject go to the model. */
function escolher(texto: string, termos: string, ancora: string) {
  const [inicio, ...secoes] = dividir(texto);
  const palavras = palavrasDe(termos);
  const pontuadas = secoes.map((secao, ordem) => {
    const titulo = semAcento(secao.titulo);
    const corpo = semAcento(secao.texto);
    const pontos = palavras.reduce(
      (soma, p) => soma + (titulo.includes(p) ? 5 : 0) + (corpo.includes(p) ? 1 : 0),
      ancora && secao.ancora === ancora ? 100 : 0,
    );
    return { secao, ordem, pontos };
  });
  let livre = MAXIMO_LETRAS;
  const escolhidas = new Map<number, string>();
  const abertura = cortar(inicio!.texto.trim(), 1_500);
  livre -= abertura.length;
  for (const { secao, ordem } of pontuadas.toSorted((a, b) => b.pontos - a.pontos)) {
    if (livre < 300) break;
    const parte = cortar(secao.texto.trim(), livre);
    escolhidas.set(ordem, parte);
    livre -= parte.length;
  }
  const emOrdem = [...escolhidas].sort(([a], [b]) => a - b).map(([, parte]) => parte);
  return {
    texto: [abertura, ...emOrdem].filter(Boolean).join('\n\n'),
    outrasSecoes: secoes
      .filter((_, ordem) => !escolhidas.has(ordem))
      .map((s) => s.titulo)
      .slice(0, MAXIMO_OUTRAS),
  };
}

/** Searches and reads the official docs, live. Nothing is stored. */
export function criarDocumentacao(buscar: Buscar = fetch) {
  async function chamar(area: AreaDaDocumentacao, name: string, args: object) {
    const corpo = await baixar(buscar, MCP[area].url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    });
    // The answer comes as JSON or as an event whose data is that JSON.
    const dados = corpo.startsWith('{')
      ? corpo
      : corpo
          .split('\n')
          .findLast((linha) => linha.startsWith('data:'))
          ?.slice(5);
    const { result } = respostaSchema.parse(JSON.parse(dados ?? 'null'));
    if (result.isError) throw new Error(`A documentação recusou a chamada ${name}`);
    return result.content.flatMap((bloco) => bloco.text ?? []);
  }

  /** "### 1. Title", then lines such as "**URL:** https://…", then an excerpt. */
  const lerBuscaDaApi = (texto: string): PaginaAchada[] =>
    texto
      .split(/^### \d+\. /m)
      .slice(1)
      .map((bloco) => ({
        titulo: bloco.split('\n')[0]!.trim(),
        link: /^\*\*URL:\*\* (\S+)/m.exec(bloco)?.[1] ?? '',
        trecho: [
          /^\*\*Description:\*\* (.+)/m.exec(bloco)?.[1],
          bloco
            .split('\n')
            .slice(1)
            .filter((linha) => !/^(\*\*[\w ]+:\*\*|---)/.test(linha))
            .join('\n')
            .trim(),
        ]
          .filter(Boolean)
          .join('\n'),
      }));

  const lerBuscaDoClaudeCode = (blocos: string[]): PaginaAchada[] =>
    blocos.map((bloco) => ({
      titulo: /^Title: (.+)/m.exec(bloco)?.[1] ?? '',
      link: /^Link: (\S+)/m.exec(bloco)?.[1] ?? '',
      trecho: (bloco.split(/^Content: /m)[1] ?? '').replace(/<\/?h\d[^>]*>/g, '').trim(),
    }));

  return {
    async buscar(area: AreaDaDocumentacao, termos: string): Promise<PaginaAchada[]> {
      const blocos = await chamar(area, MCP[area].busca, {
        query: termos,
        ...(area === 'api' && { limit: MAXIMO_PAGINAS }),
      });
      const paginas =
        area === 'api' ? lerBuscaDaApi(blocos.join('\n')) : lerBuscaDoClaudeCode(blocos);
      return paginas
        .filter((p) => p.titulo && lerLink(p.link))
        .slice(0, MAXIMO_PAGINAS)
        .map((p) => ({ ...p, trecho: cortar(p.trecho, MAXIMO_TRECHO) }));
    },

    /** Null when the link is not of the docs, or when the page does not exist. */
    async abrir(link: string, termos: string): Promise<PaginaAberta | null> {
      const lido = lerLink(link);
      if (!lido) return null;
      const { host, pagina, ancora } = lido;
      try {
        if (host === HOSTS.novidades) {
          const html = await baixar(buscar, pagina);
          const artigo = /<article[\s\S]*?<\/article>/.exec(html)?.[0] ?? '';
          const texto = cortar(semHtml(artigo), MAXIMO_LETRAS);
          return texto ? { link: pagina, texto, outrasSecoes: [] } : null;
        }
        let texto: string;
        if (host === HOSTS.api) {
          // Without the languages, each example comes in nine of them.
          const blocos = await chamar('api', 'get_doc', {
            path: pagina,
            sdk_languages: ['python', 'typescript'],
          });
          texto = blocos.join('\n');
          if (texto.startsWith('Document not found')) return null;
        } else {
          texto = await baixar(buscar, `${pagina}.md`);
        }
        // The header between "---" and the quote about the index are not part of the page.
        const conteudo = texto
          .replace(/^---\n[\s\S]*?\n---\n/, '')
          .replace(/^\s*> ## Documentation Index\n(>.*\n)*/, '');
        return {
          link: ancora ? `${pagina}#${ancora}` : pagina,
          ...escolher(conteudo, termos, ancora),
        };
      } catch (err) {
        if (err instanceof PaginaInexistente) return null;
        throw err;
      }
    },
  };
}

export type Documentacao = ReturnType<typeof criarDocumentacao>;

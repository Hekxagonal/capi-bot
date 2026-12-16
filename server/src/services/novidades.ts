import { semAcento } from '@cbb/shared';
import dayjs from 'dayjs';
import { baixar, HOSTS, semEntidades, type Buscar } from './fontes';

export type FonteDeNovidades = 'geral' | 'api' | 'claude_code';

export interface Novidade {
  titulo: string;
  /** YYYY-MM-DD */
  data: string;
  link: string;
  itens: string[];
}

export interface NovidadesAchadas {
  novidades: Novidade[];
  /** There was more than what fits in an answer. */
  cortado: boolean;
  /** Everything before this date is out of reach of the source. */
  desde: string | null;
  paginaCompleta: string;
}

const VALIDADE_MS = 60 * 60_000;
const MAXIMO_LETRAS = 8_000;
/** Each one, when several are listed, so that a long one does not hide the others. */
const MAXIMO_POR_NOVIDADE = 1_600;
const MAXIMO_NOVIDADES = { geral: 25, api: 6, claude_code: 5 };
const MAXIMO_ITEM = 500;

const FONTES: Record<FonteDeNovidades, { url: string; pagina: string }> = {
  geral: {
    url: `https://${HOSTS.novidades}/changelog/rss.xml`,
    pagina: `https://${HOSTS.novidades}/changelog`,
  },
  api: {
    url: `https://${HOSTS.api}/docs/en/release-notes/overview.md`,
    pagina: `https://${HOSTS.api}/docs/en/release-notes/overview`,
  },
  claude_code: {
    url: `https://${HOSTS.claude_code}/docs/en/changelog.md`,
    pagina: `https://${HOSTS.claude_code}/docs/en/changelog`,
  },
};

function dataDe(texto: string) {
  const data = dayjs(texto);
  return data.isValid() ? data.format('YYYY-MM-DD') : '';
}

const DATA_EM_INGLES = /^[A-Z][a-z]+ \d{1,2}, \d{4}$/;

const limpar = (item: string) => {
  const texto = item
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\\([[\]])/g, '$1')
    .trim();
  return texto.length > MAXIMO_ITEM ? `${texto.slice(0, MAXIMO_ITEM)}…` : texto;
};

/** The feed has only titles. The page of each one has the rest. */
const lerFeed = (xml: string): Novidade[] =>
  xml
    .split('<item>')
    .slice(1)
    .map((item) => {
      const campo = (nome: string) =>
        semEntidades(
          (new RegExp(`<${nome}>([\\s\\S]*?)</${nome}>`).exec(item)?.[1] ?? '').replace(
            /^<!\[CDATA\[([\s\S]*)\]\]>$/,
            '$1',
          ),
        ).trim();
      return {
        titulo: campo('title'),
        link: campo('link'),
        data: dataDe(campo('pubDate')),
        itens: [],
      };
    });

/**
 * The release notes of the API have one title for each date. The changelog of Claude Code has the
 * version in bold, and the date in the line after it.
 */
function lerNotas(texto: string, pagina: string): Novidade[] {
  const novidades: Novidade[] = [];
  for (const linha of texto.split('\n')) {
    const dia = /^#{2,3} (.+)$/.exec(linha)?.[1]?.trim();
    const versao = /^\*\*(\d+\.\d+\.\d+)\*\*$/.exec(linha)?.[1];
    const atual = novidades.at(-1);
    if (versao)
      novidades.push({
        titulo: versao,
        data: '',
        link: `${pagina}#${versao.replaceAll('.', '-')}`,
        itens: [],
      });
    else if (dia && DATA_EM_INGLES.test(dia)) {
      novidades.push({ titulo: dia, data: dataDe(dia), link: pagina, itens: [] });
    } else if (atual && !atual.data && DATA_EM_INGLES.test(linha)) atual.data = dataDe(linha);
    else if (atual && /^\s*[*-] /.test(linha)) {
      atual.itens.push(limpar(linha.replace(/^\s*[*-] /, '')));
    }
  }
  return novidades;
}

/** Official release notes, kept for an hour because they are big and change little. */
export function criarNovidades(buscar: Buscar = fetch, agora = () => Date.now()) {
  const guardadas = new Map<FonteDeNovidades, { em: number; novidades: Novidade[] }>();

  async function obter(fonte: FonteDeNovidades) {
    const guardada = guardadas.get(fonte);
    if (guardada && agora() - guardada.em < VALIDADE_MS) return guardada.novidades;
    const { url, pagina } = FONTES[fonte];
    const texto = await baixar(buscar, url);
    const novidades = (fonte === 'geral' ? lerFeed(texto) : lerNotas(texto, pagina))
      .filter((n) => n.titulo && n.data)
      .sort((a, b) => b.data.localeCompare(a.data));
    // An empty list means that the format changed, which is not the same as having no news.
    if (!novidades.length) throw new Error(`Não deu para ler as novidades de ${url}`);
    guardadas.set(fonte, { em: agora(), novidades });
    return novidades;
  }

  return {
    /** Everything since a date (YYYY-MM-DD), the newest first. */
    recentes: async (fonte: FonteDeNovidades, desde: string) =>
      (await obter(fonte)).filter((n) => n.data >= desde),

    async ver(
      fonte: FonteDeNovidades,
      { termos = '', versao }: { termos?: string; versao?: string } = {},
    ): Promise<NovidadesAchadas> {
      const todas = await obter(fonte);
      const palavras = (semAcento(termos).match(/[\p{L}\p{N}./_-]+/gu) ?? []).filter(
        (p) => p.length > 2,
      );
      const acha = (texto: string) => {
        const limpo = semAcento(texto);
        return palavras.every((p) => limpo.includes(p));
      };
      const filtradas = todas
        .filter((n) => !versao || n.titulo === versao)
        .flatMap((n) => {
          if (!palavras.length || acha(n.titulo)) return [n];
          const itens = n.itens.filter(acha);
          return itens.length ? [{ ...n, itens }] : [];
        });

      const novidades: Novidade[] = [];
      let livre = MAXIMO_LETRAS;
      const maximo = MAXIMO_NOVIDADES[fonte];
      let cortado = filtradas.length > maximo;
      // With words, the oldest one matters too: it tells since when something exists.
      const listadas =
        cortado && palavras.length
          ? [filtradas.at(-1)!, ...filtradas.slice(0, maximo - 1)]
          : filtradas.slice(0, maximo);
      for (const n of listadas) {
        let desta = Math.min(livre, filtradas.length > 1 ? MAXIMO_POR_NOVIDADE : MAXIMO_LETRAS);
        const itens = n.itens.filter((item) => (desta -= item.length) >= 0);
        if (itens.length < n.itens.length) cortado = true;
        if (n.itens.length && !itens.length) break;
        livre -= itens.join('').length;
        novidades.push({ ...n, itens });
      }
      return {
        novidades: novidades.sort((a, b) => b.data.localeCompare(a.data)),
        cortado,
        desde: todas.at(-1)?.data ?? null,
        paginaCompleta: FONTES[fonte].pagina,
      };
    },
  };
}

export type Novidades = ReturnType<typeof criarNovidades>;

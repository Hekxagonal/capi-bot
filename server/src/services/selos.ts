import { randomBytes } from 'node:crypto';
import {
  discordSeloSchema,
  ESCALAS_SELO,
  githubSeloSchema,
  linkedinSeloSchema,
  linksDoSelo,
  semAcento,
  TIPOS_SELO,
  type AjustesArteSelo,
  type ArteSelo,
  type ArtesSelo,
  type ContribuicaoDoSelo,
  type ContribuicoesDoSelo,
  type DadosArteSelo,
  type DadosSelo,
  type FiltroSelos,
  type IdiomaSelo,
  type PaginaSelos,
  type RedeSelo,
  type Selo,
  type SeloPublico,
  type TamanhoSelo,
  type TipoSelo,
  type VerificacaoSelo,
} from '@cbb/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { PNG } from 'pngjs';
import type { Banco } from '../db';
import { contribuicoes, selos, selosArtes } from '../db/schema';
import { desenharSelo, type Arte } from '../selos/desenho';
import { Grade } from '../selos/grade';
import { abrirSprite, type SpriteDoSelo } from '../selos/reduzir';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';
import type { Sprites } from './sprites';

const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** No seal gets this large, not even with the longest texts. */
const MAXIMO = { largura: 4096, altura: 600 };
/** The exported sizes, and the plain drawing in case someone reduced it back. */
const ESCALAS = [4, 2, 1];

function abrirPng(dados: Buffer): PNG | null {
  if (dados.length <= 24 || !dados.subarray(0, 8).equals(ASSINATURA_PNG)) {
    throw new ErroDeUso('Envie o arquivo PNG original do selo.');
  }
  // The size comes from the header, before the whole image is opened in memory.
  const [largura, altura] = [dados.readUInt32BE(16), dados.readUInt32BE(20)];
  if (largura > MAXIMO.largura || altura > MAXIMO.altura) return null;
  try {
    return PNG.sync.read(dados);
  } catch {
    throw new ErroDeUso(
      'Não foi possível ler esse PNG. Baixe o arquivo de novo e tente outra vez.',
    );
  }
}

/** Public images kept in memory, of at most some 100 KB each. */
const MAXIMO_PRONTAS = 100;

const POR_PAGINA = 10;

/**
 * What someone typed to find a seal, or to check one: part of the texts, the address of the seal
 * or of its image, or the address of a link of the seal, which has to be the same as the
 * one in the seal.
 */
function procurar(busca: string): (selo: DadosSelo & { codigo: string }) => boolean {
  const codigo = /\/selos?\/([a-f0-9]{12})\b/i.exec(busca)?.[1]?.toLowerCase();
  if (codigo) return (selo) => selo.codigo === codigo;
  const github = /\bgithub\.com\/([^/?#\s]+(?:\/[^/?#\s]+)?)/i.exec(busca)?.[1]?.toLowerCase();
  if (github) {
    return (selo) => {
      const dele = selo.github.toLowerCase();
      // The address of a person also brings the projects of that person.
      return dele === github || (!github.includes('/') && dele.startsWith(`${github}/`));
    };
  }
  const convite = /\bdiscord(?:\.gg|\.com\/invite)\/([\w-]+)/i.exec(busca)?.[1]?.toLowerCase();
  if (convite) return (selo) => selo.discord.toLowerCase() === `discord.gg/${convite}`;
  const perfil = /\blinkedin\.com\/in\/([^/?#\s]+)/i.exec(busca)?.[1]?.toLowerCase();
  if (perfil) return (selo) => selo.linkedin.toLowerCase() === perfil;
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  return (selo) => {
    // Both "ana/app" and "@ana" are found, however the seal shows the link.
    const links = [selo.github, selo.discord, selo.linkedin].filter(Boolean).map((l) => `@${l}`);
    const textos = semAcento([selo.nome, ...links].join(' '));
    return palavras.every((palavra) => textos.includes(palavra));
  };
}

/** A user name, in one site or in any of them, or the name of a person or of a project. */
export type ConsultaSelo = { usuario: string; rede?: RedeSelo } | { nome: string };

export interface SeloEncontrado {
  tipo: TipoSelo;
  nome: string;
  /** What is the same in the seal: the site of the user name, or only the name. */
  coincide: string;
  usuarios: string[];
  pagina: string;
}

const MAXIMO_CONSULTADOS = 5;

function coincide(selo: DadosSelo & { codigo: string }, quem: ConsultaSelo): string | null {
  const texto = 'nome' in quem ? quem.nome : quem.usuario;
  const codigo = /\/selos?\/([a-f0-9]{12})\b/i.exec(texto)?.[1]?.toLowerCase();
  if (codigo) return selo.codigo === codigo ? 'link do selo' : null;
  if ('nome' in quem) {
    // Whole words: "ana" is not "mariana".
    const palavras = (t: string): string[] => semAcento(t).match(/[\p{L}\p{N}]+/gu) ?? [];
    const doSelo = palavras(selo.nome);
    const procuradas = palavras(quem.nome);
    return procuradas.length && procuradas.every((p) => doSelo.includes(p)) ? 'só o nome' : null;
  }
  for (const { rede, nome } of linksDoSelo(selo)) {
    if (quem.rede && quem.rede !== rede) continue;
    const lido = SCHEMAS_DAS_REDES[rede].safeParse(quem.usuario);
    const procurado = lido.success && lido.data.toLowerCase();
    if (!procurado) continue;
    const doSelo = selo[rede].toLowerCase();
    if (doSelo === procurado) return `usuário do ${nome}`;
    if (rede === 'github' && doSelo.startsWith(`${procurado}/`))
      return `dono do projeto no ${nome}`;
  }
  return null;
}

const SCHEMAS_DAS_REDES = {
  github: githubSeloSchema,
  discord: discordSeloSchema,
  linkedin: linkedinSeloSchema,
};

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  sprites: Pick<Sprites, 'dados' | 'obter'>;
  /** Address of the public pages. */
  site: string;
  agora?: () => Date;
}

export function criarSelos({
  db,
  auditoria,
  sprites,
  site,
  agora = () => new Date(),
}: Dependencias) {
  const colunas = {
    id: selos.id,
    codigo: selos.codigo,
    criadoEm: selos.criadoEm,
    atualizadoEm: selos.atualizadoEm,
    tipo: selos.tipo,
    nome: selos.nome,
    github: selos.github,
    discord: selos.discord,
    linkedin: selos.linkedin,
    autorNome: selos.autorNome,
    arteId: selos.arteId,
  };
  const ultimaArte = (tipo: TipoSelo) =>
    db
      .select()
      .from(selosArtes)
      .where(eq(selosArtes.tipo, tipo))
      .orderBy(desc(selosArtes.id))
      .limit(1)
      .get();
  type LinhaArte = NonNullable<ReturnType<typeof ultimaArte>>;
  const lerGrade = (dados: Buffer) => Grade.dePng(PNG.sync.read(dados), 1)!;
  const abrir = ({ dados, retrato, ajustes }: LinhaArte): Arte => ({
    capivara: lerGrade(dados),
    retrato: lerGrade(retrato ?? dados),
    grandeX: ajustes.grandeX,
  });
  const arteEmUso = (tipo: TipoSelo): LinhaArte => {
    const arte = ultimaArte(tipo);
    if (arte) return arte;
    throw new ErroDeUso(`Escolha antes a capivara do selo ${TIPOS_SELO[tipo]}.`);
  };
  const arteDoSelo = (id: number) =>
    abrir(db.select().from(selosArtes).where(eq(selosArtes.id, id)).get()!);
  const paraArte = (linha: LinhaArte): ArteSelo => ({
    id: linha.id,
    spriteId: linha.spriteId,
    ajustes: linha.ajustes,
    criadoEm: linha.criadoEm.toISOString(),
    autorNome: linha.autorNome,
  });
  // The PNG of a sprite never changes, and the preview asks for the same one many times.
  let ultimoAberto: { spriteId: number; sprite: SpriteDoSelo } | null = null;
  function abrirEscolhido(spriteId: number): SpriteDoSelo {
    const dados = sprites.dados(spriteId);
    if (!dados) throw new ErroDeUso('Esse sprite não existe.');
    if (ultimoAberto?.spriteId === spriteId) return ultimoAberto.sprite;
    const sprite = abrirSprite(dados);
    if (!sprite) throw new ErroDeUso('Esse sprite está vazio.');
    ultimoAberto = { spriteId, sprite };
    return sprite;
  }
  /** The drawings of a choice, and its numbers with the ones nobody said. */
  function montar({ spriteId, ajustes }: DadosArteSelo): { arte: Arte; ajustes: AjustesArteSelo } {
    const { desenho, retrato } = abrirEscolhido(spriteId);
    const {
      recorteLado,
      recorteX = Math.round((desenho.largura - recorteLado) / 2),
      recorteY = -4,
      grandeX,
    } = ajustes;
    return {
      arte: { capivara: desenho, retrato: retrato(recorteX, recorteY, recorteLado), grandeX },
      ajustes: { recorteX, recorteY, recorteLado, grandeX },
    };
  }

  type Linha = Omit<Selo, 'criadoEm' | 'atualizadoEm' | 'arteAtual' | 'pagina'> & {
    codigo: string;
    criadoEm: Date;
    atualizadoEm: Date;
    arteId: number;
  };
  /** Public images already drawn. The oldest one leaves when there are too many. */
  const prontas = new Map<string, Buffer>();
  /**
   * The database has the signatures in Portuguese from when the seal was saved. These ones are of
   * the images served today: in both languages, and after any change in how a seal is drawn.
   */
  const assinaturasDeHoje = new Map<string, string[]>();
  const comoHoje = (selo: Linha) => {
    const chave = `${selo.codigo},${selo.atualizadoEm.getTime()}`;
    let assinaturas = assinaturasDeHoje.get(chave);
    if (!assinaturas) {
      const arte = arteDoSelo(selo.arteId);
      assinaturas = (['pequeno', 'grande'] as const).flatMap((tamanho) =>
        (['pt', 'en'] as const).map((idioma) =>
          desenharSelo(selo, tamanho, arte, idioma).assinatura(),
        ),
      );
      assinaturasDeHoje.set(chave, assinaturas);
    }
    return assinaturas;
  };
  const paginaDe = (codigo: string) => `${site}/selo/${codigo}`;
  const paraSelo = ({ arteId, codigo, ...linha }: Linha): Selo => ({
    ...linha,
    pagina: paginaDe(codigo),
    arteAtual: arteId === ultimaArte(linha.tipo)?.id,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  });
  const textosDe = ({ nome, github, discord, linkedin }: DadosSelo) => ({
    nome,
    github,
    discord,
    linkedin,
  });
  /** A seal always comes out with the capybara in use, and keeps it when another one is picked. */
  const desenhado = (dados: DadosSelo, linha: LinhaArte) => {
    const arte = abrir(linha);
    return {
      ...dados,
      arteId: linha.id,
      assinaturaPequeno: desenharSelo(dados, 'pequeno', arte).assinatura(),
      assinaturaGrande: desenharSelo(dados, 'grande', arte).assinatura(),
    };
  };

  function obterLinha(id: number): Linha {
    const linha = db.select(colunas).from(selos).where(eq(selos.id, id)).get();
    if (!linha) throw new ErroDeUso('Esse selo não existe.');
    return linha;
  }
  const peloCodigo = (codigo: string): Linha | undefined =>
    db.select(colunas).from(selos).where(eq(selos.codigo, codigo)).get();
  const obter = (id: number) => paraSelo(obterLinha(id));
  const igualA = ({ tipo, nome, github, discord, linkedin }: DadosSelo) =>
    db
      .select(colunas)
      .from(selos)
      .where(
        and(
          eq(selos.tipo, tipo),
          eq(selos.nome, nome),
          eq(selos.github, github),
          eq(selos.discord, discord),
          eq(selos.linkedin, linkedin),
        ),
      )
      .get();

  /** The commits of an expert in the projects with a seal, or of the experts in a project. */
  function contribuicoesDe({ tipo, github }: Linha): ContribuicoesDoSelo | null {
    const deste = github.toLowerCase();
    if (!deste) return null;
    const lidas = new Map(
      db
        .select()
        .from(contribuicoes)
        .all()
        .map((c) => [c.repositorio, c.commits]),
    );
    const outros = db
      .select(colunas)
      .from(selos)
      .where(eq(selos.tipo, tipo === 'expert' ? 'projeto' : 'expert'))
      .orderBy(desc(selos.id))
      .all();
    // Two seals can have the same GitHub, and its commits count once, in the newest seal.
    const itens = new Map<string, ContribuicaoDoSelo>();
    for (const outro of outros) {
      const dele = outro.github.toLowerCase();
      const [repositorio, usuario] = tipo === 'expert' ? [dele, deste] : [deste, dele];
      const commits = lidas.get(repositorio)?.[usuario];
      // Not just "!commits": a user called "constructor" would find the one of every object.
      if (typeof commits !== 'number' || itens.has(dele)) continue;
      const { nome, codigo } = outro;
      itens.set(dele, { nome, github: outro.github, pagina: paginaDe(codigo), commits });
    }
    if (!itens.size) return null;
    const lista = [...itens.values()].sort((a, b) => b.commits - a.commits);
    return { total: lista.reduce((soma, { commits }) => soma + commits, 0), itens: lista };
  }

  return {
    obter,

    artes: (): ArtesSelo => {
      const de = (tipo: TipoSelo) => {
        const linha = ultimaArte(tipo);
        return linha ? paraArte(linha) : null;
      };
      return { projeto: de('projeto'), expert: de('expert') };
    },

    /** Picks the capybara of the next seals of a type. The ones already issued keep theirs. */
    definirArte(tipo: TipoSelo, escolha: DadosArteSelo, autor: Autor): ArteSelo {
      const { spriteId } = escolha;
      const { arte, ajustes } = montar(escolha);
      const dados = arte.capivara.paraPng(1);
      const retrato = arte.retrato.paraPng(1);
      const antes = ultimaArte(tipo);
      if (
        antes?.dados.equals(dados) &&
        antes.retrato?.equals(retrato) &&
        antes.ajustes.grandeX === ajustes.grandeX
      ) {
        return paraArte(antes);
      }
      const linha = db
        .insert(selosArtes)
        .values({
          criadoEm: agora(),
          tipo,
          spriteId,
          dados,
          retrato,
          ajustes,
          autorId: autor.id,
          autorNome: autor.nome,
        })
        .returning()
        .get();
      auditoria.registrar(autor, {
        acao: 'Mudou a capivara do selo',
        alvo: TIPOS_SELO[tipo],
        depois: { sprite: sprites.obter(spriteId).nome, ...ajustes },
      });
      return paraArte(linha);
    },

    /** The PNG over which the close-up is picked: one image pixel for each pixel of the drawing. */
    desenho: (spriteId: number): Buffer => abrirEscolhido(spriteId).desenho.paraPng(1),

    previaDaArte(tipo: TipoSelo, escolha: DadosArteSelo, tamanho: TamanhoSelo) {
      const nome = tipo === 'expert' ? 'Nome da pessoa' : 'Nome do projeto';
      const exemplo = { tipo, nome, github: '', discord: '', linkedin: '' };
      return desenharSelo(exemplo, tamanho, montar(escolha).arte).paraPng(2);
    },

    listar: (): Selo[] =>
      db.select(colunas).from(selos).orderBy(desc(selos.id)).all().map(paraSelo),

    /** The same texts give the same image, so they are registered once: the first is returned. */
    emitir(dados: DadosSelo, autor: Autor): Selo {
      const arte = arteEmUso(dados.tipo);
      const igual = igualA(dados);
      if (igual?.arteId === arte.id) return paraSelo(igual);
      if (igual) {
        throw new ErroDeUso(
          'Já existe um selo com esses textos, feito com a capivara anterior. Edite esse selo para ele usar a atual.',
        );
      }
      const momento = agora();
      const { id } = db
        .insert(selos)
        .values({
          ...desenhado(dados, arte),
          codigo: randomBytes(6).toString('hex'),
          criadoEm: momento,
          atualizadoEm: momento,
          autorId: autor.id,
          autorNome: autor.nome,
        })
        .returning({ id: selos.id })
        .get();
      const { tipo, nome } = dados;
      auditoria.registrar(autor, {
        acao: 'Emitiu selo',
        alvo: nome,
        depois: { tipo, ...textosDe(dados) },
      });
      return obter(id);
    },

    /** Draws it again with the capybara in use. The old images stop being authentic. */
    editar(id: number, dados: DadosSelo, autor: Autor): Selo {
      const antes = obterLinha(id);
      if (dados.tipo !== antes.tipo) {
        throw new ErroDeUso('O tipo de um selo não muda. Emita um selo do outro tipo.');
      }
      const arte = arteEmUso(dados.tipo);
      const igual = igualA(dados);
      if (igual?.id === id && antes.arteId === arte.id) return paraSelo(antes);
      if (igual && igual.id !== id) throw new ErroDeUso('Já existe um selo com esses textos.');
      db.update(selos)
        .set({ ...desenhado(dados, arte), atualizadoEm: agora() })
        .where(eq(selos.id, id))
        .run();
      auditoria.registrar(autor, {
        acao: 'Editou selo',
        alvo: dados.nome,
        antes: textosDe(antes),
        depois: textosDe(dados),
      });
      return obter(id);
    },

    excluir(id: number, autor: Autor) {
      const selo = obter(id);
      db.delete(selos).where(eq(selos.id, id)).run();
      auditoria.registrar(autor, {
        acao: 'Excluiu selo',
        alvo: selo.nome,
        antes: { tipo: selo.tipo, ...textosDe(selo) },
      });
    },

    imagem(id: number, tamanho: TamanhoSelo, escala: number): Buffer {
      const selo = obterLinha(id);
      return desenharSelo(selo, tamanho, arteDoSelo(selo.arteId)).paraPng(escala);
    },

    /** The public list. There are few seals, so the search goes through all of them. */
    listarPublicos({ busca, pagina }: FiltroSelos): PaginaSelos {
      const achados = db
        .select(colunas)
        .from(selos)
        .orderBy(desc(selos.id))
        .all()
        .filter(procurar(busca));
      const inicio = (pagina - 1) * POR_PAGINA;
      return {
        itens: achados.slice(inicio, inicio + POR_PAGINA).map((selo) => ({
          tipo: selo.tipo,
          ...textosDe(selo),
          atualizadoEm: selo.atualizadoEm.toISOString(),
          pagina: paginaDe(selo.codigo),
          imagem: `${site}/api/publico/selos/${selo.codigo}/pequeno.png`,
        })),
        total: achados.length,
        porPagina: POR_PAGINA,
      };
    },

    /** For the bot: who has a seal. A user name has to be the same, never just a part of it. */
    consultar(quem: ConsultaSelo): SeloEncontrado[] {
      return db
        .select(colunas)
        .from(selos)
        .orderBy(desc(selos.id))
        .all()
        .flatMap((selo) => {
          const porque = coincide(selo, quem);
          if (!porque) return [];
          const { tipo, nome, codigo } = selo;
          return {
            tipo,
            nome,
            coincide: porque,
            usuarios: linksDoSelo(selo).map((l) => `${l.nome}: ${l.texto}`),
            pagina: paginaDe(codigo),
          };
        })
        .slice(0, MAXIMO_CONSULTADOS);
    },

    /** What the public page shows. Null when no seal has this code. */
    publico(codigo: string): SeloPublico | null {
      const selo = peloCodigo(codigo);
      if (!selo) return null;
      const arte = arteDoSelo(selo.arteId);
      const imagem = (tamanho: TamanhoSelo) => ({
        url: `${site}/api/publico/selos/${codigo}/${tamanho}.png`,
        largura: desenharSelo(selo, tamanho, arte).largura * ESCALAS_SELO[0],
      });
      return {
        tipo: selo.tipo,
        ...textosDe(selo),
        atualizadoEm: selo.atualizadoEm.toISOString(),
        pagina: paginaDe(codigo),
        imagens: { pequeno: imagem('pequeno'), grande: imagem('grande') },
        contribuicoes: contribuicoesDe(selo),
      };
    },

    /** Drawing takes a while, and any README can ask for it, so the last ones are kept. */
    imagemPublica(
      codigo: string,
      { tamanho, escala, idioma }: { tamanho: TamanhoSelo; escala: number; idioma: IdiomaSelo },
    ): Buffer | null {
      const selo = peloCodigo(codigo);
      if (!selo) return null;
      const chave = [codigo, selo.atualizadoEm.getTime(), tamanho, escala, idioma].join();
      let imagem = prontas.get(chave);
      if (!imagem) {
        imagem = desenharSelo(selo, tamanho, arteDoSelo(selo.arteId), idioma).paraPng(escala);
        if (prontas.size >= MAXIMO_PRONTAS) prontas.delete(prontas.keys().next().value!);
        prontas.set(chave, imagem);
      }
      return imagem;
    },

    previa: (dados: DadosSelo, tamanho: TamanhoSelo): Buffer =>
      desenharSelo(dados, tamanho, abrir(arteEmUso(dados.tipo))).paraPng(2),

    /** Compares the pixels with the ones of every seal issued, whatever the file name says. */
    verificar(dados: Buffer): VerificacaoSelo {
      const png = abrirPng(dados);
      const assinaturas = (png ? ESCALAS : []).flatMap(
        (escala) => Grade.dePng(png!, escala)?.assinatura() ?? [],
      );
      if (!assinaturas.length) return { selo: null };
      const linha =
        db
          .select(colunas)
          .from(selos)
          .where(
            or(
              inArray(selos.assinaturaPequeno, assinaturas),
              inArray(selos.assinaturaGrande, assinaturas),
            ),
          )
          .get() ??
        db
          .select(colunas)
          .from(selos)
          .all()
          .find((selo) => comoHoje(selo).some((dela) => assinaturas.includes(dela)));
      return { selo: linha ? paraSelo(linha) : null };
    },
  };
}

export type Selos = ReturnType<typeof criarSelos>;

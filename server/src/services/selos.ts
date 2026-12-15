import {
  MAXIMO_SPRITE_SELO,
  TIPOS_SELO,
  type ArteSelo,
  type ArtesSelo,
  type DadosArteSelo,
  type DadosSelo,
  type Selo,
  type TamanhoSelo,
  type TipoSelo,
  type VerificacaoSelo,
} from '@cbb/shared';
import { and, desc, eq, or } from 'drizzle-orm';
import { PNG } from 'pngjs';
import type { Banco } from '../db';
import { selos, selosArtes } from '../db/schema';
import { desenharSelo, type Arte } from '../selos/desenho';
import { Grade } from '../selos/grade';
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

/** The drawing inside the PNG of a sprite, when a seal can use it as it is. */
export function lerCapivara(dados: Buffer): Grade {
  const { largura, altura } = MAXIMO_SPRITE_SELO;
  const grande = `O selo não amplia nem reduz o sprite. Use um de até ${largura} × ${altura} px, com um pixel da imagem para cada pixel do desenho.`;
  // Far from fitting, even without its border: not worth opening.
  if (Math.max(dados.readUInt32BE(16), dados.readUInt32BE(20)) > 512) throw new ErroDeUso(grande);
  const grade = Grade.dePng(PNG.sync.read(dados), 1);
  if (!grade) {
    throw new ErroDeUso(
      'Esse sprite tem pixels semitransparentes. No selo, cada pixel precisa ser opaco ou vazio.',
    );
  }
  const desenho = grade.semBorda();
  if (!desenho) throw new ErroDeUso('Esse sprite está vazio.');
  if (desenho.largura > largura || desenho.altura > altura) throw new ErroDeUso(grande);
  return desenho;
}

interface Dependencias {
  db: Banco;
  auditoria: Auditoria;
  sprites: Pick<Sprites, 'dados' | 'obter'>;
  agora?: () => Date;
}

export function criarSelos({ db, auditoria, sprites, agora = () => new Date() }: Dependencias) {
  const colunas = {
    id: selos.id,
    criadoEm: selos.criadoEm,
    atualizadoEm: selos.atualizadoEm,
    tipo: selos.tipo,
    nome: selos.nome,
    github: selos.github,
    discord: selos.discord,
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
  const abrir = ({ dados, ajustes }: Pick<LinhaArte, 'dados' | 'ajustes'>): Arte => ({
    capivara: lerCapivara(dados),
    ajustes,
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
  const dadosDoSprite = (id: number) => {
    const dados = sprites.dados(id);
    if (!dados) throw new ErroDeUso('Esse sprite não existe.');
    return dados;
  };

  type Linha = Omit<Selo, 'criadoEm' | 'atualizadoEm' | 'arteAtual'> & {
    criadoEm: Date;
    atualizadoEm: Date;
    arteId: number;
  };
  const paraSelo = ({ arteId, ...linha }: Linha): Selo => ({
    ...linha,
    arteAtual: arteId === ultimaArte(linha.tipo)?.id,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  });
  const textosDe = ({ nome, github, discord }: DadosSelo) => ({ nome, github, discord });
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
  const obter = (id: number) => paraSelo(obterLinha(id));
  const igualA = ({ tipo, nome, github, discord }: DadosSelo) =>
    db
      .select(colunas)
      .from(selos)
      .where(
        and(
          eq(selos.tipo, tipo),
          eq(selos.nome, nome),
          eq(selos.github, github),
          eq(selos.discord, discord),
        ),
      )
      .get();

  return {
    artes: (): ArtesSelo => {
      const de = (tipo: TipoSelo) => {
        const linha = ultimaArte(tipo);
        return linha ? paraArte(linha) : null;
      };
      return { projeto: de('projeto'), expert: de('expert') };
    },

    /** Picks the capybara of the next seals of a type. The ones already issued keep theirs. */
    definirArte(tipo: TipoSelo, { spriteId, ajustes }: DadosArteSelo, autor: Autor): ArteSelo {
      const dados = dadosDoSprite(spriteId);
      lerCapivara(dados);
      const antes = ultimaArte(tipo);
      if (
        antes?.dados.equals(dados) &&
        antes.ajustes.grandeX === ajustes.grandeX &&
        antes.ajustes.rostoX === ajustes.rostoX &&
        antes.ajustes.rostoY === ajustes.rostoY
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

    previaDaArte(tipo: TipoSelo, { spriteId, ajustes }: DadosArteSelo, tamanho: TamanhoSelo) {
      const nome = tipo === 'expert' ? 'Nome da pessoa' : 'Nome do projeto';
      const exemplo = { tipo, nome, github: '', discord: '' };
      const arte = abrir({ dados: dadosDoSprite(spriteId), ajustes });
      return desenharSelo(exemplo, tamanho, arte).paraPng(2);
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

    previa: (dados: DadosSelo, tamanho: TamanhoSelo): Buffer =>
      desenharSelo(dados, tamanho, abrir(arteEmUso(dados.tipo))).paraPng(2),

    /** Compares the pixels with the ones of every seal issued, whatever the file name says. */
    verificar(dados: Buffer): VerificacaoSelo {
      const png = abrirPng(dados);
      for (const escala of png ? ESCALAS : []) {
        const assinatura = Grade.dePng(png!, escala)?.assinatura();
        if (!assinatura) continue;
        const linha = db
          .select(colunas)
          .from(selos)
          .where(
            or(eq(selos.assinaturaPequeno, assinatura), eq(selos.assinaturaGrande, assinatura)),
          )
          .get();
        if (linha) return { selo: paraSelo(linha) };
      }
      return { selo: null };
    },
  };
}

export type Selos = ReturnType<typeof criarSelos>;

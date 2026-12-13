import type { AcaoRegistrada, AjustesPixelArt } from '@cbb/shared';
import { blob, index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const criadoEm = () => integer('criado_em', { mode: 'timestamp_ms' }).notNull();
const idAuto = () => integer('id').primaryKey({ autoIncrement: true });

/** One row per question. Only metadata: the question text is never stored. */
export const usos = sqliteTable(
  'usos',
  {
    id: idAuto(),
    criadoEm: criadoEm(),
    usuarioId: text('usuario_id').notNull(),
    usuarioNome: text('usuario_nome').notNull(),
    modelo: text('modelo').notNull(),
    status: text('status', { enum: ['em_andamento', 'ok', 'recusada', 'erro'] }).notNull(),
    entrada: integer('entrada').notNull().default(0),
    saida: integer('saida').notNull().default(0),
    cacheLido: integer('cache_lido').notNull().default(0),
    cacheEscrito: integer('cache_escrito').notNull().default(0),
    custoUsd: real('custo_usd').notNull().default(0),
  },
  (t) => [index('usos_criado').on(t.criadoEm), index('usos_usuario').on(t.usuarioId, t.criadoEm)],
);

/** Each time a limit stopped a question. */
export const limitesAtingidos = sqliteTable(
  'limites_atingidos',
  {
    id: idAuto(),
    criadoEm: criadoEm(),
    usuarioId: text('usuario_id').notNull(),
    tipo: text('tipo', { enum: ['bloqueado', 'teto', 'diario', 'intervalo'] }).notNull(),
  },
  (t) => [index('limites_criado').on(t.criadoEm)],
);

export const bloqueios = sqliteTable('bloqueios', {
  usuarioId: text('usuario_id').primaryKey(),
  motivo: text('motivo').notNull(),
  autorNome: text('autor_nome').notNull(),
  criadoEm: criadoEm(),
});

export const configuracoes = sqliteTable('configuracoes', {
  chave: text('chave').primaryKey(),
  valor: text('valor', { mode: 'json' }).notNull(),
});

/** Append-only: the newest row of each key is the live version. */
export const versoesConteudo = sqliteTable(
  'versoes_conteudo',
  {
    id: idAuto(),
    chave: text('chave').notNull(),
    texto: text('texto').notNull(),
    autorNome: text('autor_nome').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('versoes_chave').on(t.chave, t.id)],
);

export const eventos = sqliteTable(
  'eventos',
  {
    id: idAuto(),
    titulo: text('titulo').notNull(),
    descricao: text('descricao').notNull(),
    inicio: integer('inicio', { mode: 'timestamp_ms' }).notNull(),
    duracaoMinutos: integer('duracao_minutos').notNull(),
    canal: text('canal', { enum: ['palco', 'sala'] }).notNull(),
    discordId: text('discord_id').notNull(),
    cancelado: integer('cancelado', { mode: 'boolean' }).notNull().default(false),
    // true = sent, or not applicable because the event was created too close to its start.
    lembrete24h: integer('lembrete_24h', { mode: 'boolean' }).notNull(),
    lembrete1h: integer('lembrete_1h', { mode: 'boolean' }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('eventos_inicio').on(t.inicio)],
);

export const auditoria = sqliteTable('auditoria', {
  id: idAuto(),
  criadoEm: criadoEm(),
  autorId: text('autor_id').notNull(),
  autorNome: text('autor_nome').notNull(),
  origem: text('origem', { enum: ['discord', 'painel', 'script'] }).notNull(),
  acao: text('acao').notNull(),
  alvo: text('alvo').notNull(),
  antes: text('antes', { mode: 'json' }),
  depois: text('depois', { mode: 'json' }),
});

/** Pixel art filter settings. The images stay in the browser and are never stored. */
export const presets = sqliteTable('presets', {
  id: idAuto(),
  nome: text('nome').notNull().unique(),
  ajustes: text('ajustes', { mode: 'json' }).$type<AjustesPixelArt>().notNull(),
});

/** Messages posted once by the setup script, such as the rules. */
export const mensagensFixas = sqliteTable('mensagens_fixas', {
  canal: text('canal').primaryKey(),
  mensagemId: text('mensagem_id').notNull(),
});

/** Moderation filters, checked on every message in the server. */
export const filtros = sqliteTable('filtros', {
  id: idAuto(),
  criadoEm: criadoEm(),
  nome: text('nome').notNull(),
  tipo: text('tipo', { enum: ['termos', 'regex'] }).notNull(),
  termos: text('termos', { mode: 'json' }).$type<string[]>().notNull(),
  minimoTermos: integer('minimo_termos').notNull().default(1),
  padrao: text('padrao').notNull().default(''),
  acao: text('acao', { enum: ['remover', 'revisar'] }).notNull(),
  ativo: integer('ativo', { mode: 'boolean' }).notNull().default(true),
  ignorarEquipe: integer('ignorar_equipe', { mode: 'boolean' }).notNull().default(true),
  sensivel: integer('sensivel', { mode: 'boolean' }).notNull().default(false),
  mensagemAoAutor: text('mensagem_ao_autor').notNull().default(''),
});

/** Messages caught by a filter. Deleted when expira_em passes. */
export const ocorrencias = sqliteTable(
  'ocorrencias',
  {
    id: idAuto(),
    criadoEm: criadoEm(),
    expiraEm: integer('expira_em', { mode: 'timestamp_ms' }).notNull(),
    usuarioId: text('usuario_id').notNull(),
    usuarioNome: text('usuario_nome').notNull(),
    canalId: text('canal_id').notNull(),
    canalNome: text('canal_nome').notNull(),
    mensagemId: text('mensagem_id').notNull(),
    /** Already masked when a sensitive filter matched. */
    conteudo: text('conteudo').notNull(),
    filtros: text('filtros', { mode: 'json' }).$type<string[]>().notNull(),
    origem: text('origem', { enum: ['automatica', 'revisao'] }).notNull(),
    pendente: integer('pendente', { mode: 'boolean' }).notNull(),
    mensagemApagada: integer('mensagem_apagada', { mode: 'boolean' }).notNull(),
    acoes: text('acoes', { mode: 'json' }).$type<AcaoRegistrada[]>().notNull(),
  },
  (t) => [
    index('ocorrencias_lista').on(t.origem, t.pendente, t.id),
    index('ocorrencias_usuario').on(t.usuarioId),
    index('ocorrencias_mensagem').on(t.mensagemId),
    index('ocorrencias_expira').on(t.expiraEm),
  ],
);

/** Running count per person. Unlike the occurrences, it is never deleted. */
export const contagemOcorrencias = sqliteTable('contagem_ocorrencias', {
  usuarioId: text('usuario_id').primaryKey(),
  nome: text('nome').notNull(),
  total: integer('total').notNull().default(0),
  removidas: integer('removidas').notNull().default(0),
  revisoes: integer('revisoes').notNull().default(0),
  ultimaEm: integer('ultima_em', { mode: 'timestamp_ms' }).notNull(),
});

/** Blog images, kept in the database so a copy of the file is the whole backup. */
export const imagens = sqliteTable('imagens', {
  id: idAuto(),
  criadoEm: criadoEm(),
  /** sha256 of the bytes: the same image is stored only once. */
  hash: text('hash').notNull().unique(),
  tipo: text('tipo', { enum: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] }).notNull(),
  tamanho: integer('tamanho').notNull(),
  dados: blob('dados', { mode: 'buffer' }).notNull(),
  enviadoPor: text('enviado_por').notNull(),
});

/** Blog posts. The text search lives in the posts_busca FTS5 table, kept by triggers. */
export const posts = sqliteTable(
  'posts',
  {
    id: idAuto(),
    criadoEm: criadoEm(),
    atualizadoEm: integer('atualizado_em', { mode: 'timestamp_ms' }).notNull(),
    publicadoEm: integer('publicado_em', { mode: 'timestamp_ms' }),
    slug: text('slug').notNull().unique(),
    titulo: text('titulo').notNull(),
    resumo: text('resumo').notNull().default(''),
    conteudo: text('conteudo').notNull().default(''),
    capaId: integer('capa_id').references(() => imagens.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['rascunho', 'publicado'] }).notNull(),
    tempoLeitura: integer('tempo_leitura').notNull().default(1),
    autorId: text('autor_id').notNull(),
    autorNome: text('autor_nome').notNull(),
  },
  (t) => [
    index('posts_publicados').on(t.status, t.publicadoEm),
    index('posts_atualizados').on(t.atualizadoEm),
  ],
);

export const tags = sqliteTable('tags', {
  id: idAuto(),
  nome: text('nome').notNull(),
  slug: text('slug').notNull().unique(),
});

export const postsTags = sqliteTable(
  'posts_tags',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index('posts_tags_tag').on(t.tagId)],
);

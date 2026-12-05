import type { AjustesPixelArt } from '@cbb/shared';
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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

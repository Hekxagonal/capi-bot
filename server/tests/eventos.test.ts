import type { DadosEvento } from '@cbb/shared';
import { pino } from 'pino';
import { beforeEach, expect, it, vi } from 'vitest';
import { abrirBanco, type Banco } from '../src/db';
import { criarAuditoria, type Autor } from '../src/services/auditoria';
import { criarEventos } from '../src/services/eventos';

let db: Banco;
let relogio: Date;
const autor: Autor = { id: '1', nome: 'Ana', origem: 'discord' };
const agenda = {
  criar: vi.fn(async () => 'evento-discord'),
  editar: vi.fn(async () => {}),
  cancelar: vi.fn(async () => {}),
  publicar: vi.fn(async (_: string) => {}),
  link: (id: string) => `https://discord.com/events/1/${id}`,
};
/** A new instance over the same database is what happens when the bot restarts. */
const novo = () =>
  criarEventos({
    db,
    agenda,
    auditoria: criarAuditoria(db, () => {}),
    logger: pino({ enabled: false }),
    agora: () => relogio,
  });
const em = (horas: number): DadosEvento => ({
  titulo: 'Workshop de MCP',
  descricao: 'Mão na massa',
  inicio: new Date(relogio.getTime() + horas * 3_600_000).toISOString(),
  duracaoMinutos: 60,
  canal: 'palco',
});
const passar = (horas: number) => (relogio = new Date(relogio.getTime() + horas * 3_600_000));

beforeEach(() => {
  vi.clearAllMocks();
  db = abrirBanco(':memory:');
  relogio = new Date('2026-12-04T15:00:00Z');
});

it('cria o evento nativo, anuncia e lista', async () => {
  const eventos = novo();
  await eventos.criar(em(48), autor);
  expect(agenda.criar).toHaveBeenCalledOnce();
  expect(agenda.publicar).toHaveBeenCalledWith(expect.stringContaining('Workshop de MCP'));
  expect(eventos.proximos()).toHaveLength(1);
  await expect(eventos.criar(em(-1), autor)).rejects.toThrow(/futuro/);
});

it('lembra 24 horas e 1 hora antes, uma vez cada, mesmo reiniciando', async () => {
  await novo().criar(em(48), autor);
  agenda.publicar.mockClear();
  await novo().enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledTimes(0);
  passar(24);
  await novo().enviarLembretes();
  await novo().enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledTimes(1);
  passar(23);
  await novo().enviarLembretes();
  await novo().enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledTimes(2);
  passar(2);
  await novo().enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledTimes(2);
});

it('tenta o lembrete de novo quando o Discord falha', async () => {
  await novo().criar(em(25), autor);
  passar(2);
  agenda.publicar.mockClear();
  agenda.publicar.mockRejectedValueOnce(new Error('fora do ar'));
  await novo().enviarLembretes();
  await novo().enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledTimes(2);
});

it('remarcar o evento rearma os lembretes', async () => {
  const eventos = novo();
  const { id } = await eventos.criar(em(2), autor);
  await eventos.editar(id, em(72), autor);
  agenda.publicar.mockClear();
  passar(48);
  await eventos.enviarLembretes();
  expect(agenda.publicar).toHaveBeenCalledOnce();
});

it('cancelar avisa, encerra os lembretes e não pode ser repetido', async () => {
  const eventos = novo();
  const { id } = await eventos.criar(em(48), autor);
  await eventos.cancelar(id, autor);
  expect(agenda.cancelar).toHaveBeenCalledWith('evento-discord');
  agenda.publicar.mockClear();
  passar(47.5);
  await eventos.enviarLembretes();
  expect(agenda.publicar).not.toHaveBeenCalled();
  await expect(eventos.cancelar(id, autor)).rejects.toThrow(/cancelado/);
});

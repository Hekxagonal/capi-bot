import { beforeEach, expect, it, vi } from 'vitest';
import { configuracoesPadrao } from '../src/config';
import { abrirBanco, type Banco } from '../src/db';
import { bloqueios, limitesAtingidos, usos } from '../src/db/schema';
import { criarLimites } from '../src/limits/limites';
import { ambienteDeTeste } from './ambiente';

let db: Banco;
let relogio: Date;
const avisar = vi.fn();
const ana = { id: 'ana', nome: 'Ana' };
const consumo = { entrada: 1, saida: 1, cacheLido: 0, cacheEscrito: 0, custoUsd: 0.6 };

const novo = () =>
  criarLimites({
    db,
    modelo: 'claude-haiku-5-5',
    configuracoes: () => configuracoesPadrao(ambienteDeTeste()),
    avisar,
    agora: () => relogio,
  });
const avancar = (segundos: number) => (relogio = new Date(relogio.getTime() + segundos * 1000));

beforeEach(() => {
  vi.clearAllMocks();
  db = abrirBanco(':memory:');
  relogio = new Date('2026-12-04T15:00:00Z');
});

it('exige 10 segundos entre perguntas da mesma pessoa', () => {
  const limites = novo();
  expect(limites.reservar(ana, false).ok).toBe(true);
  expect(limites.reservar(ana, false)).toMatchObject({ ok: false, tipo: 'intervalo' });
  expect(limites.reservar({ id: 'bia', nome: 'Bia' }, false).ok).toBe(true);
  avancar(10);
  expect(limites.reservar(ana, false).ok).toBe(true);
});

it('limita a 20 perguntas por dia e libera no dia seguinte', () => {
  const limites = novo();
  for (let i = 0; i < 20; i++) {
    expect(limites.reservar(ana, false).ok).toBe(true);
    avancar(10);
  }
  expect(limites.reservar(ana, false)).toMatchObject({ ok: false, tipo: 'diario' });
  avancar(24 * 3600);
  expect(limites.reservar(ana, false).ok).toBe(true);
});

it('não desconta perguntas que falharam', () => {
  const limites = novo();
  for (let i = 0; i < 25; i++) {
    const reserva = limites.reservar(ana, false);
    if (!reserva.ok) throw new Error(reserva.mensagem);
    limites.falhar(reserva.usoId);
    avancar(10);
  }
});

it('conta no teto o que uma pergunta gastou antes de falhar', () => {
  const limites = novo();
  const reserva = limites.reservar(ana, false);
  if (reserva.ok) limites.falhar(reserva.usoId, consumo);
  expect(limites.gastoDeHoje()).toBeCloseTo(consumo.custoUsd);
});

it('para no teto diário para todos, inclusive a Organização, e avisa uma vez', () => {
  const limites = novo();
  for (const usuario of ['org', 'outra']) {
    const reserva = limites.reservar({ id: usuario, nome: usuario }, true);
    if (reserva.ok) limites.concluir(reserva.usoId, consumo, false);
  }
  expect(limites.gastoDeHoje()).toBeCloseTo(1.2);
  expect(limites.reservar(ana, false)).toMatchObject({ ok: false, tipo: 'teto' });
  expect(limites.reservar({ id: 'org', nome: 'org' }, true)).toMatchObject({ tipo: 'teto' });
  expect(avisar).toHaveBeenCalledOnce();
  expect(db.select().from(limitesAtingidos).all()).toHaveLength(2);
  avancar(24 * 3600);
  expect(limites.reservar(ana, false).ok).toBe(true);
});

it('isenta a Organização do intervalo e do limite por pessoa', () => {
  const limites = novo();
  for (let i = 0; i < 30; i++) expect(limites.reservar(ana, true).ok).toBe(true);
});

it('recusa quem foi bloqueado', () => {
  db.insert(bloqueios)
    .values({ usuarioId: 'ana', motivo: 'spam', autorNome: 'Org', criadoEm: relogio })
    .run();
  expect(novo().reservar(ana, true)).toMatchObject({ ok: false, tipo: 'bloqueado' });
});

it('encerra perguntas interrompidas ao reiniciar', () => {
  novo().reservar(ana, false);
  novo();
  expect(db.select().from(usos).get()?.status).toBe('erro');
});

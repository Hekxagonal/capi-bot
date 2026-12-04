import { expect, it, vi } from 'vitest';
import { abrirBanco } from '../src/db';
import { diaLocal, inicioDoDia, lerDataHora } from '../src/datas';
import { criarAuditoria } from '../src/services/auditoria';

it('grava a auditoria com valores antes e depois e avisa no canal de logs', () => {
  const avisar = vi.fn();
  const auditoria = criarAuditoria(abrirBanco(':memory:'), avisar);
  auditoria.registrar(
    { id: '1', nome: 'Ana', origem: 'painel' },
    { acao: 'Alterou configurações', alvo: 'limites', antes: { a: 1 }, depois: { a: 2 } },
  );
  const pagina = auditoria.listar(1);
  expect(pagina.total).toBe(1);
  expect(pagina.itens[0]).toMatchObject({ autorNome: 'Ana', antes: { a: 1 }, depois: { a: 2 } });
  expect(avisar).toHaveBeenCalledWith(expect.stringContaining('Ana'));
});

it('conta o dia no fuso de São Paulo', () => {
  const instante = new Date('2026-12-05T02:30:00Z'); // 23:30 of the 4th in São Paulo
  expect(diaLocal(instante)).toBe('2026-12-04');
  expect(inicioDoDia(instante).toISOString()).toBe('2026-12-04T03:00:00.000Z');
  expect(inicioDoDia(instante, 6).toISOString()).toBe('2026-11-28T03:00:00.000Z');
});

it('lê data e hora brasileiras e recusa datas que não existem', () => {
  expect(lerDataHora('25/12/2026', '19:30')?.toISOString()).toBe('2026-12-25T22:30:00.000Z');
  expect(lerDataHora('31/02/2026', '19:30')).toBeNull();
  expect(lerDataHora('amanhã', '19:30')).toBeNull();
});

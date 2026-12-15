import type { GuildMember, PartialGuildMember } from 'discord.js';
import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  criarCargoDeEntrada,
  criarEventosDeEntrada,
  criarTravaDeCargos,
  motivoParaRecusar,
  type CargoLido,
  type Pessoa,
} from '../src/bot/membros';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { criarAuditoria } from '../src/services/auditoria';
import { ErroDeUso } from '../src/services/erro';
import { envValido, IDS } from './ambiente';

const MEMBRO = envValido.CARGO_MEMBRO_ID;
const AUTOR = { id: '1', nome: 'Ana', origem: 'discord' } as const;
const LIMPO: CargoLido = { nome: 'Membro', permissoes: 0n, gerenciado: false, canaisQueLibera: [] };

let cargo: CargoLido | null;
let relogio: number;

function preparar(pessoasSemCargo: Pessoa[] = []) {
  const discord = {
    lerCargo: vi.fn(async () => cargo),
    darCargo: vi.fn(async (_usuarioId: string, _cargoId: string, _motivo: string) => true),
    tirarCargo: vi.fn(async () => true),
    semCargo: vi.fn(async () => pessoasSemCargo),
    procurar: vi.fn(async () => null),
  };
  const avisar = vi.fn();
  const db = abrirBanco(':memory:');
  const auditoria = criarAuditoria(db, () => {});
  const trava = criarTravaDeCargos({ lerCargo: discord.lerCargo, avisar, agora: () => relogio });
  const servico = criarCargoDeEntrada({
    cargoId: MEMBRO,
    discord,
    trava,
    auditoria,
    logger: pino({ enabled: false }),
  });
  return { servico, discord, avisar, auditoria };
}

beforeEach(() => {
  cargo = { ...LIMPO };
  relogio = 0;
});

describe('configuração', () => {
  it.each([
    ['Organização', IDS.organizacao],
    ['Moderação', IDS.moderacao],
    ['@everyone', IDS.guild],
  ])('recusa usar o cargo da %s como cargo automático', (_, id) => {
    expect(() => lerAmbiente({ ...envValido, CARGO_MEMBRO_ID: id })).toThrow(/CARGO_MEMBRO_ID/);
    expect(() => lerAmbiente({ ...envValido, CARGO_AVANCADO_ID: id })).toThrow(/CARGO_AVANCADO_ID/);
  });

  it('recusa dois cargos automáticos com o mesmo ID', () => {
    const repetido = { ...envValido, CARGO_INICIANTE_ID: envValido.CARGO_MEMBRO_ID };
    expect(() => lerAmbiente(repetido)).toThrow(/CARGO_INICIANTE_ID: repete/);
  });

  it('exige o cargo de entrada', () => {
    expect(() => lerAmbiente({ ...envValido, CARGO_MEMBRO_ID: '' })).toThrow(/CARGO_MEMBRO_ID/);
  });
});

describe('trava do cargo', () => {
  it('só aceita um cargo que não libera nada', () => {
    expect(motivoParaRecusar(LIMPO)).toBeNull();
    expect(motivoParaRecusar(null)).toMatch(/não existe/);
    expect(motivoParaRecusar({ ...LIMPO, permissoes: 8n })).toMatch(/tem permissões/);
    expect(motivoParaRecusar({ ...LIMPO, gerenciado: true })).toMatch(/integração/);
    expect(motivoParaRecusar({ ...LIMPO, canaisQueLibera: ['#org-geral'] })).toMatch(/#org-geral/);
  });

  it('dá o cargo a quem entra', async () => {
    const { servico, discord, avisar } = preparar();
    await servico.receber({ id: '7', nome: 'Bia' });
    expect(discord.darCargo).toHaveBeenCalledWith('7', MEMBRO, expect.stringContaining('Capi'));
    expect(avisar).not.toHaveBeenCalled();
  });

  it('não dá o cargo se alguém deu uma permissão a ele, e avisa uma vez por hora', async () => {
    cargo = { ...LIMPO, permissoes: 8n };
    const { servico, discord, avisar } = preparar();
    await servico.receber({ id: '7', nome: 'Bia' });
    await servico.receber({ id: '8', nome: 'Caio' });
    expect(discord.darCargo).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledOnce();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('tem permissões'));
    relogio += 60 * 60_000 + 1;
    await servico.receber({ id: '9', nome: 'Duda' });
    expect(avisar).toHaveBeenCalledTimes(2);
  });

  it('confere o cargo de novo a cada entrada', async () => {
    const { servico, discord } = preparar();
    await servico.receber({ id: '7', nome: 'Bia' });
    cargo = { ...LIMPO, canaisQueLibera: ['#org-geral'] };
    await servico.receber({ id: '8', nome: 'Caio' });
    expect(discord.darCargo).toHaveBeenCalledOnce();
  });

  it('avisa quando o Discord recusa, sem derrubar o evento', async () => {
    const { servico, discord, avisar } = preparar();
    discord.darCargo.mockRejectedValueOnce(new ErroDeUso('o Discord recusou.'));
    await servico.receber({ id: '7', nome: 'Bia' });
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('o Discord recusou'));
  });
});

describe('eventos do Discord', () => {
  const membro = (extra: { bot?: boolean; pending?: boolean; guild?: string; cargos?: string[] }) =>
    ({
      id: '7',
      displayName: 'Bia',
      pending: extra.pending ?? false,
      partial: false,
      user: { bot: extra.bot ?? false },
      guild: { id: extra.guild ?? IDS.guild },
      roles: { cache: new Set(extra.cargos ?? []) },
    }) as unknown as GuildMember;

  function eventos() {
    const servico = { receber: vi.fn(async () => {}), sincronizar: vi.fn() };
    return { servico, ...criarEventosDeEntrada(servico, IDS.guild, MEMBRO) };
  }

  it('dá o cargo na entrada, menos a bots, a outros servidores e a quem está na triagem', async () => {
    const { servico, aoEntrar } = eventos();
    await aoEntrar(membro({ bot: true }));
    await aoEntrar(membro({ guild: 'outro' }));
    await aoEntrar(membro({ pending: true }));
    expect(servico.receber).not.toHaveBeenCalled();
    await aoEntrar(membro({}));
    expect(servico.receber).toHaveBeenCalledWith({ id: '7', nome: 'Bia' });
  });

  it('dá o cargo quando a pessoa aceita as regras', async () => {
    const { servico, aoAtualizar } = eventos();
    await aoAtualizar(membro({ pending: true }), membro({ pending: false }));
    expect(servico.receber).toHaveBeenCalledOnce();
  });

  it('ignora outras mudanças de quem já tinha passado pela triagem', async () => {
    const { servico, aoAtualizar } = eventos();
    await aoAtualizar(membro({}), membro({}));
    await aoAtualizar(membro({ pending: true }), membro({ cargos: [MEMBRO] }));
    expect(servico.receber).not.toHaveBeenCalled();
  });

  it('dá o cargo a quem não estava na memória do bot e ainda não tem', async () => {
    const { servico, aoAtualizar } = eventos();
    const desconhecido = { partial: true } as unknown as PartialGuildMember;
    await aoAtualizar(desconhecido, membro({}));
    expect(servico.receber).toHaveBeenCalledOnce();
  });
});

describe('/membros sincronizar', () => {
  const pessoas = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: String(i + 1), nome: `P${i}` }));

  it('dá o cargo a quem não tem e registra na auditoria', async () => {
    const { servico, discord, auditoria } = preparar(pessoas(3));
    discord.darCargo.mockResolvedValueOnce(false);
    const { total, concluir } = await servico.sincronizar(AUTOR);
    expect(total).toBe(3);
    await concluir;
    expect(discord.darCargo).toHaveBeenCalledTimes(3);
    expect(auditoria.listar(1).itens[0]).toMatchObject({
      autorNome: 'Ana',
      alvo: '2 de 3 pessoa(s)',
      depois: { dados: 2, saiu: 1, falhas: 0 },
    });
  });

  it('recusa começar com um cargo que libera algo', async () => {
    cargo = { ...LIMPO, permissoes: 8n };
    const { servico, discord } = preparar(pessoas(3));
    await expect(servico.sincronizar(AUTOR)).rejects.toThrow(ErroDeUso);
    expect(discord.semCargo).not.toHaveBeenCalled();
  });

  it('para no meio se o cargo ganhar uma permissão', async () => {
    const { servico, discord } = preparar(pessoas(120));
    discord.darCargo.mockImplementation(async (id: string) => {
      if (id === '60') cargo = { ...LIMPO, permissoes: 8n };
      return true;
    });
    const { concluir } = await servico.sincronizar(AUTOR);
    await concluir;
    expect(discord.darCargo).toHaveBeenCalledTimes(100);
  });

  it('para quando o Discord recusa, porque a recusa se repetiria para todos', async () => {
    const { servico, discord, avisar } = preparar(pessoas(5));
    discord.darCargo.mockRejectedValueOnce(new ErroDeUso('o Discord recusou.'));
    const { concluir } = await servico.sincronizar(AUTOR);
    await concluir;
    expect(discord.darCargo).toHaveBeenCalledOnce();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('o Discord recusou'));
  });

  it('não roda duas sincronizações ao mesmo tempo', async () => {
    const { servico } = preparar(pessoas(2));
    const primeira = await servico.sincronizar(AUTOR);
    await expect(servico.sincronizar(AUTOR)).rejects.toThrow(/em andamento/);
    await primeira.concluir;
    await expect(servico.sincronizar(AUTOR)).resolves.toMatchObject({ total: 2 });
  });

  it('responde na hora quando todo mundo já tem o cargo', async () => {
    const { servico } = preparar([]);
    await expect(servico.sincronizar(AUTOR)).resolves.toMatchObject({ total: 0 });
    await expect(servico.sincronizar(AUTOR)).resolves.toMatchObject({ total: 0 });
  });
});

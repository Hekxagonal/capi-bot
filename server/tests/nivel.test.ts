import type { Interaction } from 'discord.js';
import { pino } from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarTratadorDeInteracoes } from '../src/bot/comandos';
import { criarTravaDeCargos, type CargoLido } from '../src/bot/membros';
import {
  criarComponenteNivel,
  criarNivel,
  montarQuestionario,
  nivelPorPontos,
  PERGUNTAS,
  respostasDaMensagem,
  type Respostas,
} from '../src/bot/nivel';
import { ErroDeUso } from '../src/services/erro';
import { envValido, IDS } from './ambiente';

const CARGOS = {
  iniciante: envValido.CARGO_INICIANTE_ID,
  intermediario: envValido.CARGO_INTERMEDIARIO_ID,
  avancado: envValido.CARGO_AVANCADO_ID,
};
const MEMBRO = envValido.CARGO_MEMBRO_ID;
const LIMPO: CargoLido = { nome: 'Nível', permissoes: 0n, gerenciado: false, canaisQueLibera: [] };

let cargo: CargoLido;

function preparar() {
  const discord = {
    lerCargo: vi.fn(async () => cargo),
    darCargo: vi.fn(async (_usuarioId: string, _cargoId: string, _motivo: string) => true),
    tirarCargo: vi.fn(async (_usuarioId: string, _cargoId: string, _motivo: string) => true),
    semCargo: vi.fn(async () => []),
  };
  const avisar = vi.fn();
  const trava = criarTravaDeCargos({ lerCargo: discord.lerCargo, avisar });
  const nivel = criarNivel({ cargos: CARGOS, discord, trava, logger: pino({ enabled: false }) });
  return { nivel, discord, avisar };
}

beforeEach(() => {
  cargo = { ...LIMPO };
});

describe('pontuação', () => {
  it('separa os níveis por faixa de pontos', () => {
    expect([0, 4, 5, 8, 9, 12].map(nivelPorPontos)).toEqual([
      'iniciante',
      'iniciante',
      'intermediario',
      'intermediario',
      'avancado',
      'avancado',
    ]);
  });

  it('tem 4 perguntas com 4 respostas, dentro dos limites do Discord', () => {
    expect(PERGUNTAS).toHaveLength(4);
    for (const p of PERGUNTAS) {
      expect(p.respostas).toHaveLength(4);
      expect(p.texto.length + 3).toBeLessThanOrEqual(150);
      for (const r of p.respostas) expect(r.length).toBeLessThanOrEqual(100);
    }
  });
});

describe('questionário', () => {
  const ler = (respostas: Respostas) =>
    respostasDaMensagem(montarQuestionario(respostas).components.map((c) => c.toJSON()));

  it('guarda as respostas na própria mensagem', () => {
    expect(ler([])).toEqual([]);
    expect(ler([2, undefined, 0])).toEqual([2, undefined, 0]);
    expect(ler([3, 2, 1, 0])).toEqual([3, 2, 1, 0]);
  });

  it('só libera o botão de confirmar com as 4 respostas', () => {
    const botao = (r: Respostas) => montarQuestionario(r).components.at(-1)?.toJSON().components[0];
    expect(botao([1, 2, 3])).toMatchObject({ disabled: true });
    expect(botao([1, 2, 3, 0])).toMatchObject({ disabled: false });
  });

  it('ignora respostas fora da escala', () => {
    const linha = {
      components: [{ custom_id: 'nivel:p0', options: [{ value: '9', default: true }] }],
    };
    expect(respostasDaMensagem([linha])).toEqual([]);
  });
});

describe('definir o nível', () => {
  it('dá o cargo do nível e tira só os outros níveis', async () => {
    const { nivel, discord } = preparar();
    const atuais = [MEMBRO, CARGOS.iniciante, IDS.organizacao];
    expect(await nivel.definir('7', [3, 3, 2, 2], atuais)).toBe('avancado');
    expect(discord.darCargo).toHaveBeenCalledExactlyOnceWith(
      '7',
      CARGOS.avancado,
      expect.any(String),
    );
    expect(discord.tirarCargo).toHaveBeenCalledExactlyOnceWith(
      '7',
      CARGOS.iniciante,
      expect.any(String),
    );
  });

  it('não chama o Discord para o que já está certo', async () => {
    const { nivel, discord } = preparar();
    expect(await nivel.definir('7', [1, 1, 1, 1], [CARGOS.iniciante])).toBe('iniciante');
    expect(discord.darCargo).not.toHaveBeenCalled();
    expect(discord.tirarCargo).not.toHaveBeenCalled();
  });

  it('exige as 4 respostas', async () => {
    const { nivel, discord } = preparar();
    await expect(nivel.definir('7', [1, 1, 1], [])).rejects.toThrow(/4 perguntas/);
    expect(discord.darCargo).not.toHaveBeenCalled();
  });

  it('não dá um cargo de nível que ganhou permissão, e avisa a equipe', async () => {
    cargo = { ...LIMPO, permissoes: 8n };
    const { nivel, discord, avisar } = preparar();
    await expect(nivel.definir('7', [0, 0, 0, 0], [])).rejects.toThrow(/equipe já foi avisada/);
    expect(discord.darCargo).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('tem permissões'));
  });

  it('avisa a equipe quando o Discord recusa', async () => {
    const { nivel, discord, avisar } = preparar();
    discord.darCargo.mockRejectedValueOnce(new ErroDeUso('o Discord recusou.'));
    await expect(nivel.definir('7', [0, 0, 0, 0], [])).rejects.toThrow(/equipe já foi avisada/);
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('o Discord recusou'));
  });

  it('não esconde erros inesperados', async () => {
    const { nivel, discord } = preparar();
    discord.darCargo.mockRejectedValueOnce(new Error('fora do ar'));
    await expect(nivel.definir('7', [0, 0, 0, 0], [])).rejects.toThrow('fora do ar');
  });
});

describe('botões e menus', () => {
  function interacao(customId: string, extra: Record<string, unknown> = {}) {
    return {
      isChatInputCommand: () => false,
      isAutocomplete: () => false,
      isMessageComponent: () => true,
      isStringSelectMenu: () => false,
      customId,
      guildId: IDS.guild,
      user: { id: '7' },
      member: { roles: [MEMBRO] },
      deferred: false,
      replied: false,
      reply: vi.fn(async () => {}),
      followUp: vi.fn(async () => {}),
      update: vi.fn(async () => {}),
      deferUpdate: vi.fn(async () => {}),
      editReply: vi.fn(async () => {}),
      message: { components: [] },
      ...extra,
    };
  }

  function tratador(autorizado = true) {
    const { nivel, discord } = preparar();
    const autorizar = vi.fn(async (_id: string, n: string | undefined) => autorizado && !!n);
    const tratar = criarTratadorDeInteracoes({
      comandos: [],
      componentes: [criarComponenteNivel(nivel)],
      autorizar,
      guildId: IDS.guild,
      logger: pino({ enabled: false }),
    });
    return { tratar, autorizar, discord };
  }

  it('abre o questionário só para quem clicou', async () => {
    const { tratar, autorizar } = tratador();
    const i = interacao('nivel:abrir');
    await tratar(i as unknown as Interaction);
    expect(autorizar).toHaveBeenCalledWith('7', 'membro', 'componente nivel:abrir');
    expect(i.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64 }));
  });

  it('marca a resposta escolhida no menu', async () => {
    const { tratar } = tratador();
    const i = interacao('nivel:p1', { isStringSelectMenu: () => true, values: ['2'] });
    await tratar(i as unknown as Interaction);
    const [mensagem] = i.update.mock.calls[0] as unknown as [ReturnType<typeof montarQuestionario>];
    expect(respostasDaMensagem(mensagem.components.map((c) => c.toJSON()))).toEqual([undefined, 2]);
  });

  it('confirma com as respostas da mensagem e mostra o nível', async () => {
    const { tratar, discord } = tratador();
    const questionario = montarQuestionario([1, 1, 2, 1]);
    const i = interacao('nivel:confirmar', {
      message: { components: questionario.components },
    });
    await tratar(i as unknown as Interaction);
    expect(discord.darCargo).toHaveBeenCalledWith('7', CARGOS.intermediario, expect.any(String));
    expect(i.editReply).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('Intermediário'),
        components: [],
      }),
    );
  });

  it('recusa botões de outros servidores e prefixos desconhecidos', async () => {
    const { tratar, discord } = tratador();
    const fora = interacao('nivel:abrir', { guildId: 'outro' });
    await tratar(fora as unknown as Interaction);
    expect(fora.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('só funciona') }),
    );
    const estranho = interacao('outra-coisa:abrir');
    await tratar(estranho as unknown as Interaction);
    expect(estranho.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('permissão') }),
    );
    expect(discord.darCargo).not.toHaveBeenCalled();
  });
});

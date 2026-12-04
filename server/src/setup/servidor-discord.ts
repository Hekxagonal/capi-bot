import { isDeepStrictEqual } from 'node:util';
import {
  AutoModerationActionType as AcaoAutomod,
  AutoModerationRuleEventType,
  AutoModerationRuleKeywordPresetType as Lista,
  AutoModerationRuleTriggerType as Gatilho,
  ChannelType,
  DiscordAPIError,
  GuildDefaultMessageNotifications as Notificacoes,
  GuildExplicitContentFilter as Filtro,
  GuildFeature,
  GuildVerificationLevel as Verificacao,
  Locale,
  OverwriteType,
  RESTJSONErrorCodes,
  type AutoModerationRule,
  type Guild,
  type NonThreadGuildBasedChannel,
  type OverwriteData,
  type TextChannel,
} from 'discord.js';
import type { RegraAutomod } from './estrutura';
import { reordenar, type Canal, type Estado, type Passo, type Servidor } from './plano';

const VERIFICACAO: Record<string, Verificacao> = {
  baixo: Verificacao.Low,
  medio: Verificacao.Medium,
  alto: Verificacao.High,
  muito_alto: Verificacao.VeryHigh,
};
const NOTIFICACOES: Record<string, Notificacoes> = {
  so_mencoes: Notificacoes.OnlyMentions,
  todas: Notificacoes.AllMessages,
};
const TIPOS = {
  categoria: ChannelType.GuildCategory,
  texto: ChannelType.GuildText,
  anuncios: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum,
  palco: ChannelType.GuildStageVoice,
  voz: ChannelType.GuildVoice,
} as const;
const GATILHOS = {
  spam: Gatilho.Spam,
  spam_de_mencoes: Gatilho.MentionSpam,
  lista_pronta: Gatilho.KeywordPreset,
  palavras: Gatilho.Keyword,
} as const;
const LISTAS = {
  palavroes: Lista.Profanity,
  ofensas: Lista.Slurs,
  conteudo_sexual: Lista.SexualContent,
} as const;
const CASTIGO_SEGUNDOS = 600;

function chaveDe<K extends string>(mapa: Record<K, unknown>, valor: unknown) {
  return (Object.keys(mapa) as K[]).find((k) => mapa[k] === valor);
}

const naOrdem = (a: NonThreadGuildBasedChannel, b: NonThreadGuildBasedChannel) =>
  a.rawPosition - b.rawPosition || Number(BigInt(a.id) - BigInt(b.id));

export interface GuardaMensagens {
  obter(canal: string): string | undefined;
  salvar(canal: string, mensagemId: string): void;
}

/** The only place where the setup script talks to Discord. It has no way to delete anything. */
export function criarServidorDiscord(
  guild: Guild,
  textosFixos: Record<string, string>,
  guarda: GuardaMensagens,
): Servidor {
  const canaisEmOrdem = () =>
    [...guild.channels.cache.values()].filter((c) => !c.isThread()).sort(naOrdem);

  function canalPorNome(nome: string, tipo: ChannelType) {
    const canal = guild.channels.cache.find((c) => c.name === nome && c.type === tipo);
    if (!canal) throw new Error(`Canal "${nome}" ainda não existe`);
    return canal;
  }
  const canalDeTexto = (nome: string) => canalPorNome(nome, ChannelType.GuildText) as TextChannel;
  const idDaCategoria = (nome: string | null) =>
    nome ? canalPorNome(nome, ChannelType.GuildCategory).id : null;

  function idDoCargo(nome: string) {
    if (nome === 'todos') return guild.roles.everyone.id;
    const cargo = guild.roles.cache.find((r) => r.name === nome && !r.managed);
    if (!cargo) throw new Error(`Cargo "${nome}" ainda não existe`);
    return cargo.id;
  }

  function lerCanal(canal: NonThreadGuildBasedChannel): Estado['canais'][number] | null {
    const tipo = chaveDe(TIPOS, canal.type);
    if (!tipo) return null;
    const acessos: Canal['acessos'] = {};
    for (const s of canal.permissionOverwrites.cache.values()) {
      const cargo = guild.roles.cache.get(s.id);
      if (!cargo) continue;
      const nome = cargo.id === guild.roles.everyone.id ? 'todos' : cargo.name;
      acessos[nome] = { permitir: s.allow.bitfield, negar: s.deny.bitfield };
    }
    return {
      id: canal.id,
      nome: canal.name,
      tipo,
      categoria: canal.parent?.name ?? null,
      acessos,
      tags: canal.type === ChannelType.GuildForum ? canal.availableTags.map((t) => t.name) : [],
    };
  }

  function lerRegra(regra: AutoModerationRule): Estado['automod'][number] | null {
    const acao = regra.actions.flatMap((a): RegraAutomod['acao'] => {
      if (a.type === AcaoAutomod.BlockMessage) return ['bloquear'];
      if (a.type === AcaoAutomod.Timeout) return ['castigo_10min'];
      const canal = guild.channels.cache.get(a.metadata.channelId ?? '');
      return canal ? [{ alertar_em: canal.name }] : [];
    });
    const mensagem = regra.actions.find((a) => a.metadata.customMessage)?.metadata.customMessage;
    const base = { id: regra.id, nome: regra.name, acao, mensagem: mensagem ?? undefined };
    const dados = regra.triggerMetadata;
    switch (regra.triggerType) {
      case Gatilho.Spam:
        return { ...base, tipo: 'spam' };
      case Gatilho.MentionSpam:
        return { ...base, tipo: 'spam_de_mencoes', limite: dados.mentionTotalLimit ?? 0 };
      case Gatilho.KeywordPreset:
        return {
          ...base,
          tipo: 'lista_pronta',
          listas: dados.presets.flatMap((p) => chaveDe(LISTAS, p) ?? []),
        };
      case Gatilho.Keyword:
        return { ...base, tipo: 'palavras', regex: [...dados.regexPatterns] };
      default:
        return null;
    }
  }

  async function lerMensagemFixa(nome: string, texto: string) {
    const canal = guild.channels.cache.find((c) => c.name === nome);
    if (canal?.type !== ChannelType.GuildText) return null;
    const salva = guarda.obter(nome);
    if (salva) {
      try {
        const mensagem = await canal.messages.fetch(salva);
        return { id: mensagem.id, texto: mensagem.content };
      } catch (err) {
        const apagada =
          err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownMessage;
        if (!apagada) throw err;
      }
    }
    // Avoids posting twice when the script runs with a different database.
    const recentes = await canal.messages.fetch({ limit: 50 });
    const igual = recentes.find((m) => m.author.id === guild.client.user.id && m.content === texto);
    return igual ? { id: igual.id, texto } : null;
  }

  async function lerEstado(): Promise<Estado> {
    await guild.fetch();
    await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
    const regras = await guild.autoModerationRules.fetch();
    const eu = await guild.members.fetchMe();
    const cargos = [...guild.roles.cache.values()]
      .filter((r) => !r.managed && r.id !== guild.roles.everyone.id)
      .sort((a, b) => b.comparePositionTo(a));

    const mensagens: Estado['mensagens'] = {};
    for (const [canal, texto] of Object.entries(textosFixos)) {
      const mensagem = await lerMensagemFixa(canal, texto);
      if (mensagem) mensagens[canal] = mensagem;
    }

    return {
      nome: guild.name,
      config: {
        nivelVerificacao: chaveDe(VERIFICACAO, guild.verificationLevel) ?? 'nenhum',
        filtroConteudo:
          guild.explicitContentFilter === Filtro.AllMembers ? 'todos_os_membros' : 'outro',
        notificacoes: chaveDe(NOTIFICACOES, guild.defaultMessageNotifications) ?? 'outra',
      },
      comunidade: guild.features.includes(GuildFeature.Community)
        ? {
            descricao: guild.description ?? '',
            canalRegras: guild.rulesChannel?.name ?? '',
            canalAtualizacoes: guild.publicUpdatesChannel?.name ?? '',
          }
        : null,
      cargos: cargos.map((r) => ({
        id: r.id,
        nome: r.name,
        cor: r.colors.primaryColor,
        separado: r.hoist,
        permissoes: r.permissions.bitfield,
      })),
      canais: canaisEmOrdem().flatMap((c) => lerCanal(c) ?? []),
      automod: [...regras.values()].flatMap((r) => lerRegra(r) ?? []),
      mensagens,
      cargosAcimaDoBot: cargos
        .filter((r) => r.comparePositionTo(eu.roles.highest) > 0)
        .map((r) => r.name),
    };
  }

  async function salvarCanal(canal: Canal, id?: string) {
    const parent = idDaCategoria(canal.categoria);
    const acessos = Object.entries(canal.acessos)
      .filter(([, s]) => s.permitir || s.negar)
      .map(([cargo, s]): OverwriteData => ({
        id: idDoCargo(cargo),
        type: OverwriteType.Role,
        allow: s.permitir,
        deny: s.negar,
      }));
    if (!id) {
      await guild.channels.create({
        name: canal.nome,
        type: TIPOS[canal.tipo],
        parent,
        permissionOverwrites: acessos,
        ...(canal.tags.length ? { availableTags: canal.tags.map((name) => ({ name })) } : {}),
      });
      return;
    }

    const atual = canaisEmOrdem().find((c) => c.id === id);
    if (!atual) throw new Error(`Canal "${canal.nome}" não existe mais`);
    const geridos = Object.keys(canal.acessos).map(idDoCargo);
    const outros = atual.permissionOverwrites.cache.filter((s) => !geridos.includes(s.id));
    const tags = atual.type === ChannelType.GuildForum ? atual.availableTags : [];
    const tagsNovas = canal.tags.filter((t) => !tags.some((a) => a.name === t));
    const tipo = TIPOS[canal.tipo];
    const conversivel = tipo === ChannelType.GuildText || tipo === ChannelType.GuildAnnouncement;
    await guild.channels.edit(id, {
      ...(canal.tipo === 'categoria' ? {} : { parent, lockPermissions: false }),
      permissionOverwrites: [...outros.values(), ...acessos],
      ...(conversivel && atual.type !== tipo ? { type: tipo } : {}),
      ...(tagsNovas.length
        ? { availableTags: [...tags, ...tagsNovas.map((name) => ({ name }))] }
        : {}),
    });
  }

  async function salvarRegra(regra: RegraAutomod, id?: string) {
    const dados = {
      name: regra.nome,
      eventType: AutoModerationRuleEventType.MessageSend,
      enabled: true,
      triggerMetadata: {
        ...(regra.tipo === 'spam_de_mencoes' ? { mentionTotalLimit: regra.limite } : {}),
        ...(regra.tipo === 'lista_pronta' ? { presets: regra.listas.map((l) => LISTAS[l]) } : {}),
        ...(regra.tipo === 'palavras' ? { regexPatterns: regra.regex } : {}),
      },
      actions: regra.acao.map((a) => {
        if (a === 'castigo_10min') {
          return { type: AcaoAutomod.Timeout, metadata: { durationSeconds: CASTIGO_SEGUNDOS } };
        }
        if (a === 'bloquear') {
          const metadata = regra.mensagem ? { customMessage: regra.mensagem } : {};
          return { type: AcaoAutomod.BlockMessage, metadata };
        }
        const channel = canalDeTexto(a.alertar_em);
        return { type: AcaoAutomod.SendAlertMessage, metadata: { channel } };
      }),
    };
    if (id) await guild.autoModerationRules.edit(id, dados);
    else await guild.autoModerationRules.create({ ...dados, triggerType: GATILHOS[regra.tipo] });
  }

  async function ordenarCargos(nomes: string[]) {
    const eu = await guild.members.fetchMe();
    const atuais = [...guild.roles.cache.values()]
      .filter((r) => r.id !== guild.roles.everyone.id && r.comparePositionTo(eu.roles.highest) < 0)
      .sort((a, b) => a.comparePositionTo(b))
      .map((r) => r.id);
    const desejados = nomes.map(idDoCargo).reverse();
    const ordem = reordenar(atuais, desejados);
    // New roles can share the bot's position, and Discord then refuses any renumbering.
    if (isDeepStrictEqual(ordem, atuais)) return;
    await guild.roles.setPositions(ordem.map((role, i) => ({ role, position: i + 1 })));
  }

  async function ordenarCanais(categoria: string | null, nomes: string[]) {
    const pai = idDaCategoria(categoria);
    const irmaos = canaisEmOrdem().filter((c) =>
      pai ? c.parentId === pai : c.type === ChannelType.GuildCategory,
    );
    const desejados = nomes.flatMap((n) => irmaos.find((c) => c.name === n)?.id ?? []);
    const ordem = reordenar(
      irmaos.map((c) => c.id),
      desejados,
    );
    await guild.channels.setPositions(ordem.map((channel, position) => ({ channel, position })));
  }

  async function executar(passo: Passo): Promise<void> {
    switch (passo.tipo) {
      case 'servidor':
        await guild.edit({
          verificationLevel: VERIFICACAO[passo.config.nivelVerificacao],
          explicitContentFilter: Filtro.AllMembers,
          defaultMessageNotifications: NOTIFICACOES[passo.config.notificacoes],
        });
        return;
      case 'comunidade':
        await guild.edit({
          features: [...new Set([...guild.features, GuildFeature.Community])],
          rulesChannel: canalDeTexto(passo.config.canalRegras),
          publicUpdatesChannel: canalDeTexto(passo.config.canalAtualizacoes),
          description: passo.config.descricao,
          preferredLocale: Locale.PortugueseBR,
        });
        return;
      case 'cargo': {
        const dados = {
          name: passo.cargo.nome,
          colors: { primaryColor: passo.cargo.cor },
          hoist: passo.cargo.separado,
          permissions: passo.cargo.permissoes,
        };
        if (passo.id) await guild.roles.edit(passo.id, dados);
        else await guild.roles.create(dados);
        return;
      }
      case 'ordem-cargos':
        return ordenarCargos(passo.nomes);
      case 'canal':
        return salvarCanal(passo.canal, passo.id);
      case 'ordem-canais':
        return ordenarCanais(passo.categoria, passo.nomes);
      case 'automod':
        return salvarRegra(passo.regra, passo.id);
      case 'mensagem': {
        const { messages } = canalDeTexto(passo.canal);
        const conteudo = { content: passo.texto, allowedMentions: { parse: [] } };
        const mensagem = passo.id
          ? await messages.edit(passo.id, conteudo)
          : await messages.channel.send(conteudo);
        guarda.salvar(passo.canal, mensagem.id);
      }
    }
  }

  return { lerEstado, executar };
}

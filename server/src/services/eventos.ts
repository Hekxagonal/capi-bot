import { CANAIS_EVENTO, type DadosEvento, type Evento } from '@cbb/shared';
import { and, desc, eq, gt } from 'drizzle-orm';
import type { Banco } from '../db';
import { eventos } from '../db/schema';
import type { Logger } from '../logger';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

/** What the event rules need from Discord. */
export interface AgendaDiscord {
  criar(dados: DadosEvento): Promise<string>;
  editar(discordId: string, dados: DadosEvento): Promise<void>;
  cancelar(discordId: string): Promise<void>;
  publicar(texto: string): Promise<void>;
  link(discordId: string): string;
}

interface Dependencias {
  db: Banco;
  agenda: AgendaDiscord;
  auditoria: Auditoria;
  logger: Logger;
  agora?: () => Date;
}

type Linha = typeof eventos.$inferSelect;
const HORA = 3_600_000;

export function criarEventos({
  db,
  agenda,
  auditoria,
  logger,
  agora = () => new Date(),
}: Dependencias) {
  const paraDados = (e: Linha): DadosEvento => ({
    titulo: e.titulo,
    descricao: e.descricao,
    inicio: e.inicio.toISOString(),
    duracaoMinutos: e.duracaoMinutos,
    canal: e.canal,
  });

  function paraEvento(e: Linha): Evento {
    const fim = e.inicio.getTime() + e.duracaoMinutos * 60_000;
    const encerrado = fim <= agora().getTime() ? 'encerrado' : 'agendado';
    return { id: e.id, ...paraDados(e), situacao: e.cancelado ? 'cancelado' : encerrado };
  }

  function inicioFuturo(dados: DadosEvento) {
    const inicio = new Date(dados.inicio);
    if (inicio <= agora()) throw new ErroDeUso('A data do evento precisa estar no futuro.');
    return inicio;
  }

  /** Reminders whose moment has already passed are marked as done, so they are never sent late. */
  function lembretesPara(inicio: Date) {
    const falta = inicio.getTime() - agora().getTime();
    return { lembrete24h: falta <= 24 * HORA, lembrete1h: falta <= HORA };
  }

  function buscarFuturo(id: number) {
    const evento = db.select().from(eventos).where(eq(eventos.id, id)).get();
    if (!evento || evento.cancelado)
      throw new ErroDeUso('Esse evento não existe ou foi cancelado.');
    if (evento.inicio <= agora()) throw new ErroDeUso('Esse evento já começou.');
    return evento;
  }

  function descrever(dados: DadosEvento, discordId: string) {
    const inicio = Math.floor(new Date(dados.inicio).getTime() / 1000);
    return `🗓️ <t:${inicio}:F> (<t:${inicio}:R>)\n📍 ${CANAIS_EVENTO[dados.canal]}\n${agenda.link(discordId)}`;
  }

  /** The event itself is already saved, so a failed announcement must not undo it. */
  async function anunciar(texto: string) {
    await agenda.publicar(texto).catch((err: unknown) => {
      logger.error({ err }, 'Falha ao publicar na agenda');
    });
  }

  return {
    listar: (): Evento[] =>
      db.select().from(eventos).orderBy(desc(eventos.inicio)).limit(200).all().map(paraEvento),

    proximos: (): Evento[] =>
      db
        .select()
        .from(eventos)
        .where(
          and(
            eq(eventos.cancelado, false),
            gt(eventos.inicio, new Date(agora().getTime() - 12 * HORA)),
          ),
        )
        .orderBy(eventos.inicio)
        .all()
        .map(paraEvento)
        .filter((e) => e.situacao === 'agendado'),

    async criar(dados: DadosEvento, autor: Autor): Promise<Evento> {
      const inicio = inicioFuturo(dados);
      const discordId = await agenda.criar(dados);
      const evento = db
        .insert(eventos)
        .values({ ...dados, inicio, discordId, ...lembretesPara(inicio), criadoEm: agora() })
        .returning()
        .get();
      auditoria.registrar(autor, { acao: 'Criou evento', alvo: dados.titulo, depois: dados });
      await anunciar(`## ${dados.titulo}\n${dados.descricao}\n\n${descrever(dados, discordId)}`);
      return paraEvento(evento);
    },

    async editar(id: number, dados: DadosEvento, autor: Autor): Promise<Evento> {
      const antes = buscarFuturo(id);
      const inicio = inicioFuturo(dados);
      await agenda.editar(antes.discordId, dados);
      const mudouHora = inicio.getTime() !== antes.inicio.getTime();
      const evento = db
        .update(eventos)
        .set({ ...dados, inicio, ...(mudouHora ? lembretesPara(inicio) : {}) })
        .where(eq(eventos.id, id))
        .returning()
        .get();
      auditoria.registrar(autor, {
        acao: 'Editou evento',
        alvo: dados.titulo,
        antes: paraDados(antes),
        depois: dados,
      });
      if (mudouHora || dados.canal !== antes.canal) {
        await anunciar(`✏️ **${dados.titulo}** mudou:\n${descrever(dados, antes.discordId)}`);
      }
      return paraEvento(evento);
    },

    async cancelar(id: number, autor: Autor) {
      const evento = buscarFuturo(id);
      await agenda.cancelar(evento.discordId);
      db.update(eventos).set({ cancelado: true }).where(eq(eventos.id, id)).run();
      auditoria.registrar(autor, {
        acao: 'Cancelou evento',
        alvo: evento.titulo,
        antes: paraDados(evento),
      });
      await anunciar(`❌ O evento **${evento.titulo}** foi cancelado.`);
    },

    /** Runs every minute. The state lives in the database, so restarts lose nothing. */
    async enviarLembretes() {
      const futuros = db
        .select()
        .from(eventos)
        .where(and(eq(eventos.cancelado, false), gt(eventos.inicio, agora())))
        .all();
      for (const evento of futuros) {
        const devidos = lembretesPara(evento.inicio);
        const novo =
          (devidos.lembrete1h && !evento.lembrete1h) ||
          (devidos.lembrete24h && !evento.lembrete24h);
        if (!novo) continue;
        try {
          await agenda.publicar(
            `⏰ Lembrete: **${evento.titulo}**\n${descrever(paraDados(evento), evento.discordId)}`,
          );
          db.update(eventos).set(devidos).where(eq(eventos.id, evento.id)).run();
        } catch (err) {
          logger.error({ err, evento: evento.id }, 'Falha ao enviar lembrete: tento de novo');
        }
      }
    },
  };
}

export type ServicoEventos = ReturnType<typeof criarEventos>;

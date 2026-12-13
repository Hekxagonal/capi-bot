import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ESCOPOS_AGENTE, type AgenteConectado } from '@cbb/shared';
import { and, eq, exists, gt, inArray, lt, notExists } from 'drizzle-orm';
import type { Banco } from '../db';
import { agentesAcessos, agentesClientes, agentesCredenciais } from '../db/schema';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

const MINUTO = 60_000;
const VALIDADE = {
  codigo: 2 * MINUTO,
  acesso: 60 * MINUTO,
  /** Counts from the last renewal, so an agent in use never has to log in again. */
  renovacao: 30 * 24 * 60 * MINUTO,
};
/** A client that nobody authorized is forgotten after this long. */
const CLIENTE_SEM_USO = 24 * 60 * MINUTO;
/** The last use is shown in minutes, so writing it on every call would only wear the disk. */
const INTERVALO_ULTIMO_USO = 5 * MINUTO;

const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex');
const segredo = () => randomBytes(32).toString('base64url');

export interface Pessoa {
  id: string;
  nome: string;
}

export interface AcessoDoAgente {
  acessoId: number;
  usuario: Pessoa;
  aplicativo: string;
  clienteId: string;
  podeEditar: boolean;
}

export interface Tokens {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export const escopoDe = (podeEditar: boolean) =>
  podeEditar ? `${ESCOPOS_AGENTE.ler} ${ESCOPOS_AGENTE.editar}` : ESCOPOS_AGENTE.ler;

/** PKCE, S256: the verifier sent now has to hash to the challenge sent with the login. */
function provaConfere(verificador: string, desafio: string) {
  const esperado = Buffer.from(desafio);
  const recebido = Buffer.from(createHash('sha256').update(verificador).digest('base64url'));
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

/**
 * Access of agents (MCP clients) to the dashboard, by OAuth. A person logs in and allows the
 * agent, which then acts as that person until the access is revoked or left unused for 30 days.
 */
export function criarAgentes(db: Banco, auditoria: Auditoria, agora = () => Date.now()) {
  function emitir(acessoId: number, podeEditar: boolean): Tokens {
    const acesso = segredo();
    const renovacao = segredo();
    db.insert(agentesCredenciais)
      .values([
        {
          hash: sha256(acesso),
          tipo: 'acesso',
          acessoId,
          expiraEm: new Date(agora() + VALIDADE.acesso),
        },
        {
          hash: sha256(renovacao),
          tipo: 'renovacao',
          acessoId,
          expiraEm: new Date(agora() + VALIDADE.renovacao),
        },
      ])
      .run();
    return {
      access_token: acesso,
      token_type: 'Bearer',
      expires_in: VALIDADE.acesso / 1000,
      refresh_token: renovacao,
      scope: escopoDe(podeEditar),
    };
  }

  /** Takes a credential out of the database, so it can never be used twice. */
  function consumir(valor: string, tipo: 'codigo' | 'renovacao', clienteId: string) {
    const credencial = db
      .delete(agentesCredenciais)
      .where(and(eq(agentesCredenciais.hash, sha256(valor)), eq(agentesCredenciais.tipo, tipo)))
      .returning()
      .get();
    if (!credencial || credencial.expiraEm.getTime() <= agora()) return null;
    const acesso = db
      .select()
      .from(agentesAcessos)
      .where(eq(agentesAcessos.id, credencial.acessoId))
      .get();
    return acesso?.clienteId === clienteId ? { credencial, acesso } : null;
  }

  function limpar() {
    db.delete(agentesCredenciais)
      .where(lt(agentesCredenciais.expiraEm, new Date(agora())))
      .run();
    const comCredencial = db
      .select({ id: agentesCredenciais.acessoId })
      .from(agentesCredenciais)
      .where(eq(agentesCredenciais.acessoId, agentesAcessos.id));
    db.delete(agentesAcessos).where(notExists(comCredencial)).run();
    const comAcesso = db
      .select({ id: agentesAcessos.id })
      .from(agentesAcessos)
      .where(eq(agentesAcessos.clienteId, agentesClientes.id));
    db.delete(agentesClientes)
      .where(
        and(
          lt(agentesClientes.criadoEm, new Date(agora() - CLIENTE_SEM_USO)),
          notExists(comAcesso),
        ),
      )
      .run();
  }

  return {
    limpar,

    registrarCliente(nome: string, redirectUris: string[]) {
      limpar();
      const cliente = { id: segredo(), criadoEm: new Date(agora()), nome, redirectUris };
      db.insert(agentesClientes).values(cliente).run();
      return cliente;
    },

    cliente: (id: string) =>
      db.select().from(agentesClientes).where(eq(agentesClientes.id, id)).get(),

    /** The person allowed the agent. The code goes back to it, to be exchanged for tokens. */
    autorizar(dados: {
      cliente: { id: string; nome: string };
      usuario: Pessoa;
      podeEditar: boolean;
      redirectUri: string;
      desafio: string;
    }): string {
      const { cliente, usuario, podeEditar } = dados;
      const codigo = segredo();
      db.transaction((tx) => {
        const { id } = tx
          .insert(agentesAcessos)
          .values({
            criadoEm: new Date(agora()),
            clienteId: cliente.id,
            clienteNome: cliente.nome,
            usuarioId: usuario.id,
            usuarioNome: usuario.nome,
            podeEditar,
          })
          .returning({ id: agentesAcessos.id })
          .get();
        tx.insert(agentesCredenciais)
          .values({
            hash: sha256(codigo),
            tipo: 'codigo',
            acessoId: id,
            expiraEm: new Date(agora() + VALIDADE.codigo),
            redirectUri: dados.redirectUri,
            desafio: dados.desafio,
          })
          .run();
      });
      auditoria.registrar(
        { ...usuario, origem: 'painel' },
        {
          acao: 'Conectou um agente',
          alvo: cliente.nome,
          depois: { permissao: podeEditar ? 'ler e alterar' : 'só ler' },
        },
      );
      return codigo;
    },

    trocarCodigo(dados: {
      codigo: string;
      clienteId: string;
      redirectUri: string;
      verificador: string;
    }): Tokens | null {
      const achado = consumir(dados.codigo, 'codigo', dados.clienteId);
      if (!achado) return null;
      const { credencial, acesso } = achado;
      if (
        credencial.redirectUri !== dados.redirectUri ||
        !credencial.desafio ||
        !provaConfere(dados.verificador, credencial.desafio)
      ) {
        return null;
      }
      return emitir(acesso.id, acesso.podeEditar);
    },

    /** The refresh token is replaced on every use: the old one stops working. */
    renovar(token: string, clienteId: string): Tokens | null {
      const achado = consumir(token, 'renovacao', clienteId);
      if (!achado) return null;
      // The old access token goes too, so each access has one live pair at a time.
      db.delete(agentesCredenciais).where(eq(agentesCredenciais.acessoId, achado.acesso.id)).run();
      return emitir(achado.acesso.id, achado.acesso.podeEditar);
    },

    /** Who an access token speaks for. The role is not checked here: the caller does it. */
    validar(token: string): AcessoDoAgente | null {
      const achado = db
        .select({ acesso: agentesAcessos, expiraEm: agentesCredenciais.expiraEm })
        .from(agentesCredenciais)
        .innerJoin(agentesAcessos, eq(agentesAcessos.id, agentesCredenciais.acessoId))
        .where(
          and(eq(agentesCredenciais.hash, sha256(token)), eq(agentesCredenciais.tipo, 'acesso')),
        )
        .get();
      if (!achado || achado.expiraEm.getTime() <= agora()) return null;
      const { acesso } = achado;
      if ((acesso.ultimoUsoEm?.getTime() ?? 0) < agora() - INTERVALO_ULTIMO_USO) {
        db.update(agentesAcessos)
          .set({ ultimoUsoEm: new Date(agora()) })
          .where(eq(agentesAcessos.id, acesso.id))
          .run();
      }
      return {
        acessoId: acesso.id,
        usuario: { id: acesso.usuarioId, nome: acesso.usuarioNome },
        aplicativo: acesso.clienteNome,
        clienteId: acesso.clienteId,
        podeEditar: acesso.podeEditar,
      };
    },

    /** The agent itself gives up its access (RFC 7009). Unknown tokens are not an error. */
    desistir(token: string) {
      const credencial = db
        .select({ acessoId: agentesCredenciais.acessoId })
        .from(agentesCredenciais)
        .where(
          and(
            eq(agentesCredenciais.hash, sha256(token)),
            inArray(agentesCredenciais.tipo, ['acesso', 'renovacao']),
          ),
        )
        .get();
      if (credencial) {
        db.delete(agentesAcessos).where(eq(agentesAcessos.id, credencial.acessoId)).run();
      }
    },

    /** Accesses in use. One whose code was never exchanged is not a connected agent yet. */
    listar(): AgenteConectado[] {
      const emUso = db
        .select({ id: agentesCredenciais.acessoId })
        .from(agentesCredenciais)
        .where(
          and(
            eq(agentesCredenciais.acessoId, agentesAcessos.id),
            eq(agentesCredenciais.tipo, 'renovacao'),
            gt(agentesCredenciais.expiraEm, new Date(agora())),
          ),
        );
      return db
        .select()
        .from(agentesAcessos)
        .where(exists(emUso))
        .orderBy(agentesAcessos.id)
        .all()
        .map((a) => ({
          id: a.id,
          aplicativo: a.clienteNome,
          usuarioId: a.usuarioId,
          usuarioNome: a.usuarioNome,
          podeEditar: a.podeEditar,
          criadoEm: a.criadoEm.toISOString(),
          ultimoUsoEm: a.ultimoUsoEm?.toISOString() ?? null,
        }));
    },

    dono: (id: number) =>
      db
        .select({ usuarioId: agentesAcessos.usuarioId })
        .from(agentesAcessos)
        .where(eq(agentesAcessos.id, id))
        .get()?.usuarioId,

    revogar(id: number, autor: Autor) {
      const acesso = db.delete(agentesAcessos).where(eq(agentesAcessos.id, id)).returning().get();
      if (!acesso) throw new ErroDeUso('Esse agente já não está conectado.');
      auditoria.registrar(autor, {
        acao: 'Desconectou um agente',
        alvo: acesso.clienteNome,
        antes: { conectadoPor: acesso.usuarioNome },
      });
    },
  };
}

export type Agentes = ReturnType<typeof criarAgentes>;

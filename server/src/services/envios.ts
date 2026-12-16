import { createHash, randomBytes } from 'node:crypto';
import type { AcessoDoAgente, Agentes } from './agentes';

export const VALIDADE_DO_ENVIO = 10 * 60_000;

/** What the file is going to be. A sprite needs a name, and the file brings none. */
export type Destino = { tipo: 'imagem' } | { tipo: 'sprite'; nome: string };

interface Envio {
  acesso: AcessoDoAgente;
  destino: Destino;
  expiraEm: number;
}

const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex');

/**
 * Permissions to send one file over HTTP, for agents: a model cannot write a whole file in the
 * arguments of a tool. They are kept in memory, as hashes, because they only last some minutes.
 */
export function criarEnvios(agentes: Pick<Agentes, 'dono'>, agora = () => Date.now()) {
  const envios = new Map<string, Envio>();

  return {
    preparar(acesso: AcessoDoAgente, destino: Destino) {
      for (const [hash, { expiraEm }] of envios) if (expiraEm <= agora()) envios.delete(hash);
      const token = randomBytes(32).toString('base64url');
      const expiraEm = agora() + VALIDADE_DO_ENVIO;
      envios.set(sha256(token), { acesso, destino, expiraEm });
      return { token, expiraEm: new Date(expiraEm).toISOString() };
    },

    /** Does not spend the token: a file that was refused can be fixed and sent again. */
    conferir(token: string): Envio | null {
      const envio = envios.get(sha256(token));
      if (!envio || envio.expiraEm <= agora()) return null;
      // Disconnecting the agent also ends what it had prepared.
      return agentes.dono(envio.acesso.acessoId) ? envio : null;
    },

    gastar: (token: string) => envios.delete(sha256(token)),
  };
}

export type Envios = ReturnType<typeof criarEnvios>;

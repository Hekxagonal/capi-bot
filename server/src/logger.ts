import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger };

/** Replaces known secret values, and anything shaped like an Anthropic key, before text leaves the process. */
export function criarMascara(segredos: string[]) {
  return (texto: string) =>
    segredos
      .reduce((t, s) => t.replaceAll(s, '[segredo]'), texto)
      .replace(/sk-ant-[A-Za-z0-9_-]{10,}/g, '[segredo]');
}

export function criarLogger(
  nivel: string,
  segredos: string[],
  destino?: DestinationStream,
): Logger {
  const opcoes = { level: nivel, hooks: { streamWrite: criarMascara(segredos) } };
  return destino ? pino(opcoes, destino) : pino(opcoes);
}

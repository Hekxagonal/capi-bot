import { PermissionFlagsBits as P } from 'discord.js';
import type { Capacidade, Estrutura, TipoCanal } from './estrutura';

interface Sobrescrita {
  permitir: bigint;
  negar: bigint;
}
/** Permission overwrites by role name. "todos" is @everyone. */
export type Acessos = Record<string, Sobrescrita>;

const TEXTO: Partial<Record<Capacidade, bigint>> = {
  ver: P.ViewChannel | P.ReadMessageHistory,
  escrever:
    P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads,
};

const BITS: Record<TipoCanal, Partial<Record<Capacidade, bigint>>> = {
  texto: TEXTO,
  anuncios: TEXTO,
  forum: TEXTO,
  voz: {
    ver: P.ViewChannel,
    conectar: P.Connect,
    falar: P.Speak,
    escrever: P.Connect | P.Speak | P.Stream | P.SendMessages,
  },
  // On a stage, "falar" means raising a hand: an organizer still accepts each speaker.
  palco: { ver: P.ViewChannel, conectar: P.Connect, falar: P.RequestToSpeak },
};

const unir = (bits: (bigint | undefined)[]) => bits.reduce<bigint>((a, b) => a | (b ?? 0n), 0n);

export function acessosDoCanal(tipo: TipoCanal, acesso: Estrutura['acessos'][string]): Acessos {
  const bits = BITS[tipo];
  const de = (capacidades: Capacidade[] = []) => unir(capacidades.map((c) => bits[c]));
  const { todos, ...cargos } = acesso;
  // @everyone only loses what is missing from the list; nothing beyond the defaults is granted.
  const acessos: Acessos = {
    todos: { permitir: 0n, negar: unir(Object.values(bits)) & ~de(todos) },
  };
  for (const [cargo, capacidades] of Object.entries(cargos)) {
    acessos[cargo] = { permitir: de(capacidades), negar: 0n };
  }
  return acessos;
}

export const acessosDaCategoria = (privada: boolean): Acessos => ({
  todos: { permitir: 0n, negar: privada ? P.ViewChannel : 0n },
});

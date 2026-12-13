export const NIVEIS_DE_PROGRAMACAO = {
  iniciante: 'Iniciante',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
} as const;
export type NivelDeProgramacao = keyof typeof NIVEIS_DE_PROGRAMACAO;
export const LISTA_DE_NIVEIS = Object.keys(NIVEIS_DE_PROGRAMACAO) as NivelDeProgramacao[];

/** The level each person chose in the bot's questionnaire. Only people still in the server. */
export interface NivelMembro {
  usuarioId: string;
  nome: string;
  nivel: NivelDeProgramacao;
  pontos: number;
  atualizadoEm: string;
}

export interface Niveis {
  porNivel: Record<NivelDeProgramacao, number>;
  total: number;
  pessoas: NivelMembro[];
}

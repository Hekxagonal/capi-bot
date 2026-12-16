/** The weekly digest of the news of Claude, as shown in the dashboard. */
export interface StatusAtualizacoes {
  /** False when the channel is not set: nothing is checked or posted. */
  ativo: boolean;
  /** When it is not up to date, the others say when the next try is. */
  situacao: 'atualizado' | 'hoje' | 'nesta_semana' | 'proxima_semana';
  /** The last check that worked, or null when there was none. */
  ultima: string | null;
  proxima: string;
}

export interface VerificacaoAtualizacoes {
  /** How many highlights went to the channel. Zero: nothing new, and nothing was posted. */
  destaques: number;
}

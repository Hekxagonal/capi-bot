export interface Sessao {
  usuario: { id: string; nome: string; avatar: string | null };
  /** false for read-only access (Moderação, when enabled). */
  podeEditar: boolean;
}

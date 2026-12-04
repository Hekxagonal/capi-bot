export interface Pagina<T> {
  total: number;
  porPagina: number;
  itens: T[];
}

export interface ItemAuditoria {
  id: number;
  criadoEm: string;
  autorId: string;
  autorNome: string;
  origem: 'discord' | 'painel' | 'script';
  acao: string;
  alvo: string;
  antes: unknown;
  depois: unknown;
}

export type PaginaAuditoria = Pagina<ItemAuditoria>;

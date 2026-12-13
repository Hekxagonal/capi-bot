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
  origem: 'discord' | 'painel' | 'script' | 'mcp';
  acao: string;
  alvo: string;
  antes: unknown;
  depois: unknown;
}

export type PaginaAuditoria = Pagina<ItemAuditoria>;

export interface ConteudoAtual {
  chave: string;
  texto: string;
  autorNome: string;
  criadoEm: string;
}

export interface VersaoConteudo extends ConteudoAtual {
  id: number;
}

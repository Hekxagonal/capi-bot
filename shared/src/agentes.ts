/** What an agent connected through MCP may do. "editar" includes "ler". */
export const ESCOPOS_AGENTE = { ler: 'painel:ler', editar: 'painel:editar' } as const;

/** Path of the MCP server, on the dashboard's address. */
export const CAMINHO_MCP = '/mcp';

export interface AgenteConectado {
  id: number;
  /** Name the app gave itself when it registered. Nobody checks it. */
  aplicativo: string;
  usuarioId: string;
  usuarioNome: string;
  podeEditar: boolean;
  criadoEm: string;
  ultimoUsoEm: string | null;
}

export interface Agentes {
  /** Address to type into the agent to connect it. */
  endereco: string;
  agentes: AgenteConectado[];
}

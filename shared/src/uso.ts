import type { Pagina } from './api';

export type StatusUso = 'em_andamento' | 'ok' | 'recusada' | 'erro';

export interface Uso {
  id: number;
  criadoEm: string;
  usuarioId: string;
  usuarioNome: string;
  modelo: string;
  status: StatusUso;
  entrada: number;
  saida: number;
  cacheLido: number;
  cacheEscrito: number;
  custoUsd: number;
}

export type PaginaUso = Pagina<Uso>;

export interface ResumoUso {
  custoHoje: number;
  custo7Dias: number;
  custo30Dias: number;
  tetoDiarioUsd: number;
  /** Share of prompt tokens served from cache in the last 30 days, from 0 to 1. */
  taxaCache: number;
  limitesAtingidos30Dias: number;
  perguntasPorDia: { dia: string; perguntas: number }[];
}

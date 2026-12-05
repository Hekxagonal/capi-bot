import { z } from 'zod';
import type { Pagina } from './api';

export const TIPOS_FILTRO = { termos: 'Lista de termos', regex: 'Expressão regular' } as const;
export const ACOES_FILTRO = {
  remover: 'Remover na hora',
  revisar: 'Mandar para revisão',
} as const;

/** How long each kind of occurrence stays in the database. */
export const RETENCAO_DIAS = { automatica: 30, revisao: 60 } as const;

/** Discord does not accept a timeout longer than 28 days. */
export const DURACOES_SUSPENSAO = {
  10: '10 minutos',
  60: '1 hora',
  1440: '1 dia',
  10080: '7 dias',
  40320: '28 dias',
} as const;

export const MAXIMO_REGEX = 300;

/** Same flags in the dashboard check and in the bot. */
export const FLAGS_REGEX = 'iu';

function regexValida(fonte: string) {
  try {
    new RegExp(fonte, FLAGS_REGEX);
    return true;
  } catch {
    return false;
  }
}

export const filtroSchema = z
  .object({
    id: z.number().int().positive().optional(),
    nome: z.string().trim().min(2).max(80),
    tipo: z.enum(['termos', 'regex']),
    termos: z.array(z.string().trim().min(1).max(60)).max(100),
    minimoTermos: z.number().int().min(1).max(10),
    padrao: z.string().max(MAXIMO_REGEX),
    acao: z.enum(['remover', 'revisar']),
    ativo: z.boolean(),
    /** Organização and Moderação are not checked by this filter. */
    ignorarEquipe: z.boolean(),
    /** What matched is masked before the message is stored, as with API keys. */
    sensivel: z.boolean(),
    /** Sent by DM when the message is removed. Empty: no DM. */
    mensagemAoAutor: z.string().trim().max(500),
  })
  .superRefine((f, ctx) => {
    if (f.tipo === 'termos') {
      if (f.termos.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['termos'], message: 'Informe pelo menos um termo' });
      } else if (f.minimoTermos > f.termos.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['minimoTermos'],
          message: 'Maior que o número de termos',
        });
      }
    } else if (!f.padrao.trim() || !regexValida(f.padrao)) {
      ctx.addIssue({ code: 'custom', path: ['padrao'], message: 'Expressão regular inválida' });
    }
  });

export type DadosFiltro = z.infer<typeof filtroSchema>;
export type Filtro = DadosFiltro & { id: number; criadoEm: string };

export const testarFiltrosSchema = z.object({ texto: z.string().min(1).max(4000) });

export interface ResultadoTeste {
  filtros: { id: number; nome: string; acao: AcaoFiltro }[];
  acao: AcaoFiltro | null;
}

export type AcaoFiltro = keyof typeof ACOES_FILTRO;

export const ABAS_OCORRENCIAS = ['revisao', 'removidas', 'resolvidas'] as const;
export type AbaOcorrencias = (typeof ABAS_OCORRENCIAS)[number];

export const motivoModeracaoSchema = z.string().trim().min(3).max(400);

export const acaoOcorrenciaSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('ignorar') }),
  z.object({ acao: z.literal('apagar') }),
  z.object({
    acao: z.literal('suspender'),
    duracaoMinutos: z
      .number()
      .int()
      .refine((m) => m in DURACOES_SUSPENSAO, 'Duração não permitida'),
    motivo: motivoModeracaoSchema,
  }),
  z.object({ acao: z.literal('banir'), motivo: motivoModeracaoSchema }),
]);

export type AcaoOcorrencia = z.infer<typeof acaoOcorrenciaSchema>;
export type TipoAcaoOcorrencia = AcaoOcorrencia['acao'];

export interface AcaoRegistrada {
  acao: TipoAcaoOcorrencia;
  autorNome: string;
  em: string;
  detalhe?: string;
}

export interface Ocorrencia {
  id: number;
  criadoEm: string;
  expiraEm: string;
  usuarioId: string;
  usuarioNome: string;
  canalId: string;
  canalNome: string;
  link: string;
  conteudo: string;
  filtros: string[];
  origem: 'automatica' | 'revisao';
  pendente: boolean;
  mensagemApagada: boolean;
  acoes: AcaoRegistrada[];
  /** All the occurrences of this person, including the ones already deleted by retention. */
  totalDoUsuario: number;
}

export type PaginaOcorrencias = Pagina<Ocorrencia>;

export interface ContagemUsuario {
  usuarioId: string;
  nome: string;
  total: number;
  removidas: number;
  revisoes: number;
  ultimaEm: string;
}

export interface ResumoModeracao {
  pendentes: number;
}

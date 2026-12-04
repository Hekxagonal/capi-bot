import { PermissionFlagsBits } from 'discord.js';
import { parse } from 'yaml';
import { z } from 'zod';

const nome = z.string().min(1).max(100);
const umOuVarios = <T extends z.ZodType>(item: T) =>
  z.union([item.transform((v) => [v]), z.array(item)]);

const PERMISSOES = Object.keys(PermissionFlagsBits) as (keyof typeof PermissionFlagsBits)[];
const CAPACIDADES = ['ver', 'escrever', 'conectar', 'falar'] as const;
const TIPOS_CANAL = ['texto', 'anuncios', 'forum', 'palco', 'voz'] as const;

const cargo = z.strictObject({
  nome,
  cor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  separado: z.boolean().default(false),
  permissoes: z.array(z.enum(PERMISSOES)),
});

const canal = z.strictObject({
  nome,
  tipo: z.enum(TIPOS_CANAL),
  acesso: z.string(),
  tags: z.array(z.string().min(1).max(20)).max(20).default([]),
});

const acao = umOuVarios(
  z.union([z.enum(['bloquear', 'castigo_10min']), z.strictObject({ alertar_em: nome })]),
);
const regraBase = { nome, acao, mensagem: z.string().max(150).optional() };
const automod = z.discriminatedUnion('tipo', [
  z.strictObject({ ...regraBase, tipo: z.literal('spam') }),
  z.strictObject({
    ...regraBase,
    tipo: z.literal('spam_de_mencoes'),
    limite: z.number().int().min(1).max(50),
  }),
  z.strictObject({
    ...regraBase,
    tipo: z.literal('lista_pronta'),
    listas: z.array(z.enum(['palavroes', 'ofensas', 'conteudo_sexual'])).min(1),
  }),
  z.strictObject({
    ...regraBase,
    tipo: z.literal('palavras'),
    regex: z.array(z.string().min(1).max(260)).min(1).max(10),
  }),
]);

const estruturaSchema = z
  .strictObject({
    servidor: z.strictObject({
      nivel_verificacao: z.enum(['baixo', 'medio', 'alto', 'muito_alto']),
      filtro_conteudo: z.literal('todos_os_membros'),
      notificacoes_padrao: z.enum(['so_mencoes', 'todas']),
      canal_regras: nome,
      canal_atualizacoes_comunidade: nome,
      descricao: z.string().trim().max(300),
    }),
    cargos: z.array(cargo).min(1),
    acessos: z.record(z.string(), z.record(z.string(), z.array(z.enum(CAPACIDADES)))),
    categorias: z.array(
      z.strictObject({ nome, privada: z.boolean().default(false), canais: z.array(canal) }),
    ),
    automod: z.array(automod),
    mensagens_fixas: z.record(nome, z.string().trim().min(1).max(2000)),
  })
  .superRefine((e, ctx) => {
    const erro = (message: string) => ctx.addIssue({ code: 'custom', message });
    const canais = e.categorias.flatMap((c) => c.canais);
    const cargos = e.cargos.map((c) => c.nome);
    const repetidos = (tipo: string, nomes: string[]) =>
      nomes
        .filter((n, i) => nomes.indexOf(n) !== i)
        .forEach((n) => erro(`${tipo} com nome repetido: ${n}`));

    repetidos('Cargo', cargos);
    repetidos(
      'Canal',
      canais.map((c) => c.nome),
    );
    repetidos(
      'Categoria',
      e.categorias.map((c) => c.nome),
    );
    repetidos(
      'Regra de AutoMod',
      e.automod.map((r) => r.nome),
    );
    for (const c of canais) {
      if (!(c.acesso in e.acessos)) erro(`Canal ${c.nome}: acesso "${c.acesso}" não existe`);
      if (c.tags.length && c.tipo !== 'forum') erro(`Canal ${c.nome}: só fórum tem tags`);
    }
    for (const [acesso, regras] of Object.entries(e.acessos)) {
      for (const c of Object.keys(regras)) {
        if (c !== 'todos' && !cargos.includes(c)) {
          erro(`Acesso ${acesso}: cargo "${c}" não existe`);
        }
      }
    }
    const citados = [
      e.servidor.canal_regras,
      e.servidor.canal_atualizacoes_comunidade,
      ...Object.keys(e.mensagens_fixas),
      ...e.automod.flatMap((r) =>
        r.acao.flatMap((a) => (typeof a === 'object' ? a.alertar_em : [])),
      ),
    ];
    for (const citado of citados) {
      if (!canais.some((c) => c.nome === citado && c.tipo === 'texto')) {
        erro(`Canal de texto "${citado}" não existe na estrutura`);
      }
    }
  });

export type Estrutura = z.infer<typeof estruturaSchema>;
export type RegraAutomod = Estrutura['automod'][number];
export type Capacidade = (typeof CAPACIDADES)[number];
export type TipoCanal = (typeof TIPOS_CANAL)[number];

export function lerEstrutura(yaml: string): Estrutura {
  const resultado = estruturaSchema.safeParse(parse(yaml));
  if (resultado.success) return resultado.data;
  throw new Error(
    `servidor.yaml inválido. Nada foi aplicado.\n${z.prettifyError(resultado.error)}`,
  );
}

import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { ConteudoAtual, VersaoConteudo } from '@cbb/shared';
import { and, desc, eq, inArray, max } from 'drizzle-orm';
import { estimarTokens } from '../claude/prompt';
import type { Banco } from '../db';
import { versoesConteudo as versoes } from '../db/schema';
import { caminhoServidor } from '../paths';
import type { Auditoria, Autor } from './auditoria';
import { ErroDeUso } from './erro';

export interface ConteudoPrompt {
  sistema: string;
  conhecimento: string;
}

const SISTEMA = 'sistema';
const BOAS_VINDAS = 'boas-vindas';
const CONHECIMENTO = 'conhecimento/';
// Keeps the fixed part of the prompt small, which is what every question pays for.
const MAXIMO_TOKENS_FIXOS = 15_000;

function arquivosIniciais(): Record<string, string> {
  const ler = (caminho: string) => readFileSync(caminhoServidor(caminho), 'utf8').trim();
  const conhecimento = readdirSync(caminhoServidor('knowledge')).filter((a) => a.endsWith('.md'));
  return {
    [SISTEMA]: ler('prompts/system.md'),
    [BOAS_VINDAS]: ler('prompts/boas-vindas.md'),
    ...Object.fromEntries(
      conhecimento.map((a) => [CONHECIMENTO + basename(a, '.md'), ler(`knowledge/${a}`)]),
    ),
  };
}

export function criarConteudo(
  db: Banco,
  auditoria: Auditoria,
  iniciais = arquivosIniciais(),
  agora = () => new Date(),
) {
  const inserir = (chave: string, texto: string, autorNome: string) =>
    db.insert(versoes).values({ chave, texto, autorNome, criadoEm: agora() }).run();

  function atuais() {
    const ultimas = db
      .select({ id: max(versoes.id) })
      .from(versoes)
      .groupBy(versoes.chave);
    return db
      .select()
      .from(versoes)
      .where(inArray(versoes.id, ultimas))
      .orderBy(versoes.chave)
      .all();
  }

  // The files are only the starting point: a key already in the database is never overwritten.
  const existentes = new Set(atuais().map((v) => v.chave));
  for (const [chave, texto] of Object.entries(iniciais)) {
    if (!existentes.has(chave)) inserir(chave, texto, 'arquivo inicial');
  }

  const paraPrompt = (lista: { chave: string; texto: string }[]): ConteudoPrompt => ({
    sistema: lista.find((v) => v.chave === SISTEMA)?.texto ?? '',
    conhecimento: lista
      .filter((v) => v.chave.startsWith(CONHECIMENTO))
      .map((v) => v.texto)
      .join('\n\n'),
  });

  function salvar(chave: string, texto: string, autor: Autor, acao = 'Editou conteúdo') {
    const lista = atuais();
    const atual = lista.find((v) => v.chave === chave);
    if (!atual) throw new ErroDeUso('Esse conteúdo não existe.');
    if (atual.texto === texto) return;
    const { sistema, conhecimento } = paraPrompt(
      lista.map((v) => (v.chave === chave ? { chave, texto } : v)),
    );
    if (estimarTokens(sistema + conhecimento) > MAXIMO_TOKENS_FIXOS) {
      throw new ErroDeUso(
        'Texto longo demais: o prompt e a base de conhecimento juntos encareceriam cada pergunta. Resuma antes de salvar.',
      );
    }
    inserir(chave, texto, autor.nome);
    auditoria.registrar(autor, { acao, alvo: chave, antes: atual.texto, depois: texto });
  }

  return {
    listar: (): ConteudoAtual[] =>
      atuais().map(({ chave, texto, autorNome, criadoEm }) => ({
        chave,
        texto,
        autorNome,
        criadoEm: criadoEm.toISOString(),
      })),
    paraPrompt: () => paraPrompt(atuais()),
    boasVindas: () => atuais().find((v) => v.chave === BOAS_VINDAS)?.texto ?? '',
    salvar,

    versoes: (chave: string): VersaoConteudo[] =>
      db
        .select()
        .from(versoes)
        .where(eq(versoes.chave, chave))
        .orderBy(desc(versoes.id))
        .limit(50)
        .all()
        .map((v) => ({ ...v, criadoEm: v.criadoEm.toISOString() })),

    /** Going back creates a new version, so nothing is ever lost. */
    restaurar(chave: string, id: number, autor: Autor) {
      const versao = db
        .select()
        .from(versoes)
        .where(and(eq(versoes.id, id), eq(versoes.chave, chave)))
        .get();
      if (!versao) throw new ErroDeUso('Essa versão não existe.');
      salvar(chave, versao.texto, autor, 'Restaurou conteúdo');
    },
  };
}

export type Conteudo = ReturnType<typeof criarConteudo>;

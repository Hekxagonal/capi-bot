import { isDeepStrictEqual } from 'node:util';
import { PermissionsBitField } from 'discord.js';
import type { Estrutura, RegraAutomod, TipoCanal } from './estrutura';
import { acessosDaCategoria, acessosDoCanal, type Acessos } from './permissoes';

interface Cargo {
  nome: string;
  cor: number;
  separado: boolean;
  permissoes: bigint;
}

export interface Canal {
  nome: string;
  tipo: TipoCanal | 'categoria';
  categoria: string | null;
  acessos: Acessos;
  tags: string[];
}

interface ConfigServidor {
  nivelVerificacao: string;
  filtroConteudo: string;
  notificacoes: string;
}

interface ConfigComunidade {
  descricao: string;
  canalRegras: string;
  canalAtualizacoes: string;
}

/** Everything the plan needs to know about the server. Lists follow the order shown in Discord. */
export interface Estado {
  nome: string;
  config: ConfigServidor;
  /** null while Community mode is off. */
  comunidade: ConfigComunidade | null;
  cargos: (Cargo & { id: string })[];
  canais: (Canal & { id: string })[];
  automod: (RegraAutomod & { id: string })[];
  mensagens: Record<string, { id: string; texto: string }>;
  cargosAcimaDoBot: string[];
}

type Mudanca =
  | { tipo: 'servidor'; config: ConfigServidor }
  | { tipo: 'comunidade'; config: ConfigComunidade }
  | { tipo: 'cargo'; cargo: Cargo }
  | { tipo: 'ordem-cargos'; nomes: string[] }
  | { tipo: 'canal'; canal: Canal }
  | { tipo: 'ordem-canais'; categoria: string | null; nomes: string[] }
  | { tipo: 'automod'; regra: RegraAutomod }
  | { tipo: 'mensagem'; canal: string; texto: string };

export type Passo = Mudanca & {
  situacao: 'criar' | 'atualizar' | 'manter';
  /** Set when the item already exists. */
  id?: string;
  titulo: string;
  diferencas: string[];
};

const UNICOS_POR_SERVIDOR = ['spam', 'spam_de_mencoes', 'lista_pronta'];
const TIPOS_DE_COMUNIDADE = ['anuncios', 'forum', 'palco'];

const familia = (tipo: Canal['tipo']) => (tipo === 'anuncios' ? 'texto' : tipo);

const nomesDePermissoes = (bits: bigint) =>
  new PermissionsBitField(bits).toArray().join(', ') || 'nenhuma';

const novo = (titulo: string): Pick<Passo, 'situacao' | 'titulo' | 'diferencas'> => ({
  titulo,
  diferencas: [],
  situacao: 'criar',
});

const existente = (titulo: string, id: string, diferencas: string[]) => ({
  id,
  titulo,
  diferencas,
  situacao: diferencas.length ? ('atualizar' as const) : ('manter' as const),
});

function compararConfig<T extends object>(titulo: string, desejada: T, atual: T | null) {
  if (!atual) return novo(titulo);
  const diferencas = (Object.keys(desejada) as (keyof T & string)[])
    .filter((k) => desejada[k] !== atual[k])
    .map((k) => `${k}: ${String(atual[k])} → ${String(desejada[k])}`);
  return existente(titulo, 'servidor', diferencas);
}

/** New items always enter in order; reordering what already existed needs --atualizar. */
function compararOrdem(titulo: string, desejados: string[], atuais: string[]) {
  const presentes = desejados.filter((n) => atuais.includes(n));
  const ordemAtual = atuais.filter((n) => desejados.includes(n));
  if (!isDeepStrictEqual(presentes, ordemAtual)) return existente(titulo, 'ordem', ['posição']);
  return presentes.length < desejados.length ? novo(titulo) : existente(titulo, 'ordem', []);
}

function diferencasDeAcesso(desejado: Acessos, atual: Acessos): string[] {
  return Object.entries(desejado)
    .filter(([cargo, d]) => {
      const a = atual[cargo] ?? { permitir: 0n, negar: 0n };
      return a.permitir !== d.permitir || a.negar !== d.negar;
    })
    .map(([cargo]) => `permissões de ${cargo}`);
}

/** Comparable form that ignores list order and missing optional fields. */
function normalizarRegra(regra: RegraAutomod) {
  return Object.fromEntries(
    Object.entries(regra)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, Array.isArray(v) ? v.map((i) => JSON.stringify(i)).sort() : v]),
  );
}

function canaisDesejados(estrutura: Estrutura): Canal[] {
  return estrutura.categorias.flatMap((categoria): Canal[] => [
    {
      nome: categoria.nome,
      tipo: 'categoria',
      categoria: null,
      acessos: acessosDaCategoria(categoria.privada),
      tags: [],
    },
    ...categoria.canais.map((c) => ({
      nome: c.nome,
      tipo: c.tipo,
      categoria: categoria.nome,
      acessos: acessosDoCanal(c.tipo, estrutura.acessos[c.acesso] ?? {}),
      tags: c.tags,
    })),
  ]);
}

function planejarServidor({ servidor }: Estrutura, estado: Estado): Passo {
  const config: ConfigServidor = {
    nivelVerificacao: servidor.nivel_verificacao,
    filtroConteudo: servidor.filtro_conteudo,
    notificacoes: servidor.notificacoes_padrao,
  };
  const plano = compararConfig('Configurações do servidor', config, estado.config);
  // With Community still off this is the first setup, so there is nothing to preserve.
  const primeiraVez = !estado.comunidade && plano.situacao === 'atualizar';
  return { tipo: 'servidor', config, ...plano, ...(primeiraVez ? { situacao: 'criar' } : {}) };
}

function planejarComunidade({ servidor }: Estrutura, estado: Estado): Passo {
  const config: ConfigComunidade = {
    descricao: servidor.descricao,
    canalRegras: servidor.canal_regras,
    canalAtualizacoes: servidor.canal_atualizacoes_comunidade,
  };
  return {
    tipo: 'comunidade',
    config,
    ...compararConfig('Modo Comunidade', config, estado.comunidade),
  };
}

function planejarCargos(estrutura: Estrutura, estado: Estado): Passo[] {
  const cargos = estrutura.cargos.map((c): Passo => {
    const cargo: Cargo = {
      nome: c.nome,
      cor: c.cor ? parseInt(c.cor.slice(1), 16) : 0,
      separado: c.separado,
      permissoes: new PermissionsBitField(c.permissoes).bitfield,
    };
    const titulo = `Cargo ${c.nome}`;
    const atual = estado.cargos.find((a) => a.nome === c.nome);
    if (!atual) return { tipo: 'cargo', cargo, ...novo(titulo) };
    const diferencas: string[] = [];
    if (atual.cor !== cargo.cor) diferencas.push('cor');
    if (atual.separado !== cargo.separado) diferencas.push('exibição separada');
    if (atual.permissoes !== cargo.permissoes) {
      const [de, para] = [atual.permissoes, cargo.permissoes].map(nomesDePermissoes);
      diferencas.push(`permissões: ${de} → ${para}`);
    }
    return { tipo: 'cargo', cargo, ...existente(titulo, atual.id, diferencas) };
  });
  const nomes = estrutura.cargos.map((c) => c.nome);
  const atuais = estado.cargos.map((c) => c.nome);
  return [
    ...cargos,
    { tipo: 'ordem-cargos', nomes, ...compararOrdem('Ordem dos cargos', nomes, atuais) },
  ];
}

function planejarCanais(desejados: Canal[], estado: Estado): (Passo & { tipo: 'canal' })[] {
  return desejados.map((canal) => {
    const titulo = `${canal.tipo === 'categoria' ? 'Categoria' : 'Canal'} ${canal.nome}`;
    const atual = estado.canais.find(
      (a) => a.nome === canal.nome && familia(a.tipo) === familia(canal.tipo),
    );
    if (!atual) return { tipo: 'canal', canal, ...novo(titulo) };
    const diferencas = diferencasDeAcesso(canal.acessos, atual.acessos);
    if (atual.tipo !== canal.tipo) diferencas.push(`tipo: ${atual.tipo} → ${canal.tipo}`);
    if (atual.categoria !== canal.categoria) diferencas.push(`categoria: ${canal.categoria}`);
    const tags = canal.tags.filter((t) => !atual.tags.includes(t));
    if (tags.length) diferencas.push(`tags novas: ${tags.join(', ')}`);
    return { tipo: 'canal', canal, ...existente(titulo, atual.id, diferencas) };
  });
}

function planejarOrdemDosCanais(desejados: Canal[], estado: Estado): Passo[] {
  const categorias = desejados.filter((c) => c.tipo === 'categoria').map((c) => c.nome);
  return [null, ...categorias].map((categoria) => {
    const nomesEm = (lista: Canal[]) =>
      lista
        .filter((c) => (categoria ? c.categoria === categoria : c.tipo === 'categoria'))
        .map((c) => c.nome);
    const nomes = nomesEm(desejados);
    const titulo = categoria ? `Ordem dos canais de ${categoria}` : 'Ordem das categorias';
    return {
      tipo: 'ordem-canais',
      categoria,
      nomes,
      ...compararOrdem(titulo, nomes, nomesEm(estado.canais)),
    };
  });
}

function planejarAutomod(estrutura: Estrutura, estado: Estado): Passo[] {
  return estrutura.automod.map((regra) => {
    const titulo = `AutoMod ${regra.nome}`;
    const mesmoTipo = estado.automod.filter((a) => a.tipo === regra.tipo);
    const atual =
      mesmoTipo.find((a) => a.nome === regra.nome) ??
      (UNICOS_POR_SERVIDOR.includes(regra.tipo) ? mesmoTipo[0] : undefined);
    if (!atual) return { tipo: 'automod', regra, ...novo(titulo) };
    const { id, ...semId } = atual;
    const igual = isDeepStrictEqual(normalizarRegra(semId), normalizarRegra(regra));
    return { tipo: 'automod', regra, ...existente(titulo, id, igual ? [] : ['regra']) };
  });
}

function planejarMensagens(estrutura: Estrutura, estado: Estado): Passo[] {
  return Object.entries(estrutura.mensagens_fixas).map(([canal, texto]) => {
    const titulo = `Mensagem fixa em ${canal}`;
    const atual = estado.mensagens[canal];
    if (!atual) return { tipo: 'mensagem', canal, texto, ...novo(titulo) };
    const diferencas = atual.texto === texto ? [] : ['texto'];
    return { tipo: 'mensagem', canal, texto, ...existente(titulo, atual.id, diferencas) };
  });
}

/** Compares the file with the server. Pure: it never calls Discord and never plans a removal. */
export function planejar(estrutura: Estrutura, estado: Estado): Passo[] {
  const desejados = canaisDesejados(estrutura);
  const canais = planejarCanais(desejados, estado);
  const exigeComunidade = (p: (typeof canais)[number]) =>
    TIPOS_DE_COMUNIDADE.includes(p.canal.tipo);
  return [
    planejarServidor(estrutura, estado),
    ...planejarCargos(estrutura, estado),
    ...canais.filter((p) => !exigeComunidade(p)),
    planejarComunidade(estrutura, estado),
    ...canais.filter(exigeComunidade),
    ...planejarOrdemDosCanais(desejados, estado),
    ...planejarAutomod(estrutura, estado),
    ...planejarMensagens(estrutura, estado),
  ];
}

export const passosParaAplicar = (passos: Passo[], atualizar: boolean) =>
  passos.filter((p) => p.situacao === 'criar' || (atualizar && p.situacao === 'atualizar'));

export interface Servidor {
  lerEstado(): Promise<Estado>;
  executar(passo: Passo): Promise<void>;
}

/** One failure does not stop the rest: running again later completes what is missing. */
export async function aplicar(
  passos: Passo[],
  servidor: Servidor,
  aoTerminar: (passo: Passo, erro?: unknown) => void,
) {
  for (const passo of passos) {
    try {
      await servidor.executar(passo);
      aoTerminar(passo);
    } catch (erro) {
      aoTerminar(passo, erro);
    }
  }
}

/** Puts `desejados` in order using only the slots they already occupy, so other items stay put. */
export function reordenar(atuais: string[], desejados: string[]): string[] {
  const fila = desejados.filter((d) => atuais.includes(d));
  return atuais.map((item) => (desejados.includes(item) ? (fila.shift() ?? item) : item));
}

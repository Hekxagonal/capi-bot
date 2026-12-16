import { citarPrompt, type DadosSelo } from '@cbb/shared';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { montarAplicacao } from '../src/app';
import { criarFerramentas } from '../src/claude/ferramentas';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { selos, selosArtes } from '../src/db/schema';
import { criarAcervo } from '../src/services/acervo';
import { envValido } from './ambiente';

const SITE = 'https://exemplo.com';
const autor = { id: '1', nome: 'Ana', origem: 'painel' as const };
const contexto = { usuario: 'ana.dev', mencionados: ['bia.dev'] };

const documentacao = { buscar: vi.fn(), abrir: vi.fn() };
const novidades = { ver: vi.fn(), recentes: vi.fn() };
const warn = vi.fn();

function preparar() {
  const db = abrirBanco(':memory:');
  const app = montarAplicacao(
    lerAmbiente({ ...envValido, SITE_URL: SITE }),
    db,
    pino({ enabled: false }),
    {
      buscarCargos: async () => null,
      avisar: () => {},
      agenda: {} as never,
      moderacao: {} as never,
      membros: {} as never,
      publicarAtualizacao: async () => {},
    },
  );
  const ferramentas = criarFerramentas({
    acervo: criarAcervo({ db, site: SITE }),
    selos: app.selos,
    documentacao,
    novidades,
    site: SITE,
    logger: { warn },
  });
  const usar = async (nome: string, entrada: unknown) => {
    const { texto, achados } = await ferramentas(nome, entrada, contexto);
    return { achados, dados: JSON.parse(texto) };
  };
  const artigo = (titulo: string, extra: object = {}, publicar = true) => {
    const { id } = app.blog.criar(
      { titulo, slug: '', resumo: '', conteudo: 'Texto.', tags: [], capaId: null, ...extra },
      autor,
    );
    if (publicar) app.blog.publicar(id, autor);
  };
  const prompt = (titulo: string, extra: object = {}, publicar = true) => {
    const { id } = app.prompts.criar(
      { titulo, slug: '', descricao: '', texto: 'Faça.', tags: [], ...extra },
      autor,
    );
    if (publicar) app.prompts.publicar(id, autor);
  };
  let emitidos = 0;
  const selo = (dados: Partial<DadosSelo>) => {
    const base = { criadoEm: new Date(), autorId: '1', autorNome: 'Ana' };
    const arte = db
      .insert(selosArtes)
      .values({ ...base, tipo: 'expert', dados: Buffer.alloc(0), ajustes: {} as never })
      .returning()
      .get();
    const codigo = String(++emitidos).padStart(12, '0');
    db.insert(selos)
      .values({
        ...base,
        atualizadoEm: new Date(),
        codigo,
        tipo: 'expert',
        nome: 'Alguém',
        github: '',
        discord: '',
        arteId: arte.id,
        assinaturaPequeno: codigo,
        assinaturaGrande: codigo,
        ...dados,
      })
      .run();
  };
  return { usar, artigo, prompt, selo };
}

describe('busca de conteúdo', () => {
  it('acha por título, tag e resumo, sem acento e com outra terminação, com o link do site', async () => {
    const { usar, artigo, prompt } = preparar();
    artigo('Criando agentes', { resumo: 'Do zero' });
    prompt('Revisor de código', { tags: ['Qualidade'] });
    const nomes = async (termos: string, tipo?: string) =>
      (await usar('buscar_conteudo', { termos, tipo })).dados.resultados.map(
        (r: { titulo: string }) => r.titulo,
      );
    expect(await nomes('agente')).toEqual(['Criando agentes']);
    expect(await nomes('revisar codigo')).toEqual(['Revisor de código']);
    expect(await nomes('QUALIDADE')).toEqual(['Revisor de código']);
    expect((await nomes('agente código')).sort()).toEqual(['Criando agentes', 'Revisor de código']);
    expect(await nomes('agente código', 'artigo')).toEqual(['Criando agentes']);
    const { dados } = await usar('buscar_conteudo', { termos: 'revisor' });
    expect(dados.resultados[0].link).toBe(`${SITE}/prompts/revisor-de-codigo`);
    expect(dados.resultados[0]).not.toHaveProperty('texto');
  });

  it('põe primeiro o que tem a palavra no título e devolve até 5', async () => {
    const { usar, artigo } = preparar();
    for (let i = 0; i < 6; i++) artigo(`Texto ${i}`, { conteudo: 'Fala de MCP no meio.' });
    artigo('Guia de MCP');
    const { dados, achados } = await usar('buscar_conteudo', { termos: 'mcp' });
    expect(achados).toBe(5);
    expect(dados.resultados[0].titulo).toBe('Guia de MCP');
  });

  it('nunca mostra rascunhos, nem na busca, nem nos assuntos, nem ao abrir', async () => {
    const { usar, artigo, prompt } = preparar();
    artigo('Segredo do lançamento', { tags: ['Oculto'] }, false);
    prompt('Segredo da casa', { tags: ['Oculto'] }, false);
    const busca = await usar('buscar_conteudo', { termos: 'segredo' });
    expect(busca).toMatchObject({ achados: 0, dados: { resultados: [], assuntos: [] } });
    for (const [tipo, slug] of [
      ['artigo', 'segredo-do-lancamento'],
      ['prompt', 'segredo-da-casa'],
    ]) {
      expect((await usar('abrir_conteudo', { tipo, slug })).achados).toBe(0);
    }
  });

  it('sem resultado, conta que assuntos existem; palavras vazias não acham nada', async () => {
    const { usar, artigo } = preparar();
    artigo('Guia de MCP para o blog', { tags: ['MCP'] });
    expect((await usar('buscar_conteudo', { termos: 'kubernetes' })).dados.assuntos).toEqual([
      'MCP',
    ]);
    expect((await usar('buscar_conteudo', { termos: 'um artigo do blog para' })).achados).toBe(0);
  });

  it('sem termos, lista os mais recentes e onde ver todos', async () => {
    const { usar, artigo, prompt } = preparar();
    artigo('Guia de MCP');
    prompt('Revisor');
    const { dados, achados } = await usar('buscar_conteudo', { tipo: 'prompt' });
    expect(achados).toBe(1);
    expect(dados.listasCompletas).toEqual({ prompts: `${SITE}/prompts` });
    expect((await usar('buscar_conteudo', {})).achados).toBe(2);
  });

  it('abre o texto, corta o que é longo demais e traz os prompts citados', async () => {
    const { usar, artigo } = preparar();
    artigo('Com prompt', { conteudo: `${citarPrompt('revisor', '')}\n${'a'.repeat(20_000)}` });
    const { dados } = await usar('abrir_conteudo', { tipo: 'artigo', slug: 'com-prompt' });
    expect(dados).toMatchObject({ cortado: true, promptsCitados: [`${SITE}/prompts/revisor`] });
    expect(dados.texto).toHaveLength(12_000);
  });
});

describe('consulta de selos', () => {
  const nomes = (r: { dados: { selos: { nome: string }[] } }) => r.dados.selos.map((s) => s.nome);

  it('"eu tenho selo?" usa a conta de quem perguntou, nunca o que o modelo escreveu', async () => {
    const { usar, selo } = preparar();
    selo({ nome: 'Ana', discord: 'Ana.Dev' });
    selo({ nome: 'Bia', discord: 'bia.dev' });
    expect(
      nomes(await usar('consultar_selo', { quem: 'quem_perguntou', valor: 'bia.dev' })),
    ).toEqual(['Ana']);
  });

  it('o usuário tem que ser igual, e uma menção só vale para o Discord', async () => {
    const { usar, selo } = preparar();
    selo({ nome: 'Outra pessoa', github: 'bia.dev' });
    selo({ nome: 'Parecida', discord: 'bia.dev2' });
    expect((await usar('consultar_selo', { quem: 'usuario', valor: '@bia.dev' })).achados).toBe(0);
    selo({ nome: 'Bia', discord: 'bia.dev' });
    expect(nomes(await usar('consultar_selo', { quem: 'usuario', valor: '@bia.dev' }))).toEqual([
      'Bia',
    ]);
  });

  it('sem rede, procura em todas e diz onde achou; aceita links', async () => {
    const { usar, selo } = preparar();
    selo({ nome: 'Zé', github: 'ze-silva', linkedin: 'ze-linkedin' });
    const achado = await usar('consultar_selo', { quem: 'usuario', valor: 'ze-silva' });
    expect(achado.dados.selos[0]).toMatchObject({
      coincide: 'usuário do GitHub',
      pagina: `${SITE}/selo/000000000001`,
    });
    for (const [valor, achados] of [
      ['https://github.com/ze-silva', 1],
      ['https://www.linkedin.com/in/ze-linkedin/', 1],
      ['ze', 0],
    ]) {
      expect((await usar('consultar_selo', { quem: 'usuario', valor })).achados).toBe(achados);
    }
    const errada = { quem: 'usuario', valor: 'ze-silva', rede: 'linkedin' };
    expect((await usar('consultar_selo', errada)).achados).toBe(0);
  });

  it('acha projetos pelo dono e pelo nome', async () => {
    const { usar, selo } = preparar();
    selo({ tipo: 'projeto', nome: 'Automação Já', github: 'ze/app' });
    expect(
      (await usar('consultar_selo', { quem: 'usuario', valor: 'ze' })).dados.selos[0].coincide,
    ).toBe('dono do projeto no GitHub');
    expect((await usar('consultar_selo', { quem: 'nome', valor: 'automacao ja' })).achados).toBe(1);
  });

  it('pelo nome, só com palavras inteiras e com aviso de que pode ser outra pessoa', async () => {
    const { usar, selo } = preparar();
    selo({ nome: 'Mariana Souza', github: 'mari' });
    expect((await usar('consultar_selo', { quem: 'nome', valor: 'ana' })).achados).toBe(0);
    const achado = await usar('consultar_selo', { quem: 'nome', valor: 'Mariana' });
    expect(achado.dados.aviso).toContain('outra pessoa');
  });

  it('sem achar, manda conferir a lista em vez de negar', async () => {
    const { usar } = preparar();
    const { dados } = await usar('consultar_selo', { quem: 'quem_perguntou' });
    expect(dados).toMatchObject({ procurado: 'ana.dev', selos: [], lista: `${SITE}/selos` });
    expect(dados.aviso).toContain('nunca que a pessoa não tem');
  });
});

it('recusa ferramentas que não existem e entradas erradas sem quebrar', async () => {
  const { usar } = preparar();
  expect((await usar('apagar_canal', {})).achados).toBeNull();
  expect((await usar('toString', {})).achados).toBeNull();
  expect((await usar('buscar_conteudo', { termos: 7 })).achados).toBeNull();
  expect((await usar('consultar_selo', { quem: 'usuario' })).achados).toBeNull();
});

describe('fontes oficiais', () => {
  it('passa a busca, a página e as novidades ao modelo, com a data de hoje', async () => {
    const { usar } = preparar();
    documentacao.buscar.mockResolvedValue([{ titulo: 'Hooks', link: 'l', trecho: 't' }]);
    novidades.ver.mockResolvedValue({ novidades: [], desde: '2026-12-09' });
    const busca = await usar('buscar_documentacao', { area: 'claude_code', termos: 'hooks' });
    expect(busca).toMatchObject({ achados: 1, dados: { paginas: [{ titulo: 'Hooks' }] } });
    expect(busca.dados).not.toHaveProperty('daComunidade');
    const { dados, achados } = await usar('ver_novidades', { fonte: 'geral', versao: 'v2.1.300' });
    expect(novidades.ver).toHaveBeenCalledWith('claude_code', { versao: '2.1.300' });
    expect(achados).toBe(0);
    expect(dados.hoje).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dados.aviso).toContain('desde');
  });

  it('traz junto até 2 conteúdos da comunidade sobre o mesmo assunto, só os publicados', async () => {
    const { usar, artigo } = preparar();
    documentacao.buscar.mockResolvedValue([]);
    artigo('Segredo dos ganchos', {}, false);
    for (const n of [1, 2, 3]) artigo(`Ganchos ${n}`);
    const { dados, achados } = await usar('buscar_documentacao', {
      area: 'claude_code',
      termos: 'hooks',
      termosEmPortugues: 'ganchos',
    });
    expect(achados).toBe(0);
    expect(dados.daComunidade).toHaveLength(2);
    expect(JSON.stringify(dados)).not.toContain('Segredo');
  });

  it('quando a fonte falha, avisa o modelo e o log, sem derrubar a pergunta', async () => {
    const { usar } = preparar();
    documentacao.buscar.mockRejectedValue(new Error('tempo esgotado'));
    const { dados, achados } = await usar('buscar_documentacao', { area: 'api', termos: 'preço' });
    expect(achados).toBeNull();
    expect(dados.aviso).toContain('não conseguiu conferir');
    expect(JSON.stringify(dados)).not.toContain('tempo esgotado');
    expect(warn).toHaveBeenCalledOnce();
  });
});

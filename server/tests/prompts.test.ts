import {
  citarPrompt,
  type DadosPrompt,
  type Prompt,
  type PromptPublico,
  type ResumoPrompt,
} from '@cbb/shared';
import { existsSync } from 'node:fs';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { caminhoServidor } from '../src/paths';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const logger = pino({ enabled: false });
const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };

const prompt = (dados: Partial<DadosPrompt> = {}): DadosPrompt => ({
  titulo: 'Revisor de código',
  slug: '',
  descricao: 'Revisa um trecho e aponta erros',
  texto: 'Revise o código abaixo.\n\nSeja direto.',
  tags: ['Código'],
  ...dados,
});

async function preparar(extra: object = {}) {
  const env = lerAmbiente({ ...envValido, ...extra });
  const cargos: Record<string, string[]> = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao] };
  const app = montarAplicacao(env, abrirBanco(':memory:'), logger, {
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar: () => {},
    agenda: {} as never,
    moderacao: {} as never,
    membros: {} as never,
    publicarAtualizacao: async () => {},
  });
  const servidor = await criarServidorWeb(app, env, logger);
  const pedir = (
    method: 'GET' | 'PUT' | 'POST' | 'DELETE',
    url: string,
    quem?: string,
    payload?: object,
  ) =>
    servidor.inject({
      method,
      url,
      payload,
      cookies: quem
        ? {
            sessao: servidor.encodeSecureSession(
              servidor.createSecureSession({ usuario: { id: quem, nome: 'Ana', avatar: null } }),
            ),
          }
        : {},
      headers: { origin: envValido.PUBLIC_URL },
    });
  const publicado = (dados: Partial<DadosPrompt> = {}) =>
    app.prompts.publicar(app.prompts.criar(prompt(dados), autor).id, autor);
  return { app, servidor, pedir, publicado };
}

describe('biblioteca pública de prompts', () => {
  it('mostra só os publicados, do mais novo ao mais antigo, e o texto só no detalhe', async () => {
    const { app, pedir, publicado } = await preparar();
    const rascunho = app.prompts.criar(prompt({ titulo: 'Rascunho secreto' }), autor);
    publicado({ titulo: 'Primeiro' });
    publicado({ titulo: 'Segundo' });
    const lista = (await pedir('GET', '/api/publico/prompts')).json<ResumoPrompt[]>();
    expect(lista.map((p) => p.titulo)).toEqual(['Segundo', 'Primeiro']);
    expect(lista[0]).not.toHaveProperty('texto');
    const detalhe = await pedir('GET', '/api/publico/prompts/primeiro');
    expect(detalhe.json<Prompt>().texto).toBe(prompt().texto);
    for (const slug of [rascunho.slug, 'nao-existe', 'Inválido!']) {
      const url = `/api/publico/prompts/${encodeURIComponent(slug)}`;
      expect((await pedir('GET', url)).statusCode).toBe(404);
    }
  });

  it('voltar para rascunho tira do site, e publicar de novo mantém a data', async () => {
    const { app, pedir, publicado } = await preparar();
    const { id, slug, publicadoEm } = publicado();
    app.prompts.despublicar(id, autor);
    expect((await pedir('GET', `/api/publico/prompts/${slug}`)).statusCode).toBe(404);
    expect(app.prompts.publicar(id, autor).publicadoEm).toBe(publicadoEm);
  });
});

describe('artigos que citam um prompt', () => {
  it('a página do prompt mostra só os publicados que citam esse prompt', async () => {
    const { app, pedir, publicado } = await preparar();
    const { slug } = publicado();
    const artigo = (titulo: string, conteudo: string) =>
      app.blog.criar({ titulo, slug: '', resumo: '', conteudo, tags: [], capaId: null }, autor);
    for (const [titulo, conteudo] of [
      ['Cita', citarPrompt(slug)],
      ['Cita com trecho', citarPrompt(slug, 'Seja direto.')],
      ['Cita outro de nome parecido', citarPrompt(`${slug}-dois`)],
      ['Só fala dele', `O prompt:${slug} é bom.`],
    ] as const) {
      app.blog.publicar(artigo(titulo, conteudo).id, autor);
    }
    artigo('Rascunho secreto', citarPrompt(slug));
    const { artigos } = (await pedir('GET', `/api/publico/prompts/${slug}`)).json<PromptPublico>();
    expect(artigos).toEqual([
      { titulo: 'Cita com trecho', slug: 'cita-com-trecho' },
      { titulo: 'Cita', slug: 'cita' },
    ]);
  });
});

describe('prompts no painel', () => {
  it('cria, edita, publica e exclui, tudo na auditoria', async () => {
    const { app, pedir } = await preparar();
    const criado = await pedir('POST', '/api/prompts', ORG, prompt({ tags: ['MCP', 'mcp'] }));
    expect(criado.statusCode).toBe(200);
    const { id, slug, status, tags } = criado.json<Prompt>();
    expect({ slug, status }).toEqual({ slug: 'revisor-de-codigo', status: 'rascunho' });
    expect(tags).toEqual([{ nome: 'MCP', slug: 'mcp' }]);

    const editado = await pedir('PUT', `/api/prompts/${id}`, ORG, prompt({ slug: 'revisor' }));
    expect(editado.json<Prompt>().slug).toBe('revisor');
    const publicado = await pedir('POST', `/api/prompts/${id}/publicar`, ORG);
    expect(publicado.json<Prompt>().status).toBe('publicado');
    expect((await pedir('DELETE', `/api/prompts/${id}`, ORG)).statusCode).toBe(204);
    expect((await pedir('GET', '/api/prompts', ORG)).json()).toEqual([]);

    const registros = app.auditoria.listar(1).itens;
    expect(registros.map((r) => r.acao)).toEqual([
      'Excluiu prompt',
      'Publicou prompt',
      'Editou prompt',
      'Criou prompt',
    ]);
    // A deleted prompt can be recovered from the audit log.
    expect(registros[0]!.antes).toMatchObject({ texto: prompt().texto });
  });

  it('recusa endereço repetido, texto longo demais e publicar sem texto', async () => {
    const { app, pedir, publicado } = await preparar();
    const { id } = publicado();
    const criar = (dados: Partial<DadosPrompt>) =>
      pedir('POST', '/api/prompts', ORG, prompt(dados));
    const repetido = await criar({});
    expect(repetido.statusCode).toBe(400);
    expect(repetido.json<{ erro: string }>().erro).toContain('revisor-de-codigo');
    expect((await criar({ titulo: 'Longo', texto: 'a'.repeat(10_001) })).statusCode).toBe(400);
    const vazio = app.prompts.criar(prompt({ titulo: 'Vazio', texto: ' ' }), autor);
    expect((await pedir('POST', `/api/prompts/${vazio.id}/publicar`, ORG)).statusCode).toBe(400);
    const esvaziar = await pedir('PUT', `/api/prompts/${id}`, ORG, prompt({ texto: '' }));
    expect(esvaziar.statusCode).toBe(400);
  });

  it('a Moderação não altera, e sem login não se vê nada do painel', async () => {
    const { app, pedir, publicado } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const { id } = publicado();
    expect((await pedir('GET', `/api/prompts/${id}`, MOD)).statusCode).toBe(200);
    for (const [metodo, url] of [
      ['POST', '/api/prompts'],
      ['PUT', `/api/prompts/${id}`],
      ['POST', `/api/prompts/${id}/despublicar`],
      ['DELETE', `/api/prompts/${id}`],
    ] as const) {
      expect((await pedir(metodo, url, MOD, prompt())).statusCode).toBe(403);
    }
    expect((await pedir('GET', '/api/prompts')).statusCode).toBe(401);
    expect(app.prompts.obter(id).status).toBe('publicado');
  });
});

// The page only exists after "npm run build" in web.
describe.skipIf(!existsSync(caminhoServidor('../web/dist')))('prévia do prompt', () => {
  it('leva o título e a descrição, e não conta nada de um rascunho', async () => {
    const { app, servidor, publicado } = await preparar({ SITE_URL: 'https://site.exemplo.com' });
    const { slug } = publicado({ titulo: 'Olá <MCP>' });
    const html = (await servidor.inject(`/prompts/${slug}`)).body;
    expect(html).toContain('<title>Olá &lt;MCP&gt; · Claude Builders Brasil</title>');
    expect(html).toContain('content="Revisa um trecho e aponta erros"');
    expect(html).toContain(`content="https://site.exemplo.com/prompts/${slug}"`);
    const rascunho = app.prompts.criar(prompt({ titulo: 'Rascunho secreto' }), autor);
    const geral = (await servidor.inject(`/prompts/${rascunho.slug}`)).body;
    expect(geral).toContain('<title>Prompts · Claude Builders Brasil</title>');
    expect(geral).not.toContain('secreto');
  });
});

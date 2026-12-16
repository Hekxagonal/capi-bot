import type { Post, Sprite } from '@cbb/shared';
import { pino } from 'pino';
import { PNG } from 'pngjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import {
  ALTURA,
  cortar,
  desenharPrevia,
  LARGURA,
  limparTexto,
  quebrar,
} from '../src/previa/desenho';
import { medirSprite, nomeDoArquivo } from '../src/services/sprites';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const logger = pino({ enabled: false });
const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };

/** A small PNG: transparent, with a square of one color in the middle. */
function png(lado = 8, cor = [217, 119, 87]) {
  const imagem = new PNG({ width: lado, height: lado });
  for (let y = 2; y < lado - 2; y++) {
    for (let x = 2; x < lado - 2; x++) imagem.data.set([...cor, 255], (y * lado + x) * 4);
  }
  return PNG.sync.write(imagem);
}

const pixel = (imagem: Buffer, x: number, y: number) => {
  const { data, width } = PNG.sync.read(imagem);
  return [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
};

const artigo = {
  titulo: 'Primeiros passos',
  slug: '',
  resumo: 'Um resumo',
  conteudo: 'Texto',
  tags: [],
  capaId: null,
};

let cargos: Record<string, string[]>;

async function preparar(extra: object = {}) {
  const env = lerAmbiente({ ...envValido, ...extra });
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
    payload?: object | Buffer,
    tipo?: string,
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
      headers: { origin: envValido.PUBLIC_URL, ...(tipo && { 'content-type': tipo }) },
    });
  return { app, servidor, pedir };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao] };
});

describe('desenho da imagem de compartilhamento', () => {
  it('troca o que a fonte não desenha', () => {
    expect(limparTexto('  “Olá”,\n mundo → já  ')).toBe('"Olá", mundo -> já');
    expect(limparTexto('Ação 🚀 ž 日本')).toBe('Ação z ??');
  });

  it('quebra nas palavras, corta a palavra longa demais e termina em reticências', () => {
    expect(quebrar('um texto de teste', 8)).toEqual(['um texto', 'de teste']);
    expect(quebrar('abcdefghijkl mn', 5)).toEqual(['abcde', 'fghij', 'kl mn']);
    expect(cortar(['primeira', 'segunda,', 'terceira'], 8, 2)).toEqual(['primeira', 'segun...']);
    expect(cortar(['uma'], 8, 2)).toEqual(['uma']);
  });

  it('gera um PNG de 1200 x 630 com a cor do fundo e o sprite', () => {
    const dados = { titulo: 'Título', resumo: 'Resumo', corFundo: '#123b36' };
    const semSprite = desenharPrevia({ ...dados, sprite: null });
    const { width, height } = PNG.sync.read(semSprite);
    expect([width, height]).toEqual([LARGURA, ALTURA]);
    // With the default color, the scenery is the one of the site: this is its sky.
    expect(pixel(semSprite, 3, 3)).toEqual([0x18, 0x4d, 0x45]);
    expect(pixel(semSprite, 3, ALTURA - 3)).toEqual([0x0b, 0x28, 0x26]);
    const laranja = desenharPrevia({ ...dados, corFundo: '#a94f37', sprite: null });
    const [r, g, b] = pixel(laranja, 3, 3) as [number, number, number];
    expect(r).toBeGreaterThan(g + 60);
    expect(g).toBeGreaterThan(b);
    // The square of the sprite fills the middle of its place, at the right.
    expect(pixel(desenharPrevia({ ...dados, sprite: png() }), 960, 400)).toEqual([217, 119, 87]);
    expect(pixel(semSprite, 960, 400)).not.toEqual([217, 119, 87]);
  });

  it('aguenta título e resumo no tamanho máximo, e também vazios', () => {
    const cheio = desenharPrevia({
      titulo: 'palavra '.repeat(20),
      resumo: 'x'.repeat(300),
      corFundo: '#fbeecb',
      sprite: png(),
    });
    expect(PNG.sync.read(cheio).width).toBe(LARGURA);
    expect(() =>
      desenharPrevia({ titulo: '', resumo: '', corFundo: '#000000', sprite: null }),
    ).not.toThrow();
  });
});

describe('regras dos sprites', () => {
  it('só aceita PNG que dá para ler, dentro do tamanho', () => {
    expect(medirSprite(png(8))).toEqual({ largura: 8, altura: 8 });
    expect(() => medirSprite(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toThrow(/PNG/);
    const quebrado = Buffer.concat([png().subarray(0, 40), Buffer.alloc(20)]);
    expect(() => medirSprite(quebrado)).toThrow(/ler esse PNG/);
    const enorme = png();
    enorme.writeUInt32BE(5000, 16);
    expect(() => medirSprite(enorme)).toThrow(/2048 px/);
  });

  it('tira o nome do sprite do nome do arquivo', () => {
    expect(nomeDoArquivo('capivara-energetico_pulando.png')).toBe('capivara energetico pulando');
    expect(nomeDoArquivo('.png')).toBe('Sprite');
  });
});

describe('sprites no painel', () => {
  it('envia, lista, mostra, renomeia e exclui', async () => {
    const { pedir, app } = await preparar();
    const enviado = await pedir(
      'POST',
      '/api/sprites?nome=capi-feliz.png',
      ORG,
      png(),
      'image/png',
    );
    expect(enviado.statusCode).toBe(200);
    const sprite = enviado.json<Sprite>();
    expect(sprite).toMatchObject({ nome: 'capi feliz', largura: 8, altura: 8, posts: 0 });

    // The same drawing again is the same sprite.
    const repetido = await pedir('POST', '/api/sprites?nome=outro.png', ORG, png(), 'image/png');
    expect(repetido.json<Sprite>().id).toBe(sprite.id);

    const imagem = await pedir('GET', sprite.url, ORG);
    expect(imagem.headers['content-type']).toBe('image/png');
    expect(imagem.rawPayload.equals(png())).toBe(true);

    const renomeado = await pedir('PUT', `/api/sprites/${sprite.id}`, ORG, { nome: 'Feliz' });
    expect(renomeado.json<Sprite>().nome).toBe('Feliz');
    expect((await pedir('PUT', `/api/sprites/${sprite.id}`, ORG, { nome: ' ' })).statusCode).toBe(
      400,
    );

    expect((await pedir('GET', '/api/sprites', ORG)).json<Sprite[]>()).toHaveLength(1);
    expect((await pedir('DELETE', `/api/sprites/${sprite.id}`, ORG)).statusCode).toBe(204);
    expect((await pedir('GET', '/api/sprites', ORG)).json()).toEqual([]);
    expect((await pedir('GET', sprite.url, ORG)).statusCode).toBe(404);
    expect(app.auditoria.listar(1).itens.map((i) => i.acao)).toEqual([
      'Excluiu sprite',
      'Renomeou sprite',
      'Enviou sprite',
    ]);
  });

  it('recusa quem não é da Organização, quem não entrou e o que não é PNG', async () => {
    const { pedir } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    expect((await pedir('POST', '/api/sprites', MOD, png(), 'image/png')).statusCode).toBe(403);
    expect((await pedir('GET', '/api/sprites')).statusCode).toBe(401);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    const r = await pedir('POST', '/api/sprites?nome=a.jpg', ORG, jpeg, 'image/jpeg');
    expect(r.statusCode).toBe(400);
    expect(r.json<{ erro: string }>().erro).toMatch(/PNG/);
  });
});

describe('sprite e cor do fundo no artigo', () => {
  it('guarda, mantém quando não são enviados e volta ao padrão quando o sprite é excluído', async () => {
    const { app } = await preparar();
    const sprite = app.sprites.salvar(png(), 'Feliz', autor);
    const criado = app.blog.criar(artigo, autor);
    expect(criado).toMatchObject({ spriteId: null, corFundo: '#123b36' });

    const editado = app.blog.editar(
      criado.id,
      { ...artigo, spriteId: sprite.id, corFundo: '#a94f37' },
      autor,
    );
    expect(editado).toMatchObject({ spriteId: sprite.id, corFundo: '#a94f37' });
    expect(app.sprites.obter(sprite.id).posts).toBe(1);

    expect(app.blog.editar(criado.id, { ...artigo, titulo: 'Outro título' }, autor)).toMatchObject({
      spriteId: sprite.id,
      corFundo: '#a94f37',
    });
    expect(() => app.blog.editar(criado.id, { ...artigo, spriteId: 999 }, autor)).toThrow(/sprite/);

    app.sprites.excluir(sprite.id, autor);
    expect(app.blog.obter(criado.id)).toMatchObject({ spriteId: null, corFundo: '#a94f37' });
  });

  it('a API recusa cor que não é #rrggbb', async () => {
    const { pedir } = await preparar();
    const r = await pedir('POST', '/api/blog/posts', ORG, { ...artigo, corFundo: 'vermelho' });
    expect(r.statusCode).toBe(400);
    const ok = await pedir('POST', '/api/blog/posts', ORG, { ...artigo, corFundo: '#A94F37' });
    expect(ok.json<Post>().corFundo).toBe('#a94f37');
  });

  it('desenha a imagem do que está no editor e a do artigo publicado', async () => {
    const { pedir, app } = await preparar();
    const sprite = app.sprites.salvar(png(), 'Feliz', autor);
    const dados = { titulo: 'Título', resumo: '', spriteId: sprite.id, corFundo: '#a94f37' };
    const doEditor = await pedir('POST', '/api/blog/previa', ORG, dados);
    expect(doEditor.headers['content-type']).toBe('image/png');
    expect(pixel(doEditor.rawPayload, 3, 3)[0]).toBeGreaterThan(150);
    expect(pixel(doEditor.rawPayload, 960, 400)).toEqual([217, 119, 87]);
    expect((await pedir('POST', '/api/blog/previa', undefined, dados)).statusCode).toBe(401);

    const criado = app.blog.criar({ ...artigo, corFundo: '#a94f37' }, autor);
    const endereco = `/api/publico/posts/${criado.slug}/previa.png`;
    expect((await pedir('GET', endereco)).statusCode).toBe(404);
    app.blog.publicar(criado.id, autor);
    const publica = await pedir('GET', endereco);
    expect(publica.statusCode).toBe(200);
    expect(publica.headers['content-type']).toBe('image/png');
    expect(pixel(publica.rawPayload, 3, 3)[0]).toBeGreaterThan(150);
  });

  it('o endereço da imagem muda quando o artigo muda', async () => {
    const { app } = await preparar();
    const base = { titulo: 'Título', resumo: '', spriteId: null, corFundo: '#123b36' };
    expect(app.previas.versao(base)).toBe(app.previas.versao({ ...base }));
    expect(app.previas.versao(base)).not.toBe(app.previas.versao({ ...base, corFundo: '#000000' }));
    expect(app.previas.versao(base)).not.toBe(app.previas.versao({ ...base, spriteId: 1 }));
  });
});

describe('sprite padrão', () => {
  const dados = { titulo: 'Título', resumo: '', spriteId: null, corFundo: '#123b36' };
  const laranja = [217, 119, 87];

  it('sem ele, as imagens saem sem capivara e a página de links não recebe nenhuma', async () => {
    const { app, pedir } = await preparar();
    app.sprites.salvar(png(), 'Feliz', autor);
    expect(pixel(app.previas.gerar(dados), 960, 400)).not.toEqual(laranja);
    expect((await pedir('GET', '/api/publico/capivara.png')).statusCode).toBe(404);
    expect((await pedir('GET', '/api/publico/previa.png')).statusCode).toBe(200);
  });

  it('vale para os artigos sem sprite, a página de links e a imagem geral', async () => {
    const { app, pedir } = await preparar();
    const [versao, geral] = [app.previas.versao(dados), app.previas.versaoGeral()];
    const { id } = app.sprites.salvar(png(), 'Feliz', autor);
    const r = await pedir('PUT', `/api/sprites/${id}/padrao`, ORG);
    expect(r.json()).toMatchObject({ id, padrao: true });

    expect(pixel(app.previas.gerar(dados), 960, 400)).toEqual(laranja);
    const capivara = await pedir('GET', '/api/publico/capivara.png');
    expect(capivara.rawPayload.equals(png())).toBe(true);
    const imagem = await pedir('GET', '/api/publico/previa.png');
    expect(pixel(imagem.rawPayload, 960, 400)).toEqual(laranja);
    // The addresses change, so apps fetch the images again.
    expect(app.previas.versao(dados)).not.toBe(versao);
    expect(app.previas.versaoGeral()).not.toBe(geral);
  });

  it('é um só, e excluir deixa sem nenhum', async () => {
    const { app } = await preparar();
    const primeiro = app.sprites.salvar(png(), 'Feliz', autor).id;
    const segundo = app.sprites.salvar(png(10), 'Triste', autor).id;
    app.sprites.definirPadrao(primeiro, autor);
    app.sprites.definirPadrao(segundo, autor);
    const padroes = app.sprites.listar().filter((s) => s.padrao);
    expect(padroes.map((s) => s.id)).toEqual([segundo]);
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Definiu o sprite padrão',
      antes: { nome: 'Feliz' },
      depois: { nome: 'Triste' },
    });
    app.sprites.excluir(segundo, autor);
    expect(app.sprites.padrao()).toBeNull();
  });

  it('só a Organização define', async () => {
    const { app, pedir } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const { id } = app.sprites.salvar(png(), 'Feliz', autor);
    expect((await pedir('PUT', `/api/sprites/${id}/padrao`, MOD)).statusCode).toBe(403);
    expect((await pedir('PUT', '/api/sprites/999/padrao', ORG)).statusCode).toBe(400);
  });
});

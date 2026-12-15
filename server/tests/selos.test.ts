import { seloSchema, type ArtesSelo, type DadosSelo, type Selo, type TipoSelo } from '@cbb/shared';
import { pino } from 'pino';
import { PNG } from 'pngjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { LETRAS } from '../src/previa/fonte';
import { desenharSelo } from '../src/selos/desenho';
import { lerCapivara } from '../src/services/selos';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const logger = pino({ enabled: false });
const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };
const semAjustes = { grandeX: 0, rostoX: 0, rostoY: 0 };

/** A made-up drawing, with a transparent border: the real ones are not in the repository. */
function sprite(largura = 60, altura = 90, cor = 0xb0703fff, borda = 3) {
  const png = new PNG({ width: largura + 2 * borda, height: altura + 2 * borda });
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const tom = (x + y) % 7 ? cor : 0x2b1a1cff;
      png.data.writeUInt32BE(tom, ((y + borda) * png.width + x + borda) * 4);
    }
  }
  return PNG.sync.write(png);
}
const arte = { capivara: lerCapivara(sprite()), ajustes: semAjustes };

const projeto: DadosSelo = seloSchema.parse({
  tipo: 'projeto',
  nome: 'Automação Já',
  github: 'ana/app',
});
const expert: DadosSelo = seloSchema.parse({
  tipo: 'expert',
  nome: 'Zé Silva',
  github: 'ze',
  discord: 'ze.silva',
});

/** Changes the image the way an editor would. */
function alterar(dados: Buffer, mudar: (png: PNG) => void) {
  const png = PNG.sync.read(dados);
  mudar(png);
  return PNG.sync.write(png);
}

let cargos: Record<string, string[]>;

async function preparar(extra: object = {}, tipos: TipoSelo[] = ['projeto', 'expert']) {
  const env = lerAmbiente({ ...envValido, ...extra });
  const app = montarAplicacao(env, abrirBanco(':memory:'), logger, {
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar: () => {},
    agenda: {} as never,
    moderacao: {} as never,
    membros: {} as never,
  });
  const servidor = await criarServidorWeb(app, env, logger);
  const spriteId = app.sprites.salvar(sprite(), 'Capivara', autor).id;
  for (const tipo of tipos) app.selos.definirArte(tipo, { spriteId, ajustes: semAjustes }, autor);
  const pedir = (
    method: 'GET' | 'PUT' | 'POST' | 'DELETE',
    url: string,
    { quem = ORG, corpo, tipo }: { quem?: string; corpo?: object | Buffer; tipo?: string } = {},
  ) =>
    servidor.inject({
      method,
      url,
      payload: corpo,
      cookies: {
        sessao: servidor.encodeSecureSession(
          servidor.createSecureSession({ usuario: { id: quem, nome: 'Ana', avatar: null } }),
        ),
      },
      headers: { origin: envValido.PUBLIC_URL, ...(tipo && { 'content-type': tipo }) },
    });
  const verificar = async (corpo: Buffer, quem = ORG) =>
    pedir('POST', '/api/selos/verificar', { quem, corpo, tipo: 'image/png' });
  return { app, servidor, pedir, verificar, spriteId };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao] };
});

describe('textos do selo', () => {
  it('aceita o GitHub e o Discord de várias formas e guarda uma só', () => {
    const ler = (github: string, discord: string) => {
      const dados = seloSchema.parse({ tipo: 'expert', nome: 'Ana', github, discord });
      return [dados.github, dados.discord];
    };
    expect(ler('https://github.com/ana/app/', '@ana')).toEqual(['ana/app', 'ana']);
    expect(ler('github.com/ana?tab=repositories', 'https://discord.com/invite/abc')).toEqual([
      'ana',
      'discord.gg/abc',
    ]);
    expect(ler('@ana', 'discord.gg/abc')).toEqual(['ana', 'discord.gg/abc']);
    expect(ler('', '')).toEqual(['', '']);
  });

  it('o selo de projeto não leva Discord', () => {
    expect(seloSchema.parse({ tipo: 'projeto', nome: 'App', discord: 'ana' }).discord).toBe('');
  });

  it.each([
    ['nome vazio', { nome: '  ' }],
    ['nome longo demais', { nome: 'a'.repeat(41) }],
    ['nome com emoji', { nome: 'App 🚀' }],
    ['outro site no GitHub', { github: 'https://gitlab.com/ana/app' }],
    ['espaço no Discord', { discord: 'ana souza' }],
    ['tipo que não existe', { tipo: 'mentor' }],
  ])('recusa %s', (_, mudanca) => {
    expect(seloSchema.safeParse({ ...expert, ...mudanca }).success).toBe(false);
  });

  it('desenha todo caractere que o nome aceita', () => {
    const aceitos = new Set<string>();
    for (let codigo = 0; codigo < 0x3000; codigo++) {
      const nome = `a${String.fromCharCode(codigo)}b`;
      const lido = seloSchema.safeParse({ ...projeto, nome });
      for (const letra of lido.data?.nome ?? '') aceitos.add(letra);
    }
    expect([...aceitos].filter((letra) => letra !== ' ' && !LETRAS[letra])).toEqual([]);
    expect(aceitos.size).toBeGreaterThan(190);
  });
});

describe('desenho do selo', () => {
  // If this fails, the art has changed: the images already issued stop matching the ones drawn
  // again. Only update the values when that is on purpose.
  it('nunca muda para os mesmos textos e a mesma capivara', () => {
    expect(
      [projeto, expert].flatMap((dados) => [
        desenharSelo(dados, 'pequeno', arte).assinatura().slice(0, 16),
        desenharSelo(dados, 'grande', arte).assinatura().slice(0, 16),
      ]),
    ).toMatchInlineSnapshot(`
      [
        "384b57b78067685d",
        "458687d7b9d4c25f",
        "5beb0fc21c4f696f",
        "a1049299705b75c4",
      ]
    `);
  });

  it('cabe nos limites da verificação com os textos no tamanho máximo', () => {
    const cheio = seloSchema.parse({
      tipo: 'expert',
      nome: 'W'.repeat(40),
      github: `${'W'.repeat(39)}/${'W'.repeat(40)}`,
      discord: `discord.gg/${'W'.repeat(29)}`,
    });
    for (const tamanho of ['pequeno', 'grande'] as const) {
      const { width, height } = PNG.sync.read(desenharSelo(cheio, tamanho, arte).paraPng(4));
      expect(width).toBeLessThanOrEqual(4096);
      expect(height).toBeLessThanOrEqual(600);
    }
  });
});

describe('selos no painel', () => {
  it('registra, desenha de novo e reconhece os quatro arquivos', async () => {
    const { app, pedir, verificar } = await preparar();
    const resposta = await pedir('POST', '/api/selos', { corpo: expert });
    expect(resposta.statusCode).toBe(200);
    const selo = resposta.json<Selo>();
    expect(selo).toMatchObject({ ...expert, autorNome: 'Ana' });
    expect((await pedir('GET', '/api/selos')).json()).toEqual([selo]);
    for (const tamanho of ['pequeno', 'grande']) {
      for (const escala of [2, 4]) {
        const url = `/api/selos/${selo.id}/imagem?tamanho=${tamanho}&escala=${escala}`;
        const imagem = await pedir('GET', url);
        expect(imagem.headers['content-type']).toBe('image/png');
        expect((await verificar(imagem.rawPayload)).json()).toEqual({ selo });
      }
    }
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Emitiu selo',
      alvo: 'Zé Silva',
    });
  });

  it('não registra duas vezes os mesmos textos', async () => {
    const { app, pedir } = await preparar();
    const primeiro = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    const github = 'https://github.com/ana/app';
    const segundo = await pedir('POST', '/api/selos', { corpo: { ...projeto, github } });
    expect(segundo.json<Selo>().id).toBe(primeiro.id);
    expect(app.selos.listar()).toHaveLength(1);
    const acoes = app.auditoria.listar(1).itens.map((i) => i.acao);
    expect(acoes.filter((acao) => acao === 'Emitiu selo')).toHaveLength(1);
  });

  it('não reconhece imagem alterada, redimensionada ou de um selo que não foi registrado', async () => {
    const { pedir, verificar } = await preparar();
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    const original = (await pedir('GET', `/api/selos/${id}/imagem?tamanho=pequeno`)).rawPayload;
    const semSelo = { selo: null };

    const regravada = alterar(original, () => {});
    expect((await verificar(regravada)).json()).toMatchObject({ selo: { id } });
    const umPixel = alterar(original, (png) => png.data.writeUInt8(1, (40 * png.width + 200) * 4));
    expect((await verificar(umPixel)).json()).toEqual(semSelo);
    const umQuadrado = alterar(original, ({ data, width }) => {
      for (const [x, y] of [
        [200, 40],
        [201, 40],
        [200, 41],
        [201, 41],
      ] as const) {
        data.writeUInt32BE(0xff0000ff, (y * width + x) * 4);
      }
    });
    expect((await verificar(umQuadrado)).json()).toEqual(semSelo);
    const outro = desenharSelo({ ...projeto, nome: 'App Falso' }, 'pequeno', arte).paraPng(2);
    expect((await verificar(outro)).json()).toEqual(semSelo);
    const enorme = PNG.sync.write(new PNG({ width: 5000, height: 2 }));
    expect((await verificar(enorme)).json()).toEqual(semSelo);
  });

  it('recusa o que não é PNG', async () => {
    const { pedir, verificar } = await preparar();
    expect((await verificar(Buffer.from('não sou uma imagem, mas tenho tamanho'))).statusCode).toBe(
      400,
    );
    expect((await pedir('POST', '/api/selos/verificar', { corpo: { a: 1 } })).statusCode).toBe(400);
  });

  it('ao editar, o novo desenho vale e o antigo deixa de valer', async () => {
    const { app, pedir, verificar } = await preparar();
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    const imagem = async () =>
      (await pedir('GET', `/api/selos/${id}/imagem?tamanho=grande`)).rawPayload;
    const antiga = await imagem();
    const corpo = { ...projeto, nome: 'Outro Nome' };
    expect((await pedir('PUT', `/api/selos/${id}`, { corpo })).json()).toMatchObject(corpo);
    expect((await verificar(antiga)).json()).toEqual({ selo: null });
    expect((await verificar(await imagem())).json()).toMatchObject({ selo: { id } });
    expect(app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Editou selo',
      antes: { nome: 'Automação Já' },
      depois: { nome: 'Outro Nome' },
    });
  });

  it('na edição, não troca o tipo nem repete os textos de outro selo', async () => {
    const { pedir } = await preparar();
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    await pedir('POST', '/api/selos', { corpo: { ...projeto, nome: 'Outro' } });
    const url = `/api/selos/${id}`;
    expect((await pedir('PUT', url, { corpo: expert })).json().erro).toMatch(/tipo/);
    const repetido = await pedir('PUT', url, { corpo: { ...projeto, nome: 'Outro' } });
    expect(repetido.statusCode).toBe(400);
    expect(repetido.json().erro).toMatch(/Já existe/);
  });

  it('ao excluir, a imagem deixa de valer', async () => {
    const { pedir, verificar } = await preparar();
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    const imagem = (await pedir('GET', `/api/selos/${id}/imagem?tamanho=pequeno`)).rawPayload;
    expect((await pedir('DELETE', `/api/selos/${id}`)).statusCode).toBe(204);
    expect((await verificar(imagem)).json()).toEqual({ selo: null });
    expect((await pedir('GET', `/api/selos/${id}/imagem?tamanho=pequeno`)).statusCode).toBe(400);
  });

  it('a prévia mostra o mesmo desenho sem registrar nada', async () => {
    const { app, pedir } = await preparar();
    const previa = await pedir('POST', '/api/selos/previa?tamanho=grande', { corpo: expert });
    expect(previa.rawPayload.equals(desenharSelo(expert, 'grande', arte).paraPng(2))).toBe(true);
    expect(app.selos.listar()).toEqual([]);
  });

  it('só a Organização registra; a Moderação, quando liberada, vê e verifica', async () => {
    const fechado = await preparar();
    expect((await fechado.pedir('GET', '/api/selos', { quem: MOD })).statusCode).toBe(403);
    expect((await fechado.servidor.inject('/api/selos')).statusCode).toBe(401);

    const { pedir, verificar } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    expect((await pedir('GET', '/api/selos', { quem: MOD })).json()).toHaveLength(1);
    const imagem = desenharSelo(projeto, 'pequeno', arte).paraPng(4);
    expect((await verificar(imagem, MOD)).json()).toMatchObject({ selo: { id } });
    for (const [metodo, url] of [
      ['POST', '/api/selos'],
      ['PUT', `/api/selos/${id}`],
      ['DELETE', `/api/selos/${id}`],
    ] as const) {
      const corpo = metodo === 'DELETE' ? undefined : expert;
      expect((await pedir(metodo, url, { quem: MOD, corpo })).statusCode).toBe(403);
    }
  });
});

describe('capivara dos selos', () => {
  it('sem capivara escolhida, o tipo não pode ser registrado', async () => {
    const { app, pedir } = await preparar({}, ['expert']);
    const artes = (await pedir('GET', '/api/selos/artes')).json<ArtesSelo>();
    expect(artes).toMatchObject({ projeto: null, expert: { autorNome: 'Ana' } });
    for (const url of ['/api/selos', '/api/selos/previa?tamanho=grande']) {
      const r = await pedir('POST', url, { corpo: projeto });
      expect(r.statusCode).toBe(400);
      expect(r.json().erro).toMatch(/capivara do selo Projeto/);
    }
    expect(app.selos.listar()).toEqual([]);
    expect((await pedir('POST', '/api/selos', { corpo: expert })).statusCode).toBe(200);
  });

  it('trocar a capivara não muda os selos já registrados, nem excluir o sprite', async () => {
    const { app, pedir, verificar, spriteId } = await preparar();
    const { id } = (await pedir('POST', '/api/selos', { corpo: projeto })).json<Selo>();
    const imagem = async (selo: number) =>
      (await pedir('GET', `/api/selos/${selo}/imagem?tamanho=grande`)).rawPayload;
    const antiga = await imagem(id);

    const outro = app.sprites.salvar(sprite(70, 80, 0x3f7fb5ff), 'Outra', autor).id;
    const corpo = { spriteId: outro, ajustes: { grandeX: 4 } };
    const troca = await pedir('PUT', '/api/selos/artes/projeto', { corpo });
    expect(troca.json()).toMatchObject({ spriteId: outro, ajustes: { ...semAjustes, grandeX: 4 } });
    app.sprites.excluir(spriteId, autor);

    expect((await imagem(id)).equals(antiga)).toBe(true);
    expect((await verificar(antiga)).json()).toMatchObject({ selo: { id, arteAtual: false } });
    // The same texts cannot have two seals: the one that exists has to be edited.
    const repetido = await pedir('POST', '/api/selos', { corpo: projeto });
    expect(repetido.json().erro).toMatch(/capivara anterior/);
    const novo = await pedir('POST', '/api/selos', { corpo: { ...projeto, nome: 'Novo' } });
    expect(novo.json()).toMatchObject({ arteAtual: true });

    // Saving it, even with the same texts, takes the capybara in use.
    const editado = await pedir('PUT', `/api/selos/${id}`, { corpo: projeto });
    expect(editado.json()).toMatchObject({ id, arteAtual: true });
    expect((await verificar(antiga)).json()).toEqual({ selo: null });
    expect((await verificar(await imagem(id))).json()).toMatchObject({ selo: { id } });
  });

  it('salvar a mesma capivara de novo não cria outra versão', async () => {
    const { app, spriteId } = await preparar();
    const antes = app.selos.artes().projeto;
    expect(app.selos.definirArte('projeto', { spriteId, ajustes: semAjustes }, autor)).toEqual(
      antes,
    );
  });

  it('a prévia da capivara usa os ajustes e não salva nada', async () => {
    const { app, pedir, spriteId } = await preparar({}, []);
    const url = '/api/selos/artes/expert/previa?tamanho=pequeno';
    const normal = await pedir('POST', url, { corpo: { spriteId, ajustes: {} } });
    const movida = await pedir('POST', url, { corpo: { spriteId, ajustes: { rostoY: 5 } } });
    expect(normal.headers['content-type']).toBe('image/png');
    expect(normal.rawPayload.equals(movida.rawPayload)).toBe(false);
    expect(app.selos.artes()).toEqual({ projeto: null, expert: null });
  });

  it('a borda transparente do sprite não conta', () => {
    expect(lerCapivara(sprite(112, 122, undefined, 40))).toMatchObject({
      largura: 112,
      altura: 122,
    });
  });

  it.each([
    ['largo demais', sprite(113, 90), /112 × 122/],
    ['alto demais', sprite(60, 123), /112 × 122/],
    ['muito maior que o selo', sprite(600, 600), /112 × 122/],
    ['semitransparente', sprite(60, 90, 0xb0703f80), /semitransparentes/],
    ['vazio', sprite(0, 0), /vazio/],
  ])('recusa sprite %s', async (_, dados, erro) => {
    const { app, pedir } = await preparar();
    const spriteId = app.sprites.salvar(dados, 'Ruim', autor).id;
    const corpo = { spriteId, ajustes: {} };
    const r = await pedir('PUT', '/api/selos/artes/projeto', { corpo });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro).toMatch(erro);
  });

  it('só a Organização escolhe a capivara', async () => {
    const { pedir, spriteId } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    const corpo = { spriteId, ajustes: {} };
    expect((await pedir('GET', '/api/selos/artes', { quem: MOD })).statusCode).toBe(200);
    const url = '/api/selos/artes/projeto';
    expect((await pedir('PUT', url, { quem: MOD, corpo })).statusCode).toBe(403);
    const previa = await pedir('POST', `${url}/previa?tamanho=grande`, { quem: MOD, corpo });
    expect(previa.statusCode).toBe(403);
  });
});

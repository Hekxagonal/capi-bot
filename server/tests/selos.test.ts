import {
  htmlDoSelo,
  imagemNoIdioma,
  previaSeloSchema,
  linksDoSelo,
  seloSchema,
  type PaginaSelos,
  type SeloPublico,
  type ArtesSelo,
  type DadosSelo,
  type Selo,
  type SeloSalvo,
  type TipoSelo,
} from '@cbb/shared';
import { pino } from 'pino';
import { PNG } from 'pngjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarServidorWeb } from '../src/api/servidor';
import { montarAplicacao } from '../src/app';
import type { Encontrado, MembrosDiscord } from '../src/bot/membros';
import { lerAmbiente } from '../src/config';
import { abrirBanco } from '../src/db';
import { selos } from '../src/db/schema';
import { LETRAS } from '../src/previa/fonte';
import { ErroDeUso } from '../src/services/erro';
import { desenharSelo } from '../src/selos/desenho';
import { Grade } from '../src/selos/grade';
import { abrirSprite } from '../src/selos/reduzir';
import { envValido, IDS } from './ambiente';

const ORG = '200000000000000001';
const MOD = '200000000000000002';
const logger = pino({ enabled: false });
const autor = { id: ORG, nome: 'Ana', origem: 'painel' as const };
/** Where the close-up starts when nobody says: the drawing of the tests has 60 px. */
const semAjustes = { grandeX: 0, recorteX: 6, recorteY: -4, recorteLado: 48 };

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
const aberto = abrirSprite(sprite())!;
const arte = { capivara: aberto.desenho, retrato: aberto.retrato(6, -4, 48), grandeX: 0 };
const paraSelo = (dados: Buffer) => abrirSprite(dados)?.desenho;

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
  linkedin: 'ze-silva',
});

/** Changes the image the way an editor would. */
function alterar(dados: Buffer, mudar: (png: PNG) => void) {
  const png = PNG.sync.read(dados);
  mudar(png);
  return PNG.sync.write(png);
}

let cargos: Record<string, string[]>;

const CARGO_EXPERT = envValido.CARGO_EXPERT_ID;
/** People in the server, by user name. */
let pessoas: Record<string, Encontrado>;
const avisar = vi.fn();
const discord = {
  lerCargo: vi.fn<MembrosDiscord['lerCargo']>(),
  darCargo: vi.fn<MembrosDiscord['darCargo']>(),
  tirarCargo: vi.fn<MembrosDiscord['tirarCargo']>(),
  semCargo: vi.fn<MembrosDiscord['semCargo']>(),
  procurar: vi.fn<MembrosDiscord['procurar']>(),
};

async function preparar(extra: object = {}, tipos: TipoSelo[] = ['projeto', 'expert']) {
  const env = lerAmbiente({ ...envValido, ...extra });
  const db = abrirBanco(':memory:');
  const app = montarAplicacao(env, db, logger, {
    publicarAtualizacao: async () => {},
    buscarCargos: async (id) => cargos[id] ?? null,
    avisar,
    agenda: {} as never,
    moderacao: {} as never,
    membros: discord,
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
  return { app, db, servidor, pedir, verificar, spriteId };
}

beforeEach(() => {
  cargos = { [ORG]: [IDS.organizacao], [MOD]: [IDS.moderacao] };
  const pessoa = (id: string, nome: string) => ({ id, nome, cargos: [], pendente: false });
  pessoas = { 'ze.silva': pessoa('7', 'Zé'), bia: pessoa('8', 'Bia') };
  avisar.mockReset();
  const achar = (id: string) => Object.values(pessoas).find((p) => p.id === id);
  discord.lerCargo.mockReset().mockResolvedValue({
    nome: 'Expert da comunidade',
    permissoes: 0n,
    gerenciado: false,
    canaisQueLibera: [],
  });
  discord.procurar.mockReset().mockImplementation(async (usuario) => pessoas[usuario] ?? null);
  discord.darCargo.mockReset().mockImplementation(async (id, cargoId) => {
    achar(id)?.cargos.push(cargoId);
    return true;
  });
  discord.tirarCargo.mockReset().mockImplementation(async (id, cargoId) => {
    const dela = achar(id);
    if (dela) dela.cargos = dela.cargos.filter((c) => c !== cargoId);
    return true;
  });
});

describe('textos do selo', () => {
  it('aceita o GitHub e o Discord de várias formas e guarda uma só', () => {
    const ler = (github: string, discord: string) => {
      const dados = previaSeloSchema.parse({ tipo: 'expert', nome: 'Ana', github, discord });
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

  it('aceita o endereço do LinkedIn de várias formas', () => {
    const ler = (linkedin: string) =>
      previaSeloSchema.safeParse({ tipo: 'expert', nome: 'Ana', linkedin }).data?.linkedin;
    for (const forma of [
      'ana-souza',
      '@ana-souza',
      'linkedin.com/in/ana-souza',
      'https://www.linkedin.com/in/ana-souza/?originalSubdomain=br',
      'https://br.linkedin.com/in/ana-souza',
    ]) {
      expect(ler(forma)).toBe('ana-souza');
    }
    for (const errado of [
      'linkedin.com/company/ana',
      'ana souza',
      'joão-silva',
      'https://www.linkedin.com/in/jo%C3%A3o',
      'a'.repeat(41),
      'ab',
    ]) {
      expect(ler(errado)).toBeUndefined();
    }
  });

  it('o selo de projeto só leva o GitHub', () => {
    const selo = seloSchema.parse({ ...projeto, discord: 'ana', linkedin: 'ana' });
    expect(selo).toMatchObject({ github: 'ana/app', discord: '', linkedin: '' });
  });

  it('mostra as pessoas com @ e os projetos com o endereço', () => {
    const ver = (dados: DadosSelo) => linksDoSelo(dados).map(({ texto, url }) => [texto, url]);
    expect(ver(projeto)).toEqual([['github.com/ana/app', 'https://github.com/ana/app']]);
    expect(ver(expert)).toEqual([
      ['@ze', 'https://github.com/ze'],
      ['ze.silva', null],
      ['@ze-silva', 'https://www.linkedin.com/in/ze-silva'],
    ]);
    expect(ver({ ...expert, github: '', discord: 'discord.gg/abc', linkedin: '' })).toEqual([
      ['discord.gg/abc', 'https://discord.gg/abc'],
    ]);
  });

  it('exige um link: GitHub no projeto, qualquer um no expert', async () => {
    const aceita = (dados: object) => seloSchema.safeParse(dados).success;
    expect(aceita({ tipo: 'projeto', nome: 'App' })).toBe(false);
    expect(aceita({ tipo: 'projeto', nome: 'App', discord: 'ana' })).toBe(false);
    expect(aceita({ tipo: 'expert', nome: 'Ana' })).toBe(false);
    expect(aceita({ tipo: 'expert', nome: 'Ana', github: 'ana' })).toBe(true);
    expect(aceita({ tipo: 'expert', nome: 'Ana', discord: 'ana' })).toBe(true);
    expect(aceita({ tipo: 'expert', nome: 'Ana', linkedin: 'ana' })).toBe(true);
    // A repository does not say who the person is.
    expect(aceita({ tipo: 'expert', nome: 'Ana', github: 'ana/app' })).toBe(false);

    const { app, pedir } = await preparar();
    const semLink = { tipo: 'projeto', nome: 'App' };
    const r = await pedir('POST', '/api/selos', { corpo: semLink });
    expect([r.statusCode, r.json().erro]).toEqual([400, expect.stringMatching(/GitHub/)]);
    const { id } = app.selos.emitir(projeto, autor);
    expect((await pedir('PUT', `/api/selos/${id}`, { corpo: semLink })).statusCode).toBe(400);
    // The preview shows up before the link is typed.
    const previa = await pedir('POST', '/api/selos/previa?tamanho=pequeno', { corpo: semLink });
    expect(previa.statusCode).toBe(200);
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
        "44426ecbc8101492",
        "458687d7b9d4c25f",
        "1839aeece373c9e5",
        "8d1732f929e63629",
      ]
    `);
  });

  it('cabe nos limites da verificação com os textos no tamanho máximo', () => {
    const cheio = seloSchema.parse({
      tipo: 'expert',
      nome: 'W'.repeat(40),
      github: 'W'.repeat(39),
      discord: `discord.gg/${'W'.repeat(29)}`,
      linkedin: 'W'.repeat(40),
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
    const { cargo, ...selo } = resposta.json<SeloSalvo>();
    expect(cargo).toBe('dado');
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
    // The newest one is the role.
    expect(app.auditoria.listar(1).itens[1]).toMatchObject({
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

  it('reconhece o selo salvo antes de o desenho mudar, na imagem antiga e na de hoje', async () => {
    const { app, db, pedir, verificar } = await preparar();
    const selo = app.selos.emitir(expert, autor);
    const url = `/api/selos/${selo.id}/imagem?tamanho=pequeno`;
    const deHoje = (await pedir('GET', url)).rawPayload;
    // What was saved when the same seal came out with another drawing.
    const antiga = app.selos.previa({ ...expert, discord: 'antigo' }, 'pequeno');
    const assinatura = Grade.dePng(PNG.sync.read(antiga), 2)!.assinatura();
    db.update(selos).set({ assinaturaPequeno: assinatura }).run();
    for (const imagem of [antiga, deHoje]) {
      expect((await verificar(imagem)).json()).toMatchObject({ selo: { id: selo.id } });
    }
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
    expect(troca.json()).toMatchObject({
      spriteId: outro,
      ajustes: { grandeX: 4, recorteX: 11, recorteY: -4 },
    });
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
    const movida = await pedir('POST', url, { corpo: { spriteId, ajustes: { recorteY: 5 } } });
    expect(normal.headers['content-type']).toBe('image/png');
    expect(normal.rawPayload.equals(movida.rawPayload)).toBe(false);
    expect(app.selos.artes()).toEqual({ projeto: null, expert: null });
  });

  it('o recorte do selo pequeno é um quadrado do desenho, com ou sem links', async () => {
    // A drawing with a different color in each pixel, to know which part is in the seal.
    const png = new PNG({ width: 100, height: 100 });
    for (let i = 0; i < 10_000; i++) {
      png.data.writeUInt32BE((((i % 100) << 24) | (Math.floor(i / 100) << 16) | 0xff) >>> 0, i * 4);
    }
    const { desenho, retrato } = abrirSprite(PNG.sync.write(png))!;
    const arte = { capivara: desenho, retrato: retrato(20, 30, 48), grandeX: 0 };
    for (const github of ['', 'ana/app']) {
      const selo = desenharSelo({ ...projeto, github }, 'pequeno', arte);
      // The frame covers the corner of the first pixels.
      expect(selo.ler(4 + 10, 4 + 10)).toBe('#1e2800');
      expect(selo.ler(4 + 47, 4 + 47)).toBe('#434d00');
      expect(selo.ler(4 + 10, 4 + 48)).not.toBe('#1e4e00');
    }
  });

  it('o sprite que cabe não muda, e a borda transparente não conta', async () => {
    expect(paraSelo(sprite(112, 122, undefined, 40))).toMatchObject({ largura: 112, altura: 122 });
    const { pedir, spriteId } = await preparar();
    const desenho = await pedir('GET', `/api/selos/desenhos/${spriteId}`);
    expect(desenho.rawPayload.equals(paraSelo(sprite(60, 90, undefined, 0))!.paraPng(1))).toBe(
      true,
    );
  });

  it('o sprite grande é reduzido, sem pixels semitransparentes e com poucas cores', () => {
    const grande = new PNG({ width: 900, height: 1200 });
    for (let y = 0; y < 1200; y++) {
      for (let x = 0; x < 900; x++) {
        const borda = x < 12 || x >= 888 || y < 12 || y >= 1188;
        // Colors that are almost the same, as in an image made by AI.
        const tom = 176 + ((x * 7 + y * 3) % 5);
        const cor = borda ? 0x2b1a1cff : ((tom << 24) | 0x703f00 | 0xff) >>> 0;
        grande.data.writeUInt32BE(cor, (y * 900 + x) * 4);
      }
    }
    const desenho = paraSelo(PNG.sync.write(grande))!;
    expect(desenho).toMatchObject({ largura: 72, altura: 96 });
    const cores = new Set<string | null>();
    for (let y = 0; y < 96; y++) for (let x = 0; x < 72; x++) cores.add(desenho.ler(x, y));
    expect(cores.size).toBe(2);
    expect(desenho.ler(0, 50)).toBe('#2b1a1c');
  });

  it('o recorte muda de tamanho e o retrato continua com 48 pixels de lado', () => {
    // Four quarters of 400 px, each with its color, reduced to a drawing of 96 px.
    const png = new PNG({ width: 800, height: 800 });
    const cores = [0xd97757ff, 0x3f7fb5ff, 0xf7c548ff, 0x2f8a63ff];
    for (let y = 0; y < 800; y++) {
      for (let x = 0; x < 800; x++) {
        const quarto = (y < 400 ? 0 : 2) + (x < 400 ? 0 : 1);
        png.data.writeUInt32BE(cores[quarto]!, (y * 800 + x) * 4);
      }
    }
    const { desenho, retrato } = abrirSprite(PNG.sync.write(png))!;
    expect(desenho.largura).toBe(96);
    // The whole drawing: the quarters meet in the middle of the close-up.
    const inteiro = retrato(0, 0, 96);
    expect(inteiro).toMatchObject({ largura: 48, altura: 48 });
    expect([inteiro.ler(23, 23), inteiro.ler(24, 24)]).toEqual(['#d97757', '#2f8a63']);
    // A small square inside one quarter, and one that takes some sky.
    const perto = retrato(4, 4, 40);
    expect([perto.ler(0, 0), perto.ler(47, 47)]).toEqual(['#d97757', '#d97757']);
    const comCeu = retrato(-20, -20, 136);
    expect([comCeu.ler(0, 0), comCeu.ler(47, 47), comCeu.ler(10, 10)]).toEqual([
      null,
      null,
      '#d97757',
    ]);
  });

  it('a semitransparência vira opaco ou vazio', () => {
    expect(paraSelo(sprite(20, 20, 0xb0703fc0))!.ler(1, 2)).toBe('#b0703f');
    expect(paraSelo(sprite(20, 20, 0xb0703f40))!.ler(1, 2)).toBeNull();
  });

  it('recusa sprite vazio', async () => {
    const { app, pedir } = await preparar();
    const spriteId = app.sprites.salvar(sprite(0, 0), 'Vazio', autor).id;
    const r = await pedir('PUT', '/api/selos/artes/projeto', { corpo: { spriteId, ajustes: {} } });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro).toMatch(/vazio/);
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

describe('cargo de expert', () => {
  const salvar = async (
    { pedir }: Awaited<ReturnType<typeof preparar>>,
    corpo: object = expert,
    id?: number,
  ) => {
    const r = await pedir(id ? 'PUT' : 'POST', `/api/selos${id ? `/${id}` : ''}`, { corpo });
    expect(r.statusCode).toBe(200);
    return r.json<SeloSalvo>();
  };

  it('dá o cargo ao registrar o selo', async () => {
    const teste = await preparar();
    expect((await salvar(teste)).cargo).toBe('dado');
    expect(discord.darCargo).toHaveBeenCalledExactlyOnceWith(
      '7',
      CARGO_EXPERT,
      expect.stringContaining('Capi'),
    );
    expect(teste.app.auditoria.listar(1).itens[0]).toMatchObject({
      acao: 'Deu o cargo de expert',
      alvo: 'Zé',
      autorId: ORG,
    });
  });

  it('salvar sem mudar nada dá o cargo a quem já tinha selo, uma vez só', async () => {
    const teste = await preparar();
    const { id } = teste.app.selos.emitir(expert, autor);
    expect(discord.darCargo).not.toHaveBeenCalled();
    expect((await salvar(teste, expert, id)).cargo).toBe('dado');
    expect((await salvar(teste, expert, id)).cargo).toBe('dado');
    expect(discord.darCargo).toHaveBeenCalledOnce();
  });

  it('o selo de projeto não mexe em cargos', async () => {
    const teste = await preparar();
    const { id, cargo } = await salvar(teste, projeto);
    expect(cargo).toBeNull();
    await salvar(teste, { ...projeto, nome: 'Outro' }, id);
    await teste.pedir('DELETE', `/api/selos/${id}`);
    expect(discord.procurar).not.toHaveBeenCalled();
  });

  it('procura em minúsculas e diz por que não deu o cargo', async () => {
    const teste = await preparar();
    expect((await salvar(teste, { ...expert, discord: '@Bia' })).cargo).toBe('dado');
    expect((await salvar(teste, { ...expert, discord: 'ninguem' })).cargo).toBe('fora');
    for (const semUsuario of ['', 'discord.gg/abc']) {
      const { cargo } = await salvar(teste, { ...expert, discord: semUsuario });
      expect(cargo).toBe('sem_usuario');
    }
    pessoas['ze.silva']!.pendente = true;
    expect((await salvar(teste)).cargo).toBe('pendente');
    expect(discord.darCargo).toHaveBeenCalledOnce();
  });

  it('não dá um cargo que tenha permissões, e o selo continua salvo', async () => {
    discord.lerCargo.mockResolvedValue({
      nome: 'Expert da comunidade',
      permissoes: 8n,
      gerenciado: false,
      canaisQueLibera: [],
    });
    const teste = await preparar();
    expect((await salvar(teste)).cargo).toBe('falha');
    expect(discord.darCargo).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('tem permissões'));
    expect(teste.app.selos.listar()).toHaveLength(1);
  });

  it.each([new ErroDeUso('o Discord recusou.'), new Error('fora do ar')])(
    'uma falha do Discord não impede o selo: %s',
    async (erro) => {
      discord.darCargo.mockRejectedValue(erro);
      const teste = await preparar();
      expect((await salvar(teste)).cargo).toBe('falha');
      expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/^⚠️ Não dei/));
      expect(teste.app.selos.listar()).toHaveLength(1);
    },
  );

  it('trocar o Discord passa o cargo para a outra pessoa', async () => {
    const teste = await preparar();
    const { id } = await salvar(teste);
    await salvar(teste, { ...expert, discord: 'bia' }, id);
    expect(pessoas['ze.silva']!.cargos).toEqual([]);
    expect(pessoas.bia!.cargos).toEqual([CARGO_EXPERT]);
  });

  it('excluir tira o cargo só quando era o último selo da pessoa', async () => {
    const teste = await preparar();
    const primeiro = await salvar(teste);
    const segundo = await salvar(teste, { ...expert, nome: 'Zé da Silva' });
    await teste.pedir('DELETE', `/api/selos/${primeiro.id}`);
    expect(discord.tirarCargo).not.toHaveBeenCalled();
    await teste.pedir('DELETE', `/api/selos/${segundo.id}`);
    expect(discord.tirarCargo).toHaveBeenCalledExactlyOnceWith(
      '7',
      CARGO_EXPERT,
      expect.any(String),
    );
  });

  it('excluir funciona mesmo se o Discord falhar, e avisa', async () => {
    const teste = await preparar();
    const { id } = await salvar(teste);
    discord.tirarCargo.mockRejectedValue(new Error('fora do ar'));
    expect((await teste.pedir('DELETE', `/api/selos/${id}`)).statusCode).toBe(204);
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining('Não tirei o cargo'));
  });

  it('a Moderação não registra selo nem dá o cargo', async () => {
    const { pedir } = await preparar({ PAINEL_MODERACAO_LEITURA: 'true' });
    expect((await pedir('POST', '/api/selos', { quem: MOD, corpo: expert })).statusCode).toBe(403);
    expect(discord.procurar).not.toHaveBeenCalled();
  });
});

describe('página pública do selo', () => {
  const semLogin = (servidor: Awaited<ReturnType<typeof preparar>>['servidor'], url: string) =>
    servidor.inject({ method: 'GET', url: new URL(url, envValido.PUBLIC_URL).pathname });

  it('mostra o selo e as imagens sem login, e nada de quem registrou', async () => {
    const { app, servidor } = await preparar();
    const { pagina } = app.selos.emitir(expert, autor);
    const codigo = /\/selo\/([a-f0-9]{12})$/.exec(pagina)![1]!;

    const r = await semLogin(servidor, `/api/publico/selos/${codigo}`);
    const selo = r.json<SeloPublico>();
    expect(selo).toMatchObject({ ...expert, pagina });
    expect(Object.keys(selo).sort()).toEqual(
      [
        'atualizadoEm',
        'contribuicoes',
        'discord',
        'github',
        'imagens',
        'linkedin',
        'nome',
        'pagina',
        'tipo',
      ].sort(),
    );

    for (const { url, largura } of Object.values(selo.imagens)) {
      const normal = await semLogin(servidor, url);
      expect(normal.headers).toMatchObject({
        'content-type': 'image/png',
        'cache-control': 'public, max-age=3600',
        'cross-origin-resource-policy': 'cross-origin',
      });
      expect(PNG.sync.read(normal.rawPayload).width).toBe(largura);
      const densa = await semLogin(servidor, url.replace('.png', '@2x.png'));
      expect(PNG.sync.read(densa.rawPayload).width).toBe(largura * 2);
      // What the READMEs show is authentic too.
      expect(app.selos.verificar(normal.rawPayload).selo?.nome).toBe('Zé Silva');
    }
  });

  it('o HTML do README leva da imagem para a página e escapa o nome', async () => {
    const { app, servidor } = await preparar();
    const { pagina } = app.selos.emitir({ ...projeto, nome: 'A & "B" <c>' }, autor);
    const r = await semLogin(servidor, pagina.replace('/selo/', '/api/publico/selos/'));
    const selo = r.json<SeloPublico>();
    const imagem = selo.imagens.pequeno.url.replace('.png', '@2x.png');
    expect(htmlDoSelo(selo, 'pequeno', 'pt')).toBe(
      `<a href="${pagina}"><img src="${imagem}" alt="A &amp; &quot;B&quot; &lt;c&gt; é um Projeto da comunidade Claude Builders Brasil" width="${selo.imagens.pequeno.largura}"></a>`,
    );
  });

  it('tem a versão em inglês, autêntica e do mesmo tamanho', async () => {
    const { app, servidor } = await preparar();
    const emitidos = [app.selos.emitir(projeto, autor), app.selos.emitir(expert, autor)];
    for (const { pagina, nome } of emitidos) {
      const r = await semLogin(servidor, pagina.replace('/selo/', '/api/publico/selos/'));
      const selo = r.json<SeloPublico>();
      for (const { url, largura } of Object.values(selo.imagens)) {
        const pt = (await semLogin(servidor, url)).rawPayload;
        const endereco = imagemNoIdioma(url, 'en');
        const en = (await semLogin(servidor, endereco)).rawPayload;
        expect(en.equals(pt)).toBe(false);
        expect(PNG.sync.read(en).width).toBe(largura);
        const densa = await semLogin(servidor, endereco.replace('.png', '@2x.png'));
        expect(PNG.sync.read(densa.rawPayload).width).toBe(largura * 2);
        for (const imagem of [en, densa.rawPayload]) {
          expect(app.selos.verificar(imagem).selo?.nome).toBe(nome);
        }
      }
      const html = htmlDoSelo(selo, 'grande', 'en');
      expect(html).toContain(`<a href="${pagina}">`);
      expect(html).toContain('/grande-en@2x.png"');
      expect(html).toContain(`${nome} is a Claude Builders Brasil community `);
    }
  });

  it('a imagem em inglês deixa de ser autêntica quando o selo muda', async () => {
    const { app } = await preparar();
    const { id, pagina } = app.selos.emitir(projeto, autor);
    const opcoes = { tamanho: 'pequeno', escala: 2, idioma: 'en' } as const;
    const imagem = app.selos.imagemPublica(pagina.split('/').pop()!, opcoes)!;
    expect(app.selos.verificar(imagem).selo?.id).toBe(id);
    app.selos.editar(id, { ...projeto, nome: 'Outro nome' }, autor);
    expect(app.selos.verificar(imagem).selo).toBeNull();
  });

  it('o endereço compartilhado sai no idioma dele', async () => {
    const { app, servidor } = await preparar();
    const { pagina, nome } = app.selos.emitir(projeto, autor);
    const abrir = async (url: string) => (await servidor.inject({ url })).body;
    const caminho = new URL(pagina).pathname;
    const pt = await abrir(caminho);
    expect(pt).toContain('Este selo é oficial!');
    expect(pt).toContain('<html lang="pt-BR">');
    const en = await abrir(`${caminho}?lang=en`);
    expect(en).toContain('<html lang="en">');
    expect(en).toContain('This badge is official!');
    expect(en).toContain(`${nome} is a Claude Builders Brasil community project.`);
    expect(en).toContain('/grande-en.png?v=');
    expect(await abrir('/selos?lang=en')).toContain('Official badges');
    // The rest of the site is only in Portuguese.
    expect(await abrir('/blog?lang=en')).toContain('<html lang="pt-BR">');
  });

  it('editar mantém o endereço e muda a imagem; excluir tira os dois do ar', async () => {
    const { app, servidor } = await preparar();
    const antes = app.selos.emitir(projeto, autor);
    const url = `${antes.pagina.replace('/selo/', '/api/publico/selos/')}/pequeno.png`;
    const imagem = (await semLogin(servidor, url)).rawPayload;
    const depois = app.selos.editar(antes.id, { ...projeto, nome: 'Outro nome' }, autor);
    expect(depois.pagina).toBe(antes.pagina);
    expect((await semLogin(servidor, url)).rawPayload.equals(imagem)).toBe(false);
    app.selos.excluir(antes.id, autor);
    expect((await semLogin(servidor, url)).statusCode).toBe(404);
    expect((await semLogin(servidor, url.replace('/pequeno.png', ''))).statusCode).toBe(404);
  });

  it.each(['1', 'pequeno', '%00', "'%20or%201=1"])('não acha o código %s', async (codigo) => {
    const { app, servidor } = await preparar();
    app.selos.emitir(projeto, autor);
    expect((await semLogin(servidor, `/api/publico/selos/${codigo}`)).statusCode).toBe(404);
  });

  it('recusa nomes de arquivo que não existem', async () => {
    const { app, servidor } = await preparar();
    const url = app.selos.emitir(projeto, autor).pagina.replace('/selo/', '/api/publico/selos/');
    for (const arquivo of [
      'medio.png',
      'pequeno@3x.png',
      'pequeno-fr.png',
      'pequeno',
      'pequeno.svg',
    ]) {
      expect((await semLogin(servidor, `${url}/${arquivo}`)).statusCode).toBe(404);
    }
  });

  it('usa o endereço do site, e o do painel leva para ele', async () => {
    const { app, servidor } = await preparar({
      SITE_URL: 'https://site.exemplo.com',
      PUBLIC_URL: 'https://painel.exemplo.com',
    });
    const { pagina } = app.selos.emitir(projeto, autor);
    expect(pagina).toMatch(/^https:\/\/site\.exemplo\.com\/selo\//);
    const caminho = new URL(pagina).pathname;
    const r = await servidor.inject({ url: caminho, headers: { host: 'painel.exemplo.com' } });
    expect([r.statusCode, r.headers.location]).toEqual([302, pagina]);
    const html = (await servidor.inject({ url: caminho, headers: { host: 'site.exemplo.com' } }))
      .body;
    expect(html).toContain('Este selo é oficial!');
    expect(html).toContain('Automação Já é um Projeto da comunidade Claude Builders Brasil.');
    expect(html).toMatch(/og:image" content="[^"]+\/grande\.png\?v=\d+"/);
  });

  describe('lista e busca', () => {
    const preparada = async () => {
      const { app, servidor } = await preparar();
      const registrar = (dados: object) =>
        app.selos.emitir(seloSchema.parse({ tipo: 'projeto', ...dados }), autor);
      const buscar = async (busca = '', pagina: number | string = 1) => {
        const url = `/api/publico/selos?${new URLSearchParams({ busca, pagina: String(pagina) })}`;
        return (await servidor.inject({ url })).json<PaginaSelos>();
      };
      const nomes = async (busca: string) => (await buscar(busca)).itens.map((s) => s.nome);
      return { app, servidor, registrar, buscar, nomes };
    };

    it('lista 10 por página, do mais novo ao mais antigo, sem login', async () => {
      const { registrar, buscar } = await preparada();
      for (let i = 1; i <= 12; i++) registrar({ nome: `App ${i}`, github: `ana/app-${i}` });
      const primeira = await buscar();
      expect(primeira).toMatchObject({ total: 12, porPagina: 10 });
      expect(primeira.itens.map((s) => s.nome)).toEqual(
        Array.from({ length: 10 }, (_, i) => `App ${12 - i}`),
      );
      expect((await buscar('', 2)).itens.map((s) => s.nome)).toEqual(['App 2', 'App 1']);
      expect(await buscar('', 3)).toMatchObject({ itens: [], total: 12 });
      expect((await buscar('', 'abc')).itens).toHaveLength(10);
      expect(Object.keys(primeira.itens[0]!).sort()).toEqual(
        [
          'atualizadoEm',
          'discord',
          'github',
          'imagem',
          'linkedin',
          'nome',
          'pagina',
          'tipo',
        ].sort(),
      );
    });

    it('acha pelos textos, pelo link do selo e pelo da imagem', async () => {
      const { registrar, buscar, nomes } = await preparada();
      registrar({ nome: 'Automação Já', github: 'ana/app' });
      registrar({ ...expert });
      expect(await nomes('AUTOMACAO')).toEqual(['Automação Já']);
      expect(await nomes('já ana/app')).toEqual(['Automação Já']);
      expect(await nomes('@ze.silva')).toEqual(['Zé Silva']);
      expect(await nomes('outro')).toEqual([]);
      const [selo] = (await buscar('automação')).itens;
      expect(await nomes(selo!.pagina)).toEqual(['Automação Já']);
      expect(await nomes(selo!.imagem)).toEqual(['Automação Já']);
      expect(await nomes('https://site.com/selo/000000000000')).toEqual([]);
    });

    it('o endereço do GitHub precisa ser o mesmo do selo', async () => {
      const { registrar, nomes } = await preparada();
      registrar({ nome: 'App', github: 'Ana/app' });
      registrar({ nome: 'App maior', github: 'ana/app-maior' });
      registrar({ nome: 'De outra pessoa', github: 'anabela/app' });
      expect(await nomes('https://github.com/ana/app')).toEqual(['App']);
      expect(await nomes('https://github.com/ana/app/blob/main/README.md#uso')).toEqual(['App']);
      expect(await nomes('github.com/ana')).toEqual(['App maior', 'App']);
      expect(await nomes('https://github.com/copia/app')).toEqual([]);
    });

    it('acha pelo usuário e pelo convite do Discord', async () => {
      const { registrar, nomes } = await preparada();
      registrar({ tipo: 'expert', nome: 'Bia', discord: 'bia.dev' });
      registrar({ tipo: 'expert', nome: 'Caio', discord: 'discord.gg/AbC12' });
      registrar({ nome: 'Sem Discord', github: 'ana/app' });
      expect(await nomes('@bia.dev')).toEqual(['Bia']);
      expect(await nomes('BIA.dev')).toEqual(['Bia']);
      expect(await nomes('https://discord.gg/AbC12')).toEqual(['Caio']);
      expect(await nomes('https://discord.com/invite/AbC12')).toEqual(['Caio']);
      expect(await nomes('discord.gg/AbC1')).toEqual([]);
    });

    it('acha pelo LinkedIn', async () => {
      const { registrar, nomes } = await preparada();
      registrar({ tipo: 'expert', nome: 'Bia', linkedin: 'bia-dev' });
      registrar({ tipo: 'expert', nome: 'Outra Bia', linkedin: 'bia-dev-2' });
      expect(await nomes('https://www.linkedin.com/in/bia-dev/')).toEqual(['Bia']);
      expect(await nomes('@bia-dev')).toEqual(['Outra Bia', 'Bia']);
      expect(await nomes('linkedin.com/in/copia')).toEqual([]);
    });

    it('tem título próprio ao ser compartilhada', async () => {
      const { servidor } = await preparada();
      expect((await servidor.inject({ url: '/selos?busca=a' })).body).toContain('Selos oficiais');
    });
  });
});

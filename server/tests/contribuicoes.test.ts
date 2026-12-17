import type { DadosSelo } from '@cbb/shared';
import { PNG } from 'pngjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirBanco, type Banco } from '../src/db';
import { contribuicoes, selos, selosArtes } from '../src/db/schema';
import { criarContribuicoes } from '../src/services/contribuicoes';
import { criarSelos } from '../src/services/selos';
import { Grade } from '../src/selos/grade';

const HORA = 3_600_000;
const logger = { warn: vi.fn() };
const pessoa = (login: string, contributions: number) => ({ login, contributions });

let db: Banco;
let momento: number;
let github: Record<string, () => Response>;
const buscar = vi.fn(async (url: string | URL | Request, _opcoes?: RequestInit) => {
  const { hostname, pathname, searchParams } = new URL(String(url));
  expect(hostname).toBe('api.github.com');
  const repositorio = /^\/repos\/(.+)\/contributors$/.exec(pathname)![1]!;
  const pagina = searchParams.get('page')!;
  const resposta = github[`${repositorio}#${pagina}`] ?? github[repositorio];
  return resposta?.() ?? new Response('{}', { status: 404 });
});

let total = 0;
function registrar(tipo: DadosSelo['tipo'], nome: string, dono: string) {
  const codigo = (++total).toString(16).padStart(12, '0');
  db.insert(selos)
    .values({
      criadoEm: new Date(momento),
      atualizadoEm: new Date(momento),
      codigo,
      tipo,
      nome,
      github: dono,
      discord: '',
      linkedin: '',
      arteId: 1,
      assinaturaPequeno: '',
      assinaturaGrande: '',
      autorId: '1',
      autorNome: 'Ana',
    })
    .run();
  return codigo;
}

const servico = () => criarContribuicoes({ db, logger, buscar, agora: () => new Date(momento) });
const daPagina = (codigo: string) =>
  criarSelos({ db, auditoria: {} as never, sprites: {} as never, site: 'https://site' }).publico(
    codigo,
  )!.contribuicoes;
const lidos = () => db.select().from(contribuicoes).all();

beforeEach(() => {
  db = abrirBanco(':memory:');
  momento = Date.parse('2026-12-17T12:00:00Z');
  github = {};
  buscar.mockClear();
  logger.warn.mockClear();
  const vazio = new PNG({ width: 60, height: 60 });
  vazio.data.fill(0xff);
  const dados = Grade.dePng(vazio, 1)!.paraPng(1);
  const ajustes = { recorteX: 0, recorteY: 0, recorteLado: 48, grandeX: 0 };
  db.insert(selosArtes)
    .values({
      id: 1,
      criadoEm: new Date(momento),
      tipo: 'projeto',
      dados,
      ajustes,
      autorId: '1',
      autorNome: 'Ana',
    })
    .run();
});

describe('contribuições do GitHub', () => {
  it('soma os commits da pessoa nos projetos com selo, do maior para o menor', async () => {
    const ana = registrar('expert', 'Ana', 'Ana-Dev');
    registrar('projeto', 'Pequeno', 'ana/pequeno');
    registrar('projeto', 'Grande', 'Time/Grande');
    github = {
      'ana/pequeno': () => Response.json([pessoa('ana-dev', 3)]),
      'time/grande': () => Response.json([pessoa('bia', 90), pessoa('ANA-dev', 40)]),
    };
    expect(daPagina(ana)).toBeNull();
    await servico().atualizar();
    expect(daPagina(ana)).toEqual({
      total: 43,
      itens: [
        {
          nome: 'Grande',
          github: 'Time/Grande',
          pagina: 'https://site/selo/' + total.toString(16).padStart(12, '0'),
          commits: 40,
        },
        expect.objectContaining({ nome: 'Pequeno', commits: 3 }),
      ],
    });
  });

  it('a página do projeto mostra só quem tem selo de expert', async () => {
    const app = registrar('projeto', 'App', 'time/app');
    registrar('expert', 'Ana', 'ana');
    registrar('expert', 'Sem GitHub', '');
    registrar('expert', 'Sem commits', 'constructor');
    github = { 'time/app': () => Response.json([pessoa('ana', 5), pessoa('bia', 9)]) };
    await servico().atualizar();
    expect(daPagina(app)).toMatchObject({ total: 5, itens: [{ nome: 'Ana', commits: 5 }] });
  });

  it('dois selos do mesmo repositório contam uma vez', async () => {
    const ana = registrar('expert', 'Ana', 'ana');
    registrar('projeto', 'Nome antigo', 'time/app');
    registrar('projeto', 'Nome novo', 'Time/App');
    github = { 'time/app': () => Response.json([pessoa('ana', 5)]) };
    await servico().atualizar();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(daPagina(ana)).toMatchObject({ total: 5, itens: [{ nome: 'Nome novo' }] });
  });

  it('lê todas as páginas de contribuidores', async () => {
    const ana = registrar('expert', 'Ana', 'ana');
    registrar('projeto', 'App', 'time/app');
    const cheia = Array.from({ length: 100 }, (_, i) => pessoa(`p${i}`, 200 - i));
    github = {
      'time/app#1': () => Response.json(cheia),
      'time/app#2': () => Response.json([pessoa('ana', 1)]),
    };
    await servico().atualizar();
    expect(daPagina(ana)?.total).toBe(1);
  });

  it('só lê de novo depois de 6 horas, e a falha mantém o último número', async () => {
    const ana = registrar('expert', 'Ana', 'ana');
    registrar('projeto', 'App', 'time/app');
    github = { 'time/app': () => Response.json([pessoa('ana', 5)]) };
    await servico().atualizar();
    momento += 5 * HORA;
    await servico().atualizar();
    expect(buscar).toHaveBeenCalledTimes(1);

    momento += HORA;
    github = { 'time/app': () => new Response('', { status: 500 }) };
    await servico().atualizar();
    expect(logger.warn).toHaveBeenCalledOnce();
    expect(daPagina(ana)?.total).toBe(5);

    github = { 'time/app': () => Response.json([pessoa('ana', 7)]) };
    await servico().atualizar();
    expect(daPagina(ana)?.total).toBe(7);
  });

  it('uma falha não impede os outros projetos, mas o limite do GitHub para a rodada', async () => {
    registrar('projeto', 'A', 'time/a');
    registrar('projeto', 'B', 'time/b');
    github = {
      'time/a': () => new Response('', { status: 451 }),
      'time/b': () => Response.json([pessoa('ana', 1)]),
    };
    await servico().atualizar();
    expect(lidos().map((c) => c.repositorio)).toEqual(['time/b']);

    momento += 7 * HORA;
    buscar.mockClear();
    github['time/a'] = () =>
      new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    await servico().atualizar();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('esquece o projeto que ficou privado, saiu do GitHub ou perdeu o selo', async () => {
    const ana = registrar('expert', 'Ana', 'ana');
    registrar('projeto', 'App', 'time/app');
    registrar('projeto', 'Só o dono', 'time');
    github = { 'time/app': () => Response.json([pessoa('ana', 5)]) };
    await servico().atualizar();
    expect(buscar).toHaveBeenCalledTimes(1);

    momento += 7 * HORA;
    github = {};
    await servico().atualizar();
    expect(daPagina(ana)).toBeNull();

    db.delete(selos).run();
    await servico().atualizar();
    expect(lidos()).toEqual([]);
  });
});

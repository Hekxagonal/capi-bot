import { readFileSync } from 'node:fs';
import { PermissionFlagsBits as P } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { caminhoServidor } from '../src/paths';
import { lerEstrutura } from '../src/setup/estrutura';
import {
  aplicar,
  passosParaAplicar,
  planejar,
  reordenar,
  type Estado,
  type Passo,
  type Servidor,
} from '../src/setup/plano';

const yaml = readFileSync(caminhoServidor('structure/servidor.yaml'), 'utf8');
const estrutura = lerEstrutura(yaml);

/** In-memory server that behaves like Discord for the steps the script can run. */
function servidorSimulado(recusaComunidade = false) {
  const estado: Estado = {
    nome: 'Teste',
    config: { nivelVerificacao: 'nenhum', filtroConteudo: 'outro', notificacoes: 'todas' },
    comunidade: null,
    cargos: [],
    canais: [],
    automod: [],
    mensagens: {},
    cargosAcimaDoBot: [],
  };
  let proximoId = 1;
  function salvar<T extends { id: string }>(lista: T[], item: Omit<T, 'id'>, id?: string) {
    const novo = { ...item, id: id ?? String(proximoId++) } as T;
    const indice = lista.findIndex((i) => i.id === id);
    if (indice >= 0) lista[indice] = novo;
    else lista.push(novo);
  }
  function ordenar<T extends { nome: string }>(lista: T[], nomes: string[]) {
    const ordem = reordenar(
      lista.map((i) => i.nome),
      nomes,
    );
    return ordem.map((n) => lista.find((i) => i.nome === n) as T);
  }
  const servidor: Servidor = {
    lerEstado: async () => structuredClone(estado),
    async executar(passo: Passo) {
      switch (passo.tipo) {
        case 'servidor':
          estado.config = passo.config;
          return;
        case 'comunidade':
          if (recusaComunidade) throw new Error('recusado');
          estado.comunidade = passo.config;
          return;
        case 'cargo':
          return salvar(estado.cargos, passo.cargo, passo.id);
        case 'ordem-cargos':
          estado.cargos = ordenar(estado.cargos, passo.nomes);
          return;
        case 'canal':
          if (['anuncios', 'palco'].includes(passo.canal.tipo) && !estado.comunidade) {
            throw new Error('exige Comunidade');
          }
          return salvar(estado.canais, passo.canal, passo.id);
        case 'ordem-canais': {
          const doGrupo = (c: Estado['canais'][number]) =>
            passo.categoria ? c.categoria === passo.categoria : c.tipo === 'categoria';
          const grupo = ordenar(estado.canais.filter(doGrupo), passo.nomes);
          estado.canais = [...estado.canais.filter((c) => !doGrupo(c)), ...grupo];
          return;
        }
        case 'automod':
          return salvar(estado.automod, passo.regra, passo.id);
        case 'mensagem':
          estado.mensagens[passo.canal] = { id: '1', texto: passo.texto };
      }
    },
  };
  return { estado, servidor };
}

async function rodar(servidor: Servidor, atualizar = false) {
  const passos = passosParaAplicar(planejar(estrutura, await servidor.lerEstado()), atualizar);
  const falhas: string[] = [];
  await aplicar(passos, servidor, (p, erro) => void (erro && falhas.push(p.titulo)));
  return { passos, falhas };
}

describe('servidor.yaml', () => {
  it('é recusado inteiro quando tem um erro', () => {
    expect(() => lerEstrutura(yaml.replace('acesso: palco', 'acesso: nada'))).toThrow(/nada/);
    expect(() => lerEstrutura(yaml.replace('Administrator', 'Administrador'))).toThrow(/inválido/);
    expect(() => lerEstrutura(yaml.replace('tipo: voz', 'tipo: voz, cor: x'))).toThrow(/inválido/);
  });
});

describe('plano', () => {
  it('cria tudo num servidor vazio e não muda nada na segunda vez', async () => {
    const { estado, servidor } = servidorSimulado();
    expect((await rodar(servidor)).falhas).toEqual([]);
    expect(estado.cargos.map((c) => c.nome)).toEqual(estrutura.cargos.map((c) => c.nome));
    const inicio = estado.canais.filter((c) => c.categoria === 'Início').map((c) => c.nome);
    expect(inicio).toEqual(['boas-vindas', 'regras', 'anúncios', 'atualizações', 'apresente-se']);

    const antes = structuredClone(estado);
    expect((await rodar(servidor, true)).passos).toEqual([]);
    expect(estado).toEqual(antes);
  });

  it('continua de onde parou quando a Comunidade é ativada à mão', async () => {
    const { estado, servidor } = servidorSimulado(true);
    const { falhas } = await rodar(servidor);
    expect(falhas).toContain('Modo Comunidade');
    expect(falhas).toContain('Canal Palco');
    estado.comunidade = {
      descricao: estrutura.servidor.descricao,
      canalRegras: 'regras',
      canalAtualizacoes: 'org-geral',
    };
    expect((await rodar(servidor)).falhas).toEqual([]);
    expect((await rodar(servidor, true)).passos).toEqual([]);
  });

  it('mantém o que já existe e só corrige diferenças com --atualizar', async () => {
    const { estado, servidor } = servidorSimulado();
    await rodar(servidor);
    const geral = estado.canais.find((c) => c.nome === 'geral')!;
    geral.acessos = { todos: { permitir: 0n, negar: P.SendMessages } };
    estado.cargos.reverse();
    estado.canais.push({ ...geral, id: 'extra', nome: 'canal-de-fora' });
    estado.cargos.push({ ...estado.cargos[0]!, id: 'extra', nome: 'Cargo de fora' });

    expect((await rodar(servidor)).passos).toEqual([]);
    const { passos } = await rodar(servidor, true);
    expect(passos.map((p) => p.titulo)).toEqual(['Ordem dos cargos', 'Canal geral']);
    expect(estado.canais.some((c) => c.nome === 'canal-de-fora')).toBe(true);
    expect(estado.cargos.some((c) => c.nome === 'Cargo de fora')).toBe(true);
    expect((await rodar(servidor, true)).passos).toEqual([]);
  });

  it('fecha os canais da Organização para todos e os de leitura para escrita', async () => {
    const { estado, servidor } = servidorSimulado();
    await rodar(servidor);
    const acesso = (nome: string) => estado.canais.find((c) => c.nome === nome)!.acessos;
    expect(acesso('org-geral').todos!.negar & P.ViewChannel).toBeTruthy();
    expect(acesso('org-geral')['Moderação']!.permitir & P.SendMessages).toBeTruthy();
    expect(acesso('regras').todos!.negar & P.SendMessages).toBeTruthy();
    expect(acesso('regras').todos!.negar & P.ViewChannel).toBeFalsy();
    expect(acesso('geral').todos).toEqual({ permitir: 0n, negar: 0n });
  });
});

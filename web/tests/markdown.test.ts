import { describe, expect, it } from 'vitest';
import { lerMarkdown } from '../src/markdown';

describe('importar .md', () => {
  it('usa o front matter para preencher os campos', () => {
    const lido = lerMarkdown(
      '﻿---\ntitle: Olá MCP\nslug: ola-mcp\ndescription: Um resumo\ntags: [MCP, Agentes]\n---\n\nTexto aqui.\n',
    );
    expect(lido).toEqual({
      titulo: 'Olá MCP',
      slug: 'ola-mcp',
      resumo: 'Um resumo',
      tags: ['MCP', 'Agentes'],
      conteudo: 'Texto aqui.\n',
    });
  });

  it('sem front matter, o primeiro título vira o título do artigo', () => {
    expect(lerMarkdown('# Meu artigo\n\nCorpo.')).toEqual({
      titulo: 'Meu artigo',
      conteudo: 'Corpo.',
    });
  });

  it('aceita tags em texto e ignora slug inválido e front matter quebrado', () => {
    expect(lerMarkdown('---\ntags: a, b\nslug: Com Espaço\n---\nX')).toEqual({
      tags: ['a', 'b'],
      conteudo: 'X',
    });
    const quebrado = '---\ntitle: [aberto\n---\nX';
    expect(lerMarkdown(quebrado).conteudo).toBe(quebrado);
  });
});

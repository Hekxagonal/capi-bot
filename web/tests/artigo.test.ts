import { citarPrompt, promptsCitados } from '@cbb/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { comecoDoPrompt } from '../src/publico/CitacaoDePrompt';
import { TextoDoArtigo } from '../src/publico/TextoDoArtigo';

const html = (texto: string) =>
  renderToStaticMarkup(createElement(TextoDoArtigo, { texto }))
    .replace(/<link rel="preload"[^>]*>/g, '')
    .replace(/\n/g, '');

describe('HTML nos artigos', () => {
  it.each([
    ['H<sub>2</sub>O e x<sup>2</sup>', '<p>H<sub>2</sub>O e x<sup>2</sup></p>'],
    ['<kbd>Ctrl</kbd> + <kbd>C</kbd>', '<p><kbd>Ctrl</kbd> + <kbd>C</kbd></p>'],
    ['um<br>dois', '<p>um<br/>dois</p>'],
    ['<h2 align="center">Título</h2>', '<h2 align="center">Título</h2>'],
    [
      '<details>\n<summary>Ver mais</summary>\n\nTexto **forte**\n\n</details>',
      '<details><summary>Ver mais</summary><p>Texto <strong>forte</strong></p></details>',
    ],
    ['antes <!-- nota --> depois', '<p>antes  depois</p>'],
  ])('mostra %s', (texto, esperado) => {
    expect(html(texto)).toBe(esperado);
  });

  it('mostra imagem com tamanho, centralizada e com link', () => {
    const r = html(
      '<p align="center">\n  <a href="https://a.com"><img src="https://painel.a.com/api/publico/imagens/1.png" alt="Logo" width="200"></a>\n</p>',
    );
    expect(r).toContain('<p align="center">');
    expect(r).toContain('<a href="https://a.com" target="_blank" rel="noreferrer">');
    expect(r).toMatch(/<img src="\/api\/publico\/imagens\/1\.png" alt="Logo"[^>]* width="200"/);
  });

  it.each([
    '<script>alert(1)</script>',
    '<style>body{display:none}</style>',
    '<iframe src="https://a.com"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<img src="x" onerror="alert(1)">',
    '<a href="javascript:alert(1)">oi</a>',
    '[oi](javascript:alert(1))',
    '<p style="position:fixed" onclick="alert(1)">oi</p>',
    '<form action="https://a.com"><input name="senha"><button>Enviar</button></form>',
    '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    '<object data="https://a.com"></object><embed src="https://a.com">',
    '<meta http-equiv="refresh" content="0;url=https://a.com"><base href="https://a.com">',
  ])('tira o que é perigoso: %s', (texto) => {
    expect(html(`${texto}\n\nfim`)).not.toMatch(
      /<(script|style|iframe|form|button|svg|object|embed|meta|base)|javascript:|style=|\son\w+=|name="senha"/i,
    );
  });

  it('as notas de rodapé e as âncoras levam ao lugar certo', () => {
    const r = html('Texto[^1] e [link](#parte).\n\n<a id="parte"></a>\n\n[^1]: Nota.');
    const ids = [...r.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const destinos = [...r.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(destinos).toHaveLength(3);
    for (const destino of destinos) expect(ids).toContain(destino);
  });

  it('continua com as tabelas, as listas de tarefas e o código do Markdown', () => {
    const r = html('| a |\n|:-:|\n| 1 |\n\n- [x] ok\n\n```ts\nconst a: Array<string> = [];\n```');
    expect(r).toContain('<td style="text-align:center">1</td>');
    expect(r).toContain('type="checkbox"');
    expect(r).toContain('<code class="language-ts">const a: Array&lt;string&gt; = [];</code>');
  });
});

describe('prompts citados nos artigos', () => {
  it('a citação vira um terminal com o trecho, e o código comum continua código', () => {
    const r = html('Veja:\n\n```prompt:revisor\nVocê é <b>um</b> revisor.\n```\n\nFim.');
    expect(r).toContain('class="terminal"');
    expect(r).toContain('Você é &lt;b&gt;um&lt;/b&gt; revisor.');
    expect(r).not.toContain('<pre>');
    for (const outro of ['```ts\n1\n```', '```prompt:../x\n1\n```', '```prompt\n1\n```']) {
      expect(html(outro)).toContain('<pre>');
    }
  });

  it('acha os prompts citados, menos os de exemplos dentro de outro bloco', () => {
    const texto = [
      citarPrompt('primeiro'),
      citarPrompt('com-codigo', 'Use:\n```ts\n1\n```'),
      '````markdown\n```prompt:exemplo\n```\n````',
      '> ~~~prompt:citado\n> ~~~',
      'prompt:solto e `prompt:no-codigo`',
      citarPrompt('primeiro'),
    ].join('\n\n');
    expect(promptsCitados(texto)).toEqual(['primeiro', 'com-codigo', 'citado']);
    expect(html(citarPrompt('com-codigo', 'Use:\n```ts\n1\n```'))).toContain('```ts');
  });

  it('mostra só o começo de um prompt longo, sem cortar palavras', () => {
    expect(comecoDoPrompt('a\nb\nc\nd\ne\nf\ng')).toBe('a\nb\nc\nd\ne\nf');
    const comeco = comecoDoPrompt('palavra '.repeat(100));
    expect(comeco.length).toBeLessThanOrEqual(320);
    expect(comeco).toMatch(/palavra$/);
  });
});

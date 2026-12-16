import { describe, expect, it, vi } from 'vitest';
import { criarDocumentacao } from '../src/services/documentacao';
import { baixar } from '../src/services/fontes';
import { criarNovidades } from '../src/services/novidades';

/** Answers each address with a text, and with 404 the ones that are not in the list. */
const web = (paginas: Record<string, string>) =>
  vi.fn(async (url: string | URL | Request, _opcoes?: RequestInit) => {
    const texto = paginas[String(url)];
    return new Response(texto ?? 'nada', { status: texto === undefined ? 404 : 200 });
  });
const mcp = (...textos: string[]) =>
  `event: message\ndata: ${JSON.stringify({
    result: { content: textos.map((text) => ({ type: 'text', text })) },
  })}\n\n`;
const API = 'https://platform.claude.com/docs/mcp';
const CODE = 'https://code.claude.com/docs/mcp';

describe('endereços', () => {
  it('só sai para os endereços oficiais, por https e sem seguir redirecionamento', async () => {
    const buscar = web({ 'https://claude.com/changelog': 'ok' });
    expect(await baixar(buscar, 'https://claude.com/changelog')).toBe('ok');
    expect(buscar.mock.lastCall?.[1]).toMatchObject({ redirect: 'error' });
    buscar.mockClear();
    for (const url of [
      'http://claude.com/x',
      'https://claude.com.evil.com/x',
      'http://169.254.169.254/latest',
    ]) {
      await expect(baixar(buscar, url)).rejects.toThrow('fora da lista');
    }
    expect(buscar).not.toHaveBeenCalled();
  });

  it('desiste de uma página grande demais', async () => {
    const buscar = web({ 'https://claude.com/x': 'a'.repeat(5_000_001) });
    await expect(baixar(buscar, 'https://claude.com/x')).rejects.toThrow('grande demais');
  });

  it('não abre links de fora da documentação', async () => {
    const buscar = web({});
    const { abrir } = criarDocumentacao(buscar);
    for (const link of [
      'https://evil.com/docs/x',
      'https://platform.claude.com/settings/keys',
      'https://platform.claude.com/docs/../settings',
      'https://code.claude.com:8443/docs/x',
      'https://eu@code.claude.com/docs/x',
      'javascript:alert(1)',
      'hooks',
    ]) {
      expect(await abrir(link, '')).toBeNull();
    }
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe('documentação', () => {
  it('lê a busca da API e a do Claude Code no mesmo formato', async () => {
    const buscar = web({
      [API]: mcp(
        'Found 1 results for "x":\n\n### 1. Models › Pricing\n**Kind:** prose_page\n' +
          '**URL:** https://platform.claude.com/docs/en/pricing\n**Description:** Prices.\n\nAll in USD...\n\n---\n',
      ),
      [CODE]: mcp(
        'Title: Hooks\nLink: https://code.claude.com/docs/en/hooks#a\nPage: en/hooks\nContent: <h2 id="a">\n  Hooks\n</h2>\n\nRun commands.',
        'Title: Fora\nLink: https://evil.com/docs\nContent: x',
      ),
    });
    const { buscar: procurar } = criarDocumentacao(buscar);
    expect(await procurar('api', 'price')).toEqual([
      {
        titulo: 'Models › Pricing',
        link: 'https://platform.claude.com/docs/en/pricing',
        trecho: 'Prices.\nAll in USD...',
      },
    ]);
    const doClaudeCode = await procurar('claude_code', 'hooks');
    expect(doClaudeCode).toHaveLength(1);
    expect(doClaudeCode[0]).toMatchObject({ titulo: 'Hooks' });
    expect(doClaudeCode[0]!.trecho).toMatch(/^Hooks\s+Run commands\.$/);
  });

  it('sem resultado devolve vazio, e um formato desconhecido é falha', async () => {
    const vazia = criarDocumentacao(web({ [API]: mcp('No results found for "x".') }));
    expect(await vazia.buscar('api', 'x')).toEqual([]);
    const mudou = criarDocumentacao(web({ [API]: '{"error":{"message":"não"}}' }));
    await expect(mudou.buscar('api', 'x')).rejects.toThrow();
  });

  it('de uma página longa, leva a seção da âncora e as do assunto, e lista as outras', async () => {
    const enche = 'palavra '.repeat(700);
    const pagina = [
      '> ## Documentation Index\n> Fetch\n',
      '# Guia\n\nAbertura.',
      `## Instalar\n\n${enche}`,
      '## Bloquear\n\n```bash\n# comentário com exit\nexit 2\n```',
      '## Pré uso\n\nAlvo da âncora.',
      `## Outra\n\n${enche}`,
    ].join('\n');
    const buscar = web({ 'https://code.claude.com/docs/en/hooks.md': pagina });
    const aberta = await criarDocumentacao(buscar).abrir(
      'https://code.claude.com/docs/en/hooks#pre-uso',
      'exit',
    );
    expect(aberta!.link).toBe('https://code.claude.com/docs/en/hooks#pre-uso');
    expect(aberta!.texto).toContain('exit 2');
    expect(aberta!.texto).toContain('Alvo da âncora.');
    expect(aberta!.texto).not.toContain('Documentation Index');
    expect(aberta!.texto.length).toBeLessThan(9_100);
  });

  it('abre uma novidade do site, só com o texto do artigo', async () => {
    const link = 'https://claude.com/changelog/voz';
    const buscar = web({
      [link]: '<nav>Menu</nav><article><h1>Voz</h1><p>It&#x27;s &amp;lt;b&gt; on</p></article>',
    });
    const aberta = await criarDocumentacao(buscar).abrir(link, '');
    expect(aberta!.texto).toBe("Voz\nIt's &lt;b> on");
    expect(await criarDocumentacao(buscar).abrir(`${link}2`, '')).toBeNull();
  });
});

describe('novidades', () => {
  const CHANGELOG = 'https://code.claude.com/docs/en/changelog.md';
  const NOTAS = 'https://platform.claude.com/docs/en/release-notes/overview.md';
  const versoes = Array.from(
    { length: 9 },
    (_, i) =>
      `**2.1.${9 - i}**\n\nDecember ${9 - i}, 2026\n\n**Added**\n\n* Added voice ${9 - i}\n* Fixed [docs](https://x.com)`,
  ).join('\n\n');

  it('lê as versões do Claude Code, com data, e acha uma versão exata', async () => {
    const { ver } = criarNovidades(web({ [CHANGELOG]: versoes }));
    const recentes = await ver('claude_code');
    expect(recentes).toMatchObject({ cortado: true, desde: '2026-12-01' });
    expect(recentes.novidades).toHaveLength(5);
    expect(recentes.novidades[0]).toMatchObject({
      titulo: '2.1.9',
      data: '2026-12-09',
      itens: ['Added voice 9', 'Fixed docs'],
    });
    const { novidades } = await ver('claude_code', { versao: '2.1.3' });
    expect(novidades.map((n) => n.titulo)).toEqual(['2.1.3']);
  });

  it('com termos, filtra os itens e inclui sempre o mais antigo', async () => {
    const { ver } = criarNovidades(web({ [CHANGELOG]: versoes }));
    const { novidades } = await ver('claude_code', { termos: 'Voice' });
    expect(novidades.map((n) => n.titulo)).toEqual(['2.1.9', '2.1.8', '2.1.7', '2.1.6', '2.1.1']);
    expect(novidades.at(-1)!.itens).toEqual(['Added voice 1']);
    expect((await ver('claude_code', { termos: 'voice inexistente' })).novidades).toEqual([]);
  });

  it('lê as notas da API e o feed geral', async () => {
    const { ver } = criarNovidades(
      web({
        [NOTAS]: '# Notes\n\n### December 2, 2026\n\n* We launched X.\n\n### May 1st, 2025\n* Old',
        'https://claude.com/changelog/rss.xml':
          '<item><title>A &amp; B</title><link>https://claude.com/changelog/a</link><pubDate>Mon, 14 Dec 2026 12:00:00 GMT</pubDate></item>',
      }),
    );
    expect((await ver('api')).novidades[0]).toMatchObject({ data: '2026-12-02' });
    expect((await ver('geral')).novidades).toEqual([
      { titulo: 'A & B', link: 'https://claude.com/changelog/a', data: '2026-12-14', itens: [] },
    ]);
  });

  it('guarda por uma hora, e não guarda uma falha', async () => {
    let agora = 0;
    const buscar = web({ [CHANGELOG]: versoes });
    const { ver } = criarNovidades(buscar, () => agora);
    buscar.mockResolvedValueOnce(new Response('formato novo'));
    await expect(ver('claude_code')).rejects.toThrow('Não deu para ler');
    await ver('claude_code');
    await ver('claude_code', { termos: 'voice' });
    expect(buscar).toHaveBeenCalledTimes(2);
    agora += 60 * 60_000;
    await ver('claude_code');
    expect(buscar).toHaveBeenCalledTimes(3);
  });
});

import { EmbedBuilder, type MessageMentionOptions } from 'discord.js';

export const LIMITE_DISCORD = 2000;

/** Nobody can be pinged by the text: not @everyone, not @here, not roles, not users. */
export const SEM_MENCOES = { parse: [], repliedUser: false } satisfies MessageMentionOptions;
/** Same, except for the person being answered. */
export const SO_QUEM_PERGUNTOU = { parse: [], repliedUser: true } satisfies MessageMentionOptions;

/** Notices go in embeds, so they have no text content and stay out of the conversation history. */
export const aviso = (texto: string) => ({
  embeds: [new EmbedBuilder().setDescription(texto).setColor(0xd97757)],
  allowedMentions: SEM_MENCOES,
});

const CERCA = /^\s*```(\S*)/;

/** Splits on line breaks. A code block cut in the middle is closed and reopened in the next part. */
export function dividirMensagem(texto: string, limite = LIMITE_DISCORD): string[] {
  const partes: string[] = [];
  let atual = '';
  let bloco: string | null = null;
  // Room for closing the block with a line break and three backticks.
  const util = limite - 4;

  const fechar = () => {
    if (atual.trim()) partes.push(bloco === null ? atual : `${atual}\n\`\`\``);
    atual = bloco === null ? '' : `\`\`\`${bloco}`;
  };

  for (const linha of texto.split('\n')) {
    let resto = linha;
    while (atual.length + 1 + resto.length > util) {
      const soAbertura = bloco !== null && atual === `\`\`\`${bloco}`;
      if (atual && !soAbertura) {
        fechar();
        continue;
      }
      // A single line longer than a whole message: cut at a space when there is one.
      const espaco = util - atual.length - 1;
      const corte = resto.lastIndexOf(' ', espaco);
      const fim = corte > 0 ? corte : espaco;
      atual += (atual && '\n') + resto.slice(0, fim);
      resto = resto.slice(fim).trimStart();
      fechar();
    }
    atual += (atual && '\n') + resto;
    const cerca = CERCA.exec(linha);
    if (cerca) bloco = bloco === null ? (cerca[1] ?? '') : null;
  }
  if (atual.trim()) partes.push(atual);
  return partes;
}

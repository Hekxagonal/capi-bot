# Capi

Como instalar, configurar e publicar está no [README](README.md). O gerador de mídia tem instruções próprias, em `media-generator/AGENTS.md`.

## Servidor de desenvolvimento

Mantenha a Capi sempre rodando em http://localhost:5173 durante o desenvolvimento. São dois processos, iniciados na raiz:

| Comando           | O que liga                                | Porta |
| ----------------- | ----------------------------------------- | ----- |
| `npm run dev`     | Bot e API, que reiniciam ao salvar        | 3000  |
| `npm run dev:web` | Painel e páginas públicas, pelo Vite      | 5173  |

- Ao começar e ao terminar uma tarefa, confira se as duas portas respondem. Se uma estiver parada, ligue o processo dela.
- Não use outra porta para a Capi: o login do Discord só volta para a 5173. O Vite não sobe se ela estiver ocupada; libere a porta em vez de trocar o número.
- Se a pessoa já tiver iniciado um servidor, você pode parar e rodar o seu, sem pedir. Antes de parar, confira que o processo da porta é deste repositório; se for de outro projeto, pergunte.
- Deixe um processo só em cada porta. Dois bots ligados com o mesmo token respondem em dobro.
- Antes de ligar o bot, confira que o `DISCORD_TOKEN` do `.env` é o do bot de testes, e não o de produção, sem mostrar o valor.
- Ao terminar, deixe a Capi rodando.

## Depois de publicar: novidades da Capi

Depois de cada publicação em produção, com a versão nova no ar e conferida, atualize `server/knowledge/novidades-da-capi.yaml`. É dele que a Capi tira as mensagens sobre ela mesma em #atualizações.

1. Veja se a publicação trouxe algo que os membros percebem: função nova, mudança de uso ou correção de um problema que eles viam. Se for só interna (refatoração, testes, infraestrutura, painel da equipe), não mexa no arquivo.
2. Veja o que a Capi já enviou, e quando. No servidor, em `/opt/capi`:

   ```bash
   sudo docker compose -f deploy/compose.yml exec -T bot node --input-type=module <<'E'
   import Database from 'better-sqlite3';
   const db = new Database(process.env.DATABASE_PATH, { readonly: true });
   for (const n of db.prepare("select chave, criado_em from atualizacoes where chave like 'capi:%'").all())
     console.log(n.chave, new Date(n.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }));
   E
   ```

3. Compare com cada item do arquivo, pelo `id` (a chave é `capi:<id>`) e pelo horário do envio:
   - **Ainda não enviado** (o `id` não aparece): mantenha o item e acrescente o novo no começo do arquivo.
   - **Já enviado** (o `id` aparece, com horário): apague o item e coloque o novo no lugar.
4. Faça o commit e publique de novo. A Capi só lê o arquivo ao ligar: sem essa segunda publicação, a novidade não sai. Essa segunda publicação não pede outra novidade.
5. Rode a consulta outra vez e confirme que o `id` novo aparece.

Ao escrever o item:

- Use um `id` que nunca existiu, mesmo entre os apagados (confira na consulta). Com um `id` repetido, a Capi acha que já enviou e não manda nada.
- Em `data`, ponha o dia da publicação. Itens com mais de 14 dias não são enviados.
- Escreva em português, na voz da Capi, para os membros: o que mudou e como usar, sem detalhes de código. Conte só o que já está funcionando em produção.
- Mostre o texto à pessoa antes de publicar: ele vai para toda a comunidade.

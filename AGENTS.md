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

Depois de cada publicação em produção, com a versão nova no ar e conferida, conte a novidade à comunidade:

1. Veja se a publicação trouxe algo que os membros percebem: função nova, mudança de uso ou correção de um problema que eles viam. Se for só interna (refatoração, testes, infraestrutura, painel da equipe), pare aqui.
2. Escreva o título e o texto em português, na voz da Capi: o que mudou e como usar, sem detalhes de código. Conte só o que já funciona em produção.
3. Mostre o texto à pessoa e espere o OK: ele vai para toda a comunidade.
4. Chame `publicar_novidade_capi`, no MCP do painel de produção. A mensagem sai na hora em #atualizações.

Se a ferramenta der erro, confira o canal antes de tentar de novo, para não repetir a mensagem. Se o MCP não estiver conectado, avise a pessoa e entregue o texto.

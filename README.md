# Claude Builders Brasil Bot

Bot do Discord e painel web da **Claude Builders Brasil**, comunidade independente em português para quem constrói com o Claude. Sem vínculo oficial com a Anthropic.

- Responde perguntas em #pergunte-ao-bot (menção ou `/pergunta`), cada uma no seu tópico.
- Dá boas-vindas, cria eventos e envia lembretes.
- Controla o custo da API: limites por pessoa, teto diário em US$ e cache de prompt.
- Tem um painel para a Organização acompanhar o uso e mudar limites, textos e eventos.
- Monta os canais e cargos do servidor com um script.

## O que você precisa

- Node.js 22.13 ou mais novo (ou Docker)
- Um servidor do Discord em que você seja administrador
- Uma chave da API da Anthropic

## 1. Criar o bot no Discord

No [Discord Developer Portal](https://discord.com/developers/applications):

1. Clique em **New Application** e dê um nome.
2. Em **Bot**, clique em **Reset Token** e guarde o valor (`DISCORD_TOKEN`).
3. Ainda em **Bot**, ative **Server Members Intent** e **Message Content Intent**.
4. Em **OAuth2**, copie o **Client ID** (`DISCORD_CLIENT_ID`) e o **Client Secret** (`DISCORD_CLIENT_SECRET`).
5. Em **OAuth2 > Redirects**, cadastre o endereço de retorno do login. Ele precisa ser igual ao `PUBLIC_URL` mais `/auth/discord/callback`:
   - desenvolvimento: `http://localhost:5173/auth/discord/callback`
   - produção: `https://seu-dominio/auth/discord/callback`
6. Abra este endereço com o seu Client ID para convidar o bot:

   ```
   https://discord.com/oauth2/authorize?client_id=SEU_CLIENT_ID&scope=bot+applications.commands&permissions=8
   ```

7. Em **Configurações do servidor > Cargos**, arraste o cargo do bot para o topo.

Para copiar o ID do servidor (`DISCORD_GUILD_ID`), ative o Modo desenvolvedor nas configurações do Discord e clique com o botão direito no servidor.

O bot sai sozinho de qualquer servidor que não seja o configurado.

## 2. Instalar e configurar

```
npm ci
cp .env.example .env
```

Preencha a parte de **Segredos** do `.env`. Os IDs de cargos e canais vêm no próximo passo.

## 3. Montar o servidor

O script compara o servidor com [`server/structure/servidor.yaml`](server/structure/servidor.yaml) e cria o que falta. Ele nunca apaga nada e pode rodar quantas vezes você quiser.

```
npm run setup-servidor
```

Sem opções, só mostra o plano. Para aplicar (o script pede o nome do servidor como confirmação):

```
npm run setup-servidor "--" --aplicar
```

O que já existe fica como está. Para também corrigir permissões e posições diferentes do arquivo:

```
npm run setup-servidor "--" --aplicar --atualizar
```

As aspas em `"--"` são necessárias no PowerShell e não atrapalham nos outros terminais.

No final, o script mostra os **IDs para o `.env`**. Copie e cole.

### O que é feito à mão

Em **Configurações do servidor**:

- **Modo Comunidade**, se o Discord recusar a ativação pelo script. Ative e rode o script de novo, porque os canais de anúncios e o palco dependem dele.
- **Triagem de regras**, para novos membros aceitarem as regras antes de conversar.
- **Perguntas do onboarding**, para cada pessoa escolher nível e interesses.
- **Seu cargo**: dê o cargo **Organização** a quem vai administrar o bot. Ele dá acesso ao painel e é administrador do servidor.

## 4. Rodar

### Desenvolvimento

Com `PUBLIC_URL=http://localhost:5173` no `.env`, abra dois terminais:

```
npm run dev
```

```
npm run dev:web
```

A página pública abre em http://localhost:5173, o painel em http://localhost:5173/painel, e o Vite repassa `/api` e `/auth` para o bot, na porta 3000.

### Produção com Docker

```
docker compose up -d --build
```

O bot e o painel rodam no mesmo contêiner, e o banco fica no volume `dados`. O painel atende só em `127.0.0.1:3000`: coloque na frente um proxy reverso com HTTPS (Caddy, Nginx, Cloudflare Tunnel) e use no `.env`:

```
PUBLIC_URL=https://seu-dominio
TRUST_PROXY=true
```

Para rodar o script de configuração pelo Docker:

```
docker compose run --rm bot node server/dist/setup-servidor.js --aplicar
```

Para um passo a passo completo no AWS Lightsail, com backup contínuo do banco e HTTPS pelo Cloudflare Tunnel, veja [`deploy/README.md`](deploy/README.md).

### Produção sem Docker

```
npm run build
npm start
```

## Comandos

| Comando           | Quem usa    | O que faz                                              |
| ----------------- | ----------- | ------------------------------------------------------ |
| `/pergunta`       | Todos       | Pergunta ao bot, em #pergunte-ao-bot                   |
| `/evento listar`  | Todos       | Mostra os próximos eventos                             |
| `/evento criar`   | Organização | Cria o evento no Discord, anuncia e agenda os lembretes |
| `/evento cancelar` | Organização | Cancela o evento e avisa em #agenda                    |
| `/custos`         | Organização | Gasto de hoje, 7 e 30 dias, e quanto falta para o teto |
| `/limites`        | Organização | Limites atuais                                         |

No tópico, quem fez a pergunta continua a conversa **sem mencionar o bot**. As outras pessoas precisam mencioná-lo.

Por causa do Message Content Intent, o Discord entrega ao bot as mensagens de todos os canais. O texto de todas passa pelos filtros de moderação (abaixo); para responder, o bot só usa as que são dirigidas a ele em #pergunte-ao-bot e nos tópicos desse canal.

## Moderação

A página **Moderação** do painel controla filtros que o bot aplica em toda mensagem do servidor, inclusive nas editadas. Conteúdo adulto fica com o filtro do próprio Discord.

- Cada filtro é uma lista de termos (ignora acentos e maiúsculas, pega só a palavra inteira, com um mínimo de termos diferentes) ou uma expressão regular.
- **Remover na hora:** o bot apaga a mensagem e pode avisar o autor por DM. Fica guardada por 30 dias.
- **Mandar para revisão:** a mensagem continua no ar e entra na fila de revisão. Fica guardada por 60 dias.
- Na fila, a Organização ignora (falso positivo), apaga a mensagem, suspende (castigo do Discord, de 10 minutos a 28 dias) ou bane. Organização e Moderação nunca são suspensas nem banidas pelo painel.
- A contagem de ocorrências por pessoa não diminui quando as ocorrências antigas são apagadas.
- Filtros marcados como "ocultar o trecho" cortam o que bateu antes de guardar, para que uma chave de API vazada não fique no banco.

Vêm três filtros prontos: chave de API da Anthropic (remove e avisa por DM), anúncio de venda e cobrança (vão para revisão). Use "Testar uma mensagem" para ajustar os termos sem esperar alguém postar.

## Variáveis de ambiente

Os segredos e os IDs são obrigatórios. O bot não inicia sem eles e diz o que falta.

| Variável                                                                               | Para que serve                                                         |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`                          | Credenciais do aplicativo no Discord                                   |
| `DISCORD_GUILD_ID`                                                                     | ID do servidor                                                         |
| `ANTHROPIC_API_KEY`                                                                    | Chave da API da Anthropic                                              |
| `SESSION_SECRET`                                                                       | Cifra o cookie do painel. Mínimo de 32 caracteres                      |
| `PUBLIC_URL`                                                                           | Endereço do painel                                                     |
| `CARGO_ORGANIZACAO_ID`, `CARGO_MODERACAO_ID`                                           | Cargos que definem o acesso                                            |
| `CANAL_PERGUNTAS_ID`, `CANAL_BOAS_VINDAS_ID`, `CANAL_AGENDA_ID`, `CANAL_LOGS_ID`       | Canais de texto em que o bot atua                                      |
| `CANAL_PALCO_ID`, `CANAL_SALA_DE_CODIGO_ID`                                            | Canais dos eventos                                                     |

Opcionais:

| Variável                   | Padrão             | Para que serve                                       |
| -------------------------- | ------------------ | ---------------------------------------------------- |
| `CLAUDE_MODEL`             | `claude-haiku-5-5` | Modelo. Precisa ter preço em `server/src/config.ts`  |
| `DATABASE_PATH`            | `data/bot.db`      | Arquivo do banco SQLite                              |
| `HOST`                     | `127.0.0.1`        | Endereço em que o painel atende                      |
| `PORT`                     | `3000`             | Porta do painel                                      |
| `LOG_LEVEL`                | `info`             | `debug`, `info`, `warn` ou `error`                   |
| `TRUST_PROXY`              | `false`            | `true` se houver um proxy reverso na frente          |
| `PAINEL_MODERACAO_LEITURA` | `false`            | `true` deixa a Moderação ver o painel, sem alterar   |
| `SITE_URL`                 | vazio              | Domínio das páginas públicas, separado do painel     |
| `BLOG_URL`                 | vazio              | Site público do blog, para onde `/blog` leva         |
| `BLOG_ORIGENS`             | vazio              | Sites que podem ler a API pública do blog            |

Os limites abaixo são só o valor inicial. Depois que alguém salva no painel, vale o que está no painel.

| Variável             | Padrão  | Para que serve                                   |
| -------------------- | ------- | ------------------------------------------------ |
| `PERGUNTAS_POR_DIA`  | `20`    | Perguntas por pessoa por dia                     |
| `INTERVALO_SEGUNDOS` | `10`    | Intervalo entre perguntas da mesma pessoa        |
| `TETO_DIARIO_USD`    | `1`     | Gasto máximo por dia, em US$                     |
| `MAX_TOKENS`         | `600`   | Tamanho máximo da resposta                       |
| `TAMANHO_HISTORICO`  | `4`     | Mensagens anteriores no contexto (2 da pessoa e 2 do bot) |
| `TETO_TOKENS_PROMPT` | `20000` | Acima disso, o histórico mais antigo é cortado   |

O prompt do sistema, as boas-vindas e a base de conhecimento começam com os arquivos de `server/prompts` e `server/knowledge`. Depois do primeiro início, edite pelo painel, em **Conteúdo**.

## Segurança

### Se o token do bot vazar

O bot é administrador, então **quem tem o token controla o servidor inteiro**. Aja na hora:

1. No [Developer Portal](https://discord.com/developers/applications), abra o aplicativo, vá em **Bot** e clique em **Reset Token**. O token antigo para de funcionar imediatamente.
2. Coloque o novo valor no `.env` e reinicie o bot.
3. Confira o registro de auditoria do Discord para ver o que foi feito no período.

Se outros segredos também vazaram, troque o **Client Secret** em **OAuth2**, a chave no [Console da Anthropic](https://console.anthropic.com/settings/keys) e o `SESSION_SECRET` (todos precisarão entrar de novo no painel).

### Por que Administrador

Foi uma escolha consciente, para o script conseguir montar o servidor. Para o dia a dia do bot, bastariam: **Ver canais**, **Enviar mensagens** (também em tópicos), **Criar tópicos**, **Ver histórico de mensagens** e **Gerenciar eventos**, mais **Gerenciar mensagens**, **Castigar membros** e **Banir membros** para a moderação. O cargo do bot precisa ficar acima dos cargos de quem ele vai suspender ou banir. Para reduzir depois da montagem, troque as permissões do cargo do bot e libere para ele os canais em que só a Organização escreve.

### Como o código se protege

- Todo comando e toda rota declaram quem pode usar, e uma única função decide. Sem declaração, é recusado.
- O cargo é conferido de novo a cada ação, com cache de no máximo 60 segundos.
- O Claude não tem ferramentas: só devolve texto, que nunca vira ação no servidor.
- Nenhuma mensagem do bot consegue marcar `@everyone`, `@here` ou cargos.
- Não existe função para apagar canais ou cargos, expulsar ou mudar cargos de membros. Suspender e banir só existem no painel, para a Organização, a partir de uma ocorrência, e nunca contra a equipe.
- Os logs guardam só metadados das perguntas, nunca o texto. O texto guardado é só o das mensagens pegas por um filtro, e por tempo limitado.

## Contribuir

```
npm test
npm run typecheck
npm run lint
```

| Pasta    | Conteúdo                              |
| -------- | ------------------------------------- |
| `server` | Bot, API do painel e script de configuração |
| `web`    | Painel (React e Ant Design)           |
| `shared` | Schemas e tipos usados pelos dois     |

## Licença

[MIT](LICENSE)

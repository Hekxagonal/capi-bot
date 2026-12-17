# Claude Builders Brasil Bot

Bot do Discord e painel web da **Claude Builders Brasil**, comunidade independente em português para quem constrói com o Claude. Sem vínculo oficial com a Anthropic.

- Responde perguntas em #pergunte-ao-bot (menção ou `/pergunta`), cada uma no seu tópico.
- Para responder, procura artigos do blog e prompts publicados, confere quem tem selo e consulta a documentação e as notas de versão oficiais da Anthropic. São até 4 consultas por pergunta, e o custo de todas entra no teto diário.
- Publica em #atualizações, às segundas às 10h, um resumo em português das novidades oficiais do Claude, e conta ali o que mudou no próprio bot.
- Dá boas-vindas e o cargo Membro a quem entra, pergunta o nível em programação, cria eventos e envia lembretes.
- Controla o custo da API: limites por pessoa, teto diário em US$ e cache de prompt.
- Tem um painel para a Organização acompanhar o uso e mudar limites, textos e eventos.
- Monta os canais e cargos do servidor com um script.

<a href="https://claudebuildersbrasil.com/selo/63879c31c785"><img src="https://claudebuildersbrasil.com/api/publico/selos/63879c31c785/pequeno@2x.png" alt="Barro é um Projeto da comunidade Claude Builders Brasil" width="656"></a>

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
- **Perguntas do onboarding**, se quiser perguntar interesses. Não pergunte o nível ali: quem cuida dele é o bot (veja [Nível em programação](#nível-em-programação)).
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
| `/membros sincronizar` | Organização | Dá o cargo Membro a quem ainda não tem              |
| `/nivel`          | Todos       | Responde 4 perguntas e escolhe o nível em programação  |

No tópico, quem fez a pergunta continua a conversa **sem mencionar o bot**. As outras pessoas precisam mencioná-lo.

Por causa do Message Content Intent, o Discord entrega ao bot as mensagens de todos os canais. O texto de todas passa pelos filtros de moderação (abaixo); para responder, o bot só usa as que são dirigidas a ele em #pergunte-ao-bot e nos tópicos desse canal.

## Cargo Membro

O bot dá o cargo **Membro** a quem entra no servidor. Com a triagem de regras ligada, espera a pessoa aceitar as regras. Bots ficam de fora.

O bot nunca dá permissão com esse cargo. Antes de cada uso, ele confere no Discord que o cargo:

- não tem nenhuma permissão;
- não libera nada em nenhum canal;
- não é de uma integração.

Se alguma dessas condições falhar, o bot não dá o cargo e avisa em #logs-do-bot, no máximo uma vez por hora. O bot também não inicia se `CARGO_MEMBRO_ID` for o cargo da Organização, o da Moderação ou o @everyone. O cargo do bot precisa ficar acima de Membro, dos cargos de nível e de Expert da comunidade.

Para quem entrou antes dessa funcionalidade, ou enquanto o bot estava fora do ar, use `/membros sincronizar`. O bot dá o cargo em segundo plano e avisa em #logs-do-bot quando termina. Cada atribuição aparece no registro de auditoria do Discord, com o motivo "Cargo de entrada, dado pela Capi".

## Nível em programação

A mensagem de boas-vindas traz o botão **Descobrir meu nível**. O bot também mantém uma mensagem fixada com o mesmo botão em #boas-vindas, e `/nivel` refaz o questionário a qualquer momento.

O questionário tem 4 perguntas, e só quem clicou vê. Cada resposta vale de 0 a 3 pontos:

| Pontos | Cargo         |
| ------ | ------------- |
| 0 a 4  | Iniciante     |
| 5 a 8  | Intermediário |
| 9 a 12 | Avançado      |

O nível é declarado pela pessoa, não é uma prova. As perguntas ficam em [`server/src/bot/nivel.ts`](server/src/bot/nivel.ts).

A página **Membros** do painel mostra quantas pessoas escolheram cada nível e, na aba **Níveis**, o nível, os pontos e a data da resposta de cada uma. Os agentes leem o mesmo em `listar_niveis` e o total por nível em `visao_geral`. Quem sai do servidor tem a resposta apagada. Quem mudar o cargo de nível à mão no Discord continua aparecendo com a última resposta.

Ao confirmar, o bot dá o cargo do nível e tira os outros dois níveis. Ele nunca tira Membro nem mexe em outros cargos. Os cargos de nível seguem a mesma trava do cargo Membro: o bot confere que não têm permissões antes de cada uso e não inicia se algum ID repetir outro cargo automático.

## Moderação

A página **Moderação** do painel controla filtros que o bot aplica em toda mensagem do servidor, inclusive nas editadas. Conteúdo adulto fica com o filtro do próprio Discord.

- Cada filtro é uma lista de termos (ignora acentos e maiúsculas, pega só a palavra inteira, com um mínimo de termos diferentes) ou uma expressão regular.
- **Remover na hora:** o bot apaga a mensagem e pode avisar o autor por DM. Fica guardada por 30 dias.
- **Mandar para revisão:** a mensagem continua no ar e entra na fila de revisão. Fica guardada por 60 dias.
- Na fila, a Organização ignora (falso positivo), apaga a mensagem, suspende (castigo do Discord, de 10 minutos a 28 dias) ou bane. Organização e Moderação nunca são suspensas nem banidas pelo painel.
- A contagem de ocorrências por pessoa não diminui quando as ocorrências antigas são apagadas.
- Filtros marcados como "ocultar o trecho" cortam o que bateu antes de guardar, para que uma chave de API vazada não fique no banco.

Vêm três filtros prontos: chave de API da Anthropic (remove e avisa por DM), anúncio de venda e cobrança (vão para revisão). Use "Testar uma mensagem" para ajustar os termos sem esperar alguém postar.

## Prompts

A página pública `/prompts` é uma biblioteca de prompts prontos para copiar, com busca por título, descrição e tag. Cada prompt tem o próprio endereço, em `/prompts/<slug>`.

Quem cuida dela é a Organização, na página **Prompts** do painel ou por um agente. Um prompt nasce como rascunho e só aparece no site depois de publicado. Ao excluir um, uma cópia completa fica na Auditoria.

Um artigo do blog pode citar um prompt: no editor, use o botão **Citar um prompt**. O artigo mostra um terminal de uma linha, com o título, que se expande com o prompt inteiro para copiar, e a página do prompt lista os artigos que o citam. No Markdown, a citação é um bloco de código com a linguagem `prompt:<slug>`:

````markdown
```prompt:revisor-de-codigo
O trecho que aparece abaixo do título, com o terminal fechado. Sem nada aqui, fica só a linha.
```
````

## Imagens do blog

No editor de um artigo, o botão **Adicionar imagem** envia arquivos novos ou reutiliza uma imagem já enviada, no ponto em que está o cursor. Também dá para colar ou arrastar para o texto. A capa usa a mesma escolha. O cartão **Imagens** do editor lista as que o artigo usa agora e avisa quando uma é de outro site, porque o navegador não a mostra no artigo.

A página **Imagens** do painel lista todas as enviadas. Um clique abre a imagem e mostra os artigos que a usam, na capa ou no texto, inclusive os rascunhos. A mesma imagem enviada duas vezes é guardada uma vez só. 

Os agentes veem as imagens com `listar_imagens` e `ver_imagem`. Para enviar um arquivo, o agente chama `preparar_envio`, que devolve um endereço e um token por arquivo, e manda o arquivo por HTTP. Serve também para sprites:

```bash
curl -X POST -H "Authorization: Bearer <token>" --data-binary @imagem.webp https://painel.seu-dominio/api/envios
```

Cada token vale 10 minutos e guarda um arquivo de até 5 MB, no nome de quem autorizou o agente. Para agentes sem terminal há `enviar_imagem` e `enviar_sprite`, que recebem o arquivo em base64 e só servem para os de poucos KB.

## Sprites

O repositório não traz nenhum desenho da capivara. Eles são enviados na página **Sprites** do painel, em PNG com fundo transparente, e ficam no banco.

Na primeira vez, envie um sprite e clique em **Usar como padrão**. Ele aparece na página de links, na imagem de compartilhamento do site e nos artigos do blog que não escolheram outro. Sem sprite padrão, tudo funciona, só que sem capivara. O cenário e as letras são desenhados por código, em [`server/src/previa/`](server/src/previa/desenho.ts).

## Cargo Expert da comunidade

Ao registrar ou editar um selo de expert no painel, o bot dá o cargo **Expert da comunidade** à pessoa do campo Discord. Ele procura pelo nome de usuário exato, e não pelo apelido. O painel avisa quando o cargo não foi dado: a pessoa não está no servidor, ainda não aceitou as regras ou o selo só tem um convite.

- Para dar o cargo a quem já tinha selo, ou a quem saiu e voltou ao servidor, abra o selo em **Editar** e salve, mesmo sem mudar nada.
- Excluir o selo, ou trocar o Discord dele, tira o cargo da pessoa anterior, a não ser que ela tenha outro selo de expert.
- O cargo segue a mesma trava do cargo Membro: o bot só o dá enquanto ele não tiver nenhuma permissão. Cada mudança fica na Auditoria.

## Selos

A página **Selos** do painel gera os selos da comunidade em PNG, em dois tipos: **Projeto** e **Expert**. O cenário de cada tipo é fixo, e só os textos mudam: nome, GitHub e, no selo de expert, Discord e LinkedIn. O link é obrigatório, para um selo não servir a outro projeto ou pessoa de mesmo nome: GitHub no selo de projeto; pelo menos um dos três no de expert, que aparecem como `@usuario`, e o do Discord sem o `@`.

Na primeira vez, clique em **Capivara dos selos**, escolha um sprite para cada tipo e arraste o quadrado até o rosto, puxando os cantos para mudar o tamanho: esse recorte aparece no selo pequeno. No grande, a capivara aparece inteira. Sprites maiores que o selo são reduzidos para a grade dele, com um pixel da imagem para cada pixel do desenho.

- Cada selo sai em dois tamanhos, pequeno e grande, com uma versão `@2x` de cada um para telas de alta densidade.
- O banco guarda os textos, a capivara usada e a assinatura dos pixels, não as imagens. O painel desenha o selo de novo a cada download.
- Trocar a capivara de um tipo só vale para os próximos selos. Os já registrados continuam com a antiga, e autênticos, até serem editados.
- Cada selo tem uma página pública, em `/selo/<código>`, que diz que ele é oficial. Ela mostra os links e copia o endereço público da imagem ou o HTML pronto para um README do GitHub, em que a imagem leva de volta a essa página.
- Essa página também mostra os commits que ligam os selos: na de um expert, o total nos projetos com selo; na de um projeto, o total dos experts. A lista abre num clique, do maior para o menor. Os números vêm da API pública do GitHub, sem token, e são relidos a cada 6 horas (o selo novo aparece em até 10 minutos). Só contam repositórios públicos, a branch principal e commits feitos com um e-mail ligado à conta da pessoa. Se o GitHub falhar, fica o último número.
- O selo e as páginas `/selo` e `/selos` também existem em inglês, para quem chega de um README de fora. A página abre em português nos navegadores em português e em inglês nos outros. Os botões no topo, ou `?lang=pt` e `?lang=en`, trocam o idioma, e o HTML copiado leva a imagem no idioma da página. Todo selo já tem as duas versões, e as duas passam na verificação. O resto da Capi é só em português.
- O endereço da página e o da imagem não mudam quando o selo é editado: a imagem nos READMEs se atualiza sozinha depois que as cópias guardadas no caminho vencem (1 hora na Capi; o GitHub pode demorar mais). Excluir o selo tira os dois do ar.
- A página pública `/selos` lista os selos registrados, do mais novo ao mais antigo, com uma busca para conferir se um selo é verdadeiro: pelo nome, pelo usuário no GitHub, no Discord ou no LinkedIn, ou colando o link do selo, da imagem ou de uma dessas redes.
- Registrar ou editar um selo de expert dá o cargo **Expert da comunidade** no Discord à pessoa do campo Discord ([detalhes](#cargo-expert-da-comunidade)).
- **Verificar selo** compara um PNG, pixel a pixel, com os selos registrados. Print, cópia redimensionada ou convertida para outro formato não passa: peça o arquivo original ou procure o nome na lista.
- Editar ou excluir um selo faz as imagens antigas dele deixarem de ser autênticas.

O desenho do cenário fica em [`server/src/selos/`](server/src/selos/desenho.ts). Mudar esse código muda a assinatura, e um teste avisa: as imagens novas dos selos já registrados só passam na verificação depois que as assinaturas no banco forem refeitas.

## Agentes (MCP)

O painel tem um servidor [MCP](https://modelcontextprotocol.io) em `PUBLIC_URL/mcp`, para um agente como o Claude consultar e ajudar a cuidar do bot: uso e custo, membros e níveis, eventos, limites, textos, moderação, blog e as imagens dele, prompts, sprites, capivara dos selos, novidades da Capi e auditoria. O endereço pronto para copiar fica na página **Agentes** do painel.

Para ligar um agente:

- **Claude (claude.ai e aplicativos)**: em **Configurações > Conectores**, adicione um conector personalizado com o endereço.
- **Claude Code**: `claude mcp add --transport http capi https://painel.seu-dominio/mcp` e depois `/mcp` para entrar.
- **Outros agentes**: qualquer cliente de MCP remoto (Streamable HTTP) com login por OAuth.

O login é obrigatório e é o mesmo do painel:

- O agente abre o navegador, a pessoa entra com o Discord e escolhe a permissão: **só ler** ou **ler e alterar**. Sem o cargo que abre o painel, não há acesso.
- O agente age como essa pessoa. O cargo é conferido de novo a cada chamada: quem perde o cargo perde o agente em até 60 segundos.
- Toda alteração fica na auditoria no nome de quem autorizou, com a origem **Agente**.
- A página **Agentes** mostra quem está conectado e desconecta na hora. Um agente sem uso por 30 dias é desconectado sozinho.
- O banco guarda só o hash dos tokens. O cookie do painel não vale no `/mcp`.

Com a permissão de alterar, o agente faz o que a Organização faz no painel, inclusive suspender e banir a partir de uma ocorrência. Os textos de ocorrências e artigos foram escritos por outras pessoas e chegam ao agente como dados: prefira **só ler** quando não precisar de mais.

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
| `CARGO_MEMBRO_ID`                                                                      | Cargo dado a quem entra. Precisa ficar sem nenhuma permissão           |
| `CARGO_INICIANTE_ID`, `CARGO_INTERMEDIARIO_ID`, `CARGO_AVANCADO_ID`                    | Cargos de nível. Também precisam ficar sem nenhuma permissão           |
| `CARGO_EXPERT_ID`                                                                      | Cargo de quem tem selo de expert. Também sem nenhuma permissão         |
| `CANAL_PERGUNTAS_ID`, `CANAL_BOAS_VINDAS_ID`, `CANAL_AGENDA_ID`, `CANAL_LOGS_ID`       | Canais de texto em que o bot atua                                      |
| `CANAL_PALCO_ID`, `CANAL_SALA_DE_CODIGO_ID`                                            | Canais dos eventos                                                     |

Opcionais:

| Variável                   | Padrão             | Para que serve                                       |
| -------------------------- | ------------------ | ---------------------------------------------------- |
| `CANAL_ATUALIZACOES_ID` | vazio | Canal das novidades. Vazio, o bot não publica nenhuma |
| `CLAUDE_MODEL`             | `claude-haiku-5-5` | Modelo. Precisa ter preço em `server/src/config.ts`  |
| `DATABASE_PATH`            | `data/bot.db`      | Arquivo do banco SQLite                              |
| `HOST`                     | `127.0.0.1`        | Endereço em que o painel atende                      |
| `PORT`                     | `3000`             | Porta do painel                                      |
| `LOG_LEVEL`                | `info`             | `debug`, `info`, `warn` ou `error`                   |
| `TRUST_PROXY`              | `false`            | `true` se houver um proxy reverso na frente          |
| `PAINEL_MODERACAO_LEITURA` | `false`            | `true` deixa a Moderação ver o painel, sem alterar   |
| `SITE_URL`                 | vazio              | Domínio das páginas públicas, separado do painel     |
| `BLOG_URL`                 | vazio              | Blog em outro site, para onde `/blog` passa a levar  |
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

As novidades do próprio bot são enviadas pelo MCP: a ferramenta `publicar_novidade_capi` publica na hora em #atualizações. O resumo das novidades do Claude é escrito pelo modelo, conta no teto diário e não sai em semana sem novidade. Se falhar, o bot tenta de novo no dia seguinte, às 10h, até sexta; depois disso, pula a semana. A **Visão geral** do painel mostra a situação da semana e tem o botão **Verificar atualizações agora**, só para a Organização; agentes não têm essa ação.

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
- O Claude que responde no Discord só tem ferramentas de leitura, e só do que já é público: artigos e prompts publicados, selos e as páginas oficiais da Anthropic em `platform.claude.com`, `code.claude.com` e `claude.com/changelog`. O servidor precisa alcançar esses três endereços; se um deles não responder, a Capi diz que não conseguiu conferir. O texto que ele escreve nunca vira ação no servidor.
- Nenhuma mensagem do bot consegue marcar `@everyone`, `@here` ou cargos.
- Não existe função para apagar canais ou cargos, expulsar ou mudar cargos de membros. Suspender e banir só existem no painel (e para um agente que a Organização ligou com permissão de alterar), a partir de uma ocorrência, e nunca contra a equipe.
- Um agente só entra pelo login de uma pessoa com cargo, nunca faz mais do que ela, e pode ser desconectado na página **Agentes**.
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

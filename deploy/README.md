# Deploy no AWS Lightsail

A Capi roda numa instância de US$ 7 por mês, com três peças em volta do bot:

- **Litestream**: copia cada mudança do banco (`bot.db`) para um bucket S3, segundos depois. Se a máquina morrer, uma máquina nova baixa o banco sozinha na primeira subida.
- **Cloudflare Tunnel**: publica as páginas públicas em `https://seu-dominio` e o painel em `https://painel.seu-dominio` com HTTPS, sem abrir nenhuma porta na máquina.
- **Docker Compose**: sobe tudo e reinicia o que cair, inclusive depois de um reboot.

A infraestrutura (instância, IP fixo, firewall, bucket do backup, alerta de gasto, túnel e DNS) é criada pelo **OpenTofu**, em [`tofu/`](tofu).

Custo: ~US$ 7 por mês do Lightsail, alguns centavos de S3 e a API da Anthropic (no máximo `TETO_DIARIO_USD` × 30). O túnel é grátis.

## O que você precisa

- [OpenTofu](https://opentofu.org/docs/intro/install/) 1.10 ou mais novo e o [AWS CLI](https://aws.amazon.com/cli/)
- Uma conta na AWS e uma na Cloudflare, com o domínio do painel já na Cloudflare
- O `.env` do bot já funcionando (o do desenvolvimento serve, trocando o `PUBLIC_URL`)
- Uma chave SSH (`ssh-keygen -t rsa -b 4096`, se ainda não tiver)

## 1. Preparar as credenciais

**AWS:** entre com `aws login` (ou `aws configure`) numa conta com permissão para Lightsail, S3, IAM e Budgets.

**Cloudflare:** em **My Profile > API Tokens > Create Token > Custom token**, dê estas permissões e guarde o token:

- Account > **Cloudflare Tunnel** > Edit
- Zone > **DNS** > Edit (só no domínio do painel)
- Zone > **Zone** > Read (só no domínio do painel)

**Bucket do estado:** o Tofu precisa dele antes de criar qualquer coisa, então ele é criado à mão, uma vez:

```powershell
aws s3api create-bucket --bucket capi-tofu-estado-NOME-UNICO --region us-east-1
aws s3api put-public-access-block --bucket capi-tofu-estado-NOME-UNICO --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket capi-tofu-estado-NOME-UNICO --versioning-configuration Status=Enabled
```

## 2. Criar a infraestrutura

Na pasta `deploy/tofu`:

```powershell
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
```

Preencha os dois. Os segredos (token da Cloudflare, senha do estado, ID da conta Cloudflare e e-mail dos alertas) ficam em `deploy/tofu/.env`, fora do Git:

```powershell
cp .env.example .env
```

Preencha o `.env`, carregue no terminal e rode o Tofu:

```powershell
. ./carregar-env.ps1
tofu init -backend-config=backend.hcl
tofu plan -out tfplan
tofu apply tfplan
```

A senha criptografa o estado antes de ele ir para o S3. Sem ela, o estado não abre, então guarde bem.

No fim, o Tofu mostra o IP, o comando de SSH, o endereço do painel e o redirect do Discord. Cadastre o redirect em [Discord Developer Portal](https://discord.com/developers/applications) > **OAuth2 > Redirects**.

## 3. Configurar o servidor

Na criação, a instância já clona o repositório em `/opt/capi` e roda o [`instalar.sh`](instalar.sh) (swap, Docker e atualizações automáticas). Isso leva uns 3 minutos. Para acompanhar:

```powershell
ssh ubuntu@IP "tail -f /var/log/cloud-init-output.log"
```

Quando aparecer "Pronto. Próximos passos", mande os dois `.env`. Ainda em `deploy/tofu`:

```powershell
tofu output -raw deploy_env | ssh ubuntu@IP "tr -d '\r' > /opt/capi/deploy/.env && chmod 600 /opt/capi/deploy/.env"
scp ..\..\.env ubuntu@IP:/opt/capi/.env
```

O `deploy/.env` vai direto pelo SSH, sem passar por um arquivo na sua máquina.

No servidor, troque o `PUBLIC_URL` pelo endereço do painel (`tofu output painel`) e preencha o `SITE_URL` com o das páginas públicas (`tofu output site`):

```
ssh ubuntu@IP
chmod 600 /opt/capi/.env
nano /opt/capi/.env
```

O `TRUST_PROXY`, o `HOST`, a `PORT` e o `DATABASE_PATH` já vêm do compose de produção.

## 4. Subir

No servidor:

```
cd /opt/capi && bash deploy/atualizar.sh
```

O primeiro build leva alguns minutos. Depois confira:

```
sudo docker compose -f deploy/compose.yml ps
sudo docker compose -f deploy/compose.yml logs -f bot
```

Os quatro serviços devem aparecer assim: `restaurar` saiu com código 0, `bot` está `healthy` e `litestream` e `tunel` estão `running`. O painel abre no endereço do `tofu output painel`.

Para montar os canais e cargos pelo servidor (o script pede confirmação):

```
sudo docker compose -f deploy/compose.yml run --rm --no-deps bot node server/dist/setup-servidor.js --aplicar
```

## Atualizar o bot

Depois de dar push na `main`:

```
cd /opt/capi && bash deploy/atualizar.sh
```

O bot fica fora do ar só durante o restart do contêiner, alguns segundos.

## Mudar a infraestrutura

Edite os arquivos em `tofu/` ou o `terraform.tfvars` e rode `tofu plan -out tfplan` e `tofu apply tfplan`. Leia o plano antes: trocar o `plano` ou a região recria a instância. O banco volta sozinho pelo backup, mas os `.env` precisam ser enviados de novo.

## Backup

Ver as cópias que estão no bucket:

```
sudo docker compose -f deploy/compose.yml exec litestream litestream snapshots -config /etc/litestream.yml /data/bot.db
```

Testar uma restauração sem mexer no banco de verdade (faça isso uma vez depois de subir):

```
sudo docker compose -f deploy/compose.yml exec litestream litestream restore -config /etc/litestream.yml -o /tmp/teste.db /data/bot.db
sudo docker compose -f deploy/compose.yml exec litestream ls -l /tmp/teste.db
```

### Se a máquina morrer

Recrie só a instância e repita os passos 3 e 4:

```powershell
tofu apply -replace aws_lightsail_instance.capi
```

Na primeira subida, o serviço `restaurar` vê que não há banco e baixa o último estado do bucket antes de o bot começar.

### Voltar o banco no tempo

Pare o bot, restaure para um horário (até 7 dias atrás, em UTC) e suba de novo:

```
sudo docker compose -f deploy/compose.yml stop bot litestream
sudo docker compose -f deploy/compose.yml run --rm --entrypoint sh restaurar -c \
  "rm -f /data/bot.db /data/bot.db-wal /data/bot.db-shm && litestream restore -config /etc/litestream.yml -timestamp 2026-12-06T15:00:00Z /data/bot.db && chown -R 1000:1000 /data"
sudo docker compose -f deploy/compose.yml up -d
```

## Alertas

O Tofu já cria um orçamento na AWS que manda e-mail em 80% do gasto real e 100% do previsto. Falta fazer à mão, uma vez:

- **Anthropic**: no [Console](https://console.anthropic.com/), em **Settings > Limits**, defina um limite mensal de gasto. É a trava de segurança caso o `TETO_DIARIO_USD` falhe.
- **UptimeRobot** ou **Better Stack**: um monitor HTTP no endereço do painel a cada 5 minutos. Ele avisa se a máquina, o túnel ou o processo caírem. Se só a conexão com o Discord cair, o painel continua no ar: nesse caso, olhe os logs do bot.

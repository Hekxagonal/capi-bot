# Deploy no AWS Lightsail

A Capi roda numa instância de US$ 7 por mês, com três peças em volta do bot:

- **Litestream**: copia cada mudança do banco (`bot.db`) para um bucket, segundos depois. Se a máquina morrer, uma máquina nova baixa o banco sozinha na primeira subida.
- **Cloudflare Tunnel**: publica o painel em `https://seu-dominio` com HTTPS, sem abrir nenhuma porta na máquina.
- **Docker Compose**: sobe tudo e reinicia o que cair, inclusive depois de um reboot.

Custo: ~US$ 7 por mês do Lightsail, mais a API da Anthropic (no máximo `TETO_DIARIO_USD` × 30). O backup no R2 e o túnel são grátis.

## O que você precisa

- Uma conta na AWS
- Uma conta na Cloudflare com o domínio do painel (o DNS do domínio precisa estar na Cloudflare)
- O `.env` do bot já funcionando (o mesmo do desenvolvimento serve, trocando o `PUBLIC_URL`)

## 1. Criar a instância

No [console do Lightsail](https://lightsail.aws.amazon.com/):

1. **Create instance**, região **Virginia (us-east-1)**. O gateway do Discord fica nos EUA, e lá é mais barato.
2. Plataforma **Linux/Unix**, blueprint **OS Only > Ubuntu 24.04 LTS**.
3. Plano de **US$ 7 (1 GB de RAM, 2 vCPUs, 40 GB de SSD)**. O de US$ 5 (512 MB) é apertado demais para o build.
4. Dê um nome (ex.: `capi`) e crie.
5. Na aba **Networking** da instância:
   - Em **IPv4 Firewall**, apague a regra de **HTTP (80)**. Fica só o **SSH (22)**. Se quiser, restrinja o SSH ao seu IP.
   - Faça o mesmo em **IPv6 Firewall**.
   - Opcional: crie um **Static IP** e anexe à instância, para o endereço do SSH não mudar. É grátis enquanto estiver anexado.

## 2. Criar o bucket do backup

### Cloudflare R2 (recomendado, grátis até 10 GB)

1. No painel da Cloudflare, **R2 Object Storage > Create bucket**, nome `capi-backup`.
2. **R2 > Manage API tokens > Create API token**, permissão **Object Read & Write**, só para o bucket `capi-backup`.
3. Guarde o **Access Key ID**, o **Secret Access Key** e o endpoint `https://<ID-da-conta>.r2.cloudflarestorage.com`.

No `deploy/.env` (passo 4): `LITESTREAM_ENDPOINT` = esse endpoint e `LITESTREAM_REGION=auto`.

### AWS S3 (alternativa, centavos por mês)

1. Crie o bucket na mesma região da instância, com acesso público bloqueado.
2. No IAM, crie um usuário só para o backup, com esta política (troque o nome do bucket) e gere uma access key:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:GetBucketLocation", "s3:ListBucket"],
         "Resource": "arn:aws:s3:::capi-backup"
       },
       {
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::capi-backup/*"
       }
     ]
   }
   ```

No `deploy/.env`: `LITESTREAM_ENDPOINT` vazio e `LITESTREAM_REGION=us-east-1`.

## 3. Criar o túnel da Cloudflare

1. No painel da Cloudflare, **Zero Trust > Networks > Tunnels > Create a tunnel**, tipo **Cloudflared**, nome `capi`.
2. Na tela de instalação, copie o **token** (o texto longo depois de `--token` no comando). Não rode o comando: o compose já roda o cloudflared.
3. Em **Public Hostname**, adicione:
   - Subdomínio e domínio do painel (ex.: `painel.seu-dominio`)
   - Tipo **HTTP**, URL **`bot:3000`**
4. No [Discord Developer Portal](https://discord.com/developers/applications), em **OAuth2 > Redirects**, cadastre `https://painel.seu-dominio/auth/discord/callback`.

## 4. Instalar no servidor

Conecte pelo botão **Connect using SSH** do Lightsail (ou pelo seu terminal, com a chave baixada do console) e rode:

```
sudo mkdir -p /opt/capi && sudo chown "$USER": /opt/capi
git clone https://github.com/Hekxagonal/capi-bot.git /opt/capi
cd /opt/capi
bash deploy/instalar.sh
```

O script cria um swap de 2 GB, instala o Docker e liga as atualizações de segurança automáticas do Ubuntu. Ele também cria o `.env` e o `deploy/.env` a partir dos exemplos.

Preencha os dois:

```
nano .env
nano deploy/.env
```

No `.env`, use `PUBLIC_URL=https://painel.seu-dominio`. O `TRUST_PROXY`, o `HOST`, a `PORT` e o `DATABASE_PATH` já são definidos pelo compose de produção.

## 5. Subir

```
bash deploy/atualizar.sh
```

O primeiro build leva alguns minutos. Depois confira:

```
sudo docker compose -f deploy/compose.yml ps
sudo docker compose -f deploy/compose.yml logs -f bot
```

Os quatro serviços devem aparecer assim: `restaurar` saiu com código 0, `bot` está `healthy` e `litestream` e `tunel` estão `running`. O painel abre em `https://painel.seu-dominio`.

Para montar os canais e cargos pelo servidor (o script pede confirmação):

```
sudo docker compose -f deploy/compose.yml run --rm --no-deps bot node server/dist/setup-servidor.js --aplicar
```

## Atualizar

Depois de dar push na `main`:

```
cd /opt/capi && bash deploy/atualizar.sh
```

O bot fica fora do ar só durante o restart do contêiner, alguns segundos.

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

Crie uma instância nova e repita os passos 1, 4 e 5 com os mesmos `.env` e `deploy/.env`. Na primeira subida, o serviço `restaurar` vê que não há banco e baixa o último estado do bucket antes de o bot começar.

### Voltar o banco no tempo

Pare o bot, restaure para um horário (até 7 dias atrás, em UTC) e suba de novo:

```
sudo docker compose -f deploy/compose.yml stop bot litestream
sudo docker compose -f deploy/compose.yml run --rm --entrypoint sh restaurar -c \
  "rm -f /data/bot.db /data/bot.db-wal /data/bot.db-shm && litestream restore -config /etc/litestream.yml -timestamp 2026-12-06T15:00:00Z /data/bot.db && chown -R 1000:1000 /data"
sudo docker compose -f deploy/compose.yml up -d
```

## Alertas (grátis, faça uma vez)

- **AWS Budgets**: no console da AWS, **Billing > Budgets > Create budget > Monthly cost budget** de US$ 10, com alerta por e-mail em 80% do real e 100% do previsto.
- **Anthropic**: no [Console](https://console.anthropic.com/), em **Settings > Limits**, defina um limite mensal de gasto. É a trava de segurança caso o `TETO_DIARIO_USD` falhe.
- **UptimeRobot** ou **Better Stack**: um monitor HTTP em `https://painel.seu-dominio` a cada 5 minutos. Ele avisa se a máquina, o túnel ou o processo caírem. Se só a conexão com o Discord cair, o painel continua no ar: nesse caso, olhe os logs do bot.

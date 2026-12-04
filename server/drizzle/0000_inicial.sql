CREATE TABLE `auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`autor_id` text NOT NULL,
	`autor_nome` text NOT NULL,
	`origem` text NOT NULL,
	`acao` text NOT NULL,
	`alvo` text NOT NULL,
	`antes` text,
	`depois` text
);
--> statement-breakpoint
CREATE TABLE `bloqueios` (
	`usuario_id` text PRIMARY KEY NOT NULL,
	`motivo` text NOT NULL,
	`autor_nome` text NOT NULL,
	`criado_em` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `configuracoes` (
	`chave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `eventos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`titulo` text NOT NULL,
	`descricao` text NOT NULL,
	`inicio` integer NOT NULL,
	`duracao_minutos` integer NOT NULL,
	`canal` text NOT NULL,
	`discord_id` text NOT NULL,
	`cancelado` integer DEFAULT false NOT NULL,
	`lembrete_24h` integer NOT NULL,
	`lembrete_1h` integer NOT NULL,
	`criado_em` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `eventos_inicio` ON `eventos` (`inicio`);--> statement-breakpoint
CREATE TABLE `limites_atingidos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`usuario_id` text NOT NULL,
	`tipo` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `limites_criado` ON `limites_atingidos` (`criado_em`);--> statement-breakpoint
CREATE TABLE `mensagens_fixas` (
	`canal` text PRIMARY KEY NOT NULL,
	`mensagem_id` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `usos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`usuario_id` text NOT NULL,
	`usuario_nome` text NOT NULL,
	`modelo` text NOT NULL,
	`status` text NOT NULL,
	`entrada` integer DEFAULT 0 NOT NULL,
	`saida` integer DEFAULT 0 NOT NULL,
	`cache_lido` integer DEFAULT 0 NOT NULL,
	`cache_escrito` integer DEFAULT 0 NOT NULL,
	`custo_usd` real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `usos_criado` ON `usos` (`criado_em`);--> statement-breakpoint
CREATE INDEX `usos_usuario` ON `usos` (`usuario_id`,`criado_em`);--> statement-breakpoint
CREATE TABLE `versoes_conteudo` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chave` text NOT NULL,
	`texto` text NOT NULL,
	`autor_nome` text NOT NULL,
	`criado_em` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `versoes_chave` ON `versoes_conteudo` (`chave`,`id`);
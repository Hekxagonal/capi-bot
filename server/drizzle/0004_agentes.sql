CREATE TABLE `agentes_acessos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`cliente_id` text NOT NULL,
	`cliente_nome` text NOT NULL,
	`usuario_id` text NOT NULL,
	`usuario_nome` text NOT NULL,
	`pode_editar` integer NOT NULL,
	`ultimo_uso_em` integer
);
--> statement-breakpoint
CREATE INDEX `agentes_acessos_usuario` ON `agentes_acessos` (`usuario_id`);--> statement-breakpoint
CREATE TABLE `agentes_clientes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` integer NOT NULL,
	`nome` text NOT NULL,
	`redirect_uris` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agentes_credenciais` (
	`hash` text PRIMARY KEY NOT NULL,
	`tipo` text NOT NULL,
	`acesso_id` integer NOT NULL,
	`expira_em` integer NOT NULL,
	`redirect_uri` text,
	`desafio` text,
	FOREIGN KEY (`acesso_id`) REFERENCES `agentes_acessos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agentes_credenciais_acesso` ON `agentes_credenciais` (`acesso_id`);--> statement-breakpoint
CREATE INDEX `agentes_credenciais_expira` ON `agentes_credenciais` (`expira_em`);
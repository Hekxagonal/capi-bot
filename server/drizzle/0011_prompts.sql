CREATE TABLE `prompts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`atualizado_em` integer NOT NULL,
	`publicado_em` integer,
	`slug` text NOT NULL,
	`titulo` text NOT NULL,
	`descricao` text NOT NULL,
	`texto` text NOT NULL,
	`tags` text NOT NULL,
	`status` text NOT NULL,
	`autor_id` text NOT NULL,
	`autor_nome` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `prompts_slug` ON `prompts` (`slug`);
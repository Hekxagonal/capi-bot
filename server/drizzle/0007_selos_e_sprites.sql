CREATE TABLE `selos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`atualizado_em` integer NOT NULL,
	`tipo` text NOT NULL,
	`nome` text NOT NULL,
	`github` text NOT NULL,
	`discord` text NOT NULL,
	`arte_id` integer NOT NULL,
	`assinatura_pequeno` text NOT NULL,
	`assinatura_grande` text NOT NULL,
	`autor_id` text NOT NULL,
	`autor_nome` text NOT NULL,
	FOREIGN KEY (`arte_id`) REFERENCES `selos_artes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `selos_textos` ON `selos` (`tipo`,`nome`,`github`,`discord`);--> statement-breakpoint
CREATE INDEX `selos_assinatura_pequeno` ON `selos` (`assinatura_pequeno`);--> statement-breakpoint
CREATE INDEX `selos_assinatura_grande` ON `selos` (`assinatura_grande`);--> statement-breakpoint
CREATE TABLE `selos_artes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`tipo` text NOT NULL,
	`sprite_id` integer,
	`dados` blob NOT NULL,
	`ajustes` text NOT NULL,
	`autor_id` text NOT NULL,
	`autor_nome` text NOT NULL,
	FOREIGN KEY (`sprite_id`) REFERENCES `sprites`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `selos_artes_tipo` ON `selos_artes` (`tipo`);--> statement-breakpoint
ALTER TABLE `sprites` ADD `padrao` integer DEFAULT false NOT NULL;
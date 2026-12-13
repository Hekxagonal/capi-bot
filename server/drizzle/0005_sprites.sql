CREATE TABLE `sprites` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`nome` text NOT NULL,
	`hash` text NOT NULL,
	`largura` integer NOT NULL,
	`altura` integer NOT NULL,
	`tamanho` integer NOT NULL,
	`dados` blob NOT NULL,
	`enviado_por` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sprites_hash_unique` ON `sprites` (`hash`);--> statement-breakpoint
ALTER TABLE `posts` ADD `sprite_id` integer REFERENCES `sprites`(`id`) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `posts` ADD `cor_fundo` text DEFAULT '#123b36' NOT NULL;
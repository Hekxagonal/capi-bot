CREATE TABLE `presets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nome` text NOT NULL,
	`ajustes` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `presets_nome_unique` ON `presets` (`nome`);
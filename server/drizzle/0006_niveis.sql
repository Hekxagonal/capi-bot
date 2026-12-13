CREATE TABLE `niveis` (
	`usuario_id` text PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`nivel` text NOT NULL,
	`pontos` integer NOT NULL,
	`atualizado_em` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `niveis_nivel` ON `niveis` (`nivel`);
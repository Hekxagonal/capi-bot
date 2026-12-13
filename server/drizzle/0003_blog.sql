CREATE TABLE `imagens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`hash` text NOT NULL,
	`tipo` text NOT NULL,
	`tamanho` integer NOT NULL,
	`dados` blob NOT NULL,
	`enviado_por` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `imagens_hash_unique` ON `imagens` (`hash`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`atualizado_em` integer NOT NULL,
	`publicado_em` integer,
	`slug` text NOT NULL,
	`titulo` text NOT NULL,
	`resumo` text DEFAULT '' NOT NULL,
	`conteudo` text DEFAULT '' NOT NULL,
	`capa_id` integer,
	`status` text NOT NULL,
	`tempo_leitura` integer DEFAULT 1 NOT NULL,
	`autor_id` text NOT NULL,
	`autor_nome` text NOT NULL,
	FOREIGN KEY (`capa_id`) REFERENCES `imagens`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_slug_unique` ON `posts` (`slug`);--> statement-breakpoint
CREATE INDEX `posts_publicados` ON `posts` (`status`,`publicado_em`);--> statement-breakpoint
CREATE INDEX `posts_atualizados` ON `posts` (`atualizado_em`);--> statement-breakpoint
CREATE TABLE `posts_tags` (
	`post_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	PRIMARY KEY(`post_id`, `tag_id`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `posts_tags_tag` ON `posts_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nome` text NOT NULL,
	`slug` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_slug_unique` ON `tags` (`slug`);--> statement-breakpoint
CREATE VIRTUAL TABLE `posts_busca` USING fts5(
	`titulo`, `resumo`, `conteudo`,
	content='posts', content_rowid='id',
	tokenize='unicode61 remove_diacritics 2'
);
--> statement-breakpoint
CREATE TRIGGER `posts_busca_ai` AFTER INSERT ON `posts` BEGIN
	INSERT INTO `posts_busca` (rowid, `titulo`, `resumo`, `conteudo`) VALUES (new.id, new.titulo, new.resumo, new.conteudo);
END;
--> statement-breakpoint
CREATE TRIGGER `posts_busca_ad` AFTER DELETE ON `posts` BEGIN
	INSERT INTO `posts_busca` (`posts_busca`, rowid, `titulo`, `resumo`, `conteudo`) VALUES ('delete', old.id, old.titulo, old.resumo, old.conteudo);
END;
--> statement-breakpoint
CREATE TRIGGER `posts_busca_au` AFTER UPDATE OF `titulo`, `resumo`, `conteudo` ON `posts` BEGIN
	INSERT INTO `posts_busca` (`posts_busca`, rowid, `titulo`, `resumo`, `conteudo`) VALUES ('delete', old.id, old.titulo, old.resumo, old.conteudo);
	INSERT INTO `posts_busca` (rowid, `titulo`, `resumo`, `conteudo`) VALUES (new.id, new.titulo, new.resumo, new.conteudo);
END;

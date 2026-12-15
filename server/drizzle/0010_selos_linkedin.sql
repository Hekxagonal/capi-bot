DROP INDEX `selos_textos`;--> statement-breakpoint
ALTER TABLE `selos` ADD `linkedin` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `selos_textos` ON `selos` (`tipo`,`nome`,`github`,`discord`,`linkedin`);
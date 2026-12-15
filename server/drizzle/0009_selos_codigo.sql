ALTER TABLE `selos` ADD `codigo` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `selos` SET `codigo` = lower(hex(randomblob(6)));--> statement-breakpoint
CREATE UNIQUE INDEX `selos_codigo` ON `selos` (`codigo`);
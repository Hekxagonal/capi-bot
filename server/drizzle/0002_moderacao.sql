CREATE TABLE `contagem_ocorrencias` (
	`usuario_id` text PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`removidas` integer DEFAULT 0 NOT NULL,
	`revisoes` integer DEFAULT 0 NOT NULL,
	`ultima_em` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `filtros` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`termos` text NOT NULL,
	`minimo_termos` integer DEFAULT 1 NOT NULL,
	`padrao` text DEFAULT '' NOT NULL,
	`acao` text NOT NULL,
	`ativo` integer DEFAULT true NOT NULL,
	`ignorar_equipe` integer DEFAULT true NOT NULL,
	`sensivel` integer DEFAULT false NOT NULL,
	`mensagem_ao_autor` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ocorrencias` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`criado_em` integer NOT NULL,
	`expira_em` integer NOT NULL,
	`usuario_id` text NOT NULL,
	`usuario_nome` text NOT NULL,
	`canal_id` text NOT NULL,
	`canal_nome` text NOT NULL,
	`mensagem_id` text NOT NULL,
	`conteudo` text NOT NULL,
	`filtros` text NOT NULL,
	`origem` text NOT NULL,
	`pendente` integer NOT NULL,
	`mensagem_apagada` integer NOT NULL,
	`acoes` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ocorrencias_lista` ON `ocorrencias` (`origem`,`pendente`,`id`);--> statement-breakpoint
CREATE INDEX `ocorrencias_usuario` ON `ocorrencias` (`usuario_id`);--> statement-breakpoint
CREATE INDEX `ocorrencias_mensagem` ON `ocorrencias` (`mensagem_id`);--> statement-breakpoint
CREATE INDEX `ocorrencias_expira` ON `ocorrencias` (`expira_em`);--> statement-breakpoint
INSERT INTO `filtros` (`criado_em`, `nome`, `tipo`, `termos`, `minimo_termos`, `padrao`, `acao`, `ativo`, `ignorar_equipe`, `sensivel`, `mensagem_ao_autor`) VALUES
	(CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'Chave de API da Anthropic', 'regex', '[]', 1, 'sk-ant-[A-Za-z0-9_-]{20,}', 'remover', 1, 0, 1, 'Apaguei sua mensagem porque ela parecia ter uma chave de API da Anthropic. Revogue essa chave agora no Console da Anthropic (console.anthropic.com) e crie outra: quem viu a mensagem pode ter copiado.'),
	(CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'Anúncio de venda', 'termos', '["vendo","à venda","vende-se","vendendo","preço","r$","pix","chama no pv","chama no privado","interessados","promoção","desconto","parcelo","frete","aceito"]', 2, '', 'revisar', 1, 1, 0, ''),
	(CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'Cobrança', 'termos', '["me deve","me paga","me pague","pagar","pagamento","pix","chave pix","boleto","cobrança","transferência","deposita","depósito","dívida","fatura"]', 2, '', 'revisar', 1, 1, 0, '');

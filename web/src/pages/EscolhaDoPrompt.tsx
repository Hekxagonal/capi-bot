import { citarPrompt } from '@cbb/shared';
import { Flex, Input, Modal, Select, Typography } from 'antd';
import { useRef, useState } from 'react';
import { usePrompts } from '../api/prompts';
import { CitacaoDePrompt } from '../publico/CitacaoDePrompt';

interface Props {
  aberto: boolean;
  aoFechar: () => void;
  aoInserir: (markdown: string) => void;
}

/** Picks a published prompt to cite in a post, and the part of it that the post shows. */
export function EscolhaDoPrompt({ aberto, aoFechar, aoInserir }: Props) {
  const { data = [], isLoading } = usePrompts();
  const [slug, setSlug] = useState<string>();
  const [trecho, setTrecho] = useState('');
  const escolhido = useRef<string | null>(null);

  const fechar = (markdown: string | null) => {
    escolhido.current = markdown;
    aoFechar();
  };

  return (
    <Modal
      title="Citar um prompt"
      open={aberto}
      okText="Inserir no artigo"
      okButtonProps={{ disabled: !slug }}
      onOk={() => slug && fechar(citarPrompt(slug, trecho))}
      onCancel={() => fechar(null)}
      // Only now the focus is free to go back to the text, where the citation goes in.
      afterClose={() => {
        if (escolhido.current) aoInserir(escolhido.current);
        escolhido.current = null;
        setSlug(undefined);
        setTrecho('');
      }}
      width={640}
    >
      <Flex vertical gap="middle">
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          loading={isLoading}
          placeholder="Escolha um prompt publicado"
          aria-label="Prompt"
          notFoundContent="Nenhum prompt publicado."
          value={slug}
          onChange={setSlug}
          options={data
            .filter((p) => p.status === 'publicado')
            .map((p) => ({ value: p.slug, label: p.titulo }))}
        />
        <Flex vertical gap={4}>
          <Input.TextArea
            rows={4}
            value={trecho}
            onChange={(e) => setTrecho(e.target.value)}
            placeholder="Trecho que aparece no artigo"
            aria-label="Trecho que aparece no artigo"
          />
          <Typography.Text type="secondary">
            Vazio: só a linha com o título. O leitor toca no terminal e vê o prompt inteiro.
          </Typography.Text>
        </Flex>
        {slug && <CitacaoDePrompt key={slug} slug={slug} trecho={trecho} />}
      </Flex>
    </Modal>
  );
}

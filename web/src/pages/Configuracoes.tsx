import { configuracoesSchema, type Configuracoes as Dados } from '@cbb/shared';
import { Button, Card, Form, InputNumber } from 'antd';
import { useConfiguracoes, useSalvarConfiguracoes } from '../api/configuracoes';
import { usePodeEditar } from '../api/sessao';
import { regra } from '../regra';

const CAMPOS: { nome: keyof Dados; rotulo: string; ajuda: string }[] = [
  {
    nome: 'perguntasPorDia',
    rotulo: 'Perguntas por pessoa por dia',
    ajuda: 'Não vale para a Organização.',
  },
  {
    nome: 'intervaloSegundos',
    rotulo: 'Intervalo entre perguntas, em segundos',
    ajuda: 'Tempo mínimo entre duas perguntas da mesma pessoa.',
  },
  {
    nome: 'tetoDiarioUsd',
    rotulo: 'Teto diário, em US$',
    ajuda: 'Ao atingir, o bot para de responder até o dia seguinte.',
  },
  {
    nome: 'maxTokens',
    rotulo: 'Tamanho máximo da resposta, em tokens',
    ajuda: 'Respostas maiores custam mais e são cortadas neste ponto.',
  },
  {
    nome: 'tamanhoHistorico',
    rotulo: 'Mensagens de histórico',
    ajuda: 'Quantas mensagens do tópico entram no contexto.',
  },
  {
    nome: 'tetoTokensPrompt',
    rotulo: 'Teto do prompt, em tokens',
    ajuda: 'Acima disso, as mensagens mais antigas do tópico são cortadas.',
  },
];

export default function Configuracoes() {
  const { data } = useConfiguracoes();
  const salvar = useSalvarConfiguracoes();
  const podeEditar = usePodeEditar();

  return (
    <Card loading={!data} style={{ maxWidth: 640 }}>
      <Form<Dados>
        layout="vertical"
        initialValues={data}
        disabled={!podeEditar}
        onFinish={(dados) => salvar.mutate(dados)}
      >
        {CAMPOS.map(({ nome, rotulo, ajuda }) => (
          <Form.Item
            key={nome}
            name={nome}
            label={rotulo}
            extra={ajuda}
            rules={[regra(configuracoesSchema.shape[nome])]}
          >
            <InputNumber decimalSeparator="," style={{ width: 200 }} />
          </Form.Item>
        ))}
        <Button type="primary" htmlType="submit" loading={salvar.isPending}>
          Salvar
        </Button>
      </Form>
    </Card>
  );
}

import {
  ACOES_FILTRO,
  FLAGS_REGEX,
  filtroSchema,
  MAXIMO_REGEX,
  TIPOS_FILTRO,
  type DadosFiltro,
  type Filtro,
} from '@cbb/shared';
import {
  Alert,
  Button,
  Card,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useExcluirFiltro, useFiltros, useSalvarFiltro, useTestarFiltros } from '../api/moderacao';
import { usePodeEditar } from '../api/sessao';
import { regra } from '../regra';

const NOVO: DadosFiltro = {
  nome: '',
  tipo: 'termos',
  termos: [],
  minimoTermos: 1,
  padrao: '',
  acao: 'revisar',
  ativo: true,
  ignorarEquipe: true,
  sensivel: false,
  mensagemAoAutor: '',
};

const paraDados = ({ criadoEm: _, ...filtro }: Filtro): DadosFiltro => filtro;

function Testar() {
  const testar = useTestarFiltros();
  const [texto, setTexto] = useState('');
  const r = testar.data;
  return (
    <Card size="small" title="Testar uma mensagem" style={{ marginTop: 16 }}>
      <Flex vertical gap="small">
        <Input.TextArea
          rows={3}
          maxLength={4000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Cole uma mensagem para ver quais filtros ativos pegariam. Nada é guardado."
        />
        <div>
          <Button
            onClick={() => testar.mutate(texto)}
            loading={testar.isPending}
            disabled={!texto.trim()}
          >
            Testar
          </Button>
        </div>
        {r &&
          (r.acao ? (
            <Alert
              type={r.acao === 'remover' ? 'error' : 'warning'}
              showIcon
              message={r.acao === 'remover' ? 'Seria removida na hora' : 'Iria para revisão'}
              description={r.filtros.map((f) => (
                <Tag key={f.id}>{f.nome}</Tag>
              ))}
            />
          ) : (
            <Alert type="success" showIcon message="Nenhum filtro ativo pegaria esta mensagem." />
          ))}
      </Flex>
    </Card>
  );
}

export function FiltrosModeracao() {
  const { data, isLoading } = useFiltros();
  const podeEditar = usePodeEditar();
  const salvar = useSalvarFiltro();
  const excluir = useExcluirFiltro();
  const [editando, setEditando] = useState<DadosFiltro | null>(null);
  const [form] = Form.useForm<DadosFiltro>();
  const tipo = Form.useWatch('tipo', form);

  return (
    <>
      <Flex justify="space-between" align="center" gap="small" wrap style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">
          Valem para todas as mensagens do servidor, inclusive as editadas. Conteúdo adulto fica com
          o filtro do próprio Discord.
        </Typography.Text>
        {podeEditar && (
          <Button type="primary" onClick={() => setEditando(NOVO)}>
            Novo filtro
          </Button>
        )}
      </Flex>
      <Table<Filtro>
        rowKey="id"
        size="middle"
        loading={isLoading}
        dataSource={data}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Ativo',
            dataIndex: 'ativo',
            width: 70,
            render: (ativo: boolean, f) => (
              <Switch
                size="small"
                checked={ativo}
                disabled={!podeEditar}
                onChange={(valor) => salvar.mutate({ ...paraDados(f), ativo: valor })}
              />
            ),
          },
          { title: 'Nome', dataIndex: 'nome' },
          {
            title: 'Regra',
            render: (_, f) =>
              f.tipo === 'regex' ? (
                <Typography.Text code>{f.padrao}</Typography.Text>
              ) : (
                <Typography.Paragraph style={{ margin: 0, maxWidth: 480 }}>
                  {f.minimoTermos > 1 ? `${f.minimoTermos} ou mais de: ` : 'Qualquer um de: '}
                  <Typography.Text type="secondary">{f.termos.join(', ')}</Typography.Text>
                </Typography.Paragraph>
              ),
          },
          {
            title: 'Ação',
            dataIndex: 'acao',
            render: (acao: Filtro['acao']) => (
              <Tag color={acao === 'remover' ? 'error' : 'warning'}>{ACOES_FILTRO[acao]}</Tag>
            ),
          },
          {
            title: 'Opções',
            render: (_, f) => (
              <Flex gap={4} wrap>
                {f.ignorarEquipe && <Tag>Ignora a equipe</Tag>}
                {f.sensivel && <Tag>Oculta o trecho</Tag>}
                {f.mensagemAoAutor && <Tag>Avisa por DM</Tag>}
              </Flex>
            ),
          },
          {
            title: '',
            hidden: !podeEditar,
            render: (_, f) => (
              <Space size={4}>
                <Button size="small" onClick={() => setEditando(paraDados(f))}>
                  Editar
                </Button>
                <Popconfirm
                  title={`Excluir o filtro ${f.nome}?`}
                  description="As ocorrências que ele já pegou continuam guardadas."
                  okText="Excluir"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => excluir.mutateAsync(f.id)}
                >
                  <Button size="small" danger>
                    Excluir
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Testar />
      <Modal
        title={editando?.id ? 'Editar filtro' : 'Novo filtro'}
        open={editando !== null}
        okText="Salvar"
        confirmLoading={salvar.isPending}
        onCancel={() => setEditando(null)}
        onOk={() => form.submit()}
        width={620}
        destroyOnHidden
      >
        <Form<DadosFiltro>
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={editando ?? NOVO}
          onFinish={(dados) =>
            salvar.mutate({ ...editando, ...dados }, { onSuccess: () => setEditando(null) })
          }
        >
          <Form.Item name="nome" label="Nome" rules={[regra(filtroSchema.shape.nome)]}>
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item name="tipo" label="Como procurar">
            <Radio.Group
              optionType="button"
              options={Object.entries(TIPOS_FILTRO).map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
          {tipo === 'regex' ? (
            <Form.Item
              name="padrao"
              label="Expressão regular"
              extra="Não diferencia maiúsculas. Exemplo: discord\.gg/\w+"
              rules={[
                {
                  validator: async (_, valor: string) => {
                    if (!valor?.trim()) throw new Error('Campo obrigatório');
                    new RegExp(valor, FLAGS_REGEX);
                  },
                  message: 'Expressão regular inválida',
                },
              ]}
            >
              <Input maxLength={MAXIMO_REGEX} style={{ fontFamily: 'monospace' }} />
            </Form.Item>
          ) : (
            <Flex gap="middle" align="start">
              <Form.Item
                name="termos"
                label="Termos"
                extra="Enter depois de cada um. Ignora acentos e maiúsculas, e só pega a palavra inteira."
                style={{ flex: 1 }}
                rules={[
                  { required: true, type: 'array', min: 1, message: 'Informe pelo menos um termo' },
                ]}
              >
                <Select mode="tags" open={false} tokenSeparators={[',']} />
              </Form.Item>
              <Form.Item
                name="minimoTermos"
                label="Mínimo de termos"
                tooltip="Quantos termos diferentes precisam aparecer. 2 ou mais evita pegar conversa comum."
              >
                <InputNumber min={1} max={10} />
              </Form.Item>
            </Flex>
          )}
          <Form.Item name="acao" label="O que fazer">
            <Radio.Group
              options={Object.entries(ACOES_FILTRO).map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
          <Flex gap="large" wrap>
            <Form.Item name="ativo" label="Ativo" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item
              name="ignorarEquipe"
              label="Ignorar a equipe"
              tooltip="Organização e Moderação não são verificadas por este filtro."
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="sensivel"
              label="Ocultar o trecho"
              tooltip="O que bateu é cortado antes de guardar a mensagem, como nas chaves de API."
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
          </Flex>
          <Form.Item
            name="mensagemAoAutor"
            label="Mensagem para o autor, por DM"
            extra="Só é enviada quando a mensagem é removida. Deixe vazio para não avisar."
          >
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

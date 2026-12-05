import {
  DURACOES_SUSPENSAO,
  motivoModeracaoSchema,
  RETENCAO_DIAS,
  type AbaOcorrencias,
  type AcaoRegistrada,
  type ContagemUsuario,
  type Ocorrencia,
} from '@cbb/shared';
import {
  Badge,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useState } from 'react';
import { LuExternalLink } from 'react-icons/lu';
import { useAgir, useContagens, useOcorrencias, useResumoModeracao } from '../api/moderacao';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { numero } from '../formatos';
import { regra } from '../regra';
import { FiltrosModeracao } from './FiltrosModeracao';

const NOMES_ACAO: Record<AcaoRegistrada['acao'], { texto: string; cor: string }> = {
  ignorar: { texto: 'Ignorada', cor: 'default' },
  apagar: { texto: 'Mensagem apagada', cor: 'warning' },
  suspender: { texto: 'Suspensa', cor: 'orange' },
  banir: { texto: 'Banida', cor: 'error' },
};

const AJUDA_ABA: Record<AbaOcorrencias, string> = {
  revisao: `Mensagens que ficaram no ar e esperam alguém decidir. Ficam guardadas por ${RETENCAO_DIAS.revisao} dias.`,
  removidas: `Apagadas pelo bot na hora. Ficam guardadas por ${RETENCAO_DIAS.automatica} dias.`,
  resolvidas: `Revisões já decididas. Ficam guardadas por ${RETENCAO_DIAS.revisao} dias desde a mensagem.`,
};

type Punicao = { ocorrencia: Ocorrencia; acao: 'suspender' | 'banir' };
type DadosPunicao = { motivo: string; duracaoMinutos?: number };

function Ocorrencias({
  aba,
  usuario,
  aoFiltrar,
}: {
  aba: AbaOcorrencias;
  usuario?: { id: string; nome: string };
  aoFiltrar: (usuario?: { id: string; nome: string }) => void;
}) {
  const [pagina, setPagina] = useState(1);
  const { data, isLoading } = useOcorrencias(aba, pagina, usuario?.id);
  const podeEditar = usePodeEditar();
  const agir = {
    ignorar: useAgir('ignorar'),
    apagar: useAgir('apagar'),
    suspender: useAgir('suspender'),
    banir: useAgir('banir'),
  };
  const [punicao, setPunicao] = useState<Punicao | null>(null);
  const [form] = Form.useForm<DadosPunicao>();

  const punir = ({ motivo, duracaoMinutos }: DadosPunicao) => {
    if (!punicao) return;
    const id = punicao.ocorrencia.id;
    const fechar = { onSuccess: () => setPunicao(null) };
    if (punicao.acao === 'banir') agir.banir.mutate({ id, acao: 'banir', motivo }, fechar);
    else
      agir.suspender.mutate(
        { id, acao: 'suspender', motivo, duracaoMinutos: duracaoMinutos ?? 60 },
        fechar,
      );
  };

  return (
    <>
      <Flex gap="small" align="center" wrap style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">{AJUDA_ABA[aba]}</Typography.Text>
        {usuario && (
          <Tag closable onClose={() => aoFiltrar(undefined)}>
            Só de {usuario.nome}
          </Tag>
        )}
      </Flex>
      <Table<Ocorrencia>
        rowKey="id"
        size="middle"
        loading={isLoading}
        dataSource={data?.itens}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: pagina,
          pageSize: data?.porPagina ?? 50,
          total: data?.total ?? 0,
          onChange: setPagina,
          showSizeChanger: false,
        }}
        columns={[
          { title: 'Quando', dataIndex: 'criadoEm', render: dataHora, width: 140 },
          {
            title: 'Pessoa',
            render: (_, o) => (
              <Space size={4}>
                <Typography.Link
                  onClick={() => aoFiltrar({ id: o.usuarioId, nome: o.usuarioNome })}
                >
                  {o.usuarioNome}
                </Typography.Link>
                <Tooltip title="Ocorrências desta pessoa, desde o início">
                  <Tag color={o.totalDoUsuario > 2 ? 'error' : 'default'}>{o.totalDoUsuario}</Tag>
                </Tooltip>
              </Space>
            ),
          },
          { title: 'Canal', dataIndex: 'canalNome', render: (c: string) => `#${c}` },
          {
            title: 'Filtros',
            dataIndex: 'filtros',
            render: (f: string[]) => f.map((nome) => <Tag key={nome}>{nome}</Tag>),
          },
          {
            title: 'Mensagem',
            dataIndex: 'conteudo',
            width: 360,
            render: (texto: string) => (
              <Typography.Paragraph
                style={{ margin: 0, whiteSpace: 'pre-wrap', maxWidth: 360 }}
                ellipsis={{
                  rows: 2,
                  expandable: 'collapsible',
                  symbol: (e) => (e ? 'menos' : 'mais'),
                }}
              >
                {texto}
              </Typography.Paragraph>
            ),
          },
          {
            title: 'Situação',
            render: (_, o) => (
              <Flex gap={4} wrap>
                {o.origem === 'automatica' && <Tag color="error">Removida pelo bot</Tag>}
                {o.pendente && <Tag color="processing">Aguardando revisão</Tag>}
                {o.acoes.map((a, i) => (
                  <Tooltip
                    key={i}
                    title={`${a.autorNome}, ${dataHora(a.em)}${a.detalhe ? ` (${a.detalhe})` : ''}`}
                  >
                    <Tag color={NOMES_ACAO[a.acao].cor}>{NOMES_ACAO[a.acao].texto}</Tag>
                  </Tooltip>
                ))}
              </Flex>
            ),
          },
          {
            title: 'Ações',
            fixed: 'right',
            render: (_, o) => (
              <Space size={4} wrap>
                {!o.mensagemApagada && (
                  <Tooltip title="Abrir no Discord">
                    <Button
                      size="small"
                      type="text"
                      icon={<LuExternalLink />}
                      href={o.link}
                      target="_blank"
                      rel="noreferrer"
                    />
                  </Tooltip>
                )}
                {podeEditar && o.pendente && (
                  <Tooltip title="Não é problema: tira da fila sem fazer nada">
                    <Button
                      size="small"
                      loading={agir.ignorar.isPending && agir.ignorar.variables?.id === o.id}
                      onClick={() => agir.ignorar.mutate({ id: o.id, acao: 'ignorar' })}
                    >
                      Ignorar
                    </Button>
                  </Tooltip>
                )}
                {podeEditar && !o.mensagemApagada && (
                  <Popconfirm
                    title="Apagar esta mensagem no Discord?"
                    okText="Apagar"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => agir.apagar.mutateAsync({ id: o.id, acao: 'apagar' })}
                  >
                    <Button size="small">Apagar</Button>
                  </Popconfirm>
                )}
                {podeEditar && (
                  <>
                    <Button
                      size="small"
                      danger
                      onClick={() => setPunicao({ ocorrencia: o, acao: 'suspender' })}
                    >
                      Suspender
                    </Button>
                    <Button
                      size="small"
                      danger
                      type="primary"
                      onClick={() => setPunicao({ ocorrencia: o, acao: 'banir' })}
                    >
                      Banir
                    </Button>
                  </>
                )}
              </Space>
            ),
          },
        ]}
      />
      <Modal
        title={
          punicao &&
          `${punicao.acao === 'banir' ? 'Banir' : 'Suspender'} ${punicao.ocorrencia.usuarioNome}`
        }
        open={punicao !== null}
        okText={punicao?.acao === 'banir' ? 'Banir' : 'Suspender'}
        okButtonProps={{ danger: true }}
        confirmLoading={agir.banir.isPending || agir.suspender.isPending}
        onCancel={() => setPunicao(null)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          {punicao?.acao === 'banir'
            ? 'A pessoa sai do servidor e não consegue voltar. Para desfazer, use a lista de banidos nas configurações do servidor no Discord.'
            : 'Castigo do Discord: a pessoa continua no servidor, mas não escreve, não reage e não entra em voz até o fim do prazo.'}
        </Typography.Paragraph>
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{ duracaoMinutos: 1440 }}
          onFinish={punir}
        >
          {punicao?.acao === 'suspender' && (
            <Form.Item name="duracaoMinutos" label="Por quanto tempo">
              <Select
                options={Object.entries(DURACOES_SUSPENSAO).map(([valor, label]) => ({
                  value: Number(valor),
                  label,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item
            name="motivo"
            label="Motivo (vai para a auditoria do painel e do Discord)"
            rules={[regra(motivoModeracaoSchema)]}
          >
            <Input.TextArea rows={3} maxLength={400} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function Pessoas({ aoVer }: { aoVer: (contagem: ContagemUsuario) => void }) {
  const { data, isLoading } = useContagens();
  return (
    <>
      <Typography.Paragraph type="secondary">
        Contagem desde o início. Ela não diminui quando as ocorrências antigas são apagadas.
      </Typography.Paragraph>
      <Table<ContagemUsuario>
        rowKey="usuarioId"
        size="middle"
        loading={isLoading}
        dataSource={data}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Pessoa', dataIndex: 'nome', sorter: (a, b) => a.nome.localeCompare(b.nome) },
          {
            title: 'Total',
            dataIndex: 'total',
            align: 'right',
            render: numero,
            defaultSortOrder: 'descend',
            sorter: (a, b) => a.total - b.total,
          },
          {
            title: 'Removidas pelo bot',
            dataIndex: 'removidas',
            align: 'right',
            render: numero,
            sorter: (a, b) => a.removidas - b.removidas,
          },
          {
            title: 'Revisões',
            dataIndex: 'revisoes',
            align: 'right',
            render: numero,
            sorter: (a, b) => a.revisoes - b.revisoes,
          },
          {
            title: 'Última',
            dataIndex: 'ultimaEm',
            render: dataHora,
            sorter: (a, b) => a.ultimaEm.localeCompare(b.ultimaEm),
          },
          {
            title: '',
            render: (_, c) => (
              <Button size="small" onClick={() => aoVer(c)}>
                Ver ocorrências
              </Button>
            ),
          },
        ]}
      />
    </>
  );
}

export default function Moderacao() {
  const [aba, setAba] = useState<string>('revisao');
  const [usuario, setUsuario] = useState<{ id: string; nome: string }>();
  const pendentes = useResumoModeracao().data?.pendentes ?? 0;

  const lista = (chave: AbaOcorrencias) => (
    <Ocorrencias
      key={`${chave}-${usuario?.id ?? ''}`}
      aba={chave}
      usuario={usuario}
      aoFiltrar={setUsuario}
    />
  );

  return (
    <Card>
      <Tabs
        activeKey={aba}
        onChange={setAba}
        destroyOnHidden
        items={[
          {
            key: 'revisao',
            label: (
              <Badge count={pendentes} size="small" offset={[8, -2]}>
                Em revisão
              </Badge>
            ),
            children: lista('revisao'),
          },
          { key: 'removidas', label: 'Removidas pelo bot', children: lista('removidas') },
          { key: 'resolvidas', label: 'Resolvidas', children: lista('resolvidas') },
          {
            key: 'pessoas',
            label: 'Por pessoa',
            children: (
              <Pessoas
                aoVer={(c) => {
                  setUsuario({ id: c.usuarioId, nome: c.nome });
                  setAba(c.removidas > 0 ? 'removidas' : 'revisao');
                }}
              />
            ),
          },
          { key: 'filtros', label: 'Filtros', children: <FiltrosModeracao /> },
        ]}
      />
    </Card>
  );
}

import {
  bloqueioSchema,
  LISTA_DE_NIVEIS,
  NIVEIS_DE_PROGRAMACAO,
  type Membro,
  type NivelDeProgramacao,
  type NivelMembro,
} from '@cbb/shared';
import {
  Button,
  Card,
  Col,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useBloquear, useDesbloquear, useMembros } from '../api/membros';
import { useNiveis } from '../api/niveis';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { dolar, numero } from '../formatos';
import { regra } from '../regra';

const CORES: Record<NivelDeProgramacao, string> = {
  iniciante: 'green',
  intermediario: 'blue',
  avancado: 'purple',
};

function DistribuicaoDeNiveis() {
  const { data, isLoading } = useNiveis();
  const total = data?.total ?? 0;
  return (
    <Card title="Nível em programação" loading={isLoading}>
      <Row gutter={[16, 16]}>
        {LISTA_DE_NIVEIS.map((nivel) => {
          const pessoas = data?.porNivel[nivel] ?? 0;
          const parte = total ? Math.round((pessoas / total) * 100) : 0;
          return (
            <Col key={nivel} xs={24} md={8}>
              <Statistic title={NIVEIS_DE_PROGRAMACAO[nivel]} value={numero(pessoas)} />
              <Progress percent={parte} size="small" />
            </Col>
          );
        })}
      </Row>
      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
        {numero(total)} pessoa(s) responderam ao questionário do bot. O nível é declarado por cada
        uma; quem sai do servidor deixa de contar.
      </Typography.Text>
    </Card>
  );
}

function TabelaDeNiveis() {
  const { data, isLoading } = useNiveis();
  return (
    <Table<NivelMembro>
      rowKey="usuarioId"
      size="middle"
      loading={isLoading}
      dataSource={data?.pessoas}
      scroll={{ x: 'max-content' }}
      columns={[
        { title: 'Pessoa', dataIndex: 'nome', sorter: (a, b) => a.nome.localeCompare(b.nome) },
        {
          title: 'Nível',
          dataIndex: 'nivel',
          filters: LISTA_DE_NIVEIS.map((n) => ({ text: NIVEIS_DE_PROGRAMACAO[n], value: n })),
          onFilter: (valor, p) => p.nivel === valor,
          render: (n: NivelDeProgramacao) => <Tag color={CORES[n]}>{NIVEIS_DE_PROGRAMACAO[n]}</Tag>,
        },
        {
          title: 'Pontos (0 a 12)',
          dataIndex: 'pontos',
          align: 'right',
          sorter: (a, b) => a.pontos - b.pontos,
        },
        {
          title: 'Respondeu em',
          dataIndex: 'atualizadoEm',
          render: dataHora,
          defaultSortOrder: 'descend',
          sorter: (a, b) => a.atualizadoEm.localeCompare(b.atualizadoEm),
        },
      ]}
    />
  );
}

export default function Membros() {
  const { data, isLoading } = useMembros();
  const podeEditar = usePodeEditar();
  const bloquear = useBloquear();
  const desbloquear = useDesbloquear();
  const [alvo, setAlvo] = useState<Membro | null>(null);
  const [form] = Form.useForm<{ motivo: string }>();

  const tabelaDeUso = (
    <Table<Membro>
      rowKey="usuarioId"
      size="middle"
      loading={isLoading}
      dataSource={data}
      scroll={{ x: 'max-content' }}
      columns={[
        {
          title: 'Pessoa',
          dataIndex: 'nome',
          sorter: (a, b) => a.nome.localeCompare(b.nome),
        },
        {
          title: 'Perguntas',
          dataIndex: 'perguntas',
          align: 'right',
          render: numero,
          sorter: (a, b) => a.perguntas - b.perguntas,
        },
        {
          title: 'Custo',
          dataIndex: 'custoUsd',
          align: 'right',
          render: dolar,
          defaultSortOrder: 'descend',
          sorter: (a, b) => a.custoUsd - b.custoUsd,
        },
        { title: 'Última pergunta', dataIndex: 'ultimaPergunta', render: dataHora },
        {
          title: 'Acesso',
          dataIndex: 'bloqueio',
          render: (b: Membro['bloqueio']) =>
            b ? (
              <Tooltip title={`${b.motivo} (por ${b.autorNome}, ${dataHora(b.criadoEm)})`}>
                <Tag color="error">Bloqueado</Tag>
              </Tooltip>
            ) : (
              <Tag color="success">Liberado</Tag>
            ),
        },
        {
          title: 'Ação',
          hidden: !podeEditar,
          render: (_, membro) =>
            membro.bloqueio ? (
              <Popconfirm
                title={`Liberar o acesso de ${membro.nome}?`}
                okText="Liberar"
                onConfirm={() => desbloquear.mutateAsync(membro.usuarioId)}
              >
                <Button size="small">Desbloquear</Button>
              </Popconfirm>
            ) : (
              <Button size="small" danger onClick={() => setAlvo(membro)}>
                Bloquear
              </Button>
            ),
        },
      ]}
    />
  );

  return (
    <Flex vertical gap="middle">
      <DistribuicaoDeNiveis />
      <Card>
        <Tabs
          items={[
            { key: 'uso', label: 'Uso do bot', children: tabelaDeUso },
            { key: 'niveis', label: 'Níveis', children: <TabelaDeNiveis /> },
          ]}
        />
      </Card>
      <Modal
        title={`Bloquear ${alvo?.nome ?? ''}`}
        open={alvo !== null}
        okText="Bloquear"
        okButtonProps={{ danger: true }}
        confirmLoading={bloquear.isPending}
        onCancel={() => setAlvo(null)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          onFinish={({ motivo }) =>
            alvo &&
            bloquear.mutate({ id: alvo.usuarioId, motivo }, { onSuccess: () => setAlvo(null) })
          }
        >
          <Form.Item
            name="motivo"
            label="Motivo (aparece na auditoria)"
            rules={[regra(bloqueioSchema.shape.motivo)]}
          >
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </Flex>
  );
}

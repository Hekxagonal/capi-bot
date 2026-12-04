import { bloqueioSchema, type Membro } from '@cbb/shared';
import { Button, Card, Form, Input, Modal, Popconfirm, Table, Tag, Tooltip } from 'antd';
import { useState } from 'react';
import { useBloquear, useDesbloquear, useMembros } from '../api/membros';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { dolar, numero } from '../formatos';
import { regra } from '../regra';

export default function Membros() {
  const { data, isLoading } = useMembros();
  const podeEditar = usePodeEditar();
  const bloquear = useBloquear();
  const desbloquear = useDesbloquear();
  const [alvo, setAlvo] = useState<Membro | null>(null);
  const [form] = Form.useForm<{ motivo: string }>();

  return (
    <Card>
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
    </Card>
  );
}

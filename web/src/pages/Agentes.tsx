import type { AgenteConectado } from '@cbb/shared';
import { Alert, Button, Card, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import { useAgentes, useDesconectarAgente } from '../api/agentes';
import { usePodeEditar, useSessao } from '../api/sessao';
import { dataHora } from '../datas';

export default function Agentes() {
  const { data, isLoading } = useAgentes();
  const podeEditar = usePodeEditar();
  const eu = useSessao().data?.usuario.id;
  const desconectar = useDesconectarAgente();

  return (
    <Flex vertical gap="middle">
      <Card title="Ligar um agente">
        <Flex vertical gap="small">
          <Typography.Text>
            Agentes que falam MCP, como o Claude, podem consultar e ajudar a cuidar deste painel.
            Adicione no agente um conector (servidor MCP remoto) com este endereço:
          </Typography.Text>
          <Typography.Text code copyable>
            {data?.endereco}
          </Typography.Text>
          <Typography.Text type="secondary">
            O agente abre o login do Discord e você escolhe se ele só lê ou também altera. Ele age
            com o seu cargo, e cada alteração fica na auditoria no seu nome, com a origem Agente.
          </Typography.Text>
        </Flex>
      </Card>
      <Card title="Agentes conectados">
        <Flex vertical gap="middle">
          <Alert
            type="info"
            showIcon
            title="O nome do aplicativo é informado por ele mesmo. Desconecte o que você não reconhecer."
          />
          <Table<AgenteConectado>
            rowKey="id"
            size="middle"
            loading={isLoading}
            dataSource={data?.agentes}
            scroll={{ x: 'max-content' }}
            pagination={false}
            locale={{ emptyText: 'Nenhum agente conectado.' }}
            columns={[
              { title: 'Aplicativo', dataIndex: 'aplicativo' },
              { title: 'Conectado por', dataIndex: 'usuarioNome' },
              {
                title: 'Permissão',
                dataIndex: 'podeEditar',
                render: (edita: boolean) =>
                  edita ? <Tag color="warning">Ler e alterar</Tag> : <Tag>Só ler</Tag>,
              },
              { title: 'Desde', dataIndex: 'criadoEm', render: dataHora },
              {
                title: 'Último uso',
                dataIndex: 'ultimoUsoEm',
                render: (quando: string | null) => (quando ? dataHora(quando) : 'Ainda não usou'),
              },
              {
                title: 'Ação',
                render: (_, agente) =>
                  (podeEditar || agente.usuarioId === eu) && (
                    <Popconfirm
                      title={`Desconectar ${agente.aplicativo}?`}
                      description="Ele perde o acesso na hora."
                      okText="Desconectar"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => desconectar.mutateAsync(agente.id)}
                    >
                      <Button size="small" danger>
                        Desconectar
                      </Button>
                    </Popconfirm>
                  ),
              },
            ]}
          />
        </Flex>
      </Card>
    </Flex>
  );
}

import {
  MAXIMO_TAGS,
  MAXIMO_TEXTO_PROMPT,
  promptSchema,
  slugificar,
  slugSchema,
  STATUS_POST,
  type DadosPrompt,
  type Prompt,
} from '@cbb/shared';
import {
  Button,
  Card,
  Col,
  Flex,
  Form,
  Input,
  Popconfirm,
  Result,
  Row,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useRef, useState } from 'react';
import { LuArrowLeft, LuExternalLink } from 'react-icons/lu';
import { Link, useNavigate, useParams } from 'react-router';
import { useTagsBlog } from '../api/blog';
import {
  useExcluirPrompt,
  usePrompt,
  usePrompts,
  usePublicarPrompt,
  useSalvarPrompt,
} from '../api/prompts';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { regra } from '../regra';
import { corDoStatus } from '../status';

/** The tags already in use, here and in the blog, so the same subject keeps the same name. */
function useSugestoesDeTags() {
  const dosPrompts = usePrompts().data?.flatMap((p) => p.tags) ?? [];
  const doBlog = useTagsBlog().data ?? [];
  const nomes = new Map([...doBlog, ...dosPrompts].map((t) => [t.slug, t.nome]));
  return [...nomes.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function Formulario({ prompt }: { prompt: Prompt | null }) {
  const podeEditar = usePodeEditar();
  const navegar = useNavigate();
  const [form] = Form.useForm<DadosPrompt>();
  const titulo = Form.useWatch('titulo', form) ?? '';
  const [alterado, setAlterado] = useState(false);
  const salvar = useSalvarPrompt();
  const publicar = usePublicarPrompt(true);
  const despublicar = usePublicarPrompt(false);
  const excluir = useExcluirPrompt();
  const sugestoes = useSugestoesDeTags();
  const salvando = useRef(false);

  /** Saves and returns the saved prompt, or null when the form or the server refused it. */
  async function gravar(): Promise<Prompt | null> {
    if (salvando.current) return null;
    salvando.current = true;
    try {
      const dados = await form.validateFields();
      const salvo = await salvar.mutateAsync({ id: prompt?.id ?? null, dados });
      setAlterado(false);
      if (!prompt) void navegar(`/prompts/${salvo.id}`, { replace: true });
      return salvo;
    } catch {
      return null;
    } finally {
      salvando.current = false;
    }
  }

  async function aoPublicar() {
    const salvo = alterado || !prompt ? await gravar() : prompt;
    if (salvo) await publicar.mutateAsync(salvo.id).catch(() => {});
  }

  const status = prompt?.status ?? 'rascunho';
  const ocupado = salvar.isPending || publicar.isPending || despublicar.isPending;

  return (
    <Form<DadosPrompt>
      form={form}
      layout="vertical"
      disabled={!podeEditar}
      requiredMark={false}
      initialValues={{
        titulo: prompt?.titulo ?? '',
        slug: prompt?.slug ?? '',
        descricao: prompt?.descricao ?? '',
        texto: prompt?.texto ?? '',
        tags: prompt?.tags.map((t) => t.nome) ?? [],
      }}
      onValuesChange={() => setAlterado(true)}
    >
      <Flex justify="space-between" align="center" gap="small" wrap style={{ marginBottom: 16 }}>
        <Space wrap>
          <Link to="/prompts">
            <Button type="text" icon={<LuArrowLeft />} disabled={false}>
              Prompts
            </Button>
          </Link>
          <Tag color={corDoStatus(status)}>{STATUS_POST[status]}</Tag>
          {prompt && status === 'publicado' && (
            <Typography.Link href={`/prompts/${prompt.slug}`} target="_blank">
              <LuExternalLink /> Ver no site
            </Typography.Link>
          )}
          {alterado && <Typography.Text type="warning">Alterações não salvas</Typography.Text>}
        </Space>
        {podeEditar && (
          <Space wrap>
            {prompt && (
              <Popconfirm
                title="Excluir este prompt?"
                description="Ele sai do site na hora. Uma cópia fica na auditoria."
                okText="Excluir"
                okButtonProps={{ danger: true }}
                onConfirm={() =>
                  excluir.mutateAsync(prompt.id).then(
                    () => void navegar('/prompts'),
                    () => {},
                  )
                }
              >
                <Button danger>Excluir</Button>
              </Popconfirm>
            )}
            {status === 'publicado' && prompt ? (
              <Button
                loading={despublicar.isPending}
                disabled={ocupado}
                onClick={() => void despublicar.mutateAsync(prompt.id).catch(() => {})}
              >
                Voltar para rascunho
              </Button>
            ) : (
              <Button disabled={ocupado} onClick={() => void aoPublicar()}>
                {alterado || !prompt ? 'Salvar e publicar' : 'Publicar'}
              </Button>
            )}
            <Button
              type="primary"
              loading={salvar.isPending}
              disabled={ocupado || (!alterado && !!prompt)}
              onClick={() => void gravar()}
            >
              Salvar
            </Button>
          </Space>
        )}
      </Flex>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={17}>
          <Card>
            <Form.Item name="titulo" label="Título" rules={[regra(promptSchema.shape.titulo)]}>
              <Input placeholder="Revisor de código" maxLength={120} />
            </Form.Item>
            <Form.Item
              name="texto"
              label="Texto do prompt"
              extra="É exatamente isto que as pessoas copiam."
              style={{ marginBottom: 0 }}
            >
              <Input.TextArea
                autoSize={{ minRows: 14, maxRows: 32 }}
                maxLength={MAXIMO_TEXTO_PROMPT}
                showCount
                style={{ fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace' }}
              />
            </Form.Item>
          </Card>
        </Col>
        <Col xs={24} xl={7}>
          <Card title="Detalhes">
            <Form.Item
              name="descricao"
              label="Descrição"
              extra="Para que serve e quando usar. Aparece na lista e no compartilhamento."
            >
              <Input.TextArea rows={3} maxLength={300} />
            </Form.Item>
            <Form.Item
              name="tags"
              label="Tags"
              rules={[
                { type: 'array', max: MAXIMO_TAGS, message: `No máximo ${MAXIMO_TAGS} tags` },
              ]}
            >
              <Select
                mode="tags"
                placeholder="Escolha ou digite novas"
                tokenSeparators={[',']}
                maxCount={MAXIMO_TAGS}
                options={sugestoes.map((nome) => ({ value: nome, label: nome }))}
              />
            </Form.Item>
            <Form.Item
              name="slug"
              label="Endereço (slug)"
              extra="Vazio: feito a partir do título. Mudar o slug quebra links antigos e as citações em artigos."
              rules={[regra(slugSchema, { opcional: true })]}
            >
              <Input placeholder={slugificar(titulo) || 'meu-prompt'} maxLength={120} />
            </Form.Item>
            {prompt && (
              <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Criado por {prompt.autor.nome} em {dataHora(prompt.criadoEm)}.
                <br />
                Atualizado em {dataHora(prompt.atualizadoEm)}.
                {prompt.publicadoEm && (
                  <>
                    <br />
                    Publicado em {dataHora(prompt.publicadoEm)}.
                  </>
                )}
              </Typography.Paragraph>
            )}
          </Card>
        </Col>
      </Row>
    </Form>
  );
}

export function EditorPrompt() {
  const { id: parametro } = useParams();
  const id = parametro ? Number(parametro) : null;
  const valido = id === null || (Number.isInteger(id) && id > 0);
  const { data: prompt, isLoading, error } = usePrompt(valido ? id : null);

  if (!valido || error) {
    return (
      <Result
        status="404"
        title="Prompt não encontrado"
        subTitle={error?.message}
        extra={
          <Link to="/prompts">
            <Button>Voltar para os prompts</Button>
          </Link>
        }
      />
    );
  }
  if (id !== null && (isLoading || !prompt)) return <Card loading />;
  // A new version from the server remounts the form with the saved values.
  return (
    <Formulario
      key={prompt ? `${prompt.id}-${prompt.atualizadoEm}-${prompt.status}` : 'novo'}
      prompt={prompt ?? null}
    />
  );
}

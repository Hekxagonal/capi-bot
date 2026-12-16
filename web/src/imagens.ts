import { MAXIMO_IMAGEM_MB, TIPOS_IMAGEM, type ImagemEnviada } from '@cbb/shared';
import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { useState } from 'react';
import { enviarImagem } from './api/blog';

export const IMAGENS_ACEITAS = Object.keys(TIPOS_IMAGEM).join(',');
const MAXIMO_BYTES = MAXIMO_IMAGEM_MB * 1024 * 1024;

export interface ImagemEscolhida extends ImagemEnviada {
  /** What the image is, for who cannot see it. */
  alt: string;
}

export function escolherArquivos(aceitar: string, multiplos: boolean): Promise<File[]> {
  return new Promise((resolver) => {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    entrada.accept = aceitar;
    entrada.multiple = multiplos;
    entrada.onchange = () => resolver([...(entrada.files ?? [])]);
    entrada.click();
  });
}

export const arquivosDeImagem = (lista: DataTransfer) =>
  [...lista.files].filter((f) => f.type.startsWith('image/'));

/** One per line, with blank lines around: an image never sticks to the paragraph at the cursor. */
export const paraMarkdown = (imagens: ImagemEscolhida[]) =>
  `\n\n${imagens.map(({ alt, url }) => `![${alt}](${url})`).join('\n\n')}\n\n`;

export function useEnvioDeImagens() {
  const { message } = App.useApp();
  const consultas = useQueryClient();
  const [enviando, setEnviando] = useState(0);

  /** Returns the images that were stored. The reason why another one was not is shown here. */
  async function enviar(arquivos: File[]): Promise<ImagemEscolhida[]> {
    const enviadas: ImagemEscolhida[] = [];
    for (const arquivo of arquivos) {
      if (!(arquivo.type in TIPOS_IMAGEM)) {
        void message.error(`${arquivo.name}: envie PNG, JPEG, GIF ou WebP.`);
        continue;
      }
      if (arquivo.size > MAXIMO_BYTES) {
        void message.error(`${arquivo.name}: a imagem passa de ${MAXIMO_IMAGEM_MB} MB.`);
        continue;
      }
      setEnviando((n) => n + 1);
      try {
        const alt = arquivo.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '') || 'imagem';
        enviadas.push({ ...(await enviarImagem(arquivo)), alt });
      } catch (erro) {
        void message.error(erro instanceof Error ? erro.message : 'Falha no envio da imagem.');
      } finally {
        setEnviando((n) => n - 1);
      }
    }
    if (enviadas.length) void consultas.invalidateQueries({ queryKey: ['blog', 'imagens'] });
    return enviadas;
  }
  return { enviar, enviando: enviando > 0 };
}

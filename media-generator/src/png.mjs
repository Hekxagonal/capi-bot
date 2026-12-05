import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

function bloco(tipo, dados) {
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const soma = Buffer.alloc(4);
  soma.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, soma]);
}

/** Salva em PNG, ampliado por um número inteiro e sem suavização. */
export function salvarPng(grade, caminho, escala = 1) {
  const largura = grade.largura * escala;
  const altura = grade.altura * escala;
  const dados = Buffer.alloc((largura * 4 + 1) * altura);
  for (let y = 0; y < altura; y++)
    for (let x = 0; x < largura; x++) {
      const cor = grade.ler(Math.floor(x / escala), Math.floor(y / escala));
      if (cor)
        dados.writeUInt32BE(
          parseInt(cor.slice(1), 16) * 256 + 255,
          y * (largura * 4 + 1) + 1 + x * 4,
        );
    }
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho.set([8, 6, 0, 0, 0], 8);
  mkdirSync(dirname(caminho), { recursive: true });
  writeFileSync(
    caminho,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      bloco('IHDR', cabecalho),
      bloco('IDAT', deflateSync(dados, { level: 9 })),
      bloco('IEND', Buffer.alloc(0)),
    ]),
  );
}

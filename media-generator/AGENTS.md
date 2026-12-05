# Gerador de mídia em pixel art

O motor é público. O conteúdo feito com ele é privado e fica em `privado/`, que o git ignora.

| Vai para o git                                         | Fica só em `privado/`                                     |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `src/pixel.mjs` e `src/png.mjs`: grade de pixels e PNG | `desenhos/`: mascote, paleta e cenários dos posts         |
| `src/video/`: componentes `Pixels` e `Texto`           | `videos/`: `index.ts` e as cenas do Remotion              |
| Configuração e este arquivo                            | `canvas/`: cópia dos posts montados                       |
|                                                        | `publico/`: áudios e imagens usados nos vídeos            |
|                                                        | `saida/`: imagens e vídeos gerados                        |
|                                                        | `PLANO.md`: estratégia, formatos e próximas etapas        |

## Regras

- Para desenhar, use a skill `pixel-art`, em `.claude/skills/pixel-art/`, que também fica fora do git. Ela tem as regras de criação e o processo de revisão.
- Antes de criar uma peça, leia `privado/PLANO.md`, se existir.
- Todo código, texto, imagem ou vídeo de uma peça vai em `privado/`. Em `src/` só entra o que serve para qualquer peça.
- Nunca use `git add -f` em `privado/` nem tire a pasta do `.gitignore`.
- Nunca rode `git clean` com `-x` ou `-X`: isso apaga `privado/`, que não tem cópia no git.
- Não cite o conteúdo das peças em commits, PRs ou arquivos públicos.

## Comandos

Rode dentro de `media-generator`, depois de `npm ci --ignore-scripts`:

- `npm run imagens`: gera os desenhos em `privado/saida/`.
- `npm run previa`: abre a prévia dos vídeos no navegador.
- `npm run video -- <Id> privado/saida/<nome>.mp4`: gera um vídeo. Sempre informe o caminho de saída.
- `npm run typecheck`: confere os tipos.
- `npx skills experimental_install`: reinstala as skills do Remotion, que também ficam fora do git.

## Em um clone novo

A pasta `privado/` não vem junto. Crie:

- `privado/desenhos/index.mjs`: desenha com `Grade` e grava com `salvarPng`, ambos de `src/`.
- `privado/videos/index.ts`: chama `registerRoot` do Remotion com as suas composições.

A skill `pixel-art` também não vem junto, porque fica em `.claude/`.

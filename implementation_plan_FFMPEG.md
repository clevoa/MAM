# Plano de Implementação — Geração e Captura de Thumbnails com FFmpeg

Este plano detalha as alterações necessárias para corrigir a geração de thumbnails no backend (usando o `@ffmpeg-installer/ffmpeg` como fallback automático), implementar a geração inicial no primeiro frame (tempo `0`) e permitir que o usuário capture um frame específico durante o preview do vídeo no frontend para definir como o novo thumbnail. Além disso, adicionaremos a exibição dos thumbnails gerados nas listagens do frontend (grid e lista).

## User Review Required

> [!IMPORTANT]
> - **Fallback do FFmpeg**: O backend passará a utilizar o executável pré-compilado do `@ffmpeg-installer/ffmpeg` caso a variável `FFMPEG_PATH` esteja vazia no arquivo `.env`. Isso resolve o problema de falta de FFmpeg local no sistema Windows.
> - **Endpoint Síncrono de Captura**: Para dar feedback instantâneo ao usuário ao capturar um frame do player de vídeo, o endpoint de captura executará o FFmpeg de forma síncrona/imediata em vez de enfileirar no BullMQ, já que extrair um único frame leva menos de 500ms.
> - **Atualização de Cache**: Para evitar que o navegador continue exibindo o thumbnail antigo por causa do cache HTTP, utilizaremos um parâmetro de cache-buster (`?t=timestamp`) nas URLs de imagem do frontend após uma nova captura.

## Proposed Changes

### Backend (NestJS)

---

#### [MODIFY] [media-processing.service.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.service.ts)
- Adicionar o fallback automático para `@ffmpeg-installer/ffmpeg` caso `FFMPEG_PATH` não esteja definido no `.env`.
- Modificar o método `generateThumbnail` para aceitar um parâmetro opcional de tempo (`time?: number`) e utilizá-lo. Caso não seja fornecido, o padrão será `0` (primeiro frame).

#### [MODIFY] [media-processing.processor.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.processor.ts)
- Passar o tempo padrão `0` (primeiro frame) ao chamar `generateThumbnail` durante o processamento inicial da fila de mídia.

#### [MODIFY] [assets.service.ts](file:///g:/MAM/backend/src/modules/assets/assets.service.ts)
- Criar o método `updateThumbnailFile(assetId, data)` que:
  1. Busca registros de thumbnail existentes para o asset no banco de dados.
  2. Apaga os arquivos físicos correspondentes no disco para evitar lixo eletrônico.
  3. Remove as linhas antigas da tabela `asset_files`.
  4. Salva a nova referência de thumbnail.

#### [MODIFY] [assets.module.ts](file:///g:/MAM/backend/src/modules/assets/assets.module.ts)
- Importar o `MediaProcessingModule` usando `forwardRef(() => MediaProcessingModule)` para evitar dependência circular.

#### [MODIFY] [media-processing.module.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.module.ts)
- Importar o `AssetsModule` usando `forwardRef(() => AssetsModule)`.

#### [MODIFY] [assets.controller.ts](file:///g:/MAM/backend/src/modules/assets/assets.controller.ts)
- Injetar o `MediaProcessingService` (resolvido por `forwardRef`).
- Criar a rota `POST /api/v1/assets/:id/thumbnail` recebendo `{ time: number }` no corpo.
- Chamar `mediaProcessingService.generateThumbnail` com o tempo solicitado e salvar usando o método `updateThumbnailFile` do `AssetsService`.

### Frontend (Next.js)

---

#### [MODIFY] [mam-api.ts](file:///g:/MAM/frontend/lib/mam-api.ts)
- Adicionar a chamada de API `captureThumbnail(id, time)` para o novo endpoint do backend.

#### [MODIFY] [page.tsx](file:///g:/MAM/frontend/app/media/%5Bid%5D/page.tsx) (Detalhes do Asset)
- Criar uma referência (`useRef<HTMLVideoElement>`) para o player de vídeo.
- Adicionar um estado `capturingThumbnail` (booleano) e um estado `thumbnailBuster` (number).
- Incluir uma barra/botão abaixo do player: `"📸 Definir frame atual como Thumbnail"`.
- Ao clicar, ler `videoRef.current.currentTime` e chamar `assetsApi.captureThumbnail`. Em caso de sucesso, atualizar `thumbnailBuster` para forçar o recarregamento do pôster do vídeo.

#### [MODIFY] [page.tsx](file:///g:/MAM/frontend/app/media/page.tsx) (Biblioteca / Grid)
- Verificar se `asset.files` contém algum arquivo com role `thumbnail` (ex: `asset.files.some(f => f.fileRole === 'thumbnail')`).
- Se sim, renderizar a imagem real (`<img src={assetsApi.getThumbnailUrl(asset.id)} />`) em vez do ícone estático de claquete (`🎬`).

#### [MODIFY] [page.tsx](file:///g:/MAM/frontend/app/dashboard/page.tsx) (Dashboard / Recentes)
- Substituir o ícone genérico por uma pequena miniatura de imagem de 32x24px com bordas arredondadas caso o asset possua um thumbnail gerado.

## Verification Plan

### Automated Tests
- Não há testes automatizados específicos para o módulo de mídia configurados no CI no momento, mas podemos executar scripts de teste locais se necessário.

### Manual Verification
1. Fazer upload de um novo vídeo e verificar se o status muda para `Pronto` e o thumbnail inicial (tempo `0`) é gerado e exibido na biblioteca (grid) e no dashboard.
2. Acessar a página de detalhes do vídeo, dar play, pausar em um determinado ponto e clicar em "Definir frame atual como Thumbnail".
3. Verificar se o pôster do vídeo é atualizado e se na biblioteca o novo thumbnail aparece corretamente.
4. Testar se o proxy do vídeo continua funcionando (o player reproduz o vídeo normalmente).

import { filesApi } from "./api";
import { useUploadStore } from "./store";

// Use 5MB chunks, matching the Go Agent and web best practices for large files
const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB

export async function uploadFile(file: File, folderId: string): Promise<void> {
  const { addTask, updateProgress } = useUploadStore.getState();
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  // Calcular hash SHA-256 do arquivo para deduplicação (apenas para arquivos <= 150MB)
  // Arquivos maiores que isso estouram o buffer/memória RAM da aba do navegador se lidos por completo.
  let contentHash: string | undefined;
  if (file.size <= 150 * 1024 * 1024) {
    try {
      const buffer = await file.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
      contentHash = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch (err) {
      console.warn("Falha ao gerar hash SHA-256 do arquivo:", err);
    }
  } else {
    console.log("Arquivo muito grande (>150MB). Ignorando hash no client-side para evitar crash do browser.");
  }

  // Inicializa sessão de upload
  const { data: fileRecord } = await filesApi.initUpload(
    file.name,
    folderId,
    file.size,
    contentHash
  );

  // Se arquivo já estava completo (deduplicação), encerramos
  if (fileRecord.uploadStatus === "COMPLETE") {
    addTask({ id: fileRecord.id, name: file.name, progress: 100, status: "done" });
    return;
  }

  const taskId = fileRecord.id;
  addTask({ id: taskId, name: file.name, progress: 0, status: "uploading" });

  // Verifica progresso anterior (retomada)
  let startChunk = 0;
  try {
    const { data: statusData } = await filesApi.getStatus(taskId);
    startChunk = statusData.receivedChunks;
  } catch {}

  // Envia chunks com retry exponencial!
  for (let i = startChunk; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const chunk = file.slice(start, start + CHUNK_SIZE);
    
    let chunkSuccess = false;
    const maxRetries = 20;
    let retries = maxRetries;
    
    while (!chunkSuccess && retries > 0) {
      try {
        await filesApi.sendChunk(taskId, i, chunk);
        chunkSuccess = true;
      } catch (err) {
        retries--;
        const attempt = maxRetries - retries;
        if (retries === 0) {
          updateProgress(taskId, 0, "error");
          console.error(`Falha irreparável no chunk ${i} de ${file.name}`);
          throw new Error(`Falha de rede ao enviar parte do arquivo.`);
        }
        // Espera com backoff exponencial (1.5s, 2.25s, 3.3s, 5s... máximo de 15s)
        const delay = Math.min(1000 * Math.pow(1.5, attempt), 15000);
        console.warn(`[Uploader] Falha no chunk ${i}. Tentativa ${attempt} de ${maxRetries}. Aguardando ${Math.round(delay)}ms...`);
        await new Promise((res) => setTimeout(res, delay));
      }
    }

    const progress = Math.round(((i + 1) / totalChunks) * 95);
    updateProgress(taskId, progress);
  }

  // Finaliza (chama o endpoint que dispara a montagem em background imediatamente)
  await filesApi.finalize(taskId);

  // Polling para aguardar a montagem em background terminar no servidor (evitando timeouts HTTP)
  let isComplete = false;
  const startTime = Date.now();
  const maxPollingTime = 30 * 60 * 1000; // 30 minutos de limite máximo

  while (!isComplete && (Date.now() - startTime) < maxPollingTime) {
    try {
      const { data: statusData } = await filesApi.getStatus(taskId);
      if (statusData.uploadStatus === "COMPLETE") {
        isComplete = true;
      } else {
        // Mantém a UI em 99% indicando processamento/mesclagem de arquivos grandes
        updateProgress(taskId, 99, "uploading");
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } catch {
      // Em caso de instabilidade temporária na rede durante o polling, espera 3s e prossegue
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  updateProgress(taskId, 100, "done");

  // Remove da lista após 3s
  setTimeout(() => useUploadStore.getState().removeTask(taskId), 3000);
}

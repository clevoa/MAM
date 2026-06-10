# Implementation Plan: Fix Memory Crash during Large File Finalization

This plan details the fix for backend crashes (leading to `ECONNREFUSED` and stuck uploads) when finalizing very large file uploads (such as 24GB videos).

---

## The Bug: Why does it crash?

Currently, when the frontend calls `/finalize`, the NestJS backend assembles all uploaded chunks in a tight `for` loop:
```typescript
const writeStream = fs.createWriteStream(finalPath);
for (const chunk of chunks) {
  const data = fs.readFileSync(path.join(chunksDir, chunk));
  writeStream.write(data);
}
writeStream.end();
```

### The Issues:
1. **No Backpressure Support**: `writeStream.write(data)` is asynchronous. When writing gigabytes of data in a tight loop, the disk cannot keep up with CPU speed. The internal write buffer fills up instantly, and Node.js attempts to buffer the remaining gigabytes in memory.
2. **Memory Exhaustion (OOM)**: For a 24GB file (comprising 4,800 chunks of 5MB), Node.js will read and buffer all 24GB of data in RAM in a fraction of a second. This immediately overflows Node's maximum heap limit (typically 1.4GB - 4GB), causing the NestJS process to crash (`writev failed` / OOM).
3. **Race Condition**: `writeStream.end()` is asynchronous. The original code immediately calls `fs.rmSync(chunksDir)` to delete the chunks and updates the database to `COMPLETE` *while the write stream is still flushing in the background*.

---

## Proposed Changes

### Backend Components

#### [MODIFY] [files.service.ts](file:///g:/dropmidia/backend/src/files/files.service.ts)
We will refactor the `finalizeUpload(fileId)` method to:
1. Respect **stream backpressure** using the `'drain'` event. If `writeStream.write(data)` returns `false` (buffer full), we pause the loop and `await` a Promise that resolves when the stream drains.
2. Keep RAM usage extremely low (maximum **5MB** at any given moment) by reading and appending only one chunk at a time.
3. Wait for the stream to fully flush and close the file descriptor on disk by `awaiting` the `'finish'` event of the `writeStream` before deleting the chunks folder and updating the database status.

##### Refactored `finalizeUpload` implementation snippet:
```typescript
  async finalizeUpload(fileId: string): Promise<FileRecord> {
    const file = await this.repo.findOne({ where: { id: fileId }, relations: ['folder'] });
    if (!file) throw new NotFoundException('Arquivo não encontrado.');
    
    const chunksDir = path.join(this.chunksRoot, fileId);
    const finalDir = await this.foldersService.resolvePhysicalPath(file.folder.id);
    if (!fs.existsSync(finalDir)) fs.mkdirSync(finalDir, { recursive: true });
    
    const finalPath = path.join(finalDir, file.name);
    
    if (fs.existsSync(chunksDir)) {
      const chunks = fs.readdirSync(chunksDir)
        .sort((a, b) => parseInt(a.split('-')[1]) - parseInt(b.split('-')[1]));
        
      const writeStream = fs.createWriteStream(finalPath);
      
      for (const chunk of chunks) {
        const chunkPath = path.join(chunksDir, chunk);
        const data = await fs.promises.readFile(chunkPath);
        
        // Respect stream backpressure
        const canWrite = writeStream.write(data);
        if (!canWrite) {
          await new Promise<void>((resolve) => writeStream.once('drain', resolve));
        }
      }
      
      writeStream.end();
      
      // Wait for stream to completely flush and write to disk
      await new Promise<void>((resolve, reject) => {
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
      });
      
      fs.rmSync(chunksDir, { recursive: true, force: true });
    }
    
    await this.repo.update(fileId, { uploadStatus: UploadStatus.COMPLETE });
    return this.repo.findOne({ where: { id: fileId } });
  }
```

---

## Verification Plan

### Automated / Manual Verification
1. **Restart NestJS Server**: Run the NestJS dev server and verify there are no syntax or typescript errors.
2. **Large File Upload Test**:
   - Upload a large video file (e.g. 5GB, 10GB, or even 24GB as reported).
   - Monitor backend memory usage in Task Manager. RAM usage should remain perfectly stable (flat-lined near baseline) during the finalization phase.
   - Verify the file is fully assembled and can be played/downloaded.
3. **Process Stability**: Confirm the backend process never crashes and continues listening on port 3001.
4. **Compile Production Bundle**: Run `npm run build` in `/backend` to verify all TS types compile cleanly.

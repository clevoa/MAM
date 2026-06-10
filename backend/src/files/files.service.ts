import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { FileRecord, UploadStatus } from './file.entity';
import { Folder } from '../folders/folder.entity';
import { FoldersService } from '../folders/folders.service';
import { SyncGateway } from '../sync/sync.gateway';
import { PermissionsService } from '../permissions/permissions.service';
import { AccessLevel } from '../permissions/permission.entity';
import { ForbiddenException } from '@nestjs/common';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private chunksRoot: string;
  private trashRoot: string;

  constructor(
    @InjectRepository(FileRecord)
    private readonly repo: Repository<FileRecord>,
    private readonly config: ConfigService,
    private readonly foldersService: FoldersService,
    private readonly syncGateway: SyncGateway,
    private readonly permissionsService: PermissionsService,
  ) {
    const storageRoot = this.config.get<string>('STORAGE_ROOT') || 'G:/midias';
    this.chunksRoot = path.join(storageRoot, '.chunks');
    this.trashRoot = path.join(storageRoot, '.lixeira');
    
    if (!fs.existsSync(this.chunksRoot)) fs.mkdirSync(this.chunksRoot, { recursive: true });
    if (!fs.existsSync(this.trashRoot)) fs.mkdirSync(this.trashRoot, { recursive: true });
  }

  async initializeUpload(
    name: string,
    folderId: string,
    sizeBytes: number,
    userId: string,
    isAdmin = false,
    contentHash?: string,
  ): Promise<FileRecord> {
    if (!isAdmin) {
      const access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
      if (access !== AccessLevel.WRITE && access !== AccessLevel.ADMIN) {
        throw new ForbiddenException('Sem permissão de escrita nesta pasta.');
      }
    }
    // Evita duplicatas físicas: Windows não permite dois arquivos com mesmo nome na mesma pasta
    const alreadyInFolder = await this.repo.findOne({ where: { name, folder: { id: folderId } as any } });
    if (alreadyInFolder) {
      if (alreadyInFolder.uploadStatus === UploadStatus.COMPLETE) {
        // Arquivo já existe e está completo — retorna o existente (deduplicação)
        return alreadyInFolder;
      }
      // Registro preso em PENDING ou UPLOADING (upload anterior falhou) — remove para recomeçar
      this.logger.warn(`[initializeUpload] Arquivo "${name}" preso em status ${alreadyInFolder.uploadStatus}. Removendo registro antigo para recomeçar.`);
      try {
        const chunksDir = require('path').join(this.chunksRoot, alreadyInFolder.id);
        if (require('fs').existsSync(chunksDir)) {
          require('fs').rmSync(chunksDir, { recursive: true, force: true });
        }
      } catch (e) { /* ignora erro ao limpar chunks antigos */ }
      await this.repo.delete(alreadyInFolder.id);
    }

    if (contentHash) {
      const existing = await this.repo.findOne({ 
        where: { contentHash, uploadStatus: UploadStatus.COMPLETE },
        relations: ['folder'] 
      });
      if (existing) {
        const existingDir = await this.foldersService.resolvePhysicalPath(existing.folder.id);
        const existingPath = path.join(existingDir, existing.name);
        
        const newDir = await this.foldersService.resolvePhysicalPath(folderId);
        const newPath = path.join(newDir, name);
        
        if (fs.existsSync(existingPath)) {
          if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });
          if (!fs.existsSync(newPath)) fs.linkSync(existingPath, newPath); // Hardlink
          
          const ref = this.repo.create({
            name,
            folder: { id: folderId } as any,
            contentHash,
            sizeBytes,
            uploadStatus: UploadStatus.COMPLETE,
          });
          return this.repo.save(ref);
        }
      }
    }
    const file = this.repo.create({
      name,
      folder: { id: folderId } as any,
      sizeBytes,
      contentHash,
      uploadStatus: UploadStatus.PENDING,
    });
    return this.repo.save(file);
  }

  async receiveChunk(fileId: string, chunkIndex: number, chunkBuffer: Buffer): Promise<void> {
    const file = await this.repo.findOne({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Arquivo não encontrado.');
    const dir = path.join(this.chunksRoot, fileId);
    
    // Tentativas de escrita física com retry em caso de concorrência ou trava de I/O no Windows
    let attempts = 3;
    while (attempts > 0) {
      try {
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(path.join(dir, `chunk-${chunkIndex}`), chunkBuffer);
        break;
      } catch (err) {
        attempts--;
        if (attempts === 0) throw err;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
    
    if (file.uploadStatus !== UploadStatus.UPLOADING) {
      await this.repo.update(fileId, { uploadStatus: UploadStatus.UPLOADING });
    }
  }

  async getUploadStatus(fileId: string) {
    const file = await this.repo.findOne({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Arquivo não encontrado.');
    const dir = path.join(this.chunksRoot, fileId);
    let receivedChunks = 0;
    if (fs.existsSync(dir)) {
      const files = await fs.promises.readdir(dir);
      receivedChunks = files.length;
    }
    return { fileId, uploadStatus: file.uploadStatus, receivedChunks };
  }

  async finalizeUpload(fileId: string): Promise<FileRecord> {
    const file = await this.repo.findOne({ where: { id: fileId }, relations: ['folder'] });
    if (!file) throw new NotFoundException('Arquivo não encontrado.');
    
    if (file.uploadStatus === UploadStatus.COMPLETE) {
      return file;
    }
    
    // Executa a montagem física no background para evitar timeouts HTTP (ECONNRESET/socket hang up)
    // em arquivos gigantes (como 24GB) que levam minutos para serem gravados no disco do Windows.
    this.assembleChunksInBackground(fileId).catch((err) => {
      console.error(`[FilesService] Erro fatal na finalização em background do arquivo ${fileId}:`, err);
    });
    
    return file;
  }

  async assembleChunksInBackground(fileId: string): Promise<void> {
    const file = await this.repo.findOne({ where: { id: fileId }, relations: ['folder'] });
    if (!file) return;
    
    const chunksDir = path.join(this.chunksRoot, fileId);
    const finalDir = await this.foldersService.resolvePhysicalPath(file.folder.id);
    if (!fs.existsSync(finalDir)) {
      await fs.promises.mkdir(finalDir, { recursive: true });
    }
    
    const finalPath = path.join(finalDir, file.name);
    
    if (fs.existsSync(chunksDir)) {
      const files = await fs.promises.readdir(chunksDir);
      const chunks = files.sort((a, b) => parseInt(a.split('-')[1]) - parseInt(b.split('-')[1]));
        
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
      
      await fs.promises.rm(chunksDir, { recursive: true, force: true });
    }
    
    await this.repo.update(fileId, { uploadStatus: UploadStatus.COMPLETE });
    
    // Notifica o frontend via WebSocket que o upload está concluído e a pasta atualizada!
    this.syncGateway.notifyFolder(file.folder.id, 'FILE_UPDATED' as any, { fileId });
  }

  async getFilePath(fileId: string, fileName: string): Promise<string> {
    const file = await this.repo.findOne({ where: { id: fileId }, relations: ['folder'] });
    if (!file) throw new NotFoundException('Arquivo DB não encontrado.');
    const physicalDir = await this.foldersService.resolvePhysicalPath(file.folder.id);
    return path.join(physicalDir, fileName);
  }

  async findById(id: string): Promise<FileRecord> {
    const file = await this.repo.findOne({ where: { id } });
    if (!file) throw new NotFoundException('Arquivo não encontrado.');
    return file;
  }

  private moveFileToTrash(filePath: string, id: string, name: string): void {
    if (!fs.existsSync(filePath)) return;
    const targetPath = path.join(this.trashRoot, `${id}_${name}`);
    try {
      fs.renameSync(filePath, targetPath);
      return;
    } catch (e1: any) {
      console.warn(`[FilesService] renameSync falhou (${e1.code}), tentando cópia...`);
    }
    try {
      fs.copyFileSync(filePath, targetPath);
      fs.rmSync(filePath, { force: true });
      return;
    } catch (e2: any) {
      console.warn(`[FilesService] copyFile falhou (${e2.code}), tentando rm direto...`);
    }
    try {
      fs.rmSync(filePath, { force: true });
    } catch (e3: any) {
      // Não falha a request — o DB será atualizado e o arquivo sumirá da UI
      console.error(`[FilesService] Não foi possível mover/apagar o arquivo físico: ${filePath} — ${e3.message}`);
    }
  }

  async softDelete(id: string, userId: string, isAdmin: boolean = false): Promise<void> {
    const file = await this.repo.findOne({ where: { id }, relations: ['folder'] });
    if (file) {
      if (!isAdmin) {
        const access = await this.permissionsService.resolveEffectiveAccess(userId, file.folder.id);
        if (access !== AccessLevel.WRITE && access !== AccessLevel.ADMIN) {
          throw new ForbiddenException('Sem permissão para apagar arquivos aqui.');
        }
      }

      const physicalDir = await this.foldersService.resolvePhysicalPath(file.folder.id);
      const filePath = path.join(physicalDir, file.name);

      // Move para lixeira sem nunca falhar a request (Windows-safe)
      this.moveFileToTrash(filePath, id, file.name);

      // Notifica WebSocket antes de deletar do DB
      this.syncGateway.notifyFolder(file.folder.id, 'FILE_DELETED' as any, { fileId: id });
    }
    await this.repo.delete(id);
  }
}

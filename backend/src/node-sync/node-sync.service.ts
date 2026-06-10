import { Injectable, OnModuleInit, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SyncConfig, SyncRole } from './sync-config.entity';
import { SyncFolder } from './sync-folder.entity';
import { Folder } from '../folders/folder.entity';
import { FileRecord } from '../files/file.entity';
import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { ConfigService } from '@nestjs/config';
import { v4 as uuidv4 } from 'uuid';
import { finished } from 'stream/promises';
import { Readable } from 'stream';

@Injectable()
export class NodeSyncService implements OnModuleInit {
  private readonly logger = new Logger(NodeSyncService.name);
  private syncTimeout: NodeJS.Timeout;
  private readonly storageRoot: string;

  constructor(
    @InjectRepository(SyncConfig) private configRepo: Repository<SyncConfig>,
    @InjectRepository(SyncFolder) private syncFolderRepo: Repository<SyncFolder>,
    @InjectRepository(Folder) private folderRepo: Repository<Folder>,
    @InjectRepository(FileRecord) private fileRepo: Repository<FileRecord>,
    private configService: ConfigService,
  ) {
    this.storageRoot = this.configService.get<string>('STORAGE_ROOT') || 'G:/midias';
  }

  async onModuleInit() {
    await this.ensureConfig();
    this.startSyncLoop();
  }

  private async ensureConfig() {
    let config = await this.configRepo.findOne({ where: {} });
    if (!config) {
      config = this.configRepo.create({
        role: SyncRole.STANDALONE,
        authToken: uuidv4(),
        syncIntervalMs: 300000,
      });
      await this.configRepo.save(config);
    }
  }

  async getConfig() {
    return await this.configRepo.findOne({ where: {} });
  }

  async updateConfig(data: Partial<SyncConfig>) {
    const config = await this.getConfig();
    Object.assign(config, data);
    const saved = await this.configRepo.save(config);
    
    if (this.syncTimeout) clearTimeout(this.syncTimeout);
    this.startSyncLoop();
    return saved;
  }

  async validateToken(token: string) {
    const config = await this.getConfig();
    return token && token === config.authToken;
  }

  // MASTER: provide state
  async getSyncState() {
    // Return all folders that are marked for sync
    const syncRecords = await this.syncFolderRepo.find({ where: { isActive: true } });
    const syncFolderIds = new Set(syncRecords.map(r => r.localFolderId));
    const tree = [];

    for (const record of syncRecords) {
      const folder = await this.folderRepo.findOne({
        where: { id: record.localFolderId },
        relations: ['parent'],
      });
      if (!folder) continue;

      let hasActiveAncestor = false;
      let current = folder;
      while (current.parent) {
        const parentId = (current.parent as any).id || current.parent;
        if (syncFolderIds.has(parentId)) {
          hasActiveAncestor = true;
          break;
        }
        current = await this.folderRepo.findOne({
          where: { id: parentId },
          relations: ['parent'],
        });
        if (!current) break;
      }

      if (hasActiveAncestor) {
        this.logger.log(`[STATE] Omitindo pasta "${folder.name}" (${folder.id}) do estado de sync raiz - ancestral ja esta marcado para sync.`);
        continue;
      }

      tree.push(await this.buildFolderTree(folder));
    }
    return tree;
  }

  private async buildFolderTree(folder: Folder): Promise<any> {
    // Apenas arquivos COMPLETOS são sincronizados — evita que uploads incompletos/falhos
    // gerem diretórios fantasmas e downloads inválidos na máquina backup
    const files = await this.fileRepo.find({ 
      where: { folder: { id: folder.id }, uploadStatus: 'COMPLETE' as any } 
    });
    const children = await this.folderRepo.find({ 
        where: { parent: { id: folder.id }, isDeleted: false } 
    });

    return {
      id: folder.id,
      name: folder.name,
      files: files.map(f => ({
        id: f.id,
        name: f.name,
        contentHash: f.contentHash,
        sizeBytes: f.sizeBytes,
        lastModified: f.lastModified,
      })),
      children: await Promise.all(children.map(c => this.buildFolderTree(c))),
    };
  }

  async getFileStream(fileId: string) {
    const file = await this.fileRepo.findOne({ where: { id: fileId }, relations: ['folder'] });
    if (!file) throw new NotFoundException('File not found');

    // getFullFolderPath recarrega o folder com relations internamente — caminho sempre correto
    const folderPath = await this.getFullFolderPath(file.folder);
    const filePath = join(this.storageRoot, folderPath, file.name);

    this.logger.log(`[DOWNLOAD] Servindo arquivo: ${filePath}`);
    if (!existsSync(filePath)) {
      this.logger.error(`[DOWNLOAD] Arquivo não encontrado no disco: ${filePath}`);
      throw new NotFoundException(`Physical file not found: ${filePath}`);
    }

    return {
      stream: createReadStream(filePath),
      filename: file.name,
      mimeType: 'application/octet-stream',
    };
  }

  // SLAVE/BACKUP: sync logic
  private async startSyncLoop() {
    const config = await this.getConfig();
    if (config.role === SyncRole.SLAVE || config.role === SyncRole.MASTERBKP) {
      this.logger.log(`Sync loop started for role ${config.role}`);
      this.runSync();
    }
  }

  private async runSync() {
    const config = await this.getConfig();
    if (config.role === SyncRole.SLAVE || config.role === SyncRole.MASTERBKP) {
      try {
        await this.performSync(config);
      } catch (err) {
        this.logger.error(`Sync iteration failed: ${err.message}`);
      }
      this.syncTimeout = setTimeout(() => this.runSync(), config.syncIntervalMs);
    }
  }

  private async performSync(config: SyncConfig) {
    if (!config.masterUrl || !config.authToken) return;

    this.logger.log(`Fetching remote state from ${config.masterUrl}...`);
    const resp = await fetch(`${config.masterUrl}/api/v1/node-sync/state`, {
      headers: { 'x-sync-token': config.authToken },
    });

    if (!resp.ok) throw new Error(`Master responded with ${resp.status}`);
    const remoteTree = await resp.json() as any[];

    // Desativa e limpa pastas de sincronismo raiz locais que nao existem mais como raiz no Master (ex: se tornaram subpastas)
    const remoteRootIds = new Set<string>(remoteTree.map(f => f.id));
    const localActiveRecords = await this.syncFolderRepo.find({ where: { isActive: true } });
    for (const record of localActiveRecords) {
      if (record.remoteFolderId && !remoteRootIds.has(record.remoteFolderId)) {
        this.logger.log(`[SYNC] Desativando registro de sync raiz local para pasta remota ID ${record.remoteFolderId} (nao e mais raiz no Master)`);
        await this.syncFolderRepo.update(record.id, { isActive: false });

        const folder = await this.folderRepo.findOne({
          where: { id: record.localFolderId },
          relations: ['parent'],
        });
        if (folder && !folder.parent) {
          const physPath = join(this.storageRoot, await this.getFullFolderPath(folder));
          this.logger.log(`[SYNC] Removendo diretorio raiz fantasma no disco: ${physPath}`);
          try {
            if (existsSync(physPath)) {
              require('fs').rmSync(physPath, { recursive: true, force: true });
              this.logger.log(`[SYNC] Diretorio raiz fantasma removido do disco: ${physPath}`);
            }
          } catch (e) {
            this.logger.warn(`[SYNC] Nao foi possivel remover diretorio raiz fantasma ${physPath}: ${e.message}`);
          }
          await this.folderRepo.update(folder.id, { isDeleted: true });
          this.logger.log(`[SYNC] Pasta raiz fantasma "${folder.name}" marcada como deletada no banco.`);
        }
      }
    }

    // Coleta todos os IDs de pastas que ja aparecem como FILHAS em algum nivel da arvore.
    // Isso evita que uma pasta seja sincronizada duas vezes: uma vez como raiz separada
    // e outra vez corretamente como sub-pasta de outra pasta sincronizada.
    const childFolderIds = new Set<string>();
    const collectChildIds = (folders: any[]) => {
      for (const f of folders) {
        for (const child of (f.children || [])) {
          childFolderIds.add(child.id);
          collectChildIds([child]);
        }
      }
    };
    collectChildIds(remoteTree);

    for (const remoteFolder of remoteTree) {
      // Pula pastas que ja estao sendo sincronizadas como sub-pastas de outra pasta
      if (childFolderIds.has(remoteFolder.id)) {
        this.logger.warn(`[SYNC] Pasta "${remoteFolder.name}" ja e sub-pasta de outra pasta. Ignorando como raiz e limpando fantasma.`);
        const staleRecord = await this.syncFolderRepo.findOne({ where: { remoteFolderId: remoteFolder.id } });
        if (staleRecord) {
          // Desativa o syncRecord obsoleto
          if (staleRecord.isActive) {
            await this.syncFolderRepo.update(staleRecord.id, { isActive: false });
            this.logger.log(`[SYNC] SyncRecord obsoleto para "${remoteFolder.name}" desativado.`);
          }
          // Apaga o diretorio fisico fantasma (ex: Lista/Backups que deveria ser Lista/Playdeck/Backups)
          const phantomFolder = await this.folderRepo.findOne({ where: { id: staleRecord.localFolderId } });
          if (phantomFolder && !phantomFolder.parent) {
            const physPath = join(this.storageRoot, await this.getFullFolderPath(phantomFolder));
            this.logger.log(`[SYNC] Removendo diretorio fantasma: ${physPath}`);
            try {
              if (existsSync(physPath)) {
                require('fs').rmSync(physPath, { recursive: true, force: true });
                this.logger.log(`[SYNC] Diretorio fantasma removido: ${physPath}`);
              }
            } catch (e) {
              this.logger.warn(`[SYNC] Nao foi possivel remover diretorio fantasma ${physPath}: ${e.message}`);
            }
            await this.folderRepo.update(phantomFolder.id, { isDeleted: true });
            this.logger.log(`[SYNC] Pasta fantasma "${phantomFolder.name}" marcada como deletada no banco.`);
          }
        }
        continue;
      }


      let syncRecord = await this.syncFolderRepo.findOne({ where: { remoteFolderId: remoteFolder.id } });
      
      if (!syncRecord && config.role === SyncRole.MASTERBKP) {
        // Automatically adopt new folders if we are a faithful mirror
        const localRoot = await this.getOrCreateFolder(remoteFolder.name, null);
        syncRecord = this.syncFolderRepo.create({
          remoteFolderId: remoteFolder.id,
          localFolderId: localRoot.id,
          isActive: true,
        });
        await this.syncFolderRepo.save(syncRecord);
      }

      if (syncRecord && syncRecord.isActive) {
        await this.syncFolderRecursive(remoteFolder, syncRecord.localFolderId, config);
      }
    }
  }

  private async syncFolderRecursive(remoteFolder: any, localFolderId: string, config: SyncConfig) {
    // 1. Sync Files
    for (const remoteFile of remoteFolder.files) {
      await this.syncFile(remoteFile, localFolderId, config);
    }

    // 2. Sync Subfolders — cria as que existem no master
    const remoteChildNames = new Set<string>(remoteFolder.children.map((c: any) => c.name));
    for (const remoteChild of remoteFolder.children) {
      const localChild = await this.getOrCreateFolder(remoteChild.name, localFolderId);
      await this.syncFolderRecursive(remoteChild, localChild.id, config);
    }

    // 3. Remove pastas locais que NÃO existem mais no master (limpeza de fantasmas)
    const localChildren = await this.folderRepo.find({
      where: { parent: { id: localFolderId }, isDeleted: false },
    });
    for (const localChild of localChildren) {
      if (!remoteChildNames.has(localChild.name)) {
        this.logger.warn(`[SYNC] Pasta "${localChild.name}" não existe mais no Master. Marcando como deletada.`);
        // Remove do disco se estiver vazia
        const physPath = join(this.storageRoot, await this.getFullFolderPath(localChild));
        try {
          if (existsSync(physPath)) {
            const { readdirSync } = require('fs');
            if (readdirSync(physPath).length === 0) {
              require('fs').rmdirSync(physPath);
              this.logger.log(`[SYNC] Diretório físico vazio removido: ${physPath}`);
            }
          }
        } catch (e) {
          this.logger.warn(`[SYNC] Não foi possível remover diretório físico: ${physPath} — ${e.message}`);
        }
        await this.folderRepo.update(localChild.id, { isDeleted: true });
      }
    }
  }


  private async syncFile(remoteFile: any, localFolderId: string, config: SyncConfig) {
    // Resolve caminho físico da pasta destino — DEVE carregar relations para getFullFolderPath funcionar
    const folder = await this.folderRepo.findOne({ 
      where: { id: localFolderId },
      relations: ['parent'],
    });
    if (!folder) return;
    const relPath = await this.getFullFolderPath(folder);
    const absDir = join(this.storageRoot, relPath);
    const destPath = join(absDir, remoteFile.name);

    let localFile = await this.fileRepo.findOne({
      where: { name: remoteFile.name, folder: { id: localFolderId } },
    });

    // Arquivo é "diferente" se: não existe no banco, tamanho/hash diferente,
    // OU se o arquivo físico não existe no disco (registro órfão no banco)
    const physicalExists = existsSync(destPath);
    const isDifferent = !localFile ||
                        !physicalExists ||
                        Number(localFile.sizeBytes) !== Number(remoteFile.sizeBytes) ||
                        (remoteFile.contentHash && localFile.contentHash !== remoteFile.contentHash);

    if (!isDifferent) {
      return; // Arquivo já sincronizado corretamente — pula
    }

    if (!physicalExists) {
      this.logger.log(`[SYNC] Arquivo "${remoteFile.name}" ausente no disco${localFile ? ' (registro órfão)' : ''}. Baixando...`);
    } else {
      this.logger.log(`[SYNC] Arquivo "${remoteFile.name}" divergente. Re-sincronizando...`);
    }

    if (!existsSync(absDir)) mkdirSync(absDir, { recursive: true });

    const downloadUrl = `${config.masterUrl}/api/v1/node-sync/download?fileId=${remoteFile.id}`;
    const res = await fetch(downloadUrl, {
      headers: { 'x-sync-token': config.authToken },
    });

    if (!res.ok) {
      this.logger.warn(`[SYNC] Falha ao baixar "${remoteFile.name}": ${res.status} ${res.statusText}`);
      return;
    }

    const fileStream = createWriteStream(destPath);
    if (res.body) {
      // @ts-ignore - ReadableStream to Readable conversion
      await finished(Readable.fromWeb(res.body as any).pipe(fileStream));
    }

    if (!localFile) {
      localFile = this.fileRepo.create({
        name: remoteFile.name,
        folder: { id: localFolderId } as Folder,
        sizeBytes: remoteFile.sizeBytes,
        contentHash: remoteFile.contentHash,
        uploadStatus: 'COMPLETE' as any,
      });
    } else {
      localFile.sizeBytes = remoteFile.sizeBytes;
      localFile.contentHash = remoteFile.contentHash;
      (localFile as any).uploadStatus = 'COMPLETE';
    }
    await this.fileRepo.save(localFile);
    this.logger.log(`[SYNC] ✓ "${remoteFile.name}" sincronizado com sucesso.`);
  }


  // UTILS
  async getSyncFolders() {
    return this.syncFolderRepo.find();
  }

  async addSyncFolder(localFolderId: string) {
    const folder = await this.folderRepo.findOne({ where: { id: localFolderId } });
    if (!folder) throw new NotFoundException('Folder not found');
    const existing = await this.syncFolderRepo.findOne({ where: { localFolderId } });
    if (existing) return existing;

    const record = this.syncFolderRepo.create({ localFolderId, isActive: true });
    return this.syncFolderRepo.save(record);
  }

  private async getFullFolderPath(folder: Folder): Promise<string> {
    const parts = [];
    // Sempre recarrega o folder inicial do banco com relations para garantir
    // que o caminho completo seja resolvido corretamente (ex: Playdeck/Backups)
    // independente de como o caller obteve o objeto folder.
    let current = await this.folderRepo.findOne({
      where: { id: folder.id },
      relations: ['parent'],
    });
    while (current) {
      parts.unshift(current.name);
      if (current.parent) {
        current = await this.folderRepo.findOne({ 
            where: { id: (current.parent as any).id || current.parent }, 
            relations: ['parent'] 
        });
      } else {
        current = null;
      }
    }
    return parts.join('/');
  }

  private async getOrCreateFolder(name: string, parentId: string | null): Promise<Folder> {
    // IMPORTANTE: carrega relations: ['parent'] para que getFullFolderPath
    // consiga montar o caminho completo (ex: Playdeck/Backups e nao apenas Backups)
    let folder = await this.folderRepo.findOne({
      where: { 
        name, 
        parent: parentId ? { id: parentId } : null,
        isDeleted: false,
      },
      relations: ['parent'],
    });
    if (!folder) {
      this.logger.log(`[SYNC] Criando pasta local: "${name}" (pai: ${parentId || 'raiz'})`);
      const newFolder = this.folderRepo.create({
        name,
        parent: parentId ? { id: parentId } as Folder : null,
      });
      const saved = await this.folderRepo.save(newFolder);
      // Recarrega do banco COM relations — o TypeORM nao retorna as relacoes apos save()
      folder = await this.folderRepo.findOne({
        where: { id: saved.id },
        relations: ['parent'],
      });
    }
    // Garante que o diretório físico existe para evitar o loop reconcile→delete→recreate
    const physPath = join(this.storageRoot, await this.getFullFolderPath(folder));
    this.logger.log(`[SYNC] Caminho resolvido para "${name}": ${physPath}`);
    if (!existsSync(physPath)) {
      mkdirSync(physPath, { recursive: true });
      this.logger.log(`[SYNC] Diretório físico criado: ${physPath}`);
    }
    return folder;
  }

  // PROMOTION / ROLE SWAP
  async promoteToMaster() {
    const config = await this.getConfig();
    if (config.role !== SyncRole.MASTERBKP) {
      throw new Error('Only a Backup node can be promoted to Master through this flow.');
    }

    const oldMasterUrl = config.masterUrl;
    const myUrl = this.configService.get('APP_URL') || `http://localhost:${process.env.PORT || 3001}`;

    try {
      await fetch(`${oldMasterUrl}/api/v1/node-sync/demote`, {
        method: 'POST',
        headers: { 
          'x-sync-token': config.authToken,
          'Content-Type': 'application/json' 
        },
        body: JSON.stringify({ newMasterUrl: myUrl }),
      });
    } catch (err) {
      this.logger.warn(`Could not demote previous master: ${err.message}`);
    }

    config.role = SyncRole.MASTER;
    config.masterUrl = null;
    await this.configRepo.save(config);

    if (this.syncTimeout) clearTimeout(this.syncTimeout);
    return { success: true, newRole: SyncRole.MASTER };
  }

  async demoteToBackup(newMasterUrl: string) {
    const config = await this.getConfig();
    config.role = SyncRole.MASTERBKP;
    config.masterUrl = newMasterUrl;
    await this.configRepo.save(config);

    if (this.syncTimeout) clearTimeout(this.syncTimeout);
    this.startSyncLoop();
    return { success: true, newRole: SyncRole.MASTERBKP };
  }
}

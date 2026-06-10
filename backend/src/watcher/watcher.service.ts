import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import * as chokidar from 'chokidar';
import * as path from 'path';
import * as fs from 'fs';
import { User } from '../users/user.entity';
import { Folder } from '../folders/folder.entity';
import { FileRecord, UploadStatus } from '../files/file.entity';
import { FoldersService } from '../folders/folders.service';
import { SyncGateway } from '../sync/sync.gateway';

@Injectable()
export class WatcherService implements OnModuleInit, OnModuleDestroy {
  private watcher: chokidar.FSWatcher;
  private readonly logger = new Logger(WatcherService.name);
  private storageRoot: string;
  private adminUser: User | null = null;
  public isIgnoredMode = false;
  private adminUserLoading = false;

  constructor(
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    @InjectRepository(FileRecord) private readonly filesRepo: Repository<FileRecord>,
    @InjectRepository(Folder) private readonly foldersRepo: Repository<Folder>,
    private readonly foldersService: FoldersService,
    private readonly syncGateway: SyncGateway,
    private readonly config: ConfigService,
  ) {
    this.storageRoot = this.config.get<string>('STORAGE_ROOT') || 'G:/midias';
  }

  async onModuleInit() {
    this.adminUser = await this.usersRepo.findOne({ where: { role: 'ADMIN' as any } });
    if (this.adminUser) {
      this.logger.log(`WatcherService: admin user loaded = ${this.adminUser.id}`);
    } else {
      this.logger.warn('WatcherService: no ADMIN user found on startup — will retry lazily.');
    }
    
    this.watcher = chokidar.watch(this.storageRoot, {
      ignored: (pathStr) => {
        const base = path.basename(pathStr);
        return base === '.lixeira' || base === '.chunks' || base === '.git' || base === '.DS_Store';
      },
      persistent: true,
      ignoreInitial: true, // nao sincroniza a historia antiga, so o que acontecer de novo
      awaitWriteFinish: {
        stabilityThreshold: 1500,
        pollInterval: 100
      }
    });

    this.watcher
      .on('add', absPath => this.handleAddFile(absPath))
      .on('addDir', absPath => this.handleAddDir(absPath))
      .on('unlink', absPath => this.handleUnlinkFile(absPath))
      .on('unlinkDir', absPath => this.handleUnlinkDir(absPath));
      
    this.logger.log(`2-Way Sync / File Watcher ativo em ${this.storageRoot}`);

    // Runs 3s after startup to: add folders/files created while offline, remove DB entries deleted offline
    setTimeout(() => this.startupReconcile(), 3000);
  }

  /**
   * Runs on every startup:
   * 1. rescanFilesystem() — adds anything on disk missing from DB
   * 2. reconcileDeleted()  — soft-deletes DB entries whose physical path no longer exists
   */
  private async startupReconcile() {
    this.logger.log('[RECONCILE] Starting startup reconciliation...');
    try {
      const scanResult = await this.rescanFilesystem();
      this.logger.log(`[RECONCILE] Scan: +${scanResult.foldersAdded} folders, +${scanResult.filesAdded} files.`);
    } catch (e) {
      this.logger.error(`[RECONCILE] rescan error: ${e.message}`);
    }
    try {
      const delResult = await this.reconcileDeleted();
      this.logger.log(`[RECONCILE] Delete-check: removed ${delResult.foldersRemoved} folders, ${delResult.filesRemoved} files.`);
    } catch (e) {
      this.logger.error(`[RECONCILE] reconcile-deleted error: ${e.message}`);
    }
    // Notify frontend to refresh
    this.syncGateway.server.emit('RESCAN_COMPLETE', {});
  }

  onModuleDestroy() {
    if (this.watcher) this.watcher.close();
  }

  private getRelativePath(absPath: string) {
    return path.relative(this.storageRoot, absPath);
  }

  // --- HANDLERS DISCO -> RAM ---
  
  private async getAdminUser(): Promise<User | null> {
    if (this.adminUser) return this.adminUser;
    if (this.adminUserLoading) return null;
    this.adminUserLoading = true;
    try {
      this.adminUser = await this.usersRepo.findOne({ where: { role: 'ADMIN' as any } });
      if (this.adminUser) {
        this.logger.log(`WatcherService: admin user (lazy) loaded = ${this.adminUser.id}`);
      }
    } finally {
      this.adminUserLoading = false;
    }
    return this.adminUser;
  }

  private async handleAddDir(absPath: string) {
    if (this.isIgnoredMode) return;

    // Skip the storage root itself — chokidar fires addDir for it on watch start
    const normalizedAbs = absPath.replace(/\\/g, '/');
    const normalizedRoot = this.storageRoot.replace(/\\/g, '/');
    if (normalizedAbs === normalizedRoot) return;

    const relPath = this.getRelativePath(absPath);
    if (!relPath || relPath === '.' || relPath === '') return;

    this.logger.log(`[WATCHER] addDir detected: "${relPath}"`);

    const admin = await this.getAdminUser();
    if (!admin) {
      this.logger.warn(`[WATCHER] addDir "${relPath}" skipped — no admin user found.`);
      return;
    }
    
    try {
      const folder = await this.foldersService.findByRelativePathOrCreate(relPath, admin.id);
      if (folder) {
        this.logger.log(`[WATCHER] Folder "${relPath}" registered in DB (id=${folder.id}).`);
        this.syncGateway.server.emit('FILE_ADDED', { folderId: folder.id, type: 'folder' });
      }
    } catch (e) {
      this.logger.error(`Erro ao sincronizar nova pasta ${relPath}: ${e.message}`);
    }
  }

  private async handleAddFile(absPath: string) {
    if (this.isIgnoredMode) return;
    const relPath = this.getRelativePath(absPath);
    const folderRelPath = path.dirname(relPath);
    const fileName = path.basename(absPath);
    this.logger.log(`[WATCHER] add file detected: "${relPath}"`);
    const admin = await this.getAdminUser();
    if (!admin) {
      this.logger.warn(`[WATCHER] addFile "${relPath}" skipped — no admin user found.`);
      return;
    }

    try {
      let folder: Folder | null = null;
      if (folderRelPath === '.') {
         // Na raiz, precisa criar a logica ou rejeitar (sistema nao tem file na raiz por padrao nas rotas mas a table suporta)
         // Mas como e no db precisamos do parentId. Mas em files.service um folderId e uuid obrigatorio
      } else {
         folder = await this.foldersService.findByRelativePathOrCreate(folderRelPath, admin.id);
       }
      if (!folder) return;

      const existing = await this.filesRepo.findOne({ where: { name: fileName, folder: { id: folder.id } as any } });
      if (!existing) {
        let stats: fs.Stats;
        try { stats = await fs.promises.stat(absPath); } catch (e) { return; } // foi excluido logo que foi criado
        
        this.logger.log(`[WATCHER] Importing external file "${fileName}" into folder id=${folder.id}`);
        const newFile = this.filesRepo.create({
          name: fileName,
          folder: { id: folder.id } as any,
          sizeBytes: stats.size,
          uploadStatus: UploadStatus.COMPLETE,
          contentHash: 'local-' + Date.now().toString() + Math.random().toString(36).substring(7),
        });
        await this.filesRepo.save(newFile);
        // Broadcast para todos — watcher não pode garantir que clientes estão na room
        const total = this.syncGateway.server.sockets.sockets.size;
        this.logger.log(`[WS] broadcast FILE_ADDED | clientes conectados: ${total}`);
        this.syncGateway.server.emit('FILE_ADDED', { folderId: folder.id, fileId: newFile.id });
        this.logger.log(`Arquivo Externo ${fileName} detectado e importado via CHOKIDAR.`);
      }
    } catch (e) {
      this.logger.error(`Erro ao sincronizar novo arquivo ${relPath}: ${e.message}`);
    }
  }

  private async handleUnlinkDir(absPath: string) {
    if (this.isIgnoredMode) return;
    const relPath = this.getRelativePath(absPath);
    const parts = relPath.split(/[\\/]/).filter(p => p.length > 0);
    const folderName = parts[parts.length - 1];

    try {
      const folderCandidates = await this.foldersRepo.find({ where: { name: folderName }, relations: ['parent'] });
      for (const folder of folderCandidates) {
         const pathOfFolder = await this.foldersService.resolvePhysicalPath(folder.id);
         if (pathOfFolder === absPath) {
            folder.isDeleted = true;
            await this.foldersRepo.save(folder);
            if (folder.parent) {
               this.syncGateway.notifyFolder(folder.parent.id, 'FILE_DELETED' as any, { folderId: folder.id });
            } else {
               this.syncGateway.server.emit('FILE_DELETED', { folderId: folder.id });
            }
         }
      }
    } catch (e) {
      this.logger.error(`Erro ao excluir pasta externa ${relPath}: ${e.message}`);
    }
  }

  private async handleUnlinkFile(absPath: string) {
    if (this.isIgnoredMode) return;
    const relPath = this.getRelativePath(absPath);
    const folderRelPath = path.dirname(relPath);
    const fileName = path.basename(absPath);

    try {
      let parentFolders: Folder[] = [];
      if (folderRelPath === '.') {
        parentFolders = await this.foldersRepo.find({ where: { parent: IsNull() } });
      } else {
        const bname = path.basename(folderRelPath);
        parentFolders = await this.foldersRepo.find({ where: { name: bname }, relations: ['parent'] });
      }
      
      for (const parent of parentFolders) {
        const pathOfFolder = await this.foldersService.resolvePhysicalPath(parent.id);
        const expectedPath = folderRelPath === '.' ? this.storageRoot : path.join(this.storageRoot, folderRelPath);
        
        if (pathOfFolder === expectedPath) {
          const file = await this.filesRepo.findOne({ where: { name: fileName, folder: { id: parent.id } as any } });
          if (file) {
            await this.filesRepo.delete(file.id);
            // Broadcast para todos — watcher não pode garantir que clientes estão na room
            this.syncGateway.server.emit('FILE_DELETED', { folderId: parent.id, fileId: file.id });
            this.logger.log(`A deleção externa do arquivo ${fileName} foi refletida.`);
          }
        }
      }
    } catch (e) {
      this.logger.error(`Erro ao excluir arquivo externo ${relPath}: ${e.message}`);
    }
  }

  /**
   * Checks all non-deleted folders and files in the DB against the real filesystem.
   * Any entry whose physical path no longer exists gets soft-deleted.
   */
  async reconcileDeleted(): Promise<{ foldersRemoved: number; filesRemoved: number }> {
    let foldersRemoved = 0;
    let filesRemoved = 0;

    // Check all non-deleted folders
    const allFolders = await this.foldersRepo.find({ where: { isDeleted: false } });
    for (const folder of allFolders) {
      try {
        const physPath = await this.foldersService.resolvePhysicalPath(folder.id);
        if (!fs.existsSync(physPath)) {
          await this.foldersRepo.update(folder.id, { isDeleted: true });
          foldersRemoved++;
          this.logger.log(`[RECONCILE] Folder "${folder.name}" (${folder.id}) no longer on disk → marked deleted.`);
        }
      } catch {
        // skip if resolvePhysicalPath fails for a broken entry
      }
    }

    // Check all files
    const allFiles = await this.filesRepo.find({ relations: ['folder'] });
    for (const file of allFiles) {
      if (!file.folder) continue;
      try {
        const folderPhysPath = await this.foldersService.resolvePhysicalPath(file.folder.id);
        const filePath = path.join(folderPhysPath, file.name);
        if (!fs.existsSync(filePath)) {
          await this.filesRepo.delete(file.id);
          filesRemoved++;
          this.logger.log(`[RECONCILE] File "${file.name}" (${file.id}) no longer on disk → removed from DB.`);
        }
      } catch {
        // skip
      }
    }

    return { foldersRemoved, filesRemoved };
  }

  /**
   * Manual rescan: walks the entire storageRoot and registers any folders/files
   * that exist on disk but are missing from the database.
   * Called via POST /api/v1/watcher/rescan
   */
  async rescanFilesystem(): Promise<{ foldersAdded: number; filesAdded: number }> {
    const admin = await this.getAdminUser();
    if (!admin) throw new Error('No ADMIN user found in database.');

    let foldersAdded = 0;
    let filesAdded = 0;

    this.logger.log('[RESCAN] Starting filesystem rescan...');

    const walkDir = async (absDir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(absDir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        // Skip system/hidden folders (.chunks, .lixeira, .git) and system files (.DS_Store)
        if (entry.isDirectory() && (entry.name === '.chunks' || entry.name === '.lixeira' || entry.name === '.git')) {
          continue;
        }
        if (entry.isFile() && entry.name === '.DS_Store') {
          continue;
        }

        const absPath = path.join(absDir, entry.name);
        const relPath = this.getRelativePath(absPath);

        if (entry.isDirectory()) {
          const folder = await this.foldersService.findByRelativePathOrCreate(relPath, admin.id);
          if (folder) {
            foldersAdded++;
            this.logger.log(`[RESCAN] Folder registered: "${relPath}" (id=${folder.id})`);
            // Recurse into sub-directory
            await walkDir(absPath);
          }
        } else if (entry.isFile()) {
          const folderRelPath = path.dirname(relPath);
          // Skip files sitting directly in storageRoot (no parent folder in DB model)
          if (folderRelPath === '.') continue;

          const parentFolder = await this.foldersService.findByRelativePathOrCreate(folderRelPath, admin.id);
          if (!parentFolder) continue;

          const existing = await this.filesRepo.findOne({
            where: { name: entry.name, folder: { id: parentFolder.id } as any },
          });
          if (!existing) {
            let stats: fs.Stats;
            try { stats = await fs.promises.stat(absPath); } catch { continue; }
            const newFile = this.filesRepo.create({
              name: entry.name,
              folder: { id: parentFolder.id } as any,
              sizeBytes: stats.size,
              uploadStatus: 'COMPLETE' as any,
              contentHash: 'rescan-' + Date.now().toString() + Math.random().toString(36).substring(7),
            });
            await this.filesRepo.save(newFile);
            filesAdded++;
            this.logger.log(`[RESCAN] File registered: "${relPath}" (id=${newFile.id})`);
          }
        }
      }
    };

    await walkDir(this.storageRoot);

    this.logger.log(`[RESCAN] Done. Folders added: ${foldersAdded}, Files added: ${filesAdded}`);
    this.syncGateway.server.emit('RESCAN_COMPLETE', { foldersAdded, filesAdded });
    return { foldersAdded, filesAdded };
  }
}

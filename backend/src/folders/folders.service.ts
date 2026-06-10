import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, In, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import * as archiver from 'archiver';
import { Folder } from './folder.entity';
import { SyncGateway } from '../sync/sync.gateway';
import { PermissionsService } from '../permissions/permissions.service';
import { AccessLevel, Permission } from '../permissions/permission.entity';
import { GroupsService } from '../groups/groups.service';

@Injectable()
export class FoldersService {
  private readonly logger = new Logger(FoldersService.name);
  private storageRoot: string;
  private trashPath: string;

  constructor(
    @InjectRepository(Folder)
    private readonly repo: Repository<Folder>,
    private readonly config: ConfigService,
    private readonly syncGateway: SyncGateway,
    private readonly permissionsService: PermissionsService,
    @InjectRepository(Permission)
    private readonly plRepo: Repository<Permission>,
    private readonly groupsService: GroupsService,
  ) {
    this.storageRoot = this.config.get<string>('STORAGE_ROOT') || 'G:/midias';
    this.trashPath = path.join(this.storageRoot, '.lixeira');
    if (!fs.existsSync(this.storageRoot)) fs.mkdirSync(this.storageRoot, { recursive: true });
    if (!fs.existsSync(this.trashPath)) fs.mkdirSync(this.trashPath, { recursive: true });
  }

  async resolvePhysicalPath(folderId: string): Promise<string> {
    const parts = [];
    let currentId: string | undefined = folderId;
    
    while (currentId) {
      const folder = await this.repo.findOne({ where: { id: currentId }, relations: ['parent'] });
      if (!folder) break;
      parts.unshift(folder.name);
      currentId = folder.parent?.id;
    }
    return path.join(this.storageRoot, ...parts);
  }

  async findByRelativePathOrCreate(relativePath: string, ownerId: string): Promise<Folder | null> {
    if (!relativePath || relativePath === '.' || relativePath === '/' || relativePath === '\\') return null;
    const parts = relativePath.split(/[\\/]/).filter(p => p.length > 0);
    if (parts.length === 0) return null;

    let parentId: string | undefined = undefined;
    let currentFolder: Folder | null = null;

    for (const part of parts) {
      currentFolder = await this.repo.findOne({ 
        where: { name: part, parent: parentId ? { id: parentId } : IsNull(), isDeleted: false } 
      });
      if (!currentFolder) {
        currentFolder = await this.repo.save(this.repo.create({ 
          name: part, 
          owner: { id: ownerId } as any, 
          parent: parentId ? { id: parentId } as any : undefined 
        }));
      }
      parentId = currentFolder.id;
    }
    return currentFolder;
  }

  async create(name: string, ownerId: string, parentId?: string, isAdmin = false): Promise<Folder> {
    if (parentId && !isAdmin) {
      const access = await this.permissionsService.resolveEffectiveAccess(ownerId, parentId);
      if (access !== AccessLevel.ADMIN && access !== AccessLevel.WRITE) {
        throw new ForbiddenException('Sem permissão para criar pastas aqui.');
      }
    }

    // Verifica se já existe uma pasta com o mesmo nome sob o mesmo pai
    const existing = await this.repo.findOne({
      where: {
        name,
        parent: parentId ? { id: parentId } : IsNull(),
        isDeleted: false
      }
    });
    if (existing) {
      this.logger.log(`Folder "${name}" already exists under parent "${parentId || 'ROOT'}". Reusing id: ${existing.id}`);
      return existing;
    }

    const folder = this.repo.create({
      name,
      owner: { id: ownerId } as any,
      parent: parentId ? { id: parentId } as any : undefined,
    });
    
    const savedFolder = await this.repo.save(folder);
    const physicalPath = await this.resolvePhysicalPath(savedFolder.id);
    fs.mkdirSync(physicalPath, { recursive: true });
    
    if (parentId) {
       this.syncGateway.notifyFolder(parentId, 'FILE_ADDED' as any, { folderId: savedFolder.id });
    } else {
       this.syncGateway.server.emit('FILE_ADDED', { folderId: savedFolder.id });
    }
    
    return savedFolder;
  }

  async getContents(folderId: string, userId: string, isAdmin = false) {
    let access: AccessLevel | null = AccessLevel.ADMIN;
    if (!isAdmin) {
      access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
      if (!access) throw new ForbiddenException('Sem acesso a esta pasta.');
    }

    const folder = await this.repo.findOne({
      where: { id: folderId, isDeleted: false },
      relations: ['children', 'files', 'owner'],
    });
    if (!folder) throw new NotFoundException('Pasta não encontrada.');
    
    folder.children = folder.children.filter(c => !c.isDeleted);
    return { ...folder, accessLevel: access };
  }

  async getRootFolders(ownerId: string, isAdmin = false): Promise<any[]> {
    this.logger.log(`getRootFolders | ownerId=${ownerId} | isAdmin=${isAdmin}`);

    if (isAdmin) {
      // Usa QueryBuilder para garantir que parent_id IS NULL funciona corretamente
      const allRoots = await this.repo
        .createQueryBuilder('folder')
        .leftJoinAndSelect('folder.children', 'children')
        .leftJoinAndSelect('folder.owner', 'owner')
        .where('folder.parent_id IS NULL')
        .andWhere('folder.is_deleted = :del', { del: false })
        .orderBy('folder.name', 'ASC')
        .getMany();

      this.logger.log(`getRootFolders admin → encontrou ${allRoots.length} pasta(s) raiz`);
      return allRoots.map(f => ({ ...f, shared: false, accessLevel: AccessLevel.ADMIN }));
    }

    // 1. Minhas pastas (onde sou dono) na raiz
    const myRoots = await this.repo
      .createQueryBuilder('folder')
      .leftJoinAndSelect('folder.children', 'children')
      .leftJoinAndSelect('folder.owner', 'owner')
      .where('folder.parent_id IS NULL')
      .andWhere('folder.is_deleted = :del', { del: false })
      .andWhere('folder.owner_id = :ownerId', { ownerId })
      .orderBy('folder.name', 'ASC')
      .getMany();

    this.logger.log(`getRootFolders user=${ownerId} → próprias: ${myRoots.length}`);

    // 2. Pastas compartilhadas comigo (qualquer nível)
    const sharedWithMe = await this.plRepo.find({
      where: { user: { id: ownerId } },
      relations: ['folder', 'folder.owner', 'folder.children'],
    });

    const sharedFolders = sharedWithMe
      .filter(p => p.folder && !p.folder.isDeleted)
      .map(p => ({
        ...p.folder,
        shared: true,
        accessLevel: p.accessLevel,
      }));

    // 3. Pastas de grupos dos quais o usuário é membro
    const groupFolderIds = await this.groupsService.getGroupFolderIdsForUser(ownerId);
    let groupFolders: any[] = [];

    if (groupFolderIds.length > 0) {
      const gFolders = await this.repo
        .createQueryBuilder('folder')
        .leftJoinAndSelect('folder.children', 'children')
        .leftJoinAndSelect('folder.owner', 'owner')
        .where('folder.id IN (:...ids)', { ids: groupFolderIds })
        .andWhere('folder.is_deleted = :del', { del: false })
        .orderBy('folder.name', 'ASC')
        .getMany();

      // Exclui pastas que já aparecem como próprias (evita duplicata)
      const myRootIds = new Set(myRoots.map(f => f.id));
      groupFolders = gFolders
        .filter(f => !myRootIds.has(f.id))
        .map(f => ({ ...f, shared: true, accessLevel: AccessLevel.ADMIN }));

      this.logger.log(`getRootFolders user=${ownerId} → grupos: ${groupFolders.length}`);
    }

    return [
      ...myRoots.map(f => ({ ...f, shared: false, accessLevel: AccessLevel.ADMIN })),
      ...sharedFolders,
      ...groupFolders,
    ];
  }

  async rename(folderId: string, name: string, userId: string, isAdmin = false): Promise<Folder> {
    if (!isAdmin) {
      const access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
      if (access !== AccessLevel.ADMIN && access !== AccessLevel.WRITE) {
        throw new ForbiddenException('Sem permissão de escrita.');
      }
    }

    const folder = await this.repo.findOne({ where: { id: folderId }, relations: ['owner', 'parent'] });
    if (!folder) throw new NotFoundException('Pasta não encontrada.');
    
    const oldPath = await this.resolvePhysicalPath(folderId);
    
    folder.name = name;
    const updatedFolder = await this.repo.save(folder);
    
    const newPath = await this.resolvePhysicalPath(folderId);
    if (fs.existsSync(oldPath)) {
      fs.renameSync(oldPath, newPath);
    }
    
    if (folder.parent) {
       this.syncGateway.notifyFolder(folder.parent.id, 'FILE_UPDATED' as any, { folderId: folder.id });
    } else {
       this.syncGateway.server.emit('FILE_UPDATED', { folderId: folder.id });
    }
    
    return updatedFolder;
  }

  /** Move para lixeira com fallback para Windows (EPERM no renameSync) */
  private moveToTrash(src: string, name: string): void {
    if (!fs.existsSync(src)) return;
    const dest = path.join(this.trashPath, `${name}_${Date.now()}`);
    try {
      fs.renameSync(src, dest);
      this.logger.log(`movToTrash OK (rename): ${src} → ${dest}`);
      return;
    } catch (e1) {
      this.logger.warn(`renameSync falhou (${e1.code}), tentando copia recursiva...`);
    }
    // Fallback: copia recursiva + delete original (Windows-safe)
    try {
      fs.cpSync(src, dest, { recursive: true });
      fs.rmSync(src, { recursive: true, force: true });
      this.logger.log(`moveToTrash OK (cp+rm): ${src} → ${dest}`);
    } catch (e2) {
      // Último recurso: apenas delete sem guardar no trash
      try {
        fs.rmSync(src, { recursive: true, force: true });
        this.logger.warn(`moveToTrash: deletado sem backup (rm): ${src}`);
      } catch (e3) {
        this.logger.error(`moveToTrash: FALHOU completamente para ${src}: ${e3.message}`);
        // Não lana exception — DB já foi atualizado, pasta não aparece na UI
      }
    }
  }

  async softDelete(folderId: string, userId: string, isAdmin = false): Promise<void> {
    const access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
    if (access !== AccessLevel.ADMIN && !isAdmin) {
      throw new ForbiddenException('Apenas administradores da pasta podem excluí-la.');
    }

    const folder = await this.repo.findOne({ where: { id: folderId }, relations: ['owner', 'parent'] });
    if (!folder) throw new NotFoundException('Pasta não encontrada.');
    
    // Resolve o caminho ANTES de marcar deletado no banco
    const physicalPath = await this.resolvePhysicalPath(folderId);
    this.logger.log(`softDelete: pasta="${folder.name}" path="${physicalPath}"`);
    
    // 1. Atualiza o banco (fonte de verdade)
    await this.repo.update(folderId, { isDeleted: true });
    
    // 2. Move para lixeira (ou deleta) — nunca falha a request
    this.moveToTrash(physicalPath, folder.name);

    // 3. Notifica clientes via WebSocket
    if (folder.parent) {
      this.syncGateway.notifyFolder(folder.parent.id, 'FILE_DELETED' as any, { folderId: folder.id });
    } else {
      this.syncGateway.server.emit('FILE_DELETED', { folderId: folder.id });
    }
  }

  async downloadFolderZip(folderId: string, userId: string, isAdmin = false, res: any): Promise<void> {
    const access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
    if (!isAdmin && !access) {
      throw new ForbiddenException('Sem permissão para baixar esta pasta.');
    }

    const folder = await this.repo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException('Pasta não encontrada.');

    const physicalPath = await this.resolvePhysicalPath(folderId);
    if (!fs.existsSync(physicalPath)) {
      throw new NotFoundException('A pasta física não existe no disco.');
    }

    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${folder.name}.zip"`,
    });

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err: any) => {
      this.logger.error(`Erro ao criar ZIP: ${err}`);
      if (!res.headersSent) {
        res.status(500).send({ error: err.message });
      }
    });

    archive.pipe(res);
    archive.directory(physicalPath, folder.name);
    await archive.finalize();
  }
}

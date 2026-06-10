import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Permission, AccessLevel } from './permission.entity';
import { Folder } from '../folders/folder.entity';
import { User } from '../users/user.entity';
import { GroupsService } from '../groups/groups.service';

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionsRepo: Repository<Permission>,
    @InjectRepository(Folder)
    private readonly foldersRepo: Repository<Folder>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly groupsService: GroupsService,
  ) {}

  /**
   * Resolve o nível máximo de acesso de um usuário a uma pasta específica,
   * considerando permissões diretas e herdadas de pastas pai.
   */
  async resolveEffectiveAccess(userId: string, folderId: string): Promise<AccessLevel | null> {
    const levelPriority = {
      [AccessLevel.READ]: 1,
      [AccessLevel.WRITE]: 2,
      [AccessLevel.ADMIN]: 3,
    };

    // IDs das pastas raiz dos grupos do usuário (cache único por chamada)
    const groupFolderIds = await this.groupsService.getGroupFolderIdsForUser(userId);

    let currentFolderId: string | null = folderId;
    let highestLevel: AccessLevel | null = null;

    while (currentFolderId) {
      const currentFolder = await this.foldersRepo.findOne({
        where: { id: currentFolderId },
        relations: ['owner', 'parent'],
      });

      if (!currentFolder) break;

      // 1. Usuário é dono desta pasta → ADMIN total
      if (currentFolder.owner?.id?.toLowerCase() === userId?.toLowerCase()) {
        return AccessLevel.ADMIN;
      }

      // 2. Esta pasta é a raiz de um grupo do qual o usuário é membro → ADMIN
      if (groupFolderIds.includes(currentFolderId)) {
        return AccessLevel.ADMIN;
      }

      // 3. Verificar permissão explícita registrada para esta pasta
      const perm = await this.permissionsRepo.findOne({
        where: { user: { id: userId }, folder: { id: currentFolderId } },
      });

      if (perm) {
        if (!highestLevel || levelPriority[perm.accessLevel] > levelPriority[highestLevel]) {
          highestLevel = perm.accessLevel;
        }
        if (highestLevel === AccessLevel.ADMIN) return AccessLevel.ADMIN;
      }

      // Subir para a pasta pai
      currentFolderId = currentFolder.parent?.id ?? null;
    }

    return highestLevel;
  }

  async grantAccess(folderId: string, userEmail: string, level: AccessLevel): Promise<Permission> {
    // 1. Buscar usuário
    const user = await this.userRepo.findOne({ where: { email: userEmail, isActive: true } });
    if (!user) {
      throw new NotFoundException('Usuário com este e-mail não encontrado.');
    }

    // 2. Buscar pasta
    const folder = await this.foldersRepo.findOne({ where: { id: folderId } });
    if (!folder) {
      throw new NotFoundException('Pasta não encontrada.');
    }

    // 3. Upsert permissão (ou atualiza se já existir)
    let perm = await this.permissionsRepo.findOne({
      where: { user: { id: user.id }, folder: { id: folderId } }
    });

    if (perm) {
      perm.accessLevel = level;
    } else {
      perm = this.permissionsRepo.create({
        user,
        folder,
        accessLevel: level,
      });
    }

    return this.permissionsRepo.save(perm);
  }

  async getPermissions(folderId: string) {
    return this.permissionsRepo.find({
      where: { folder: { id: folderId } },
      relations: ['user'],
      order: { createdAt: 'DESC' }
    });
  }

  async revokeAccess(permissionId: string) {
    await this.permissionsRepo.delete(permissionId);
  }
}

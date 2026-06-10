import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Group } from './group.entity';
import { GroupMembership } from './group-membership.entity';
import { User } from '../users/user.entity';
import { Folder } from '../folders/folder.entity';

@Injectable()
export class GroupsService {
  constructor(
    @InjectRepository(Group)
    private readonly groupsRepo: Repository<Group>,
    @InjectRepository(GroupMembership)
    private readonly membershipsRepo: Repository<GroupMembership>,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    @InjectRepository(Folder)
    private readonly foldersRepo: Repository<Folder>,
  ) {}

  async findAll(): Promise<Group[]> {
    return this.groupsRepo.find({
      relations: ['folders', 'memberships', 'memberships.user'],
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Group> {
    const group = await this.groupsRepo.findOne({
      where: { id },
      relations: ['folders', 'memberships', 'memberships.user'],
    });
    if (!group) throw new NotFoundException('Grupo não encontrado.');
    return group;
  }

  async create(name: string, description?: string, folderId?: string, folderIds?: string[]): Promise<Group> {
    const existing = await this.groupsRepo.findOne({ where: { name } });
    if (existing) throw new ConflictException(`Grupo com nome "${name}" já existe.`);

    let resolvedFolderIds: string[] = [];
    if (folderIds && folderIds.length > 0) {
      resolvedFolderIds = folderIds;
    } else if (folderId) {
      resolvedFolderIds = [folderId];
    }

    let folders: Folder[] = [];
    if (resolvedFolderIds.length > 0) {
      folders = await this.foldersRepo.find({
        where: { id: In(resolvedFolderIds) },
      });
    }

    const group = this.groupsRepo.create({ name, description, folders });
    return this.groupsRepo.save(group);
  }

  async update(id: string, name?: string, description?: string, folderId?: string | null, folderIds?: string[]): Promise<Group> {
    const group = await this.findOne(id);
    if (name) group.name = name;
    if (description !== undefined) group.description = description;

    let resolvedFolderIds: string[] | undefined = undefined;
    if (folderIds !== undefined) {
      resolvedFolderIds = folderIds;
    } else if (folderId !== undefined) {
      resolvedFolderIds = folderId === null ? [] : [folderId];
    }

    if (resolvedFolderIds !== undefined) {
      if (resolvedFolderIds.length === 0) {
        group.folders = [];
      } else {
        const folders = await this.foldersRepo.find({
          where: { id: In(resolvedFolderIds) },
        });
        group.folders = folders;
      }
    }
    return this.groupsRepo.save(group);
  }

  async remove(id: string): Promise<void> {
    const group = await this.findOne(id);
    await this.groupsRepo.remove(group);
  }

  async addMember(groupId: string, userEmail: string): Promise<GroupMembership> {
    const group = await this.groupsRepo.findOne({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Grupo não encontrado.');

    const user = await this.usersRepo.findOne({ where: { email: userEmail, isActive: true } });
    if (!user) throw new NotFoundException(`Usuário "${userEmail}" não encontrado.`);

    const exists = await this.membershipsRepo.findOne({
      where: { group: { id: groupId }, user: { id: user.id } },
    });
    if (exists) throw new ConflictException('Usuário já é membro deste grupo.');

    const membership = this.membershipsRepo.create({ group, user });
    return this.membershipsRepo.save(membership);
  }

  async removeMember(groupId: string, userId: string): Promise<void> {
    const membership = await this.membershipsRepo.findOne({
      where: { group: { id: groupId }, user: { id: userId } },
    });
    if (!membership) throw new NotFoundException('Membro não encontrado no grupo.');
    await this.membershipsRepo.remove(membership);
  }

  /** Retorna os IDs de todas as pastas raiz dos grupos que o usuário pertence */
  async getGroupFolderIdsForUser(userId: string): Promise<string[]> {
    const memberships = await this.membershipsRepo.find({
      where: { user: { id: userId } },
      relations: ['group', 'group.folders'],
    });
    const folderIds: string[] = [];
    for (const membership of memberships) {
      if (membership.group && membership.group.folders) {
        for (const folder of membership.group.folders) {
          folderIds.push(folder.id);
        }
      }
    }
    return folderIds;
  }
}

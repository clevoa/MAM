import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToMany,
} from 'typeorm';
import { Folder } from '../folders/folder.entity';
import { Permission } from '../permissions/permission.entity';
import { RefreshToken } from '../auth/refresh-token.entity';

export enum UserRole {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',     // gerencia assets, tags, coleções e workflow
  REGULAR = 'REGULAR',     // retrocompatibilidade — equivale a EDITOR
  EDITOR = 'EDITOR',       // upload, edição de metadados e preview
  UPLOADER = 'UPLOADER',   // apenas upload, sem download/delete
  VIEWER = 'VIEWER',       // apenas visualização e download permitido
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ name: 'password_hash' })
  passwordHash: string;

  @Column({ type: 'varchar', length: 20, default: UserRole.REGULAR })
  role: UserRole;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => Folder, (folder) => folder.owner)
  folders: Folder[];

  @OneToMany(() => Permission, (perm) => perm.user)
  permissions: Permission[];

  @OneToMany(() => RefreshToken, (rt) => rt.user)
  refreshTokens: RefreshToken[];
}

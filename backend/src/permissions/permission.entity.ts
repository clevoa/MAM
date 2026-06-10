import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/user.entity';
import { Folder } from '../folders/folder.entity';

export enum AccessLevel {
  READ = 'READ',
  WRITE = 'WRITE',
  ADMIN = 'ADMIN',
}

@Entity('permissions')
@Unique(['user', 'folder'])
export class Permission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, (u) => u.permissions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Folder, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'folder_id' })
  folder: Folder;

  @Column({ name: 'access_level', type: 'varchar', length: 20 })
  accessLevel: AccessLevel;

  @Column({ default: false })
  inherited: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

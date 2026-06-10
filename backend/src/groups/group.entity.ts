import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToMany, JoinTable, OneToMany, CreateDateColumn,
} from 'typeorm';
import { Folder } from '../folders/folder.entity';
import { GroupMembership } from './group-membership.entity';

@Entity('groups')
export class Group {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ nullable: true })
  description: string;

  /** Pastas raízes que este grupo controla */
  @ManyToMany(() => Folder, { cascade: true, eager: false })
  @JoinTable({
    name: 'group_folders',
    joinColumn: { name: 'group_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'folder_id', referencedColumnName: 'id' }
  })
  folders: Folder[];

  @OneToMany(() => GroupMembership, (m) => m.group, { cascade: true })
  memberships: GroupMembership[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

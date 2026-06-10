import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('sync_folders')
export class SyncFolder {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'uuid' })
  localFolderId: string;

  @Column({ type: 'uuid', nullable: true })
  remoteFolderId: string;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  lastSyncAt: Date;
}

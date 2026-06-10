import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToOne,
  OneToMany, JoinColumn, CreateDateColumn,
} from 'typeorm';
import { Folder } from '../folders/folder.entity';

export enum UploadStatus {
  PENDING = 'PENDING',
  UPLOADING = 'UPLOADING',
  COMPLETE = 'COMPLETE',
  FAILED = 'FAILED',
}

@Entity('files')
export class FileRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @ManyToOne(() => Folder, (f) => f.files, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'folder_id' })
  folder: Folder;

  @Column({ name: 'content_hash', nullable: true })
  contentHash: string;

  @Column({ name: 'size_bytes', type: 'bigint', default: 0 })
  sizeBytes: number;

  @Column({
    name: 'upload_status',
    type: 'varchar',
    length: 20,
    default: UploadStatus.PENDING,
  })
  uploadStatus: UploadStatus;

  @Column({ name: 'last_modified', type: 'timestamptz', default: () => 'NOW()' })
  lastModified: Date;

  @Column({ name: 'sync_timestamp', type: 'timestamptz', default: () => 'NOW()' })
  syncTimestamp: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

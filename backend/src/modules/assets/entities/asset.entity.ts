import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany,
  JoinColumn, CreateDateColumn, UpdateDateColumn, DeleteDateColumn, Generated,
} from 'typeorm';
import { User } from '../../../users/user.entity';
import { AssetFile } from './asset-file.entity';
import { AssetMetadata } from './asset-metadata.entity';

export enum AssetType {
  VIDEO = 'video',
  AUDIO = 'audio',
  IMAGE = 'image',
  DOCUMENT = 'document',
  OTHER = 'other',
}

export enum AssetStatus {
  UPLOADED = 'uploaded',
  PROCESSING = 'processing',
  READY = 'ready',
  REVIEW = 'review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  ARCHIVED = 'archived',
}

@Entity('assets')
export class Asset {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  @Generated('uuid')
  uuid: string;

  @Column({ length: 500 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ name: 'original_filename', length: 500 })
  originalFilename: string;

  @Column({
    name: 'asset_type',
    type: 'varchar',
    length: 20,
    default: AssetType.OTHER,
  })
  assetType: AssetType;

  @Column({
    type: 'varchar',
    length: 20,
    default: AssetStatus.UPLOADED,
  })
  status: AssetStatus;

  @Column({ name: 'storage_path', length: 1000, nullable: true })
  storagePath: string;

  @Column({ name: 'file_size', type: 'bigint', default: 0 })
  fileSize: number;

  @Column({ name: 'mime_type', length: 100, nullable: true })
  mimeType: string;

  @Column({ name: 'checksum_sha256', length: 64, nullable: true })
  checksumSha256: string;

  // --- Technical metadata (populated by ffprobe) ---

  @Column({ type: 'float', nullable: true })
  duration: number;

  @Column({ type: 'int', nullable: true })
  width: number;

  @Column({ type: 'int', nullable: true })
  height: number;

  @Column({ name: 'frame_rate', type: 'float', nullable: true })
  frameRate: number;

  @Column({ name: 'codec_video', length: 50, nullable: true })
  codecVideo: string;

  @Column({ name: 'codec_audio', length: 50, nullable: true })
  codecAudio: string;

  @Column({ type: 'int', nullable: true })
  bitrate: number;

  // --- Relations ---

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  createdBy: User;

  @OneToMany(() => AssetFile, (af) => af.asset, { cascade: true })
  files: AssetFile[];

  @OneToMany(() => AssetMetadata, (am) => am.asset, { cascade: true })
  metadata: AssetMetadata[];

  // --- Timestamps ---

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;
}

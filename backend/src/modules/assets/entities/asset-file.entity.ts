import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne,
  JoinColumn, CreateDateColumn,
} from 'typeorm';
import { Asset } from './asset.entity';

export enum FileRole {
  ORIGINAL = 'original',
  PROXY = 'proxy',
  THUMBNAIL = 'thumbnail',
  WAVEFORM = 'waveform',
  SUBTITLE = 'subtitle',
  METADATA = 'metadata',
  ATTACHMENT = 'attachment',
}

@Entity('asset_files')
export class AssetFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Asset, (a) => a.files, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'asset_id' })
  asset: Asset;

  @Column({
    name: 'file_role',
    type: 'varchar',
    length: 20,
    default: FileRole.ORIGINAL,
  })
  fileRole: FileRole;

  @Column({ length: 500 })
  filename: string;

  @Column({ length: 1000 })
  path: string;

  @Column({ type: 'bigint', default: 0 })
  size: number;

  @Column({ name: 'mime_type', length: 100, nullable: true })
  mimeType: string;

  @Column({ name: 'checksum_sha256', length: 64, nullable: true })
  checksumSha256: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

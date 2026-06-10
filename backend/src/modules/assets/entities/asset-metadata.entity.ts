import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne,
  JoinColumn, CreateDateColumn,
} from 'typeorm';
import { Asset } from './asset.entity';

export enum MetadataType {
  TEXT = 'text',
  NUMBER = 'number',
  DATE = 'date',
  BOOLEAN = 'boolean',
  JSON = 'json',
}

@Entity('asset_metadata')
export class AssetMetadata {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Asset, (a) => a.metadata, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'asset_id' })
  asset: Asset;

  @Column({ length: 255 })
  key: string;

  @Column({ type: 'text', nullable: true })
  value: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: MetadataType.TEXT,
  })
  type: MetadataType;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

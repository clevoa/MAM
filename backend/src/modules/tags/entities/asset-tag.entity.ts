import {
  Entity, ManyToOne, JoinColumn, PrimaryColumn, CreateDateColumn,
} from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { Tag } from './tag.entity';

@Entity('asset_tags')
export class AssetTag {
  @PrimaryColumn({ name: 'asset_id', type: 'uuid' })
  assetId: string;

  @PrimaryColumn({ name: 'tag_id', type: 'uuid' })
  tagId: string;

  @ManyToOne(() => Asset, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'asset_id' })
  asset: Asset;

  @ManyToOne(() => Tag, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tag_id' })
  tag: Tag;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

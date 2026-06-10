import {
  Entity, ManyToOne, JoinColumn, PrimaryColumn, CreateDateColumn,
} from 'typeorm';
import { Asset } from '../../assets/entities/asset.entity';
import { Collection } from './collection.entity';

@Entity('asset_collections')
export class AssetCollection {
  @PrimaryColumn({ name: 'asset_id', type: 'uuid' })
  assetId: string;

  @PrimaryColumn({ name: 'collection_id', type: 'uuid' })
  collectionId: string;

  @ManyToOne(() => Asset, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'asset_id' })
  asset: Asset;

  @ManyToOne(() => Collection, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'collection_id' })
  collection: Collection;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

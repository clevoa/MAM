import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Collection } from './entities/collection.entity';
import { AssetCollection } from './entities/asset-collection.entity';

@Injectable()
export class CollectionsService {
  private readonly logger = new Logger(CollectionsService.name);

  constructor(
    @InjectRepository(Collection)
    private readonly collectionRepo: Repository<Collection>,
    @InjectRepository(AssetCollection)
    private readonly assetCollectionRepo: Repository<AssetCollection>,
  ) {}

  /** Create a new collection */
  async create(data: {
    name: string;
    description?: string;
    parentId?: string;
    createdById?: string;
  }): Promise<Collection> {
    const collection = this.collectionRepo.create({
      name: data.name,
      description: data.description || null,
      parent: data.parentId ? ({ id: data.parentId } as any) : null,
      createdBy: data.createdById ? ({ id: data.createdById } as any) : null,
    });
    return this.collectionRepo.save(collection);
  }

  /** List root collections (no parent) */
  async findRoots(): Promise<Collection[]> {
    return this.collectionRepo.find({
      where: { parent: IsNull() },
      relations: ['children', 'createdBy'],
      order: { name: 'ASC' },
    });
  }

  /** Get collection by ID with children */
  async findById(id: string): Promise<Collection> {
    const collection = await this.collectionRepo.findOne({
      where: { id },
      relations: ['children', 'createdBy', 'parent'],
    });
    if (!collection) throw new NotFoundException(`Collection ${id} not found.`);
    return collection;
  }

  /** Update a collection */
  async update(id: string, data: { name?: string; description?: string }): Promise<Collection> {
    const collection = await this.findById(id);
    if (data.name !== undefined) collection.name = data.name;
    if (data.description !== undefined) collection.description = data.description;
    return this.collectionRepo.save(collection);
  }

  /** Delete a collection */
  async remove(id: string): Promise<void> {
    await this.findById(id);
    await this.collectionRepo.delete(id);
    this.logger.log(`Collection deleted: ${id}`);
  }

  /** Add an asset to a collection */
  async addAssetToCollection(assetId: string, collectionId: string): Promise<void> {
    const existing = await this.assetCollectionRepo.findOne({
      where: { assetId, collectionId },
    });
    if (existing) return;

    const ac = this.assetCollectionRepo.create({ assetId, collectionId });
    await this.assetCollectionRepo.save(ac);
  }

  /** Remove an asset from a collection */
  async removeAssetFromCollection(assetId: string, collectionId: string): Promise<void> {
    await this.assetCollectionRepo.delete({ assetId, collectionId });
  }

  /** Get all collections for a specific asset */
  async getCollectionsByAsset(assetId: string): Promise<Collection[]> {
    const acs = await this.assetCollectionRepo.find({
      where: { assetId },
      relations: ['collection'],
    });
    return acs.map((ac) => ac.collection);
  }

  /** Get asset IDs in a collection */
  async getAssetIdsInCollection(collectionId: string): Promise<string[]> {
    const acs = await this.assetCollectionRepo.find({
      where: { collectionId },
    });
    return acs.map((ac) => ac.assetId);
  }
}

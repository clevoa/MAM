import { Injectable, Logger, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from './entities/tag.entity';
import { AssetTag } from './entities/asset-tag.entity';

@Injectable()
export class TagsService {
  private readonly logger = new Logger(TagsService.name);

  constructor(
    @InjectRepository(Tag)
    private readonly tagRepo: Repository<Tag>,
    @InjectRepository(AssetTag)
    private readonly assetTagRepo: Repository<AssetTag>,
  ) {}

  /**
   * Generates a URL-safe slug from a tag name.
   */
  private slugify(name: string): string {
    return name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /** Create a new tag */
  async create(name: string, color?: string): Promise<Tag> {
    const slug = this.slugify(name);

    const existing = await this.tagRepo.findOne({ where: { slug } });
    if (existing) throw new ConflictException(`Tag "${name}" already exists.`);

    const tag = this.tagRepo.create({
      name,
      slug,
      color: color || '#6366f1',
    });

    return this.tagRepo.save(tag);
  }

  /** List all tags */
  async findAll(): Promise<Tag[]> {
    return this.tagRepo.find({ order: { name: 'ASC' } });
  }

  /** Find tag by ID */
  async findById(id: string): Promise<Tag> {
    const tag = await this.tagRepo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag ${id} not found.`);
    return tag;
  }

  /** Update a tag */
  async update(id: string, data: { name?: string; color?: string }): Promise<Tag> {
    const tag = await this.findById(id);
    if (data.name !== undefined) {
      tag.name = data.name;
      tag.slug = this.slugify(data.name);
    }
    if (data.color !== undefined) tag.color = data.color;
    return this.tagRepo.save(tag);
  }

  /** Delete a tag */
  async remove(id: string): Promise<void> {
    const tag = await this.findById(id);
    await this.tagRepo.delete(id);
    this.logger.log(`Tag deleted: ${tag.name}`);
  }

  /** Add a tag to an asset */
  async addTagToAsset(assetId: string, tagId: string): Promise<void> {
    const existing = await this.assetTagRepo.findOne({
      where: { assetId, tagId },
    });
    if (existing) return; // Already tagged

    const assetTag = this.assetTagRepo.create({ assetId, tagId });
    await this.assetTagRepo.save(assetTag);
  }

  /** Remove a tag from an asset */
  async removeTagFromAsset(assetId: string, tagId: string): Promise<void> {
    await this.assetTagRepo.delete({ assetId, tagId });
  }

  /** Get all tags for a specific asset */
  async getTagsByAsset(assetId: string): Promise<Tag[]> {
    const assetTags = await this.assetTagRepo.find({
      where: { assetId },
      relations: ['tag'],
    });
    return assetTags.map((at) => at.tag);
  }

  /** Get assets IDs that have a specific tag */
  async getAssetIdsByTag(tagId: string): Promise<string[]> {
    const assetTags = await this.assetTagRepo.find({
      where: { tagId },
    });
    return assetTags.map((at) => at.assetId);
  }
}

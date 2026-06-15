import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike, In } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { Asset, AssetType, AssetStatus } from './entities/asset.entity';
import { AssetFile, FileRole } from './entities/asset-file.entity';
import { AssetMetadata, MetadataType } from './entities/asset-metadata.entity';
import { AuditService } from '../audit/audit.service';
import { TagsService } from '../tags/tags.service';
import { CollectionsService } from '../collections/collections.service';

// MIME → AssetType mapping
const MIME_TYPE_MAP: Record<string, AssetType> = {
  'video/mp4': AssetType.VIDEO,
  'video/quicktime': AssetType.VIDEO,
  'video/webm': AssetType.VIDEO,
  'video/mp2t': AssetType.VIDEO,
  'video/x-matroska': AssetType.VIDEO,
  'video/x-msvideo': AssetType.VIDEO,
  'audio/mpeg': AssetType.AUDIO,
  'audio/wav': AssetType.AUDIO,
  'audio/ogg': AssetType.AUDIO,
  'audio/aac': AssetType.AUDIO,
  'audio/mp4': AssetType.AUDIO,
  'image/jpeg': AssetType.IMAGE,
  'image/png': AssetType.IMAGE,
  'image/gif': AssetType.IMAGE,
  'image/webp': AssetType.IMAGE,
  'image/svg+xml': AssetType.IMAGE,
  'image/bmp': AssetType.IMAGE,
  'application/pdf': AssetType.DOCUMENT,
  'application/msword': AssetType.DOCUMENT,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': AssetType.DOCUMENT,
};

// Extension → MIME type mapping
const EXT_MIME_MAP: Record<string, string> = {
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  m4v: 'video/mp4', ts: 'video/mp2t', mts: 'video/mp2t',
  mkv: 'video/x-matroska', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  aac: 'audio/aac', m4a: 'audio/mp4',
  pdf: 'application/pdf', doc: 'application/msword',
};

export interface ListAssetsOptions {
  page?: number;
  limit?: number;
  search?: string;
  assetType?: AssetType;
  status?: AssetStatus;
  tagIds?: string[];
  collectionId?: string;
  createdBy?: string;
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
}

@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);
  private readonly storageRoot: string;

  constructor(
    @InjectRepository(Asset)
    private readonly assetRepo: Repository<Asset>,
    @InjectRepository(AssetFile)
    private readonly assetFileRepo: Repository<AssetFile>,
    @InjectRepository(AssetMetadata)
    private readonly assetMetadataRepo: Repository<AssetMetadata>,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
    private readonly tagsService: TagsService,
    private readonly collectionsService: CollectionsService,
  ) {
    this.storageRoot = this.config.get<string>('STORAGE_ROOT') || 'G:/assets';
    // Ensure storage directories exist
    const dirs = [this.storageRoot, path.join(this.storageRoot, 'originals'), path.join(this.storageRoot, 'thumbnails'), path.join(this.storageRoot, 'proxies')];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * Creates a new asset manually or from an upload finalization.
   */
  async create(data: {
    title: string;
    description?: string;
    originalFilename: string;
    fileSize: number;
    mimeType?: string;
    checksumSha256?: string;
    storagePath?: string;
    createdById?: string;
  }): Promise<Asset> {
    const ext = data.originalFilename.split('.').pop()?.toLowerCase() || '';
    const mimeType = data.mimeType || EXT_MIME_MAP[ext] || 'application/octet-stream';
    const assetType = MIME_TYPE_MAP[mimeType] || AssetType.OTHER;

    const asset = this.assetRepo.create({
      title: data.title,
      description: data.description || null,
      originalFilename: data.originalFilename,
      assetType,
      status: AssetStatus.UPLOADED,
      storagePath: data.storagePath || null,
      fileSize: data.fileSize,
      mimeType,
      checksumSha256: data.checksumSha256 || null,
      createdBy: data.createdById ? ({ id: data.createdById } as any) : null,
    });

    const saved = await this.assetRepo.save(asset);

    // Create the original AssetFile record
    if (data.storagePath) {
      const assetFile = this.assetFileRepo.create({
        asset: saved,
        fileRole: FileRole.ORIGINAL,
        filename: data.originalFilename,
        path: data.storagePath,
        size: data.fileSize,
        mimeType,
        checksumSha256: data.checksumSha256 || null,
      });
      await this.assetFileRepo.save(assetFile);
    }

    // Audit log
    await this.auditService.log(
      data.createdById || null,
      'ASSET_CREATED',
      'asset',
      saved.id,
      { title: saved.title, type: saved.assetType, filename: saved.originalFilename },
    );

    this.logger.log(`Asset created: ${saved.id} — ${saved.title} (${saved.assetType})`);
    return saved;
  }

  /**
   * Lists assets with pagination, search, and filters.
   */
  async list(options: ListAssetsOptions = {}): Promise<{ data: Asset[]; total: number; page: number; limit: number }> {
    const page = options.page || 1;
    const limit = Math.min(options.limit || 20, 100);
    const skip = (page - 1) * limit;

    const qb = this.assetRepo
      .createQueryBuilder('asset')
      .leftJoinAndSelect('asset.createdBy', 'createdBy')
      .leftJoinAndSelect('asset.files', 'files')
      .where('asset.deletedAt IS NULL');

    // Search across title, description, original_filename
    if (options.search) {
      qb.andWhere(
        '(asset.title ILIKE :search OR asset.description ILIKE :search OR asset.original_filename ILIKE :search)',
        { search: `%${options.search}%` },
      );
    }

    // Filters
    if (options.assetType) {
      qb.andWhere('asset.asset_type = :assetType', { assetType: options.assetType });
    }
    if (options.status) {
      qb.andWhere('asset.status = :status', { status: options.status });
    }
    if (options.createdBy) {
      qb.andWhere('asset.created_by = :createdBy', { createdBy: options.createdBy });
    }

    // Sorting
    const sortBy = options.sortBy || 'createdAt';
    const sortDir = options.sortDir || 'DESC';
    // Map snake_case (from frontend) to camelCase (TypeORM property names)
    const sortMap: Record<string, string> = {
      created_at: 'createdAt', updated_at: 'updatedAt',
      title: 'title', file_size: 'fileSize',
      asset_type: 'assetType', status: 'status',
      createdAt: 'createdAt', updatedAt: 'updatedAt',
      fileSize: 'fileSize', assetType: 'assetType',
    };
    const safeSortBy = sortMap[sortBy] || 'createdAt';
    qb.orderBy(`asset.${safeSortBy}`, sortDir);

    const [data, total] = await qb.skip(skip).take(limit).getManyAndCount();

    return { data, total, page, limit };
  }

  /**
   * Gets a single asset by ID with all relations.
   */
  async findById(id: string): Promise<Asset> {
    const asset = await this.assetRepo.findOne({
      where: { id },
      relations: ['createdBy', 'files', 'metadata'],
    });
    if (!asset) throw new NotFoundException(`Asset ${id} not found.`);
    return asset;
  }

  /**
   * Updates an asset's editorial metadata.
   */
  async update(
    id: string,
    data: { title?: string; description?: string },
    userId?: string,
  ): Promise<Asset> {
    const asset = await this.findById(id);

    if (data.title !== undefined) asset.title = data.title;
    if (data.description !== undefined) asset.description = data.description;

    const updated = await this.assetRepo.save(asset);

    await this.auditService.log(userId, 'ASSET_UPDATED', 'asset', id, data);
    return updated;
  }

  /**
   * Soft deletes an asset (sets deleted_at timestamp).
   */
  async softDelete(id: string, userId?: string): Promise<void> {
    const asset = await this.findById(id);
    await this.assetRepo.softDelete(id);

    await this.auditService.log(userId, 'ASSET_DELETED', 'asset', id, {
      title: asset.title,
    });
    this.logger.log(`Asset soft-deleted: ${id} — ${asset.title}`);
  }

  /**
   * Changes the workflow status of an asset.
   */
  async updateStatus(
    id: string,
    newStatus: AssetStatus,
    userId?: string,
  ): Promise<Asset> {
    const asset = await this.findById(id);
    const oldStatus = asset.status;

    // Validate status transition
    const validTransitions: Record<string, AssetStatus[]> = {
      [AssetStatus.UPLOADED]: [AssetStatus.PROCESSING],
      [AssetStatus.PROCESSING]: [AssetStatus.READY, AssetStatus.UPLOADED],
      [AssetStatus.READY]: [AssetStatus.REVIEW, AssetStatus.ARCHIVED],
      [AssetStatus.REVIEW]: [AssetStatus.APPROVED, AssetStatus.REJECTED],
      [AssetStatus.APPROVED]: [AssetStatus.ARCHIVED],
      [AssetStatus.REJECTED]: [AssetStatus.REVIEW, AssetStatus.ARCHIVED],
      [AssetStatus.ARCHIVED]: [AssetStatus.READY],
    };

    const allowed = validTransitions[oldStatus] || [];
    if (!allowed.includes(newStatus)) {
      throw new NotFoundException(
        `Invalid status transition: ${oldStatus} → ${newStatus}. Allowed: ${allowed.join(', ')}`,
      );
    }

    asset.status = newStatus;
    const updated = await this.assetRepo.save(asset);

    await this.auditService.log(userId, 'ASSET_STATUS_CHANGED', 'asset', id, {
      from: oldStatus,
      to: newStatus,
    });

    this.logger.log(`Asset ${id} status: ${oldStatus} → ${newStatus}`);
    return updated;
  }

  /**
   * Updates technical metadata on an asset (called by media processing).
   */
  async updateTechnicalMetadata(
    id: string,
    metadata: {
      duration?: number;
      width?: number;
      height?: number;
      frameRate?: number;
      codecVideo?: string;
      codecAudio?: string;
      bitrate?: number;
    },
  ): Promise<Asset> {
    const asset = await this.findById(id);

    if (metadata.duration !== undefined) asset.duration = metadata.duration;
    if (metadata.width !== undefined) asset.width = metadata.width;
    if (metadata.height !== undefined) asset.height = metadata.height;
    if (metadata.frameRate !== undefined) asset.frameRate = metadata.frameRate;
    if (metadata.codecVideo !== undefined) asset.codecVideo = metadata.codecVideo;
    if (metadata.codecAudio !== undefined) asset.codecAudio = metadata.codecAudio;
    if (metadata.bitrate !== undefined) asset.bitrate = metadata.bitrate;

    return this.assetRepo.save(asset);
  }

  /**
   * Adds an AssetFile record (original, proxy, thumbnail, etc.).
   */
  async addFile(
    assetId: string,
    data: {
      fileRole: FileRole;
      filename: string;
      path: string;
      size: number;
      mimeType?: string;
      checksumSha256?: string;
    },
  ): Promise<AssetFile> {
    const asset = await this.findById(assetId);
    const assetFile = this.assetFileRepo.create({
      asset,
      ...data,
    });
    return this.assetFileRepo.save(assetFile);
  }

  /**
   * Updates or replaces the thumbnail file for an asset, deleting old ones.
   */
  async updateThumbnailFile(
    assetId: string,
    data: {
      filename: string;
      path: string;
      size: number;
      mimeType?: string;
    },
  ): Promise<AssetFile> {
    const asset = await this.findById(assetId);

    // Find all existing thumbnails for this asset
    const existingThumbs = await this.assetFileRepo.find({
      where: { asset: { id: assetId }, fileRole: FileRole.THUMBNAIL },
    });

    // Delete old files from disk and database
    for (const thumb of existingThumbs) {
      try {
        if (fs.existsSync(thumb.path)) {
          fs.unlinkSync(thumb.path);
        }
      } catch (err) {
        this.logger.error(`Failed to delete old thumbnail file ${thumb.path}: ${err.message}`);
      }
      await this.assetFileRepo.remove(thumb);
    }

    // Create the new thumbnail file record
    const assetFile = this.assetFileRepo.create({
      asset,
      fileRole: FileRole.THUMBNAIL,
      filename: data.filename,
      path: data.path,
      size: data.size,
      mimeType: data.mimeType || 'image/jpeg',
    });

    // Force bump updatedAt on asset to update frontend cache buster
    asset.updatedAt = new Date();
    await this.assetRepo.save(asset);

    return this.assetFileRepo.save(assetFile);
  }

  /**
   * Sets or updates custom metadata key-value pairs on an asset.
   */
  async setMetadata(
    assetId: string,
    key: string,
    value: string,
    type: MetadataType = MetadataType.TEXT,
  ): Promise<AssetMetadata> {
    const asset = await this.findById(assetId);

    // Upsert: update if key exists, create otherwise
    let meta = await this.assetMetadataRepo.findOne({
      where: { asset: { id: assetId }, key },
    });

    if (meta) {
      meta.value = value;
      meta.type = type;
    } else {
      meta = this.assetMetadataRepo.create({ asset, key, value, type });
    }

    return this.assetMetadataRepo.save(meta);
  }

  /**
   * Gets files associated with an asset, optionally filtered by role.
   */
  async getFiles(assetId: string, role?: FileRole): Promise<AssetFile[]> {
    const where: any = { asset: { id: assetId } };
    if (role) where.fileRole = role;

    return this.assetFileRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Gets dashboard statistics.
   */
  async getStats(): Promise<{
    totalAssets: number;
    totalVideos: number;
    totalImages: number;
    totalAudio: number;
    totalDocuments: number;
    processing: number;
    totalSize: number;
  }> {
    const qb = this.assetRepo.createQueryBuilder('asset')
      .where('asset.deletedAt IS NULL');

    const totalAssets = await qb.getCount();

    const totalVideos = await this.assetRepo.count({
      where: { assetType: AssetType.VIDEO, deletedAt: null as any },
    });
    const totalImages = await this.assetRepo.count({
      where: { assetType: AssetType.IMAGE, deletedAt: null as any },
    });
    const totalAudio = await this.assetRepo.count({
      where: { assetType: AssetType.AUDIO, deletedAt: null as any },
    });
    const totalDocuments = await this.assetRepo.count({
      where: { assetType: AssetType.DOCUMENT, deletedAt: null as any },
    });
    const processing = await this.assetRepo.count({
      where: { status: AssetStatus.PROCESSING, deletedAt: null as any },
    });

    const { totalSize } = await this.assetRepo
      .createQueryBuilder('asset')
      .select('COALESCE(SUM(asset.file_size), 0)', 'totalSize')
      .where('asset.deletedAt IS NULL')
      .getRawOne();

    return {
      totalAssets,
      totalVideos,
      totalImages,
      totalAudio,
      totalDocuments,
      processing,
      totalSize: Number(totalSize),
    };
  }
}

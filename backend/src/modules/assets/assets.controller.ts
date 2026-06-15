import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query,
  UseGuards, UseInterceptors, UploadedFile, Req, Res, HttpCode, HttpStatus,
  Inject, forwardRef, NotFoundException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AssetsService, ListAssetsOptions } from './assets.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AssetStatus } from './entities/asset.entity';
import { IsString, IsOptional, IsEnum, IsNumber, IsUUID, IsArray } from 'class-validator';
import { Type } from 'class-transformer';
import { TagsService } from '../tags/tags.service';
import { CollectionsService } from '../collections/collections.service';
import { AuditService } from '../audit/audit.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { MediaProcessingService } from '../media-processing/media-processing.service';
import * as path from 'path';
import * as fs from 'fs';

// --- DTOs ---

class CreateAssetDto {
  @IsString() title: string;
  @IsString() @IsOptional() description?: string;
  @IsString() originalFilename: string;
  @IsNumber() @Type(() => Number) fileSize: number;
  @IsString() @IsOptional() mimeType?: string;
  @IsString() @IsOptional() checksumSha256?: string;
  @IsString() @IsOptional() storagePath?: string;
}

class UpdateAssetDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() description?: string;
}

class UpdateStatusDto {
  @IsEnum(AssetStatus) status: AssetStatus;
}

class AddTagsDto {
  @IsArray() @IsUUID('4', { each: true }) tagIds: string[];
}

class AddToCollectionDto {
  @IsUUID() collectionId: string;
}

class ListAssetsQueryDto {
  @IsOptional() @Type(() => Number) page?: number;
  @IsOptional() @Type(() => Number) limit?: number;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() assetType?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() sortBy?: string;
  @IsOptional() @IsString() sortDir?: string;
}

@Controller('assets')
@UseGuards(JwtAuthGuard)
export class AssetsController {
  constructor(
    private readonly assetsService: AssetsService,
    private readonly tagsService: TagsService,
    private readonly collectionsService: CollectionsService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
    @InjectQueue('media-processing') private readonly processingQueue: Queue,
    @Inject(forwardRef(() => MediaProcessingService))
    private readonly mediaService: MediaProcessingService,
  ) {}

  /** POST /api/v1/assets — Create asset manually */
  @Post()
  async create(@Body() dto: CreateAssetDto, @Req() req: any) {
    const asset = await this.assetsService.create({
      ...dto,
      createdById: req.user.sub,
    });

    // Auto-enqueue processing for video/audio/image assets
    if (dto.storagePath && dto.mimeType && (
      dto.mimeType.startsWith('video/') ||
      dto.mimeType.startsWith('audio/') ||
      dto.mimeType.startsWith('image/')
    )) {
      await this.processingQueue.add('process-asset', {
        assetId: asset.id,
        filePath: dto.storagePath,
        mimeType: dto.mimeType,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
    }

    return asset;
  }

  /** POST /api/v1/assets/upload — Upload a file and create asset with processing */
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 * 1024 } }))
  async uploadFile(@UploadedFile() file: Express.Multer.File, @Req() req: any) {
    if (!file) {
      return { error: 'No file provided' };
    }

    const storageRoot = this.configService.get<string>('STORAGE_ROOT') || 'G:/assets';
    const originalsDir = path.join(storageRoot, 'originals');
    if (!fs.existsSync(originalsDir)) {
      fs.mkdirSync(originalsDir, { recursive: true });
    }

    // Save file to disk
    const safeFilename = `${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const filePath = path.join(originalsDir, safeFilename);
    fs.writeFileSync(filePath, file.buffer);

    // Create asset with storagePath
    const asset = await this.assetsService.create({
      title: file.originalname.replace(/\.[^.]+$/, ''),
      originalFilename: file.originalname,
      fileSize: file.size,
      mimeType: file.mimetype,
      storagePath: filePath.replace(/\\/g, '/'),
      createdById: req.user.sub,
    });

    // Auto-enqueue processing
    if (
      file.mimetype.startsWith('video/') ||
      file.mimetype.startsWith('audio/') ||
      file.mimetype.startsWith('image/')
    ) {
      await this.processingQueue.add('process-asset', {
        assetId: asset.id,
        filePath: filePath.replace(/\\/g, '/'),
        mimeType: file.mimetype,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
    }

    return asset;
  }

  /** GET /api/v1/assets — List assets with pagination, filters, search */
  @Get()
  async list(@Query() query: ListAssetsQueryDto) {
    const options: ListAssetsOptions = {
      page: query.page,
      limit: query.limit,
      search: query.search,
      assetType: query.assetType as any,
      status: query.status as any,
      sortBy: query.sortBy,
      sortDir: (query.sortDir?.toUpperCase() as 'ASC' | 'DESC') || 'DESC',
    };
    return this.assetsService.list(options);
  }

  /** GET /api/v1/assets/stats — Dashboard statistics */
  @Get('stats')
  async stats() {
    return this.assetsService.getStats();
  }

  /** GET /api/v1/assets/:id — Get asset details */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    const asset = await this.assetsService.findById(id);
    const tags = await this.tagsService.getTagsByAsset(id);
    const collections = await this.collectionsService.getCollectionsByAsset(id);
    const auditHistory = await this.auditService.getByEntity('asset', id, 20);
    return { ...asset, tags, collections, auditHistory };
  }

  /** PATCH /api/v1/assets/:id — Update editorial metadata */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateAssetDto, @Req() req: any) {
    return this.assetsService.update(id, dto, req.user.sub);
  }

  /** DELETE /api/v1/assets/:id — Soft delete */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.assetsService.softDelete(id, req.user.sub);
  }

  /** PATCH /api/v1/assets/:id/status — Change workflow status */
  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
    @Req() req: any,
  ) {
    return this.assetsService.updateStatus(id, dto.status, req.user.sub);
  }

  /** POST /api/v1/assets/:id/tags — Add tags */
  @Post(':id/tags')
  async addTags(@Param('id') id: string, @Body() dto: AddTagsDto) {
    // Ensure asset exists
    await this.assetsService.findById(id);
    for (const tagId of dto.tagIds) {
      await this.tagsService.addTagToAsset(id, tagId);
    }
    return this.tagsService.getTagsByAsset(id);
  }

  /** DELETE /api/v1/assets/:id/tags/:tagId — Remove tag */
  @Delete(':id/tags/:tagId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeTag(@Param('id') id: string, @Param('tagId') tagId: string) {
    await this.tagsService.removeTagFromAsset(id, tagId);
  }

  /** POST /api/v1/assets/:id/collections — Add to collection */
  @Post(':id/collections')
  async addToCollection(@Param('id') id: string, @Body() dto: AddToCollectionDto) {
    await this.assetsService.findById(id);
    await this.collectionsService.addAssetToCollection(id, dto.collectionId);
    return this.collectionsService.getCollectionsByAsset(id);
  }

  /** GET /api/v1/assets/:id/files — Get associated files */
  @Get(':id/files')
  async getFiles(@Param('id') id: string) {
    return this.assetsService.getFiles(id);
  }

  /** POST /api/v1/assets/:id/process — Trigger media processing manually */
  @Post(':id/process')
  async triggerProcessing(@Param('id') id: string) {
    const asset = await this.assetsService.findById(id);
    if (!asset.storagePath) {
      return { error: 'No storage path — cannot process' };
    }

    const job = await this.processingQueue.add('process-asset', {
      assetId: asset.id,
      filePath: asset.storagePath,
      mimeType: asset.mimeType || 'application/octet-stream',
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    });

    return { jobId: job.id, assetId: asset.id, status: 'queued' };
  }

  /** POST /api/v1/assets/:id/thumbnail — Capture thumbnail at a specific time */
  @Post(':id/thumbnail')
  async captureThumbnail(
    @Param('id') id: string,
    @Body('time') time: number,
  ) {
    const asset = await this.assetsService.findById(id);
    if (!asset.storagePath) {
      throw new NotFoundException('Asset has no storage path');
    }

    const thumb = await this.mediaService.generateThumbnail(
      asset.storagePath,
      asset.id,
      asset.duration || 0,
      time,
    );

    const stats = fs.statSync(thumb.outputPath);
    await this.assetsService.updateThumbnailFile(asset.id, {
      filename: thumb.filename,
      path: thumb.outputPath,
      size: stats.size,
      mimeType: 'image/jpeg',
    });

    return { success: true, filename: thumb.filename };
  }
}

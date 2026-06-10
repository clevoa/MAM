import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query,
  UseGuards, Req, HttpCode, HttpStatus,
} from '@nestjs/common';
import { AssetsService, ListAssetsOptions } from './assets.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AssetStatus } from './entities/asset.entity';
import { IsString, IsOptional, IsEnum, IsNumber, IsUUID, IsArray } from 'class-validator';
import { Type } from 'class-transformer';
import { TagsService } from '../tags/tags.service';
import { CollectionsService } from '../collections/collections.service';
import { AuditService } from '../audit/audit.service';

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
  ) {}

  /** POST /api/v1/assets — Create asset manually */
  @Post()
  async create(@Body() dto: CreateAssetDto, @Req() req: any) {
    return this.assetsService.create({
      ...dto,
      createdById: req.user.sub,
    });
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
}

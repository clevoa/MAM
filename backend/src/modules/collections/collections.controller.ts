import {
  Controller, Get, Post, Patch, Delete, Param, Body,
  UseGuards, Req, HttpCode, HttpStatus,
} from '@nestjs/common';
import { CollectionsService } from './collections.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { IsString, IsOptional, IsUUID } from 'class-validator';

class CreateCollectionDto {
  @IsString() name: string;
  @IsString() @IsOptional() description?: string;
  @IsUUID() @IsOptional() parentId?: string;
}

class UpdateCollectionDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
}

@Controller('collections')
@UseGuards(JwtAuthGuard)
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  /** POST /api/v1/collections — Create collection */
  @Post()
  async create(@Body() dto: CreateCollectionDto, @Req() req: any) {
    return this.collectionsService.create({
      ...dto,
      createdById: req.user.sub,
    });
  }

  /** GET /api/v1/collections — List root collections */
  @Get()
  async findRoots() {
    return this.collectionsService.findRoots();
  }

  /** GET /api/v1/collections/:id — Get collection details */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.collectionsService.findById(id);
  }

  /** PATCH /api/v1/collections/:id — Update collection */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateCollectionDto) {
    return this.collectionsService.update(id, dto);
  }

  /** DELETE /api/v1/collections/:id — Delete collection */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.collectionsService.remove(id);
  }

  /** GET /api/v1/collections/:id/assets — Get asset IDs in collection */
  @Get(':id/assets')
  async getAssets(@Param('id') id: string) {
    const assetIds = await this.collectionsService.getAssetIdsInCollection(id);
    return { collectionId: id, assetIds };
  }
}

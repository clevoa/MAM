import {
  Controller, Get, Post, Patch, Delete, Param, Body,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { TagsService } from './tags.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { IsString, IsOptional } from 'class-validator';

class CreateTagDto {
  @IsString() name: string;
  @IsString() @IsOptional() color?: string;
}

class UpdateTagDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() color?: string;
}

@Controller('tags')
@UseGuards(JwtAuthGuard)
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  /** POST /api/v1/tags — Create tag */
  @Post()
  async create(@Body() dto: CreateTagDto) {
    return this.tagsService.create(dto.name, dto.color);
  }

  /** GET /api/v1/tags — List all tags */
  @Get()
  async findAll() {
    return this.tagsService.findAll();
  }

  /** GET /api/v1/tags/:id — Get tag by ID */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.tagsService.findById(id);
  }

  /** PATCH /api/v1/tags/:id — Update tag */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateTagDto) {
    return this.tagsService.update(id, dto);
  }

  /** DELETE /api/v1/tags/:id — Delete tag */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.tagsService.remove(id);
  }
}

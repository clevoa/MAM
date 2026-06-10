import {
  Controller, Get, Post, Patch, Delete, Param, Body, Request, UseGuards, Req, ForbiddenException, Res
} from '@nestjs/common';
import { FoldersService } from './folders.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IsString, IsOptional, IsUUID } from 'class-validator';

class CreateFolderDto {
  @IsString() name: string;
  @IsUUID() @IsOptional() parentId?: string;
}

class RenameFolderDto {
  @IsString() name: string;
}

@Controller('folders')
@UseGuards(JwtAuthGuard)
export class FoldersController {
  constructor(private readonly foldersService: FoldersService) {}

  @Get()
  getRoots(@Request() req: any) {
    const isAdmin = req.user.role === 'ADMIN';
    return this.foldersService.getRootFolders(req.user.sub, isAdmin);
  }

  @Get(':id/contents')
  async getContents(@Param('id') id: string, @Req() req: any) {
    const isAdmin = req.user.role === 'ADMIN';
    return this.foldersService.getContents(id, req.user.sub, isAdmin);
  }

  @Post()
  create(@Body() dto: CreateFolderDto, @Request() req: any) {
    const isAdmin = req.user.role === 'ADMIN';
    return this.foldersService.create(dto.name, req.user.sub, dto.parentId, isAdmin);
  }

  @Patch(':id')
  rename(@Param('id') id: string, @Body() dto: RenameFolderDto, @Request() req: any) {
    const isAdmin = req.user.role === 'ADMIN';
    return this.foldersService.rename(id, dto.name, req.user.sub, isAdmin);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @Req() req: any) {
    if (req.user.role === 'UPLOADER') {
      throw new ForbiddenException('Usuários com permissão de uploader não podem deletar pastas.');
    }
    const isAdmin = req.user.role === 'ADMIN';
    return this.foldersService.softDelete(id, req.user.sub, isAdmin);
  }

  @Get(':id/download')
  async downloadFolder(@Param('id') id: string, @Req() req: any, @Res() res: any) {
    if (req.user.role === 'UPLOADER') {
      throw new ForbiddenException('Usuários com permissão de upload não podem fazer download de pastas.');
    }
    const isAdmin = req.user.role === 'ADMIN';
    await this.foldersService.downloadFolderZip(id, req.user.sub, isAdmin, res);
  }
}

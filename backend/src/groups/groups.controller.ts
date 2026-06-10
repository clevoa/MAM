import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, UseGuards, Req, ForbiddenException,
} from '@nestjs/common';
import { GroupsService } from './groups.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IsString, IsOptional, IsUUID, IsEmail } from 'class-validator';

class CreateGroupDto {
  @IsString() name: string;
  @IsString() @IsOptional() description?: string;
  @IsUUID() @IsOptional() folderId?: string;
  @IsUUID('all', { each: true }) @IsOptional() folderIds?: string[];
}

class UpdateGroupDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
  @IsOptional() folderId?: string | null;
  @IsUUID('all', { each: true }) @IsOptional() folderIds?: string[];
}

class AddMemberDto {
  @IsEmail() userEmail: string;
}

function requireAdmin(req: any) {
  if (req.user.role !== 'ADMIN')
    throw new ForbiddenException('Apenas administradores podem gerenciar grupos.');
}

@Controller('groups')
@UseGuards(JwtAuthGuard)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Get()
  findAll(@Req() req: any) {
    requireAdmin(req);
    return this.groupsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: any) {
    requireAdmin(req);
    return this.groupsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateGroupDto, @Req() req: any) {
    requireAdmin(req);
    return this.groupsService.create(dto.name, dto.description, dto.folderId, dto.folderIds);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateGroupDto, @Req() req: any) {
    requireAdmin(req);
    return this.groupsService.update(id, dto.name, dto.description, dto.folderId, dto.folderIds);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    requireAdmin(req);
    return this.groupsService.remove(id);
  }

  @Post(':id/members')
  addMember(@Param('id') groupId: string, @Body() dto: AddMemberDto, @Req() req: any) {
    requireAdmin(req);
    return this.groupsService.addMember(groupId, dto.userEmail);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @Param('id') groupId: string,
    @Param('userId') userId: string,
    @Req() req: any,
  ) {
    requireAdmin(req);
    return this.groupsService.removeMember(groupId, userId);
  }
}

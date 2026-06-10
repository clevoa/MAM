import { Controller, Get, Param, Delete, Patch, UseGuards, Post, Body, HttpCode } from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from './user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import * as bcrypt from 'bcrypt';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** POST /users — Criar usuário */
  @Post()
  async create(@Body() createUserDto: CreateUserDto) {
    const passwordHash = await bcrypt.hash(createUserDto.password, 12);
    return this.usersService.createUser(createUserDto.email, passwordHash, createUserDto.role || UserRole.REGULAR);
  }

  /** GET /users — Listar todos (ativos e inativos) */
  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  /** PATCH /users/:id/deactivate — Desativar (soft delete) */
  @Patch(':id/deactivate')
  @HttpCode(200)
  deactivate(@Param('id') id: string) {
    return this.usersService.deactivate(id);
  }

  /** PATCH /users/:id/reactivate — Reativar */
  @Patch(':id/reactivate')
  @HttpCode(200)
  reactivate(@Param('id') id: string) {
    return this.usersService.reactivate(id);
  }

  /** DELETE /users/:id — Deletar permanentemente */
  @Delete(':id')
  @HttpCode(204)
  hardDelete(@Param('id') id: string) {
    return this.usersService.hardDelete(id);
  }
}

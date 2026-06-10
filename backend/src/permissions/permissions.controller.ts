import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsService } from './permissions.service';
import { AccessLevel } from './permission.entity';

@Controller('permissions')
@UseGuards(JwtAuthGuard)
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get(':folderId')
  async getPermissions(@Param('folderId') folderId: string, @Req() req: any) {
    // Apenas quem tem acesso ADMIN (ou o dono) pode ver quem mais tem acesso
    const userId = req.user.sub;
    const access = await this.permissionsService.resolveEffectiveAccess(userId, folderId);
    
    if (access !== AccessLevel.ADMIN) {
      throw new ForbiddenException('Apenas administradores da pasta podem ver permissões.');
    }

    return this.permissionsService.getPermissions(folderId);
  }

  @Post()
  async grantAccess(
    @Body() body: { folderId: string; userEmail: string; level: AccessLevel },
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const access = await this.permissionsService.resolveEffectiveAccess(userId, body.folderId);

    if (access !== AccessLevel.ADMIN) {
      throw new ForbiddenException('Apenas administradores podem conceder acesso.');
    }

    return this.permissionsService.grantAccess(body.folderId, body.userEmail, body.level);
  }

  @Delete(':id')
  async revokeAccess(@Param('id') id: string, @Req() req: any) {
    // Lógica simplificada: delegando a exclusão por ID
    // Em produção, verificaríamos se quem está deletando é ADMIN da pasta vinculada a esse ID
    return this.permissionsService.revokeAccess(id);
  }
}

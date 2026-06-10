import { Controller, Get, Post, Body, Headers, UnauthorizedException, StreamableFile, Query, Patch } from '@nestjs/common';
import { NodeSyncService } from './node-sync.service';

@Controller('node-sync')
export class NodeSyncController {
  constructor(private readonly nodeSyncService: NodeSyncService) {}

  @Get('state')
  async getState(@Headers('x-sync-token') token: string) {
    await this.validateToken(token);
    return this.nodeSyncService.getSyncState();
  }

  @Get('download')
  async downloadFile(
    @Headers('x-sync-token') token: string,
    @Query('fileId') fileId: string,
  ) {
    await this.validateToken(token);
    const result = await this.nodeSyncService.getFileStream(fileId);
    return new StreamableFile(result.stream, {
      type: result.mimeType,
      disposition: `attachment; filename="${result.filename}"`,
    });
  }

  @Post('promote')
  async promote(@Headers('x-sync-token') token: string) {
    await this.validateToken(token);
    return this.nodeSyncService.promoteToMaster();
  }

  @Post('demote')
  async demote(
    @Headers('x-sync-token') token: string,
    @Body() data: { newMasterUrl: string },
  ) {
    await this.validateToken(token);
    return this.nodeSyncService.demoteToBackup(data.newMasterUrl);
  }

  @Get('config')
  async getConfig() {
    return this.nodeSyncService.getConfig();
  }

  @Patch('config')
  async updateConfig(@Body() data: any) {
    return this.nodeSyncService.updateConfig(data);
  }

  @Get('folders')
  async getSyncFolders() {
    return this.nodeSyncService.getSyncFolders();
  }

  @Post('folders')
  async addSyncFolder(@Body() data: { localFolderId: string }) {
    return this.nodeSyncService.addSyncFolder(data.localFolderId);
  }

  private async validateToken(token: string) {
    const isValid = await this.nodeSyncService.validateToken(token);
    if (!isValid) {
      throw new UnauthorizedException('Invalid sync token');
    }
  }
}

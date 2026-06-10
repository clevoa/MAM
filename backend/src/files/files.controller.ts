import {
  Controller, Post, Get, Param, Body, UploadedFile,
  UseInterceptors, UseGuards, Res, StreamableFile, Delete, NotFoundException, Req, ForbiddenException, Headers
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response, Request } from 'express';
import { createReadStream, existsSync, statSync } from 'fs';
import * as path from 'path';
import { FilesService } from './files.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IsString, IsNumber, IsOptional, IsUUID } from 'class-validator';
import * as ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import * as ffmpeg from 'fluent-ffmpeg';

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const MIME: Record<string, string> = {
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  m4v: 'video/mp4', ts: 'video/mp2t', mts: 'video/mp2t',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  mkv: 'video/mp4',
};

class InitUploadDto {
  @IsString() name: string;
  @IsUUID() folderId: string;
  @IsNumber() sizeBytes: number;
  @IsString() @IsOptional() contentHash?: string;
}

@Controller('files')
@UseGuards(JwtAuthGuard)
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  /** POST /files/upload/initialize */
  @Post('upload/initialize')
  async initializeUpload(@Body() dto: InitUploadDto, @Req() req: any) {
    const isAdmin = req.user.role === 'ADMIN';
    return this.filesService.initializeUpload(
      dto.name,
      dto.folderId,
      dto.sizeBytes,
      req.user.sub,
      isAdmin,
      dto.contentHash,
    );
  }

  /** POST /files/upload/:fileUuid/chunk?chunkIndex=N */
  @Post('upload/:fileUuid/chunk')
  @UseInterceptors(FileInterceptor('chunk'))
  async receiveChunk(
    @Param('fileUuid') fileUuid: string,
    @Body('chunkIndex') chunkIndex: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.filesService.receiveChunk(fileUuid, parseInt(chunkIndex), file.buffer);
    return { ok: true, chunkIndex };
  }

  /** POST /files/upload/:fileUuid/finalize */
  @Post('upload/:fileUuid/finalize')
  finalize(@Param('fileUuid') fileUuid: string) {
    return this.filesService.finalizeUpload(fileUuid);
  }

  /** GET /files/:uuid/upload/status */
  @Get(':uuid/upload/status')
  uploadStatus(@Param('uuid') uuid: string) {
    return this.filesService.getUploadStatus(uuid);
  }

  /** GET /files/:uuid/stream — preview inline com suporte a Range */
  @Get(':uuid/stream')
  async stream(
    @Param('uuid') uuid: string,
    @Req() req: Request,
    @Res() res: Response,
    @Headers('range') range?: string,
  ) {
    const file = await this.filesService.findById(uuid);
    const filePath = await this.filesService.getFilePath(uuid, file.name);
    if (!existsSync(filePath)) throw new NotFoundException('Arquivo não encontrado no disco.');
    const ext = path.extname(file.name).slice(1).toLowerCase();

    if (ext === 'mkv') {
      res.status(200).set({
        'Content-Type': 'video/mp4',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      });

      const ffmpegProcess = ffmpeg(filePath)
        .format('mp4')
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions([
          '-movflags frag_keyframe+empty_moov+faststart',
          '-pix_fmt yuv420p',
          '-preset ultrafast',
          '-tune zerolatency',
        ])
        .on('error', (err) => {
          if (!err.message.includes('SIGKILL') && !err.message.includes('Output stream closed')) {
            console.error('FFmpeg streaming error:', err.message);
          }
        });

      ffmpegProcess.pipe(res, { end: true });

      res.on('close', () => {
        try {
          ffmpegProcess.kill('SIGKILL');
        } catch (e) {}
      });
      return;
    }

    const contentType = MIME[ext] || 'application/octet-stream';
    const { size } = statSync(filePath);
    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : size - 1;
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Content-Type': contentType,
      });
      createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.set({ 'Content-Type': contentType, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' });
      createReadStream(filePath).pipe(res);
    }
  }

  /** GET /files/:uuid/download */
  @Get(':uuid/download')
  async download(@Param('uuid') uuid: string, @Res({ passthrough: true }) res: Response, @Req() req: any) {
    if (req.user.role === 'UPLOADER') {
      throw new ForbiddenException('Usuários com permissão de upload não podem fazer download de arquivos.');
    }
    const file = await this.filesService.findById(uuid);
    const filePath = await this.filesService.getFilePath(uuid, file.name);
    if (!existsSync(filePath)) throw new NotFoundException('Mídia não encontrada no disco.');
    const stream = createReadStream(filePath);
    res.set({
      'Content-Disposition': `attachment; filename="${file.name}"`,
      'Content-Type': 'application/octet-stream',
    });
    return new StreamableFile(stream);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @Req() req: any) {
    if (req.user.role === 'UPLOADER') {
      throw new ForbiddenException('Usuários com permissão de uploader não podem deletar arquivos.');
    }
    const isAdmin = req.user.role === 'ADMIN';
    return this.filesService.softDelete(id, req.user.sub, isAdmin);
  }
}

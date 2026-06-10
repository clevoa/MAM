import { Controller, Get, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import * as fs from 'fs';
import { AssetsService } from './assets.service';

/**
 * Public controller for serving media files (thumbnail, proxy).
 * No JWT guard — these endpoints are accessed by <img> and <video> tags.
 */
@Controller('media-stream')
export class AssetsMediaController {
  constructor(private readonly assetsService: AssetsService) {}

  /** GET /api/v1/assets/:id/thumbnail — Serve thumbnail image */
  @Get(':id/thumbnail')
  async getThumbnail(@Param('id') id: string, @Res() res: Response) {
    const files = await this.assetsService.getFiles(id);
    const thumb = files.find((f) => f.fileRole === 'thumbnail');

    if (!thumb || !fs.existsSync(thumb.path)) {
      return res.status(404).json({ message: 'Thumbnail not found' });
    }

    res.setHeader('Content-Type', thumb.mimeType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const stream = fs.createReadStream(thumb.path);
    stream.pipe(res);
  }

  /** GET /api/v1/assets/:id/proxy — Stream proxy video/audio */
  @Get(':id/proxy')
  async getProxy(@Param('id') id: string, @Res() res: Response) {
    const files = await this.assetsService.getFiles(id);
    const proxy = files.find((f) => f.fileRole === 'proxy');

    if (!proxy || !fs.existsSync(proxy.path)) {
      return res.status(404).json({ message: 'Proxy not found' });
    }

    const stat = fs.statSync(proxy.path);
    res.setHeader('Content-Type', proxy.mimeType || 'video/mp4');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const stream = fs.createReadStream(proxy.path);
    stream.pipe(res);
  }

  /** GET /api/v1/media-stream/:id/original — Serve original file (images, etc.) */
  @Get(':id/original')
  async getOriginal(@Param('id') id: string, @Res() res: Response) {
    const asset = await this.assetsService.findById(id);

    if (!asset.storagePath || !fs.existsSync(asset.storagePath)) {
      return res.status(404).json({ message: 'Original file not found' });
    }

    const stat = fs.statSync(asset.storagePath);
    res.setHeader('Content-Type', asset.mimeType || 'application/octet-stream');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const stream = fs.createReadStream(asset.storagePath);
    stream.pipe(res);
  }
}

import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MediaProcessingService } from './media-processing.service';
import { AssetsService } from '../assets/assets.service';
import { AssetStatus } from '../assets/entities/asset.entity';
import { FileRole } from '../assets/entities/asset-file.entity';

export interface MediaProcessingJobData {
  assetId: string;
  filePath: string;
  mimeType: string;
}

@Processor('media-processing', {
  concurrency: 2,
})
export class MediaProcessingProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessingProcessor.name);

  constructor(
    private readonly mediaService: MediaProcessingService,
    private readonly assetsService: AssetsService,
  ) {
    super();
  }

  async process(job: Job<MediaProcessingJobData>): Promise<any> {
    const { assetId, filePath, mimeType } = job.data;
    this.logger.log(`Processing job ${job.id} for asset ${assetId}`);

    try {
      // 1. Set status to PROCESSING
      await this.assetsService.updateStatus(assetId, AssetStatus.PROCESSING);
      await job.updateProgress(10);

      // 2. Probe metadata
      const isVideo = mimeType.startsWith('video/');
      const isAudio = mimeType.startsWith('audio/');
      const isImage = mimeType.startsWith('image/');

      let probeResult = null;
      if (isVideo || isAudio || isImage) {
        probeResult = await this.mediaService.probe(filePath);
        await job.updateProgress(30);

        // Update asset with technical metadata
        await this.assetsService.updateTechnicalMetadata(assetId, {
          duration: probeResult.duration,
          width: probeResult.width,
          height: probeResult.height,
          frameRate: probeResult.frameRate,
          codecVideo: probeResult.codecVideo,
          codecAudio: probeResult.codecAudio,
          bitrate: probeResult.bitrate,
        });
        await job.updateProgress(40);
      }

      // 3. Generate thumbnail (video only)
      if (isVideo && probeResult && probeResult.duration > 0) {
        try {
          const thumb = await this.mediaService.generateThumbnail(
            filePath,
            assetId,
            probeResult.duration,
            0, // 0s (first frame)
          );
          await job.updateProgress(60);

          // Register as AssetFile
          const thumbStats = require('fs').statSync(thumb.outputPath);
          await this.assetsService.updateThumbnailFile(assetId, {
            filename: thumb.filename,
            path: thumb.outputPath,
            size: thumbStats.size,
            mimeType: 'image/jpeg',
          });
        } catch (err) {
          this.logger.warn(`Thumbnail generation failed for ${assetId}: ${err.message}`);
        }
      }

      // 4. Generate waveform (audio only)
      if (isAudio) {
        try {
          const wave = await this.mediaService.generateWaveform(filePath, assetId);
          const waveStats = require('fs').statSync(wave.outputPath);
          await this.assetsService.addFile(assetId, {
            fileRole: FileRole.THUMBNAIL,
            filename: wave.filename,
            path: wave.outputPath,
            size: waveStats.size,
            mimeType: 'image/png',
          });
        } catch (err) {
          this.logger.warn(`Waveform generation failed for ${assetId}: ${err.message}`);
        }
      }

      // 4b. Generate thumbnail for images (resized JPEG for grid view)
      if (isImage) {
        try {
          const thumb = await this.mediaService.generateImageThumbnail(filePath, assetId);
          const thumbStats = require('fs').statSync(thumb.outputPath);
          await this.assetsService.addFile(assetId, {
            fileRole: FileRole.THUMBNAIL,
            filename: thumb.filename,
            path: thumb.outputPath,
            size: thumbStats.size,
            mimeType: 'image/jpeg',
          });
          await job.updateProgress(70);
        } catch (err) {
          this.logger.warn(`Image thumbnail generation failed for ${assetId}: ${err.message}`);
        }
      }

      // 5. Generate proxy (video only, skip if source is small enough)
      if (isVideo && probeResult && probeResult.height > 0) {
        try {
          const proxy = await this.mediaService.generateProxy(
            filePath,
            assetId,
            probeResult.height,
          );
          await job.updateProgress(90);

          await this.assetsService.addFile(assetId, {
            fileRole: FileRole.PROXY,
            filename: proxy.filename,
            path: proxy.outputPath,
            size: proxy.size,
            mimeType: 'video/mp4',
          });
        } catch (err) {
          this.logger.warn(`Proxy generation failed for ${assetId}: ${err.message}`);
        }
      }

      // 6. Set status to READY
      await this.assetsService.updateStatus(assetId, AssetStatus.READY);
      await job.updateProgress(100);

      this.logger.log(`Asset ${assetId} processed successfully`);
      return { success: true, assetId };

    } catch (error) {
      this.logger.error(`Processing failed for asset ${assetId}: ${error.message}`, error.stack);

      // Try to revert status — use raw repo update since status transition might fail
      try {
        await this.assetsService.updateStatus(assetId, AssetStatus.UPLOADED);
      } catch {
        // Status update failed, asset stays in PROCESSING state
        this.logger.error(`Could not revert status for asset ${assetId}`);
      }

      throw error; // Let BullMQ handle retry
    }
  }
}

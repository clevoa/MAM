import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';

const execFileAsync = promisify(execFile);

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  frameRate: number;
  codecVideo: string;
  codecAudio: string;
  bitrate: number;
}

@Injectable()
export class MediaProcessingService {
  private readonly logger = new Logger(MediaProcessingService.name);
  private readonly ffmpegPath: string;
  private readonly ffprobePath: string;
  private readonly storageRoot: string;
  private readonly proxyMaxHeight: number;
  private readonly proxyCrf: number;
  private readonly thumbnailTimePercent: number;

  constructor(private readonly config: ConfigService) {
    let ffmpegPath = this.config.get<string>('FFMPEG_PATH');
    if (!ffmpegPath) {
      try {
        const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
        ffmpegPath = ffmpegInstaller.path;
      } catch {
        ffmpegPath = 'ffmpeg';
      }
    }
    this.ffmpegPath = ffmpegPath;
    this.ffprobePath = this.config.get<string>('FFPROBE_PATH') || 'ffprobe';
    this.storageRoot = this.config.get<string>('STORAGE_ROOT') || 'G:/assets';
    this.proxyMaxHeight = Number(this.config.get('PROXY_MAX_HEIGHT')) || 720;
    this.proxyCrf = Number(this.config.get('PROXY_CRF')) || 28;
    this.thumbnailTimePercent = Number(this.config.get('THUMBNAIL_TIME_PERCENT')) || 10;

    // Ensure output directories exist
    const dirs = ['thumbnails', 'proxies'];
    for (const dir of dirs) {
      const fullPath = path.join(this.storageRoot, dir);
      if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
      }
    }
  }

  /**
   * Extracts technical metadata from a media file using ffprobe.
   */
  async probe(filePath: string): Promise<ProbeResult> {
    this.logger.log(`Probing: ${filePath}`);

    const { stdout } = await execFileAsync(this.ffprobePath, [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ], { timeout: 30000 });

    const data = JSON.parse(stdout);
    const videoStream = data.streams?.find((s: any) => s.codec_type === 'video');
    const audioStream = data.streams?.find((s: any) => s.codec_type === 'audio');
    const format = data.format || {};

    // Parse frame rate from r_frame_rate (e.g., "30000/1001" → 29.97)
    let frameRate = 0;
    if (videoStream?.r_frame_rate) {
      const parts = videoStream.r_frame_rate.split('/');
      if (parts.length === 2 && Number(parts[1]) > 0) {
        frameRate = Math.round((Number(parts[0]) / Number(parts[1])) * 100) / 100;
      }
    }

    const result: ProbeResult = {
      duration: Number(format.duration) || 0,
      width: videoStream ? Number(videoStream.width) || 0 : 0,
      height: videoStream ? Number(videoStream.height) || 0 : 0,
      frameRate,
      codecVideo: videoStream?.codec_name || '',
      codecAudio: audioStream?.codec_name || '',
      bitrate: Number(format.bit_rate) || 0,
    };

    this.logger.log(`Probe result: ${result.width}x${result.height}, ${result.duration.toFixed(1)}s, ${result.codecVideo}/${result.codecAudio}`);
    return result;
  }

  /**
   * Generates a JPEG thumbnail at a specific percentage of the video duration.
   */
  async generateThumbnail(
    inputPath: string,
    assetId: string,
    duration: number,
    time?: number,
  ): Promise<{ outputPath: string; filename: string }> {
    const seekTime = time !== undefined ? time : Math.max(0, (duration * this.thumbnailTimePercent) / 100);
    const filename = `${assetId}_thumb.jpg`;
    const outputPath = path.join(this.storageRoot, 'thumbnails', filename);

    this.logger.log(`Generating thumbnail at ${seekTime.toFixed(2)}s (precise=${time !== undefined}) → ${outputPath}`);

    const ffmpegArgs = time !== undefined
      ? [
          '-y',
          '-i', inputPath,
          '-ss', seekTime.toFixed(2),
          '-frames:v', '1',
          '-q:v', '3',
          '-vf', 'scale=-2:480',
          outputPath,
        ]
      : [
          '-y',
          '-ss', seekTime.toFixed(2),
          '-i', inputPath,
          '-frames:v', '1',
          '-q:v', '3',
          '-vf', 'scale=-2:480',
          outputPath,
        ];

    await execFileAsync(this.ffmpegPath, ffmpegArgs, { timeout: 60000 });

    // Verify output exists
    if (!fs.existsSync(outputPath)) {
      throw new Error(`Thumbnail generation failed: ${outputPath} not created`);
    }

    const stats = fs.statSync(outputPath);
    this.logger.log(`Thumbnail generated: ${filename} (${(stats.size / 1024).toFixed(1)} KB)`);

    return { outputPath, filename };
  }

  /**
   * Generates a lightweight MP4 proxy for browser preview.
   * Output: H.264, AAC, scaled to proxyMaxHeight, CRF-based quality.
   */
  async generateProxy(
    inputPath: string,
    assetId: string,
    sourceHeight: number,
  ): Promise<{ outputPath: string; filename: string; size: number }> {
    const filename = `${assetId}_proxy.mp4`;
    const outputPath = path.join(this.storageRoot, 'proxies', filename);

    // Only downscale if source is larger than target
    const targetHeight = Math.min(sourceHeight, this.proxyMaxHeight);
    // Ensure even dimensions
    const scaleFilter = `scale=-2:${targetHeight}`;

    this.logger.log(`Generating proxy (${targetHeight}p, CRF ${this.proxyCrf}) → ${outputPath}`);

    await execFileAsync(this.ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', String(this.proxyCrf),
      '-vf', scaleFilter,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-threads', '0',
      outputPath,
    ], { timeout: 3600000 }); // 1 hour max

    if (!fs.existsSync(outputPath)) {
      throw new Error(`Proxy generation failed: ${outputPath} not created`);
    }

    const stats = fs.statSync(outputPath);
    this.logger.log(`Proxy generated: ${filename} (${(stats.size / 1024 / 1024).toFixed(1)} MB)`);

    return { outputPath, filename, size: stats.size };
  }

  /**
   * Generates a waveform PNG for audio files.
   */
  async generateWaveform(
    inputPath: string,
    assetId: string,
  ): Promise<{ outputPath: string; filename: string }> {
    const filename = `${assetId}_waveform.png`;
    const outputPath = path.join(this.storageRoot, 'thumbnails', filename);

    this.logger.log(`Generating waveform → ${outputPath}`);

    await execFileAsync(this.ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-filter_complex', 'showwavespic=s=800x200:colors=#6366f1',
      '-frames:v', '1',
      outputPath,
    ], { timeout: 120000 });

    if (!fs.existsSync(outputPath)) {
      throw new Error(`Waveform generation failed: ${outputPath} not created`);
    }

    this.logger.log(`Waveform generated: ${filename}`);
    return { outputPath, filename };
  }

  /**
   * Generates a JPEG thumbnail for image files (resize to 480px height).
   */
  async generateImageThumbnail(
    inputPath: string,
    assetId: string,
  ): Promise<{ outputPath: string; filename: string }> {
    const filename = `${assetId}_thumb.jpg`;
    const outputPath = path.join(this.storageRoot, 'thumbnails', filename);

    this.logger.log(`Generating image thumbnail → ${outputPath}`);

    await execFileAsync(this.ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-vf', 'scale=-2:480',
      '-q:v', '3',
      outputPath,
    ], { timeout: 60000 });

    if (!fs.existsSync(outputPath)) {
      throw new Error(`Image thumbnail generation failed: ${outputPath} not created`);
    }

    const stats = fs.statSync(outputPath);
    this.logger.log(`Image thumbnail generated: ${filename} (${(stats.size / 1024).toFixed(1)} KB)`);

    return { outputPath, filename };
  }
}

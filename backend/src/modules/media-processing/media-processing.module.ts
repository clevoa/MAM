import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MediaProcessingService } from './media-processing.service';
import { MediaProcessingProcessor } from './media-processing.processor';
import { AssetsModule } from '../assets/assets.module';

@Module({
  imports: [
    // Register the media-processing queue
    BullModule.registerQueue({
      name: 'media-processing',
    }),
    forwardRef(() => AssetsModule),
    ConfigModule,
  ],
  providers: [
    MediaProcessingService,
    MediaProcessingProcessor,
  ],
  exports: [MediaProcessingService],
})
export class MediaProcessingModule {}

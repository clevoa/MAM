import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { BullModule } from '@nestjs/bullmq';
import { Asset } from './entities/asset.entity';
import { AssetFile } from './entities/asset-file.entity';
import { AssetMetadata } from './entities/asset-metadata.entity';
import { AssetsController } from './assets.controller';
import { AssetsMediaController } from './assets-media.controller';
import { AssetsService } from './assets.service';
import { AuditModule } from '../audit/audit.module';
import { TagsModule } from '../tags/tags.module';
import { CollectionsModule } from '../collections/collections.module';
import { MediaProcessingModule } from '../media-processing/media-processing.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Asset, AssetFile, AssetMetadata]),
    MulterModule.register(),
    BullModule.registerQueue({ name: 'media-processing' }),
    AuditModule,
    TagsModule,
    CollectionsModule,
    forwardRef(() => MediaProcessingModule),
  ],
  controllers: [AssetsController, AssetsMediaController],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class AssetsModule {}

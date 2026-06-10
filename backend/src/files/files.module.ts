import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { FileRecord } from './file.entity';
import { FilesService } from './files.service';
import { FilesController } from './files.controller';
import { FoldersModule } from '../folders/folders.module';
import { SyncModule } from '../sync/sync.module';
import { PermissionsModule } from '../permissions/permissions.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([FileRecord]),
    MulterModule.register(),
    FoldersModule,
    SyncModule,
    PermissionsModule,
  ],
  providers: [FilesService],
  controllers: [FilesController],
  exports: [FilesService],
})
export class FilesModule {}

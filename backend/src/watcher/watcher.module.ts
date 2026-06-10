import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WatcherService } from './watcher.service';
import { WatcherController } from './watcher.controller';
import { FoldersModule } from '../folders/folders.module';
import { SyncModule } from '../sync/sync.module';
import { User } from '../users/user.entity';
import { Folder } from '../folders/folder.entity';
import { FileRecord } from '../files/file.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Folder, FileRecord]),
    FoldersModule,
    SyncModule,
  ],
  controllers: [WatcherController],
  providers: [WatcherService],
  exports: [WatcherService],
})
export class WatcherModule {}

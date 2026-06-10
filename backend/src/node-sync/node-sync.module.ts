import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NodeSyncService } from './node-sync.service';
import { NodeSyncController } from './node-sync.controller';
import { SyncConfig } from './sync-config.entity';
import { SyncFolder } from './sync-folder.entity';
import { Folder } from '../folders/folder.entity';
import { FileRecord } from '../files/file.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([SyncConfig, SyncFolder, Folder, FileRecord]),
  ],
  controllers: [NodeSyncController],
  providers: [NodeSyncService],
  exports: [NodeSyncService],
})
export class NodeSyncModule {}

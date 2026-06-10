import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Folder } from './folder.entity';
import { FoldersService } from './folders.service';
import { FoldersController } from './folders.controller';
import { SyncModule } from '../sync/sync.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { Permission } from '../permissions/permission.entity';
import { GroupsModule } from '../groups/groups.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Folder, Permission]),
    SyncModule,
    PermissionsModule,
    GroupsModule,
  ],
  providers: [FoldersService],
  controllers: [FoldersController],
  exports: [FoldersService],
})
export class FoldersModule {}

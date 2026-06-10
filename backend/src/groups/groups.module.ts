import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Group } from './group.entity';
import { GroupMembership } from './group-membership.entity';
import { GroupsService } from './groups.service';
import { GroupsController } from './groups.controller';
import { User } from '../users/user.entity';
import { Folder } from '../folders/folder.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Group, GroupMembership, User, Folder])],
  controllers: [GroupsController],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { FoldersModule } from './folders/folders.module';
import { FilesModule } from './files/files.module';
import { SyncGateway } from './sync/sync.gateway';
import { SyncModule } from './sync/sync.module';
import { WatcherModule } from './watcher/watcher.module';
import { PermissionsModule } from './permissions/permissions.module';
import { GroupsModule } from './groups/groups.module';
import { NodeSyncModule } from './node-sync/node-sync.module';

// MAM 10 Modules
import { AssetsModule } from './modules/assets/assets.module';
import { TagsModule } from './modules/tags/tags.module';
import { CollectionsModule } from './modules/collections/collections.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        host: cfg.get('DB_HOST'),
        port: +cfg.get<number>('DB_PORT'),
        username: cfg.get('DB_USER'),
        password: cfg.get('DB_PASS'),
        database: cfg.get('DB_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: cfg.get('NODE_ENV') !== 'production',
        logging: cfg.get('NODE_ENV') === 'development',
      }),
      inject: [ConfigService],
    }),
    // Legacy modules (preserved)
    AuthModule,
    UsersModule,
    FoldersModule,
    FilesModule,
    SyncModule,
    WatcherModule,
    PermissionsModule,
    GroupsModule,
    NodeSyncModule,
    // MAM 10 modules
    AssetsModule,
    TagsModule,
    CollectionsModule,
    AuditModule,
  ],
})
export class AppModule {}

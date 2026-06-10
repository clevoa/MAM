import { Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WatcherService } from './watcher.service';

@Controller('watcher')
@UseGuards(JwtAuthGuard)
export class WatcherController {
  constructor(private readonly watcherService: WatcherService) {}

  /** Full reconcile: adds missing entries from disk AND removes DB entries whose path no longer exists */
  @Post('rescan')
  async rescan() {
    const [scan, deleted] = await Promise.all([
      this.watcherService.rescanFilesystem(),
      this.watcherService.reconcileDeleted(),
    ]);
    return {
      foldersAdded: scan.foldersAdded,
      filesAdded: scan.filesAdded,
      foldersRemoved: deleted.foldersRemoved,
      filesRemoved: deleted.filesRemoved,
    };
  }
}

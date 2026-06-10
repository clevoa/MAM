import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { User } from '../../users/user.entity';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
  ) {}

  /**
   * Records an audit log entry for any significant user action.
   */
  async log(
    userId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    details?: Record<string, any>,
  ): Promise<AuditLog> {
    const entry = this.repo.create({
      user: userId ? ({ id: userId } as User) : null,
      action,
      entityType,
      entityId,
      detailsJson: details || null,
    });

    const saved = await this.repo.save(entry);
    this.logger.log(
      `[AUDIT] ${action} | ${entityType}:${entityId} | user=${userId || 'system'}`,
    );
    return saved;
  }

  /**
   * Retrieves audit history for a specific entity.
   */
  async getByEntity(
    entityType: string,
    entityId: string,
    limit = 50,
  ): Promise<AuditLog[]> {
    return this.repo.find({
      where: { entityType, entityId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  /**
   * Retrieves recent audit logs (admin dashboard).
   */
  async getRecent(limit = 100): Promise<AuditLog[]> {
    return this.repo.find({
      relations: ['user'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}

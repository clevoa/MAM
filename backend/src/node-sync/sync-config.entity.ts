import { Entity, Column, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum SyncRole {
  STANDALONE = 'STANDALONE',
  MASTER = 'MASTER',
  MASTERBKP = 'MASTERBKP',
  SLAVE = 'SLAVE',
}

@Entity('sync_configs')
export class SyncConfig {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'enum',
    enum: SyncRole,
    default: SyncRole.STANDALONE,
  })
  role: SyncRole;

  @Column({ nullable: true })
  masterUrl: string;

  @Column({ unique: true, nullable: true })
  authToken: string;

  @Column({ default: 300000 }) // 5 minutes
  syncIntervalMs: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

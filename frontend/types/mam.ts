// MAM 10 — Shared Types

export type AssetType = 'video' | 'audio' | 'image' | 'document' | 'other';

export type AssetStatus =
  | 'uploaded'
  | 'processing'
  | 'ready'
  | 'review'
  | 'approved'
  | 'rejected'
  | 'archived';

export type FileRole =
  | 'original'
  | 'proxy'
  | 'thumbnail'
  | 'waveform'
  | 'subtitle'
  | 'metadata'
  | 'attachment';

export type MetadataType = 'text' | 'number' | 'date' | 'boolean' | 'json';

export interface Asset {
  id: string;
  uuid: string;
  title: string;
  description: string | null;
  originalFilename: string;
  assetType: AssetType;
  status: AssetStatus;
  storagePath: string | null;
  fileSize: number;
  mimeType: string | null;
  checksumSha256: string | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  codecVideo: string | null;
  codecAudio: string | null;
  bitrate: number | null;
  createdBy: { id: string; email: string } | null;
  files: AssetFile[];
  metadata: AssetMetadataItem[];
  tags: Tag[];
  collections: Collection[];
  auditHistory: AuditLogEntry[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AssetFile {
  id: string;
  fileRole: FileRole;
  filename: string;
  path: string;
  size: number;
  mimeType: string | null;
  checksumSha256: string | null;
  createdAt: string;
}

export interface AssetMetadataItem {
  id: string;
  key: string;
  value: string;
  type: MetadataType;
  createdAt: string;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  color: string;
  createdAt: string;
}

export interface Collection {
  id: string;
  name: string;
  description: string | null;
  parent: Collection | null;
  children: Collection[];
  createdBy: { id: string; email: string } | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  user: { id: string; email: string } | null;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: Record<string, any> | null;
  createdAt: string;
}

export interface AssetListResponse {
  data: Asset[];
  total: number;
  page: number;
  limit: number;
}

export interface DashboardStats {
  totalAssets: number;
  totalVideos: number;
  totalImages: number;
  totalAudio: number;
  totalDocuments: number;
  processing: number;
  totalSize: number;
}

export interface ListAssetsParams {
  page?: number;
  limit?: number;
  search?: string;
  assetType?: AssetType;
  status?: AssetStatus;
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
}

// Status colors and labels
export const STATUS_CONFIG: Record<AssetStatus, { label: string; color: string; bg: string }> = {
  uploaded: { label: 'Enviado', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
  processing: { label: 'Processando', color: '#6366f1', bg: 'rgba(99,102,241,0.15)' },
  ready: { label: 'Pronto', color: '#22c55e', bg: 'rgba(34,197,94,0.15)' },
  review: { label: 'Em Revisão', color: '#0ea5e9', bg: 'rgba(14,165,233,0.15)' },
  approved: { label: 'Aprovado', color: '#10b981', bg: 'rgba(16,185,129,0.15)' },
  rejected: { label: 'Rejeitado', color: '#ef4444', bg: 'rgba(239,68,68,0.15)' },
  archived: { label: 'Arquivado', color: '#6b7280', bg: 'rgba(107,114,128,0.15)' },
};

// Asset type labels and icons
export const ASSET_TYPE_CONFIG: Record<AssetType, { label: string; icon: string }> = {
  video: { label: 'Vídeo', icon: '🎬' },
  audio: { label: 'Áudio', icon: '🎵' },
  image: { label: 'Imagem', icon: '🖼️' },
  document: { label: 'Documento', icon: '📄' },
  other: { label: 'Outro', icon: '📎' },
};

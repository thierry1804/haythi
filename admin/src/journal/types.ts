export type AuditEntry = {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  detail: string;
  ip: string;
};

export type AuditPage = {
  entries: AuditEntry[];
  nextCursor: string | null;
  actions?: string[];
  retentionDays: number;
};

export type BackupArchive = { name: string; size: number; at: string | null; encrypted: boolean };

export type BackupStatus =
  | { available: false }
  | {
      available: true;
      archives: BackupArchive[];
      count: number;
      last: BackupArchive | null;
      lastRun: { ok: boolean; at: string | null; message: string | null; warnings: number } | null;
      running: { startedAt: string } | null;
      pending: { since: string; stuck: boolean } | null;
      encrypted: boolean | null;
      retentionDays: number | null;
      stale: boolean;
      updatedAt: string | null;
      canTrigger: boolean;
      minIntervalSeconds: number;
    };

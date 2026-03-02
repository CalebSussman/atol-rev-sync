/**
 * ATOL Revision Sync - Type Definitions
 */

export interface ATOLSyncSettings {
  // Authentication
  supabaseUrl: string
  supabaseAnonKey: string
  userEmail: string
  userPassword: string

  // Sync configuration
  vaultFolder: string
  autoSyncOnOpen: boolean
  autoSyncOnSave: boolean
  autoSyncOnClose: boolean
  syncDebounceMs: number

  // Auto-polling
  enableAutoPolling: boolean
  pollingIntervalSeconds: number

  // Conflict handling
  defaultConflictResolution: 'ask' | 'atol' | 'obsidian'

  // Advanced
  enableDebugLogging: boolean
}

export const DEFAULT_SETTINGS: ATOLSyncSettings = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  userEmail: '',
  userPassword: '',
  vaultFolder: 'ATOL-Revisions',
  autoSyncOnOpen: true,
  autoSyncOnSave: true,
  autoSyncOnClose: true,
  syncDebounceMs: 2000,
  enableAutoPolling: true,
  pollingIntervalSeconds: 30,
  defaultConflictResolution: 'ask',
  enableDebugLogging: false
}

export interface SyncManifest {
  version: string
  user_id?: string
  last_full_sync?: string
  files: Record<string, FileManifestEntry>
  pending_conflicts?: string[]
}

export interface FileManifestEntry {
  hash: string
  last_modified: string
  last_synced: string
  sync_status: 'synced' | 'pending' | 'conflict'
}

export interface SyncResult {
  filesUpdated: number
  conflicts: ConflictInfo[]
}

export interface FullSyncResult {
  pulled: number
  pushed: number
  conflicts: ConflictInfo[]
}

export interface ConflictInfo {
  filePath: string
  localContent: string
  remoteContent: string
  baseContent: string | null
}

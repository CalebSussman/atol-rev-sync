/**
 * ATOL Revision Sync - File Watcher
 *
 * Watches for file changes and triggers automatic syncs with debouncing
 */

import { TFile } from 'obsidian'
import type ATOLSyncPlugin from '../main'

export class FileWatcher {
  private plugin: ATOLSyncPlugin
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private pendingFiles: Set<string> = new Set()

  constructor(plugin: ATOLSyncPlugin) {
    this.plugin = plugin
  }

  /**
   * Start watching for file changes
   */
  start(): void {
    // Watch for file modifications
    this.plugin.registerEvent(
      this.plugin.app.vault.on('modify', (file) => {
        if (file instanceof TFile && this.isATOLFile(file)) {
          this.queueSync(file.path)
        }
      })
    )

    // Watch for file creation
    this.plugin.registerEvent(
      this.plugin.app.vault.on('create', (file) => {
        if (file instanceof TFile && this.isATOLFile(file)) {
          this.queueSync(file.path)
        }
      })
    )

    // Watch for file deletion
    this.plugin.registerEvent(
      this.plugin.app.vault.on('delete', (file) => {
        if (file instanceof TFile && this.isATOLFile(file)) {
          // Handle deletion - mark as deleted in manifest
          this.queueSync(file.path)
        }
      })
    )

    // Watch for file rename
    this.plugin.registerEvent(
      this.plugin.app.vault.on('rename', (file, oldPath) => {
        if (file instanceof TFile && this.isATOLFile(file)) {
          this.queueSync(file.path)
          // Also need to handle the old path deletion
          if (oldPath.startsWith(this.plugin.settings.vaultFolder)) {
            this.queueSync(oldPath)
          }
        }
      })
    )

    this.log('File watcher started')
  }

  /**
   * Stop watching and clear pending syncs
   */
  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.pendingFiles.clear()
    this.log('File watcher stopped')
  }

  /**
   * Check if a file is in the ATOL folder
   */
  private isATOLFile(file: TFile): boolean {
    return file.path.startsWith(this.plugin.settings.vaultFolder)
  }

  /**
   * Queue a file for sync with debouncing
   */
  private queueSync(filePath: string): void {
    if (!this.plugin.settings.autoSyncOnSave) return

    this.pendingFiles.add(filePath)
    this.log(`Queued for sync: ${filePath}`)

    // Debounce
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
    }

    this.debounceTimer = setTimeout(async () => {
      await this.executePendingSync()
    }, this.plugin.settings.syncDebounceMs)
  }

  /**
   * Execute sync for all pending files
   */
  private async executePendingSync(): Promise<void> {
    if (this.pendingFiles.size === 0) return

    const files = Array.from(this.pendingFiles)
    this.pendingFiles.clear()

    this.log(`Auto-syncing ${files.length} file(s)`)

    try {
      await this.plugin.pushChanges()
    } catch (error) {
      console.error('ATOL Sync: Auto-sync failed', error)
    }
  }

  /**
   * Log helper (respects debug setting)
   */
  private log(...args: unknown[]): void {
    if (this.plugin.settings.enableDebugLogging) {
      console.log('[ATOL Sync Watcher]', ...args)
    }
  }
}

/**
 * ATOL Revision Sync - Main Plugin
 *
 * Synchronizes ATOL revision files with your Obsidian vault via Supabase Storage
 */

import { Plugin, Notice, TFolder } from 'obsidian'
import { createClient, SupabaseClient, User } from '@supabase/supabase-js'
import { ATOLSyncSettingTab } from './src/settings'
import { SyncEngine } from './src/sync-engine'
import { FileWatcher } from './src/file-watcher'
import { ConflictModal } from './src/conflict-handler'
import { ATOLSyncSettings, DEFAULT_SETTINGS } from './src/types'

export default class ATOLSyncPlugin extends Plugin {
  settings: ATOLSyncSettings = DEFAULT_SETTINGS
  supabase: SupabaseClient | null = null
  user: User | null = null
  syncEngine: SyncEngine | null = null
  fileWatcher: FileWatcher | null = null
  pollingIntervalId: ReturnType<typeof setInterval> | null = null

  async onload(): Promise<void> {
    await this.loadSettings()

    // Add settings tab
    this.addSettingTab(new ATOLSyncSettingTab(this.app, this))

    // Add commands
    this.addCommand({
      id: 'atol-sync-pull',
      name: 'Pull changes from ATOL',
      callback: () => this.pullChanges()
    })

    this.addCommand({
      id: 'atol-sync-push',
      name: 'Push changes to ATOL',
      callback: () => this.pushChanges()
    })

    this.addCommand({
      id: 'atol-sync-full',
      name: 'Full sync with ATOL',
      callback: () => this.fullSync()
    })

    // Add ribbon icon
    this.addRibbonIcon('refresh-cw', 'Sync with ATOL', async () => {
      await this.fullSync()
    })

    // Initialize on load if configured
    if (this.settings.supabaseUrl && this.settings.supabaseAnonKey) {
      const connected = await this.initializeSupabase()

      if (connected) {
        if (this.settings.autoSyncOnOpen) {
          // Use fullSync (push-then-pull) to preserve local changes
          await this.fullSync()
        }

        // Start file watcher
        this.fileWatcher = new FileWatcher(this)
        this.fileWatcher.start()

        // Start auto-polling if enabled
        this.startPolling()
      }
    }

    // Register for app quit
    this.registerEvent(
      this.app.workspace.on('quit', async () => {
        if (this.settings.autoSyncOnClose && this.syncEngine) {
          await this.pushChanges()
        }
      })
    )

    this.log('ATOL Revision Sync plugin loaded')
  }

  async onunload(): Promise<void> {
    if (this.settings.autoSyncOnClose && this.syncEngine) {
      await this.pushChanges()
    }
    this.stopPolling()
    this.fileWatcher?.stop()
    this.log('ATOL Revision Sync plugin unloaded')
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData())
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings)
  }

  /**
   * Initialize Supabase client and authenticate
   */
  async initializeSupabase(): Promise<boolean> {
    try {
      this.supabase = createClient(
        this.settings.supabaseUrl,
        this.settings.supabaseAnonKey
      )

      const { data, error } = await this.supabase.auth.signInWithPassword({
        email: this.settings.userEmail,
        password: this.settings.userPassword
      })

      if (error) throw error

      this.user = data.user
      this.syncEngine = new SyncEngine(this.supabase, this.user.id, this)
      await this.syncEngine.initialize()

      this.log('Supabase initialized successfully')
      return true
    } catch (error) {
      console.error('ATOL Sync: Failed to initialize', error)
      return false
    }
  }

  /**
   * Test connection with current credentials
   */
  async testConnection(): Promise<boolean> {
    return await this.initializeSupabase()
  }

  /**
   * Check network connectivity
   */
  async checkNetwork(): Promise<boolean> {
    // Skip check - let the actual API call fail if there's no network
    return true
  }

  /**
   * Pull changes from ATOL/Supabase
   */
  async pullChanges(): Promise<void> {
    if (!this.syncEngine) {
      new Notice('ATOL Sync: Not connected')
      return
    }

    if (!await this.checkNetwork()) {
      new Notice('ATOL Sync: No network connection')
      return
    }

    try {
      new Notice('ATOL Sync: Pulling changes...')
      const result = await this.syncEngine.pull()
      new Notice(`ATOL Sync: Pulled ${result.filesUpdated} files`)
    } catch (error) {
      console.error('ATOL Sync: Pull failed', error)
      new Notice('ATOL Sync: Pull failed')
    }
  }

  /**
   * Push local changes to ATOL/Supabase
   */
  async pushChanges(): Promise<void> {
    if (!this.syncEngine) {
      new Notice('ATOL Sync: Not connected')
      return
    }

    if (!await this.checkNetwork()) {
      new Notice('ATOL Sync: No network connection')
      return
    }

    try {
      new Notice('ATOL Sync: Pushing changes...')
      const result = await this.syncEngine.push()
      new Notice(`ATOL Sync: Pushed ${result.filesUpdated} files`)
    } catch (error) {
      console.error('ATOL Sync: Push failed', error)
      new Notice('ATOL Sync: Push failed')
    }
  }

  /**
   * Full bidirectional sync
   */
  async fullSync(): Promise<void> {
    if (!this.syncEngine) {
      new Notice('ATOL Sync: Not connected')
      return
    }

    if (!await this.checkNetwork()) {
      new Notice('ATOL Sync: No network connection')
      return
    }

    try {
      new Notice('ATOL Sync: Syncing...')
      const result = await this.syncEngine.fullSync()

      if (result.conflicts.length > 0) {
        new Notice(`ATOL Sync: ${result.conflicts.length} conflicts found`)
        // Show conflict dialog
        new ConflictModal(this.app, result.conflicts, this).open()
      } else {
        new Notice(`ATOL Sync: Complete (${result.pulled} pulled, ${result.pushed} pushed)`)
      }
    } catch (error) {
      console.error('ATOL Sync: Sync failed', error)
      new Notice('ATOL Sync: Sync failed')
    }
  }

  /**
   * Get the ATOL vault folder
   */
  getVaultFolder(): TFolder | null {
    const folder = this.app.vault.getAbstractFileByPath(this.settings.vaultFolder)
    return folder instanceof TFolder ? folder : null
  }

  /**
   * Ensure the ATOL vault folder exists
   */
  async ensureVaultFolder(): Promise<TFolder> {
    let folder = this.getVaultFolder()
    if (!folder) {
      await this.app.vault.createFolder(this.settings.vaultFolder)
      folder = this.getVaultFolder()
    }
    return folder!
  }

  /**
   * Start auto-polling for changes
   */
  startPolling(): void {
    this.stopPolling() // Clear any existing interval

    if (!this.settings.enableAutoPolling) {
      this.log('Auto-polling disabled')
      return
    }

    const intervalMs = this.settings.pollingIntervalSeconds * 1000
    this.log(`Starting auto-polling every ${this.settings.pollingIntervalSeconds}s`)

    this.pollingIntervalId = setInterval(async () => {
      if (!this.syncEngine) return

      try {
        this.log('Polling for changes...')
        const result = await this.syncEngine.pull()
        if (result.filesUpdated > 0) {
          new Notice(`ATOL Sync: Pulled ${result.filesUpdated} files`)
        }
      } catch (error) {
        this.log('Polling error:', error)
      }
    }, intervalMs)
  }

  /**
   * Stop auto-polling
   */
  stopPolling(): void {
    if (this.pollingIntervalId) {
      clearInterval(this.pollingIntervalId)
      this.pollingIntervalId = null
      this.log('Auto-polling stopped')
    }
  }

  /**
   * Restart polling (called when settings change)
   */
  restartPolling(): void {
    this.startPolling()
  }

  /**
   * Log helper (respects debug setting)
   */
  log(...args: unknown[]): void {
    if (this.settings.enableDebugLogging) {
      console.log('[ATOL Sync]', ...args)
    }
  }
}

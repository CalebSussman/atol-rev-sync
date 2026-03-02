/**
 * ATOL Revision Sync - Sync Engine
 *
 * Handles bidirectional sync between Obsidian vault and Supabase Storage
 */

import { TFile } from 'obsidian'
import type { SupabaseClient } from '@supabase/supabase-js'
import type ATOLSyncPlugin from '../main'
import type {
  SyncManifest,
  SyncResult,
  FullSyncResult,
  ConflictInfo
} from './types'
import { hashContent } from './utils/hash-utils'
import { localToRemotePath, remoteToLocalPath, getParentFolder } from './utils/path-utils'

export class SyncEngine {
  private supabase: SupabaseClient
  private userId: string
  private plugin: ATOLSyncPlugin
  private localManifest: SyncManifest

  constructor(supabase: SupabaseClient, userId: string, plugin: ATOLSyncPlugin) {
    this.supabase = supabase
    this.userId = userId
    this.plugin = plugin
    this.localManifest = { version: '1.0', files: {} }
  }

  /**
   * Initialize by loading the local manifest
   */
  async initialize(): Promise<void> {
    await this.loadLocalManifest()
  }

  /**
   * Pull changes from remote storage to local vault
   */
  async pull(): Promise<SyncResult> {
    const result: SyncResult = { filesUpdated: 0, conflicts: [] }

    try {
      // List all files recursively in storage for this user
      const allFiles = await this.listFilesRecursive(this.userId)

      // Process each remote file
      for (const filePath of allFiles) {
        // Skip system files
        if (filePath.includes('/.atol/')) continue

        await this.processRemoteFile(filePath, result)
      }

      await this.saveLocalManifest()
      this.log(`Pull complete: ${result.filesUpdated} files updated`)
    } catch (error) {
      this.log('Pull error:', error)
      throw error
    }

    return result
  }

  /**
   * Recursively list all files in a storage path
   */
  private async listFilesRecursive(path: string): Promise<string[]> {
    const files: string[] = []

    const { data: items, error } = await this.supabase.storage
      .from('atol-revisions')
      .list(path, { limit: 1000 })

    if (error) throw error
    if (!items) return files

    for (const item of items) {
      if (item.name.startsWith('.')) continue

      const fullPath = path === this.userId
        ? item.name
        : `${path.replace(this.userId + '/', '')}/${item.name}`

      if (item.id === null) {
        // It's a folder, recurse
        const subPath = `${path}/${item.name}`
        const subFiles = await this.listFilesRecursive(subPath)
        files.push(...subFiles)
      } else if (item.name.endsWith('.md')) {
        // It's a markdown file
        files.push(fullPath)
      }
    }

    return files
  }

  /**
   * Push local changes to remote storage
   */
  async push(): Promise<SyncResult> {
    const result: SyncResult = { filesUpdated: 0, conflicts: [] }

    try {
      const vaultFolder = this.plugin.getVaultFolder()
      if (!vaultFolder) {
        this.log('Vault folder not found, creating...')
        await this.plugin.ensureVaultFolder()
      }

      // Get all markdown files in vault folder
      const allFiles = this.plugin.app.vault.getMarkdownFiles()
      this.log(`Total markdown files in vault: ${allFiles.length}`)
      this.log(`Vault folder setting: "${this.plugin.settings.vaultFolder}"`)

      const files = allFiles.filter(f => f.path.startsWith(this.plugin.settings.vaultFolder))
      this.log(`Files matching vault folder: ${files.length}`)

      if (files.length > 0) {
        this.log(`Files found:`, files.map(f => f.path))
      } else if (allFiles.length > 0) {
        this.log(`Sample of all files:`, allFiles.slice(0, 5).map(f => f.path))
      }

      for (const file of files) {
        await this.processLocalFile(file, result)
      }

      await this.saveLocalManifest()
      this.log(`Push complete: ${result.filesUpdated} files updated`)
    } catch (error) {
      this.log('Push error:', error)
      throw error
    }

    return result
  }

  /**
   * Full bidirectional sync
   * Push first (local changes take priority), then pull new remote changes
   */
  async fullSync(): Promise<FullSyncResult> {
    // Push first - local edits should be uploaded before we check for remote changes
    const pushResult = await this.push()
    // Then pull - get any new files or changes from remote
    const pullResult = await this.pull()

    return {
      pulled: pullResult.filesUpdated,
      pushed: pushResult.filesUpdated,
      conflicts: [...pullResult.conflicts, ...pushResult.conflicts]
    }
  }

  /**
   * Process a remote file during pull
   */
  private async processRemoteFile(
    remoteName: string,
    result: SyncResult
  ): Promise<void> {
    const remotePath = `${this.userId}/${remoteName}`
    const localPath = remoteToLocalPath(remotePath, this.plugin.settings.vaultFolder, this.userId)

    // Check if local file exists
    const localFile = this.plugin.app.vault.getAbstractFileByPath(localPath)

    if (!localFile) {
      // New file - download
      await this.downloadFile(remotePath, localPath)
      result.filesUpdated++
      this.log(`Downloaded new file: ${localPath}`)
    } else if (localFile instanceof TFile) {
      // Existing file - check for changes
      const localContent = await this.plugin.app.vault.read(localFile)
      const localHash = await hashContent(localContent)
      const remoteContent = await this.downloadContent(remotePath)
      const remoteHash = await hashContent(remoteContent)

      if (localHash !== remoteHash) {
        // Check for conflict
        const baseHash = this.localManifest.files[localPath]?.hash

        if (!baseHash) {
          // No base hash - we don't know which is newer
          // Treat as conflict to let user decide (safer than assuming remote is correct)
          result.conflicts.push({
            filePath: localPath,
            localContent,
            remoteContent,
            baseContent: null
          })
          this.log(`Conflict (no base): ${localPath}`)
        } else if (baseHash !== localHash && baseHash !== remoteHash) {
          // Both changed since last sync - conflict
          result.conflicts.push({
            filePath: localPath,
            localContent,
            remoteContent,
            baseContent: null
          })
          this.log(`Conflict (both changed): ${localPath}`)
        } else if (baseHash === localHash) {
          // Only remote changed, local unchanged - safe to pull
          await this.plugin.app.vault.modify(localFile, remoteContent)
          this.localManifest.files[localPath] = {
            hash: remoteHash,
            last_modified: new Date().toISOString(),
            last_synced: new Date().toISOString(),
            sync_status: 'synced'
          }
          result.filesUpdated++
          this.log(`Updated from remote: ${localPath}`)
        }
        // If baseHash === remoteHash (only local changed), don't overwrite - push will handle it
      }
    }
  }

  /**
   * Process a local file during push
   */
  private async processLocalFile(
    file: TFile,
    result: SyncResult
  ): Promise<void> {
    const content = await this.plugin.app.vault.read(file)
    const hash = await hashContent(content)
    const lastKnownHash = this.localManifest.files[file.path]?.hash

    if (hash !== lastKnownHash) {
      // File changed locally - push
      const remotePath = localToRemotePath(file.path, this.plugin.settings.vaultFolder, this.userId)
      await this.uploadFile(remotePath, content)

      this.localManifest.files[file.path] = {
        hash,
        last_modified: new Date().toISOString(),
        last_synced: new Date().toISOString(),
        sync_status: 'synced'
      }

      result.filesUpdated++
      this.log(`Pushed: ${file.path}`)
    }
  }

  /**
   * Download a file from remote storage
   */
  private async downloadFile(remotePath: string, localPath: string): Promise<void> {
    const content = await this.downloadContent(remotePath)

    // Ensure folder hierarchy exists
    await this.ensureFolderExists(getParentFolder(localPath))

    // Check if file already exists
    const existingFile = this.plugin.app.vault.getAbstractFileByPath(localPath)
    if (existingFile instanceof TFile) {
      await this.plugin.app.vault.modify(existingFile, content)
    } else {
      try {
        await this.plugin.app.vault.create(localPath, content)
      } catch (e) {
        // Handle race condition - file was created between check and create
        if (e instanceof Error && e.message.includes('already exists')) {
          const file = this.plugin.app.vault.getAbstractFileByPath(localPath)
          if (file instanceof TFile) {
            await this.plugin.app.vault.modify(file, content)
          }
        } else {
          throw e
        }
      }
    }

    // Update manifest
    this.localManifest.files[localPath] = {
      hash: await hashContent(content),
      last_modified: new Date().toISOString(),
      last_synced: new Date().toISOString(),
      sync_status: 'synced'
    }
  }

  /**
   * Download content from remote storage
   */
  private async downloadContent(remotePath: string): Promise<string> {
    const { data, error } = await this.supabase.storage
      .from('atol-revisions')
      .download(remotePath)

    if (error) throw error
    if (!data) throw new Error('No data received')

    return await data.text()
  }

  /**
   * Upload content to remote storage
   */
  private async uploadFile(remotePath: string, content: string): Promise<void> {
    const { error } = await this.supabase.storage
      .from('atol-revisions')
      .upload(remotePath, content, {
        upsert: true,
        contentType: 'text/markdown'
      })

    if (error) throw error
  }

  /**
   * Load the local sync manifest
   */
  private async loadLocalManifest(): Promise<void> {
    const manifestPath = `${this.plugin.settings.vaultFolder}/.atol/sync-manifest.json`
    const file = this.plugin.app.vault.getAbstractFileByPath(manifestPath)

    if (file instanceof TFile) {
      try {
        const content = await this.plugin.app.vault.read(file)
        this.localManifest = JSON.parse(content)
      } catch {
        this.log('Failed to parse manifest, using default')
        this.localManifest = { version: '1.0', files: {} }
      }
    }
  }

  /**
   * Save the local sync manifest
   */
  private async saveLocalManifest(): Promise<void> {
    const manifestPath = `${this.plugin.settings.vaultFolder}/.atol/sync-manifest.json`
    const content = JSON.stringify(this.localManifest, null, 2)

    const file = this.plugin.app.vault.getAbstractFileByPath(manifestPath)
    if (file instanceof TFile) {
      await this.plugin.app.vault.modify(file, content)
    } else {
      // Ensure .atol folder exists
      const folderPath = `${this.plugin.settings.vaultFolder}/.atol`
      await this.ensureFolderExists(folderPath)
      try {
        await this.plugin.app.vault.create(manifestPath, content)
      } catch (e) {
        // Handle race condition
        if (e instanceof Error && e.message.includes('already exists')) {
          const existingFile = this.plugin.app.vault.getAbstractFileByPath(manifestPath)
          if (existingFile instanceof TFile) {
            await this.plugin.app.vault.modify(existingFile, content)
          }
        } else {
          throw e
        }
      }
    }
  }

  /**
   * Recursively ensure a folder path exists
   */
  private async ensureFolderExists(folderPath: string | null): Promise<void> {
    if (!folderPath) return

    const existing = this.plugin.app.vault.getAbstractFileByPath(folderPath)
    if (existing) return // Already exists

    // Ensure parent exists first
    const parent = getParentFolder(folderPath)
    if (parent) {
      await this.ensureFolderExists(parent)
    }

    // Now create this folder
    try {
      await this.plugin.app.vault.createFolder(folderPath)
    } catch (e) {
      // Ignore "already exists" errors (race condition)
      if (!(e instanceof Error && e.message.includes('already exists'))) {
        throw e
      }
    }
  }

  /**
   * Log helper (respects debug setting)
   */
  private log(...args: unknown[]): void {
    if (this.plugin.settings.enableDebugLogging) {
      console.log('[ATOL Sync]', ...args)
    }
  }
}

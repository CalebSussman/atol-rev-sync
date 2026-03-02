/**
 * ATOL Revision Sync - Settings Tab
 * v1.2.0 - Added sync buttons and auto-polling
 */

import { App, Notice, PluginSettingTab, Setting } from 'obsidian'
import type ATOLSyncPlugin from '../main'

export class ATOLSyncSettingTab extends PluginSettingTab {
  plugin: ATOLSyncPlugin

  constructor(app: App, plugin: ATOLSyncPlugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  display(): void {
    const { containerEl } = this
    containerEl.empty()

    containerEl.createEl('h2', { text: 'ATOL Revision Sync Settings' })

    // ============================================================
    // Quick Actions Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Quick Actions' })

    new Setting(containerEl)
      .setName('Sync Now')
      .setDesc('Pull latest changes from ATOL and push local changes')
      .addButton(button => button
        .setButtonText('Full Sync')
        .setCta()
        .onClick(async () => {
          await this.plugin.fullSync()
        }))
      .addButton(button => button
        .setButtonText('Pull')
        .onClick(async () => {
          await this.plugin.pullChanges()
        }))
      .addButton(button => button
        .setButtonText('Push')
        .onClick(async () => {
          await this.plugin.pushChanges()
        }))

    // ============================================================
    // Connection Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Connection' })

    new Setting(containerEl)
      .setName('Supabase URL')
      .setDesc('Your ATOL Supabase project URL')
      .addText(text => text
        .setPlaceholder('https://xxx.supabase.co')
        .setValue(this.plugin.settings.supabaseUrl)
        .onChange(async (value) => {
          this.plugin.settings.supabaseUrl = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Supabase Anon Key')
      .setDesc('Your Supabase anonymous key')
      .addText(text => text
        .setPlaceholder('eyJ...')
        .setValue(this.plugin.settings.supabaseAnonKey)
        .onChange(async (value) => {
          this.plugin.settings.supabaseAnonKey = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Email')
      .setDesc('Your ATOL account email')
      .addText(text => text
        .setPlaceholder('you@example.com')
        .setValue(this.plugin.settings.userEmail)
        .onChange(async (value) => {
          this.plugin.settings.userEmail = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Password')
      .setDesc('Your ATOL account password')
      .addText(text => {
        text.inputEl.type = 'password'
        text
          .setPlaceholder('********')
          .setValue(this.plugin.settings.userPassword)
          .onChange(async (value) => {
            this.plugin.settings.userPassword = value
            await this.plugin.saveSettings()
          })
      })

    new Setting(containerEl)
      .setName('Test Connection')
      .setDesc('Verify your credentials work')
      .addButton(button => button
        .setButtonText('Test')
        .onClick(async () => {
          const result = await this.plugin.testConnection()
          new Notice(result ? 'Connection successful!' : 'Connection failed')
        }))

    // ============================================================
    // Sync Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Sync Behavior' })

    new Setting(containerEl)
      .setName('Vault Folder')
      .setDesc('Folder in your vault for ATOL revisions')
      .addText(text => text
        .setPlaceholder('ATOL-Revisions')
        .setValue(this.plugin.settings.vaultFolder)
        .onChange(async (value) => {
          this.plugin.settings.vaultFolder = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Sync on App Open')
      .setDesc('Pull changes when Obsidian opens')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.autoSyncOnOpen)
        .onChange(async (value) => {
          this.plugin.settings.autoSyncOnOpen = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Sync on File Save')
      .setDesc('Push changes when you save a file')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.autoSyncOnSave)
        .onChange(async (value) => {
          this.plugin.settings.autoSyncOnSave = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Sync on App Close')
      .setDesc('Push changes when Obsidian closes')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.autoSyncOnClose)
        .onChange(async (value) => {
          this.plugin.settings.autoSyncOnClose = value
          await this.plugin.saveSettings()
        }))

    new Setting(containerEl)
      .setName('Sync Debounce (ms)')
      .setDesc('Wait time before auto-syncing after changes')
      .addText(text => text
        .setPlaceholder('2000')
        .setValue(String(this.plugin.settings.syncDebounceMs))
        .onChange(async (value) => {
          const num = parseInt(value, 10)
          if (!isNaN(num) && num >= 0) {
            this.plugin.settings.syncDebounceMs = num
            await this.plugin.saveSettings()
          }
        }))

    // ============================================================
    // Auto-Polling Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Auto-Polling' })

    new Setting(containerEl)
      .setName('Enable Auto-Polling')
      .setDesc('Automatically check for new changes from ATOL')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enableAutoPolling)
        .onChange(async (value) => {
          this.plugin.settings.enableAutoPolling = value
          await this.plugin.saveSettings()
          this.plugin.restartPolling()
        }))

    new Setting(containerEl)
      .setName('Polling Interval (seconds)')
      .setDesc('How often to check for changes (minimum 10 seconds)')
      .addText(text => text
        .setPlaceholder('30')
        .setValue(String(this.plugin.settings.pollingIntervalSeconds))
        .onChange(async (value) => {
          const num = parseInt(value, 10)
          if (!isNaN(num) && num >= 10) {
            this.plugin.settings.pollingIntervalSeconds = num
            await this.plugin.saveSettings()
            this.plugin.restartPolling()
          }
        }))

    // ============================================================
    // Conflict Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Conflict Handling' })

    new Setting(containerEl)
      .setName('Default Resolution')
      .setDesc('How to handle conflicts by default')
      .addDropdown(dropdown => dropdown
        .addOption('ask', 'Ask me each time')
        .addOption('atol', 'Prefer ATOL version')
        .addOption('obsidian', 'Prefer Obsidian version')
        .setValue(this.plugin.settings.defaultConflictResolution)
        .onChange(async (value) => {
          this.plugin.settings.defaultConflictResolution = value as 'ask' | 'atol' | 'obsidian'
          await this.plugin.saveSettings()
        }))

    // ============================================================
    // Advanced Section
    // ============================================================
    containerEl.createEl('h3', { text: 'Advanced' })

    new Setting(containerEl)
      .setName('Debug Logging')
      .setDesc('Enable detailed logging to console')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enableDebugLogging)
        .onChange(async (value) => {
          this.plugin.settings.enableDebugLogging = value
          await this.plugin.saveSettings()
        }))
  }
}

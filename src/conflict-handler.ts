/**
 * ATOL Revision Sync - Conflict Handler
 *
 * Modal dialog for resolving sync conflicts
 */

import { App, Modal, ButtonComponent, Notice, TFile } from 'obsidian'
import type ATOLSyncPlugin from '../main'
import type { ConflictInfo } from './types'

export class ConflictModal extends Modal {
  private conflicts: ConflictInfo[]
  private plugin: ATOLSyncPlugin

  constructor(app: App, conflicts: ConflictInfo[], plugin: ATOLSyncPlugin) {
    super(app)
    this.conflicts = conflicts
    this.plugin = plugin
  }

  onOpen(): void {
    const { contentEl } = this
    contentEl.empty()
    contentEl.addClass('atol-conflict-modal')

    contentEl.createEl('h2', { text: 'Sync Conflicts Detected' })
    contentEl.createEl('p', {
      text: `${this.conflicts.length} file(s) have conflicting changes. Choose how to resolve:`
    })

    // Render each conflict
    for (const conflict of this.conflicts) {
      this.renderConflictItem(contentEl, conflict)
    }

    // Global actions
    const globalDiv = contentEl.createDiv({ cls: 'atol-conflict-global' })
    globalDiv.style.marginTop = '20px'
    globalDiv.style.paddingTop = '10px'
    globalDiv.style.borderTop = '1px solid var(--background-modifier-border)'

    new ButtonComponent(globalDiv)
      .setButtonText('Keep All Local')
      .onClick(async () => {
        for (const conflict of this.conflicts) {
          await this.resolveConflict(conflict, 'local')
        }
        this.close()
      })

    new ButtonComponent(globalDiv)
      .setButtonText('Keep All Remote')
      .setClass('mod-warning')
      .onClick(async () => {
        for (const conflict of this.conflicts) {
          await this.resolveConflict(conflict, 'remote')
        }
        this.close()
      })
  }

  private renderConflictItem(container: HTMLElement, conflict: ConflictInfo): void {
    const conflictDiv = container.createDiv({ cls: 'atol-conflict-item' })
    conflictDiv.style.marginBottom = '15px'
    conflictDiv.style.padding = '10px'
    conflictDiv.style.border = '1px solid var(--background-modifier-border)'
    conflictDiv.style.borderRadius = '5px'

    conflictDiv.createEl('h4', {
      text: conflict.filePath,
      attr: { style: 'margin: 0 0 10px 0; font-family: monospace;' }
    })

    const buttonContainer = conflictDiv.createDiv({ cls: 'atol-conflict-buttons' })
    buttonContainer.style.display = 'flex'
    buttonContainer.style.gap = '8px'

    new ButtonComponent(buttonContainer)
      .setButtonText('Keep Local')
      .onClick(async () => {
        await this.resolveConflict(conflict, 'local')
      })

    new ButtonComponent(buttonContainer)
      .setButtonText('Keep Remote')
      .setClass('mod-warning')
      .onClick(async () => {
        await this.resolveConflict(conflict, 'remote')
      })

    new ButtonComponent(buttonContainer)
      .setButtonText('View Diff')
      .onClick(() => {
        this.showDiff(conflict)
      })
  }

  private async resolveConflict(
    conflict: ConflictInfo,
    resolution: 'local' | 'remote'
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(conflict.filePath)

    if (resolution === 'remote' && file instanceof TFile) {
      await this.app.vault.modify(file, conflict.remoteContent)
    }
    // If 'local', no change needed - just push

    await this.plugin.pushChanges()

    // Remove from conflicts list
    const index = this.conflicts.indexOf(conflict)
    if (index > -1) {
      this.conflicts.splice(index, 1)
    }

    if (this.conflicts.length === 0) {
      this.close()
      new Notice('All conflicts resolved')
    } else {
      // Refresh the modal
      this.onOpen()
    }
  }

  private showDiff(conflict: ConflictInfo): void {
    new DiffModal(this.app, conflict).open()
  }

  onClose(): void {
    this.contentEl.empty()
  }
}

/**
 * Modal for viewing diff between local and remote versions
 */
class DiffModal extends Modal {
  private conflict: ConflictInfo

  constructor(app: App, conflict: ConflictInfo) {
    super(app)
    this.conflict = conflict
  }

  onOpen(): void {
    const { contentEl } = this
    contentEl.empty()
    contentEl.addClass('atol-diff-modal')

    contentEl.createEl('h2', { text: `Diff: ${this.conflict.filePath}` })

    const container = contentEl.createDiv({ cls: 'atol-diff-container' })
    container.style.display = 'grid'
    container.style.gridTemplateColumns = '1fr 1fr'
    container.style.gap = '10px'
    container.style.maxHeight = '60vh'
    container.style.overflow = 'auto'

    // Local version
    const localDiv = container.createDiv({ cls: 'atol-diff-local' })
    localDiv.createEl('h3', { text: 'Local (Obsidian)' })
    const localPre = localDiv.createEl('pre')
    localPre.style.whiteSpace = 'pre-wrap'
    localPre.style.fontFamily = 'monospace'
    localPre.style.fontSize = '12px'
    localPre.style.backgroundColor = 'var(--background-secondary)'
    localPre.style.padding = '10px'
    localPre.style.borderRadius = '5px'
    localPre.style.maxHeight = '400px'
    localPre.style.overflow = 'auto'
    localPre.textContent = this.conflict.localContent

    // Remote version
    const remoteDiv = container.createDiv({ cls: 'atol-diff-remote' })
    remoteDiv.createEl('h3', { text: 'Remote (ATOL)' })
    const remotePre = remoteDiv.createEl('pre')
    remotePre.style.whiteSpace = 'pre-wrap'
    remotePre.style.fontFamily = 'monospace'
    remotePre.style.fontSize = '12px'
    remotePre.style.backgroundColor = 'var(--background-secondary)'
    remotePre.style.padding = '10px'
    remotePre.style.borderRadius = '5px'
    remotePre.style.maxHeight = '400px'
    remotePre.style.overflow = 'auto'
    remotePre.textContent = this.conflict.remoteContent

    // Close button
    const closeBtn = contentEl.createDiv({ cls: 'atol-diff-close' })
    closeBtn.style.marginTop = '15px'
    closeBtn.style.textAlign = 'right'

    new ButtonComponent(closeBtn)
      .setButtonText('Close')
      .onClick(() => this.close())
  }

  onClose(): void {
    this.contentEl.empty()
  }
}

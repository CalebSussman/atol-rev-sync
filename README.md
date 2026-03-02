# ATOL Revision Sync

Synchronizes ATOL revision files with your Obsidian vault via Supabase Storage.

## Installation

### Manual Installation
1. Download the latest release from GitHub
2. Extract to your vault's `.obsidian/plugins/atol-revision-sync/` folder
3. Reload Obsidian
4. Enable the plugin in Settings > Community Plugins

## Setup

1. Open Settings > ATOL Revision Sync
2. Enter your Supabase URL and Anon Key (from ATOL settings)
3. Enter your ATOL account email and password
4. Click "Test Connection" to verify
5. Configure your preferred sync settings

## Usage

### Automatic Sync
- Files are automatically pulled when Obsidian opens
- Files are automatically pushed when you save
- Files are automatically pushed when Obsidian closes

### Manual Sync
- Click the sync icon in the ribbon
- Use Command Palette: "ATOL Sync: Full sync"
- Use Command Palette: "ATOL Sync: Pull changes"
- Use Command Palette: "ATOL Sync: Push changes"

### Conflict Resolution
When conflicts are detected, you'll be prompted to choose:
- Keep Local: Use your Obsidian version
- Keep Remote: Use the ATOL version
- View Diff: See both versions side-by-side

## Folder Structure

Files are organized to match ATOL's hierarchy:
```
ATOL-Revisions/
├── A/P/D/02/APD-02.19.md
├── W/D/V/12/WDV-12.03.md
└── .atol/
    └── sync-manifest.json
```

## Troubleshooting

### "Connection failed"
- Verify your Supabase URL and Anon Key
- Check your email and password
- Ensure you have an active ATOL account

### Files not syncing
- Check if auto-sync is enabled in settings
- Try manual sync from Command Palette
- Check Obsidian developer console for errors

### Conflicts appearing repeatedly
- This may indicate both ATOL and Obsidian are being edited simultaneously
- Try to edit in one place at a time
- Use "Keep All Local" or "Keep All Remote" to reset

## Development

```bash
# Install dependencies
npm install

# Build for development (watch mode)
npm run dev

# Build for production
npm run build
```

## License

MIT

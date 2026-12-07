# Community Plugins & Presets Guide

Haven Community Edition (Haven CE) is built with a modular architecture that separates the core document platform from domain-specific features and templates.

This guide explains how to:
1. Develop an independent Plugin using `@haven/plugin-sdk`.
2. Package and distribute offline `.tgz` plugin archives.
3. Create, export, and share Community Presets (`.preset.json`).

---

## 1. Overview of Extension Types

Haven distinguishes between two types of packages:

* **Plugins (`.tgz` archives):** Contain executable TypeScript/JavaScript code, backend NestJS providers, frontend React UI slots, database migrations, and a `haven-plugin.json` manifest. Plugins are compiled directly into Haven during build time.
* **Presets (`.preset.json` files):** Pure data configuration packs (`trieut-preset-pack` format) defining workspace folder structures, approval workflow stages, lifecycle states, and metadata fields. Presets never contain executable code and can be imported/exported directly through the Web UI.

---

## 2. Developing a Community Plugin

### Step 1: Plugin Structure
A typical plugin has the following layout in its source directory:

```text
my-haven-plugin/
â”œâ”€â”€ haven-plugin.json      # [Required] Plugin manifest
â”œâ”€â”€ backend/               # Backend logic
â”‚   â””â”€â”€ index.ts           # Exports a NestJS module or provider
â”œâ”€â”€ frontend/              # Frontend UI components
â”‚   â””â”€â”€ index.tsx          # Exports React components for UI slots
â””â”€â”€ README.md              # Documentation
```

### Step 2: The `haven-plugin.json` Manifest
Every plugin requires a manifest declaring its identity, compatibility, entrypoints, and requested hooks/slots:

```json
{
  "formatVersion": 1,
  "id": "my-watermark-tool",
  "version": "1.0.0",
  "name": "PDF Watermark Tool",
  "author": "Your Name / Organization",
  "license": "MIT",
  "description": "Applies security watermarks to downloaded PDF files.",
  "havenPluginApi": "1.0.0",
  "compatibility": {
    "haven": "^1.0.0"
  },
  "entrypoints": {
    "backend": "backend/index.ts",
    "frontend": "frontend/index.tsx"
  },
  "permissions": ["files:read"],
  "modules": [
    {
      "key": "watermark",
      "title": "Watermark Module",
      "description": "Enables PDF watermarking in project workspaces"
    }
  ],
  "sourceFiles": [
    { "path": "backend/index.ts", "targets": ["backend"] },
    { "path": "frontend/index.tsx", "targets": ["frontend"] }
  ]
}
```

### Step 3: Packaging as Offline `.tgz`
Haven plugins are distributed as self-contained `.tgz` archives that do not require an internet connection or external npm registry during installation.

To package your plugin:
```bash
npm run plugin -- pack ./my-haven-plugin ./haven-plugin-my-watermark-tool-1.0.0.tgz
```

This command generates integrity SHA-256 hashes for all included files, validates the manifest schema, and produces the archive.

---

## 3. Installing and Testing Plugins Locally

Haven's plugin installer operates strictly on local archives and generates registrations into isolated `src/generated/` directories without touching core source files.

```bash
# 1. Validate the archive structure and manifest schema
npm run plugin -- validate ./haven-plugin-my-watermark-tool-1.0.0.tgz

# 2. Perform a dry run to inspect changes
npm run plugin -- dry-run ./haven-plugin-my-watermark-tool-1.0.0.tgz

# 3. Install the plugin into the Haven source tree
npm run plugin -- install ./haven-plugin-my-watermark-tool-1.0.0.tgz

# 4. Verify integrity and collision checks
npm run plugin:verify

# 5. Compile Haven with the new plugin included
npm run build
```

To remove a plugin:
```bash
npm run plugin -- remove my-watermark-tool
npm run build
```

---

## 4. Developing & Sharing Community Presets

Presets customize how a Workspace behaves: folder taxonomy, approval stages, metadata schemas, and which enabled modules appear in the sidebar.

### How to Create & Export a Preset:
1. Log into Haven as an administrator (`super_admin` or `admin`).
2. Navigate to **Admin Center âž” Presets** (or open **Preset Builder**).
3. Configure your custom workflow, folder hierarchy, and enabled modules.
4. Click **Export Preset** to download your template as a `.preset.json` file.

### How to Share a Preset:
* Commit your `.preset.json` file to GitHub or share it directly.
* Other Haven users can import it by going to **Preset Builder âž” Import Preset**, selecting your file, and clicking **Publish**.
* If a preset references an optional plugin module that is not installed on the destination server, Haven safely displays a notice without interrupting workspace operations.

---

## 5. Publishing to the Community

1. **Host on GitHub:** Create a public repository for your plugin (e.g. `github.com/your-org/haven-plugin-watermark`).
2. **Release `.tgz`:** Attach your compiled `.tgz` archive to the GitHub Release.
3. **Submit to Awesome-Haven:** Submit a Pull Request to Haven's repository adding your plugin to the community directory.

---

## 6. Licensing & Independence

Haven CE is AGPL-3.0-only. The standalone plugin contracts retain Apache-2.0, but there is no blanket proprietary-plugin or linking exception. Review the actual integration and third-party obligations in the [plugin licensing guide](LICENSE_EXCEPTION.md) before distributing extensions.

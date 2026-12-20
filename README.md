# KisCalc

Customizable desktop calculator built with Electron, HTML, CSS and JavaScript.

## Requirements

- Windows 10/11
- Node.js (LTS recommended)
- npm

## Run in development

Open CMD or PowerShell in this folder:

```bash
npm install
npm start
```

## Build Windows installers

```bash
npm run build
```

Build output will be created in `release/`:
- NSIS installer (`.exe`)
- Portable executable (`.exe`)

## Features in this starter version

- Basic arithmetic, percentages and keyboard input
- Calculation history saved locally
- Dark Purple, Midnight Blue and Clean Light themes
- Accent color picker
- Click sounds toggle
- Electron window with context isolation and sandbox enabled

## Notes

This is the initial source-code package. The visual editor for button sizes, fonts and custom backgrounds is planned for a later version.

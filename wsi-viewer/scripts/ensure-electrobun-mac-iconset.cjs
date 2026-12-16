// Electrobun needs the PNG icon set from the Electron .icns file.
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const root = path.join(__dirname, '..')
const icns = path.join(root, 'build', 'icon.icns')
const iconset = path.join(root, 'build', 'icon.iconset')

if (process.platform === 'darwin') {
  if (!fs.existsSync(icns)) {
    console.error(`Missing ${icns}; cannot build Electrobun mac iconset.`)
    process.exit(1)
  }
  fs.rmSync(iconset, { recursive: true, force: true })
  execSync(`iconutil -c iconset "${icns}" -o "${iconset}"`, { stdio: 'inherit', cwd: root })
}

process.exit(0)

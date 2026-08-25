import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const zipName = 'delivery-tracker.zip';
const outputPath = path.join(rootDir, zipName);

console.log('📦 Creating release zip package...');

try {
  if (fs.existsSync(outputPath)) {
    fs.unlinkSync(outputPath);
  }

  // Execute zip excluding build binaries and node_modules
  const cmd = `zip -r ${zipName} . -x "node_modules/*" "client/node_modules/*" "client/dist/*" ".git/*" "*.db" "*.db-journal" "${zipName}"`;
  execSync(cmd, { cwd: rootDir, stdio: 'inherit' });

  const stats = fs.statSync(outputPath);
  console.log(`✅ Successfully created ${zipName} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
} catch (error) {
  console.error('❌ Failed to create zip package:', error.message);
  process.exit(1);
}

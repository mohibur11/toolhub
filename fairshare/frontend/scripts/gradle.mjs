// Run the Android project's Gradle wrapper on any OS: node scripts/gradle.mjs assembleRelease
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const android = join(dirname(fileURLToPath(import.meta.url)), '..', 'android');
const win = process.platform === 'win32';
// Windows runs .bat files only through the shell, so the path (which may contain spaces) is quoted.
const r = win
  ? spawnSync(`"${join(android, 'gradlew.bat')}"`, process.argv.slice(2), { cwd: android, stdio: 'inherit', shell: true })
  : spawnSync('./gradlew', process.argv.slice(2), { cwd: android, stdio: 'inherit' });
process.exit(r.status ?? 1);

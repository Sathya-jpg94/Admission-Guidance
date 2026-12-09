import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const ALLOWED_ROOT_FILES = [
  'index.html',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'server.ts',
  'metadata.json',
  '.env.example',
  '.gitignore',
] as const;

const ALLOWED_ROOT_DIRS = ['src', 'server', 'public'] as const;

const BLOCKED_SEGMENT_NAMES = new Set([
  'node_modules',
  'dist',
  '.git',
  '.aistudio',
  'data',
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
]);

const BLOCKED_EXTENSIONS = new Set(['.db', '.db-wal', '.db-shm', '.sqlite', '.sqlite3', '.pem', '.key']);

const LOCAL_README = `# ResearchPilot AI — College Admission Guidance Portal

Full-stack React + TypeScript + Tailwind CSS + Express + SQLite3 (WAL) + Hybrid RAG (BM25 + Dense Vector + RRF) + Real-Time Gemini AI admission guidance portal.

## Quick Local Setup

1. Install Node.js 20+ (https://nodejs.org/)
2. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`
3. Copy \`.env.example\` to \`.env\` and add your Gemini API key:
   \`\`\`bash
   cp .env.example .env
   \`\`\`
   Set \`GEMINI_API_KEY=your_key_here\` in \`.env\`.
4. Start the full-stack server (port 3000):
   \`\`\`bash
   npm run dev
   \`\`\`
5. Open \`http://localhost:3000\` in your browser.
   - The SQLite database (\`data/admissions.db\`) and all college, cutoff, scholarship, and RAG index records are initialized automatically on first run.

## Production Build

\`\`\`bash
npm run build
npm start
\`\`\`
`;

// Precompute standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosTimestamp(date: Date): { time: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { time, dosDate };
}

interface ZipEntryInput {
  archivePath: string;
  content: Buffer;
  mtime: Date;
}

function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.archivePath, 'utf8');
    const uncompressed = entry.content;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);
    const { time, dosDate } = getDosTimestamp(entry.mtime);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // DEFLATE
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // DEFLATE
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(localOffset, 42);

    centralParts.push(centralHeader, nameBuf);
    localOffset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function isSafeArchiveMember(resolvedPath: string, projectRoot: string, fileName: string): boolean {
  if (!resolvedPath.startsWith(projectRoot + path.sep)) return false;
  if (BLOCKED_SEGMENT_NAMES.has(fileName)) return false;
  if (fileName.startsWith('.env') && fileName !== '.env.example') return false;
  const ext = path.extname(fileName).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) return false;
  return true;
}

function collectDirectoryFiles(
  dirPath: string,
  projectRoot: string,
  entries: ZipEntryInput[],
  maxFiles = 500
): void {
  if (entries.length >= maxFiles) return;
  const dirents = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const dirent of dirents) {
    if (entries.length >= maxFiles) break;
    if (dirent.isSymbolicLink()) continue;

    const fullPath = path.resolve(dirPath, dirent.name);
    if (!isSafeArchiveMember(fullPath, projectRoot, dirent.name)) continue;

    if (dirent.isDirectory()) {
      collectDirectoryFiles(fullPath, projectRoot, entries, maxFiles);
    } else if (dirent.isFile()) {
      const stat = fs.statSync(fullPath);
      // Skip unexpectedly large binary blobs (> 10 MB)
      if (stat.size > 10 * 1024 * 1024) continue;
      const relPosix = path.relative(projectRoot, fullPath).split(path.sep).join('/');
      entries.push({
        archivePath: `researchpilot-ai/${relPosix}`,
        content: fs.readFileSync(fullPath),
        mtime: stat.mtime,
      });
    }
  }
}

export function buildProjectExportZip(projectRoot = process.cwd()): { buffer: Buffer; fileCount: number } {
  const normalizedRoot = path.resolve(projectRoot);
  const entries: ZipEntryInput[] = [];

  for (const fileName of ALLOWED_ROOT_FILES) {
    const fullPath = path.resolve(normalizedRoot, fileName);
    if (!isSafeArchiveMember(fullPath, normalizedRoot, fileName)) continue;
    if (!fs.existsSync(fullPath)) continue;
    const stat = fs.lstatSync(fullPath);
    if (stat.isSymbolicLink() || !stat.isFile()) continue;
    entries.push({
      archivePath: `researchpilot-ai/${fileName}`,
      content: fs.readFileSync(fullPath),
      mtime: stat.mtime,
    });
  }

  for (const dirName of ALLOWED_ROOT_DIRS) {
    const fullDir = path.resolve(normalizedRoot, dirName);
    if (!fullDir.startsWith(normalizedRoot + path.sep)) continue;
    if (!fs.existsSync(fullDir)) continue;
    const stat = fs.lstatSync(fullDir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) continue;
    collectDirectoryFiles(fullDir, normalizedRoot, entries);
  }

  // Include local setup README.md if not already present
  if (!entries.some((e) => e.archivePath === 'researchpilot-ai/README.md')) {
    entries.push({
      archivePath: 'researchpilot-ai/README.md',
      content: Buffer.from(LOCAL_README, 'utf8'),
      mtime: new Date(),
    });
  }

  entries.sort((a, b) => a.archivePath.localeCompare(b.archivePath));
  return {
    buffer: createZipBuffer(entries),
    fileCount: entries.length,
  };
}

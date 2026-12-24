import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

try {
  process.loadEnvFile('.env.test');
} catch {
  // .env.test optional when vars are exported.
}
try {
  process.loadEnvFile('.env');
} catch {
  // .env optional when vars are exported.
}

const dbName = process.env.E2E_DB || process.env.MONGODB_DB || 'music_bot_e2e';
if (dbName === 'music_bot') {
  console.error('Refusing to seed the real database.');
  process.exit(1);
}
process.env.MONGODB_DB = dbName;

const adminUser = process.env.ADMIN_USERNAME || 'e2e-admin';
const adminPass = process.env.ADMIN_PASSWORD || 'e2e-admin-pass';
const memberUser = process.env.E2E_USER_USERNAME || 'e2e-member';
const memberPass = process.env.E2E_USER_PASSWORD || 'e2e-member-pass';

const { getDb } = await import('../lib/db.ts');
const { hashPassword } = await import('../lib/passwords.ts');

const db = await getDb();
const users = db.collection('users');
const playlists = db.collection('playlists');
const downloads = db.collection('downloads');
const sessions = db.collection('sessions');

await Promise.all([
  users.deleteMany({}),
  playlists.deleteMany({}),
  downloads.deleteMany({}),
  sessions.deleteMany({}),
]);

const adminRes = await users.insertOne({
  username: adminUser,
  passwordHash: await hashPassword(adminPass),
  role: 'admin',
  disabled: false,
  createdAt: new Date(),
});
const memberRes = await users.insertOne({
  username: memberUser,
  passwordHash: await hashPassword(memberPass),
  role: 'user',
  disabled: false,
  createdAt: new Date(),
});

const adminId = adminRes.insertedId.toString();
const memberId = memberRes.insertedId.toString();

// p-admin: owned by admin (private). p-member: owned by member.
// p-shared: owned by admin but shared with member.
await playlists.insertMany([
  {
    applePlaylistId: 'p-admin',
    ownerId: adminId,
    source: 'created',
    createdAt: new Date(),
  },
  {
    applePlaylistId: 'p-member',
    ownerId: memberId,
    source: 'created',
    createdAt: new Date(),
  },
  {
    applePlaylistId: 'p-shared',
    ownerId: adminId,
    source: 'created',
    createdAt: new Date(),
    sharedWith: [memberId],
  },
]);

await downloads.insertMany([
  {
    jobId: 'job-admin',
    ownerId: adminId,
    url: 'https://music.apple.com/us/album/a/1',
    title: 'Admin Song',
    artist: 'Admin Artist',
    kind: 'song',
    state: 'Done',
    progress: 100,
    done: true,
    ok: true,
    message: 'Files are in /tmp/e2e-music',
    out_dir: '/tmp/e2e-music/Admin',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  },
  {
    jobId: 'job-member',
    ownerId: memberId,
    url: 'https://music.apple.com/us/album/b/2',
    title: 'Member Song',
    artist: 'Member Artist',
    kind: 'song',
    state: 'Done',
    progress: 100,
    done: true,
    ok: true,
    message: 'Files are in /tmp/e2e-music',
    out_dir: '/tmp/e2e-music/Member',
    createdAt: new Date('2026-01-02T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
  },
]);

const appleDir = '/tmp/e2e-apple';
fs.mkdirSync(appleDir, { recursive: true });
fs.writeFileSync(
  path.join(appleDir, 'cookies.txt'),
  [
    '# Netscape HTTP Cookie File',
    '.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\te2e-media-token',
    '',
  ].join('\n')
);
fs.rmSync(path.join(appleDir, 'apple-auth.json'), { force: true });

const musicDir = process.env.MUSIC_DIR || '/tmp/e2e-music';
fs.rmSync(musicDir, { recursive: true, force: true });
const trackDir = path.join(musicDir, 'Test Artist', 'Test Album');
fs.mkdirSync(trackDir, { recursive: true });
fs.writeFileSync(
  path.join(trackDir, 'Test Artist - Test Track.m4a'),
  'e2e-audio-bytes'
);

console.log(
  `Seeded ${dbName}: admin=${adminUser}, member=${memberUser}, playlists=3, downloads=2`
);
process.exit(0);

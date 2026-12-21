import process from 'node:process';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional if env vars are exported in the shell.
}

const username = String(process.env.ADMIN_USERNAME || '').trim();
const password = String(process.env.ADMIN_PASSWORD || '');

if (!username || password.length < 6) {
  console.error(
    'Set ADMIN_USERNAME and ADMIN_PASSWORD (6+ chars) in .env first.'
  );
  process.exit(1);
}

const { getDb } = await import('../lib/db.ts');
const { hashPassword } = await import('../lib/passwords.ts');

const db = await getDb();
const users = db.collection('users');
const passwordHash = await hashPassword(password);
const existing = await users.findOne({ username });

if (existing) {
  await users.updateOne(
    { _id: existing._id },
    { $set: { passwordHash, role: 'admin', disabled: false } }
  );
  console.log(`Updated admin user "${username}".`);
} else {
  await users.insertOne({
    username,
    passwordHash,
    role: 'admin',
    disabled: false,
    createdAt: new Date(),
  });
  console.log(`Created admin user "${username}".`);
}
process.exit(0);

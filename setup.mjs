import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
if (!existsSync('.env'))
  writeFileSync(
    '.env',
    'DB_PASSWORD=' +
      randomBytes(24).toString('hex') +
      '\nAPI_KEY=' +
      randomBytes(24).toString('hex') +
      '\n',
    { flag: 'wx', mode: 0o600 },
  );

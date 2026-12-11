import fs from 'node:fs';
import path from 'node:path';
import { restaurantConfigErrors } from '../lib/restaurant/config.mjs';

const projectRoot = process.cwd();
const envPath = path.join(projectRoot, '.env.local');
const envExamplePath = path.join(projectRoot, 'env.local.example');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const majorVersion = Number.parseInt(process.versions.node.split('.')[0], 10);
if (Number.isNaN(majorVersion) || majorVersion !== 24) {
  fail(`Node.js 24 is required. Current version: ${process.versions.node}`);
}

if (!process.env.npm_config_user_agent?.includes('pnpm')) {
  fail('Run this repo with pnpm so installs and scripts stay consistent.');
}

if (!fs.existsSync(envExamplePath)) {
  fail('Missing env.local.example. Restore the tracked template before continuing.');
}

// Shell/deployment settings take precedence over a local env file. Values are
// never printed. Native Node 24 dotenv parsing supports quotes and comments.
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
const errors = restaurantConfigErrors(process.env);
if (errors.length) fail(errors.join('\n'));
console.log('Doctor checks passed (configuration presence/format only; provider access is not tested)');

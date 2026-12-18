import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { readConfig } from './config.js';
import { openStore } from './store.js';
import { createLogin } from './login.js';
import { createRi } from './ri.js';
import { createApp } from './server.js';

let config;
try { config = readConfig(); } catch (e) { console.error(`The issuer can't start. ${e.message}`); process.exit(1); }
mkdirSync(dirname(config.dbPath), { recursive: true });
const store = openStore(config.dbPath), login = createLogin(config, store);
const server = createApp(config, { store, login, ri: createRi(config, login) });
server.listen(config.port, config.host, () => console.log(`The issuer is ready: ${config.publicUrl}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { store.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });

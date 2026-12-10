#!/usr/bin/env node
import { buildMockRi } from './app.js';

const PORT = Number(process.env.RI_MOCK_PORT ?? '4100');
const HOST = process.env.RI_MOCK_HOST ?? '0.0.0.0';

const app = buildMockRi({ logger: true });

app
  .listen({ port: PORT, host: HOST })
  .then(() => {
    app.log.info({ port: PORT, host: HOST }, 'mock RI listening');
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });

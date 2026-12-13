const app = require('./app');
const { testConnection, pool } = require('./db');
const { syncDatabase } = require('./questionnaire/sync');

const PORT = process.env.PORT || 5000;
const SHUTDOWN_TIMEOUT_MS = 10000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const startServer = async () => {
  // Retry the DB for ~30 s so a container restart order doesn't crash-loop the API
  let connected = false;
  for (let attempt = 1; attempt <= 10 && !connected; attempt++) {
    connected = await testConnection();
    if (!connected) await sleep(3000);
  }
  if (!connected) {
    console.error('Failed to connect to database, exiting');
    process.exit(1);
  }

  try {
    await syncDatabase();
  } catch (err) {
    console.error('Database migration/sync failed, exiting:', err);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`RelationSync API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  });
  // Keep-alive must outlive the proxy's idle timeout to avoid sporadic 502s
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Graceful shutdown: stop accepting, finish in-flight requests, close the DB pool
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down gracefully`);
    const force = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
    force.unref();
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

startServer();

/**
 * Development helper: starts an in-memory MongoDB, then the API against it.
 * Data is lost when the process stops — use MongoDB Atlas for real persistence.
 *
 *   npm run start:devdb
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const { spawn } = require('child_process');

async function main() {
  console.log('Starting in-memory MongoDB...');
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri('luykhnom');
  console.log(`MongoDB ready at ${uri}`);

  const child = spawn(process.execPath, ['dist/main.js'], {
    stdio: 'inherit',
    env: { ...process.env, MONGODB_URI: uri },
  });

  const shutdown = async () => {
    child.kill();
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  child.on('exit', (code) => {
    void mongod.stop().then(() => process.exit(code ?? 0));
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

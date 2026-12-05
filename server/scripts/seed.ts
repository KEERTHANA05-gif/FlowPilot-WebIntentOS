import mongoose from 'mongoose';
import { db } from '../config/db.ts';

async function runSeed() {
  console.log('[FlowPilot Seed] Initializing database connection...');
  const result = await db.reseedAll();
  const status = db.getStatus();
  console.log(`[FlowPilot Seed] Storage backend: ${status.persistenceLabel}`);
  console.log(
    `[FlowPilot Seed] Seeded ${result.users} demo users and ${result.transactions} realistic transactions.`
  );
  if (status.mongodbConnected) {
    await mongoose.disconnect();
  }
  process.exit(0);
}

runSeed().catch((err) => {
  console.error('[FlowPilot Seed] Failed:', err);
  process.exit(1);
});

/* Apply pending MongoDB schema migrations. Run: npm run migrate */
import '../env';
import mongoose from 'mongoose';
import { mongoUri } from '../env';
import { MIGRATIONS, runMigrations } from './migrations';

async function main() {
  const connection = await mongoose.createConnection(mongoUri(), { autoIndex: false, autoCreate: false }).asPromise();
  const ran = await runMigrations(connection, msg => console.log(msg));
  console.log(ran.length ? `Applied ${ran.length} migration(s).` : `Schema is up to date (${MIGRATIONS.length} migrations).`);
  await connection.close();
}

main().catch(error => { console.error(error); process.exit(1); });

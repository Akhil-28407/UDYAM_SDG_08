// Loaded first so every module sees variables from .env.
import * as dotenv from 'dotenv';
dotenv.config({ quiet: true } as dotenv.DotenvConfigOptions);

export const mongoUri = () => process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/udyam';

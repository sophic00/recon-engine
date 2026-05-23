import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

export interface Config {
  port: number;
  env: string;
  mongodbUri: string;
  defaultTimestampTolerance: number;
  defaultQuantityTolerance: number;
  defaultProximityWindow: number;
}

const config: Config = {
  port: parseInt(process.env.PORT || '3000', 10),
  env: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/recon_engine',
  
  // Default tolerances
  defaultTimestampTolerance: parseInt(process.env.TIMESTAMP_TOLERANCE_SECONDS || '300', 10),
  defaultQuantityTolerance: parseFloat(process.env.QUANTITY_TOLERANCE_PCT || '0.01'),
  defaultProximityWindow: parseInt(process.env.PROXIMITY_WINDOW_SECONDS || '3600', 10)
};

export default config;

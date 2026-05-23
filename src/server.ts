import app from './app';
import config from './config';
import { connectDB } from './db';

const startServer = async () => {
  try {
    // 1. Establish Database Connection
    console.log('Connecting to database...');
    await connectDB();

    // 2. Start Listening
    app.listen(config.port, () => {
      console.log(`===============================================`);
      console.log(`  KoinX Reconciliation Engine running...       `);
      console.log(`  Environment : ${config.env}                  `);
      console.log(`  Port        : ${config.port}                 `);
      console.log(`  Dashboard   : http://localhost:${config.port} `);
      console.log(`===============================================`);
    });
  } catch (error) {
    console.error('Critical failure starting server:', error);
    process.exit(1);
  }
};

startServer();

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import routes from './routes';

const app = express();

// Enable Cross-Origin Resource Sharing
app.use(cors());

// Log HTTP requests
app.use(morgan('dev'));

// Parse incoming JSON and URL-encoded payloads
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend dashboard assets from root /public folder relative to process.cwd()
app.use(express.static(path.join(process.cwd(), 'public')));

// Mount API and REST endpoints directly at root as specified
app.use('/', routes);

// Catch 404 and forward to error handler
app.use((req: Request, res: Response, next: NextFunction) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global error handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({
    error: 'Internal Server Error',
    message: err.message,
    details: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
});

export default app;

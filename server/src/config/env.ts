import path from 'node:path';
import dotenv from 'dotenv';

const isProduction = process.env.NODE_ENV === 'production';

// In development the project's .env wins over unrelated shell variables (for example a host-set PORT).
// In production the hosting platform's variables win over any leftover .env file.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: !isProduction });

export const env = {
  // "0.0.0.0" accepts connections from outside the machine (needed on a hosting platform).
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'quizora-dev-secret-change-me',
  clientUrl: process.env.CLIENT_URL || 'http://127.0.0.1:5173',
  publicUrl: process.env.PUBLIC_URL || 'http://127.0.0.1:4000',
  uploadDir: process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.resolve(__dirname, '../../uploads'),
  clientDist: path.resolve(__dirname, '../../../client/dist'),
  nodeEnv: process.env.NODE_ENV || 'development',
};

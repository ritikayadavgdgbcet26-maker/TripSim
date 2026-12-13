import 'dotenv/config';
import { createApiApp } from './app.ts';

const app = createApiApp({ isProd: true });

export default app;

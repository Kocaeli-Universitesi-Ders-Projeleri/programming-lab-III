import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { env: { NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-not-for-production-use-0123456789', GOOGLE_APPLICATION_CREDENTIALS: '', GOOGLE_VISION_CREDENTIALS_JSON: '', GOOGLE_VISION_OCR_API_KEY: '', OCR_SPACE_API_KEY: '', GOOGLE_FORM_INCLUDE_DOCUMENT: 'false' } } });

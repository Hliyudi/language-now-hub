// Launch the actual Nest application against isolated Firebase emulators only.
const path = require('node:path');
const { createRequire } = require('node:module');
const backendRoot = path.resolve(__dirname, '../../../language-now-hub-backend');
const backendRequire = createRequire(path.join(backendRoot, 'package.json'));
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199';
process.env.GCLOUD_PROJECT_ID = 'demo-calendar-e2e';
process.env.GCLOUD_PROJECT = 'demo-calendar-e2e';
process.env.WEB_API_KEY = 'demo-api-key';
process.env.MAIL_ENABLED = 'false';
process.env.ALLOWED_ORIGINS = 'http://127.0.0.1:8381';
const admin = backendRequire('firebase-admin');
admin.initializeApp({ projectId: 'demo-calendar-e2e' });
const { createApp } = require(path.join(backendRoot, 'dist/create-app'));
createApp().then(app => app.listen(3101, '127.0.0.1')).catch(error => { console.error(error); process.exit(1); });

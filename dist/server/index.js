import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env, isGeminiConfigured, isMsg91Configured, isTwilioConfigured } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import farmerRoutes from './routes/farmerRoutes.js';
import centreRoutes from './routes/centreRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import slotRoutes from './routes/slotRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import operatorRoutes from './routes/operatorRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export function createApp() {
    const app = express();
    app.use(helmet({
        contentSecurityPolicy: false, // Allow Leaflet OpenStreetMap tiles & inline styles
    }));
    app.use(cors({
        origin: env.nodeEnv === 'production' ? env.appBaseUrl : true,
        credentials: true,
    }));
    app.use(express.json({ limit: '1mb' }));
    app.use(cookieParser());
    app.get('/api/health', (_req, res) => {
        res.json({
            status: 'ok',
            platform: 'FarmGain',
            demoMode: !isMsg91Configured() && !isTwilioConfigured(),
            smsProvider: env.smsProvider,
            geminiEnabled: isGeminiConfigured(),
            timestamp: new Date().toISOString(),
        });
    });
    app.use('/api/auth', authRoutes);
    app.use('/api/farmers', farmerRoutes);
    app.use('/api/centres', centreRoutes);
    app.use('/api/commodities', (req, res, next) => {
        req.url = `/commodities${req.url === '/' ? '' : req.url}`;
        centreRoutes(req, res, next);
    });
    app.use('/api/bookings', bookingRoutes);
    app.use('/api/slots', slotRoutes);
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/operator', operatorRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/ai', aiRoutes);
    // Production static SPA serving
    const clientDistDir = path.resolve(process.cwd(), 'dist/client');
    if (fs.existsSync(clientDistDir)) {
        app.use(express.static(clientDistDir));
        app.get('*', (req, res, next) => {
            if (req.path.startsWith('/api/')) {
                next();
                return;
            }
            res.sendFile(path.join(clientDistDir, 'index.html'));
        });
    }
    app.use((err, _req, res, _next) => {
        console.error('[ServerError]', err);
        res.status(500).json({ error: 'Internal FarmGain server error.' });
    });
    return app;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
    const app = createApp();
    app.listen(env.port, () => {
        console.log(`FarmGain API server running on http://localhost:${env.port} (${env.nodeEnv})`);
    });
}

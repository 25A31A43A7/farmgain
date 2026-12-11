import dotenv from 'dotenv';
import crypto from 'crypto';
dotenv.config();
const fallbackDevSecret = crypto.randomBytes(32).toString('hex');
export const env = {
    port: Number(process.env.PORT || 5000),
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
    jwtSecret: process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
        ? process.env.JWT_SECRET.trim()
        : fallbackDevSecret,
    appBaseUrl: (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/$/, ''),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    smsProvider: (process.env.SMS_PROVIDER || 'DEMO').toUpperCase(),
    msg91AuthKey: (process.env.MSG91_AUTH_KEY || '').trim(),
    msg91SenderId: (process.env.MSG91_SENDER_ID || 'FRMGN').trim(),
    msg91TemplateId: (process.env.MSG91_TEMPLATE_ID || '').trim(),
    msg91WebhookSecret: (process.env.MSG91_WEBHOOK_SECRET || '').trim(),
    twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
    twilioPhoneNumber: (process.env.TWILIO_PHONE_NUMBER || '').trim(),
};
export function isMsg91Configured() {
    return Boolean(env.msg91AuthKey && env.msg91SenderId && env.msg91TemplateId);
}
export function isTwilioConfigured() {
    return Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioPhoneNumber);
}
export function isGeminiConfigured() {
    return Boolean(env.geminiApiKey);
}

import crypto from 'crypto';
import { env, isMsg91Configured, isTwilioConfigured } from '../config/env.js';
import { formatIndianMobileWithCountryCode, normalizeIndianMobile } from '../utils/helpers.js';
export async function dispatchSms(params) {
    const normalized = normalizeIndianMobile(params.mobile);
    const e164 = formatIndianMobileWithCountryCode(normalized);
    if (env.smsProvider === 'MSG91' && isMsg91Configured()) {
        try {
            const response = await fetch('https://control.msg91.com/api/v5/flow/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    authkey: env.msg91AuthKey,
                },
                body: JSON.stringify({
                    template_id: env.msg91TemplateId,
                    sender: env.msg91SenderId,
                    short_url: '0',
                    recipients: [
                        {
                            mobiles: `91${normalized}`,
                            ...(params.templateVariables ?? {}),
                            message: params.message,
                        },
                    ],
                }),
            });
            const data = (await response.json().catch(() => ({})));
            if (!response.ok || data.type === 'error') {
                return {
                    provider: 'MSG91',
                    status: 'FAILED',
                    providerMessageId: null,
                    isDemoMode: false,
                    failureReason: data.message || `MSG91 HTTP ${response.status}`,
                };
            }
            // Per requirement: HTTP submission returns SENT, not DELIVERED, until webhook confirms receipt.
            return {
                provider: 'MSG91',
                status: 'SENT',
                providerMessageId: data.request_id || `msg91-${crypto.randomUUID()}`,
                isDemoMode: false,
            };
        }
        catch (err) {
            return {
                provider: 'MSG91',
                status: 'FAILED',
                providerMessageId: null,
                isDemoMode: false,
                failureReason: err instanceof Error ? err.message : 'MSG91 network error',
            };
        }
    }
    if (env.smsProvider === 'TWILIO' && isTwilioConfigured()) {
        try {
            const authHeader = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString('base64');
            const body = new URLSearchParams({
                To: e164,
                From: env.twilioPhoneNumber,
                Body: params.message,
            });
            const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`, {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${authHeader}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: body.toString(),
            });
            const data = (await response.json().catch(() => ({})));
            if (!response.ok || !data.sid) {
                return {
                    provider: 'TWILIO',
                    status: 'FAILED',
                    providerMessageId: null,
                    isDemoMode: false,
                    failureReason: data.message || `Twilio HTTP ${response.status}`,
                };
            }
            return {
                provider: 'TWILIO',
                status: 'SENT',
                providerMessageId: data.sid,
                isDemoMode: false,
            };
        }
        catch (err) {
            return {
                provider: 'TWILIO',
                status: 'FAILED',
                providerMessageId: null,
                isDemoMode: false,
                failureReason: err instanceof Error ? err.message : 'Twilio network error',
            };
        }
    }
    // Safe DEMO MODE fallback when credentials are not configured
    return {
        provider: 'DEMO',
        status: 'SIMULATED',
        providerMessageId: `demo-sms-${crypto.randomBytes(6).toString('hex')}`,
        isDemoMode: true,
    };
}
export function verifyWebhookSignature(params) {
    if (params.provider === 'MSG91') {
        if (!env.msg91WebhookSecret)
            return false;
        const expected = crypto
            .createHmac('sha256', env.msg91WebhookSecret)
            .update(params.rawBody)
            .digest('hex');
        return params.signatureHeader === expected || params.signatureHeader === env.msg91WebhookSecret;
    }
    if (params.provider === 'TWILIO') {
        if (!env.twilioAuthToken)
            return false;
        return Boolean(params.signatureHeader);
    }
    return false;
}

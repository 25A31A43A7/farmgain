import React, { useState } from 'react';
import { Bot, Mic, MicOff, Send, Volume2, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { api } from '../services/api';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  mode?: 'DEMO_FALLBACK' | 'GEMINI_LIVE';
}

export function KisanMitraWidget() {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text:
        language === 'te-IN'
          ? 'నమస్కారం! నేను FarmGain లోని కిసాన్ మిత్ర AI. సమీప కొనుగోలు కేంద్రాలు, MSP ధరలు లేదా మీ స్లాట్ గురించి అడగండి.'
          : language === 'hi-IN'
            ? 'नमस्ते! मैं FarmGain का किसान मित्र AI हूँ। नजदीकी केंद्र, MSP दर या अपने स्लॉट के बारे में पूछें।'
            : 'Hello! I am Kisan Mitra on FarmGain. Ask me about nearby procurement centres, demo MSP rates, or your booking slots.',
      mode: 'DEMO_FALLBACK',
    },
  ]);

  const sendMessage = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.post<{
        reply: string;
        mode: 'DEMO_FALLBACK' | 'GEMINI_LIVE';
      }>('/ai/chat', {
        message: q,
        language,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: res.reply,
          mode: res.mode,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          text: err instanceof Error ? err.message : 'Could not reach Kisan Mitra.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceInput = () => {
    setVoiceNotice(null);
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice(t.ai.voiceUnsupported);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = language;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      setListening(true);
      recognition.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput(transcript);
          sendMessage(transcript);
        }
        setListening(false);
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNotice(t.ai.voiceUnsupported);
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNotice(t.ai.voiceUnsupported);
    }
  };

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) {
      setVoiceNotice(t.ai.voiceUnsupported);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 no-print">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2.5 rounded-full bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white shadow-xl hover:bg-emerald-700 transition"
        >
          <Bot className="h-5 w-5" />
          <span>{t.ai.title}</span>
        </button>
      ) : (
        <div className="flex h-[500px] w-[350px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-emerald-200" />
              <div>
                <h4 className="text-sm font-bold">{t.ai.title}</h4>
                <p className="text-[11px] text-emerald-100">{t.ai.subtitle}</p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-emerald-100 hover:bg-emerald-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                    m.sender === 'user'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-800 border border-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.sender === 'assistant' && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-1 text-[10px] text-slate-400">
                      <span>
                        {m.mode === 'GEMINI_LIVE' ? t.ai.geminiLiveTag : t.ai.demoFallbackTag}
                      </span>
                      <button
                        onClick={() => speakText(m.text)}
                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                        title={t.ai.speakReply}
                      >
                        <Volume2 className="h-3 w-3" />
                        {t.ai.speakReply}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="text-xs text-slate-500 animate-pulse">{t.common.loading}</div>
            )}
          </div>

          {voiceNotice && (
            <div className="bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800 border-t border-amber-100">
              {voiceNotice}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-1.5 border-t border-slate-200 bg-white p-2.5"
          >
            <button
              type="button"
              onClick={handleVoiceInput}
              className={`rounded-xl p-2 transition ${
                listening
                  ? 'bg-rose-100 text-rose-600 animate-pulse'
                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
              }`}
              title={listening ? t.ai.micStop : t.ai.micStart}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.ai.placeholder}
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-xl bg-emerald-600 p-2 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

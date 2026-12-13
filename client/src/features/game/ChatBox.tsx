import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import type { ChatMessage } from '../../types/game';

export const CHAT_MAX = 200;

const timeOf = (at: number) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

interface Props {
  messages: ChatMessage[];
  myId: number;
  /** Trả về thông báo lỗi nếu gửi không được, null nếu thành công. */
  onSend: (text: string) => Promise<string | null>;
}

/** Khung chat trong ván. Nội dung tin hiển thị dạng văn bản thuần (React tự escape). */
export function ChatBox({ messages, myId, onSend }: Props) {
  const t = vi.game.chat;
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight; // cuộn xuống tin mới
  }, [messages.length]);

  const submit = async () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    const err = await onSend(value);
    setSending(false);
    setError(err);
    if (!err) setText('');
  };

  return (
    <div className="mt-3">
      <p className="mb-1 text-sm font-semibold text-stone-900">{t.title}</p>
      <div ref={box} className="h-24 space-y-1.5 overflow-y-auto rounded-lg border border-stone-200 bg-white p-2 text-sm">
        {messages.length === 0 && <p className="text-stone-400">{t.empty}</p>}
        {messages.map((m, i) => {
          const mine = m.from.id === myId;
          return (
            <div key={`${m.at}-${i}`} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <span className="text-[11px] text-stone-400">
                {mine ? t.me : m.from.username} · {timeOf(m.at)}
              </span>
              <span className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-2.5 py-1 ${mine ? 'bg-moss text-white' : 'bg-stone-100 text-stone-900'}`}>{m.text}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          value={text}
          maxLength={CHAT_MAX}
          placeholder={t.placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && submit()}
          className="h-9 min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none placeholder:text-stone-400 focus:border-moss focus:ring-1 focus:ring-moss"
        />
        <Button size="sm" onClick={submit} disabled={sending || !text.trim()} aria-label={t.send}>
          <Send size={14} />
          {t.send}
        </Button>
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span className="font-medium text-red-700">{error}</span>
        <span className={text.length >= CHAT_MAX ? 'text-red-700' : 'text-stone-400'}>
          {text.length}/{CHAT_MAX}
        </span>
      </div>
    </div>
  );
}

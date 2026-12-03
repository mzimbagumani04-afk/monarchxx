import { useEffect, useRef, type FormEvent } from 'react';
import { ArrowLeft, Ellipsis, Send, X } from 'lucide-react';
import MonarchLogo from '@/components/MonarchLogo';
import '@/components/chat-room.css';

export type RoomMessage = { id: string; sender_id: string; sender_name: string; body: string; created_at: string };

type ChatRoomScreenProps = {
  title: string;
  onlineCount: number;
  messages: RoomMessage[];
  userId: string;
  text: string;
  onTextChange: (value: string) => void;
  onSend: (event: FormEvent) => void;
  sending: boolean;
  notice: string;
  onDismissNotice: () => void;
  onBack: () => void;
  onOpenMenu: () => void;
  formatTime: (value: string) => string;
};

export default function ChatRoomScreen({ title, onlineCount, messages, userId, text, onTextChange, onSend, sending, notice, onDismissNotice, onBack, onOpenMenu, formatTime }: ChatRoomScreenProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  return <main className="chat-room-stage">
    <header className="chat-room-header">
      <button className="chat-room-icon" onClick={onBack} aria-label="Back"><ArrowLeft size={24} /></button>
      <div className="chat-room-brand"><MonarchLogo /></div>
      <div className="chat-room-title">
        <h1>{title}</h1>
        <p><span className="chat-room-live-dot" aria-hidden="true" />{onlineCount.toLocaleString()} Online Now</p>
      </div>
      <button className="chat-room-icon" onClick={onOpenMenu} aria-label="Channels and friends"><Ellipsis size={24} /></button>
    </header>

    <section className="chat-room-messages" ref={listRef} aria-live="polite">
      {messages.length === 0 && <div className="chat-room-empty">No messages in this channel yet. Start the conversation.</div>}
      {messages.map((message) => {
        const mine = message.sender_id === userId;
        return <article className={`chat-room-bubble ${mine ? 'mine' : 'theirs'}`} key={message.id}>
          <strong>{mine ? 'You' : message.sender_name}</strong>
          <p>{message.body}</p>
          <time>{formatTime(message.created_at)}</time>
        </article>;
      })}
    </section>

    {notice && <button className="chat-room-notice" onClick={onDismissNotice} role="status"><X size={14} /> {notice}</button>}

    <form className="chat-room-composer" onSubmit={onSend}>
      <input value={text} onChange={(event) => onTextChange(event.target.value)} placeholder="Type your message here..." maxLength={2000} disabled={!userId || sending} aria-label="Message" />
      <button type="submit" aria-label="Send message" disabled={!text.trim() || sending || !userId}><Send size={22} /></button>
    </form>
  </main>;
}

import { Globe, Mail, MessageCircle, MessageSquareText, type LucideIcon } from 'lucide-react';
import type { Channel } from '@/data/types';

export const CHANNEL: Record<Channel, { label: string; icon: LucideIcon }> = {
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  sms: { label: 'SMS', icon: MessageSquareText },
  email: { label: 'Email', icon: Mail },
  web_chat: { label: 'Website chat', icon: Globe },
};

export function ChannelBadge({ channel, iconOnly }: { channel: Channel; iconOnly?: boolean }) {
  const { label, icon: Icon } = CHANNEL[channel];
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary">
      <Icon className="size-3.5" aria-hidden />{iconOnly ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}

import ChatPage from '@/ChatPage';

type ChatsPageProps = {
  onBack: () => void;
  onOpenPlayerProfile?: (playerId: string) => void;
  onOpenPrivateChat?: (playerId: string) => void;
  privateFriendId?: string;
  onOpenRewards: () => void;
};

export default function ChatsPage({ onBack, onOpenPlayerProfile, onOpenPrivateChat, privateFriendId, onOpenRewards }: ChatsPageProps) {
  return <ChatPage onBack={onBack} onOpenPlayerProfile={onOpenPlayerProfile} onOpenPrivateChat={onOpenPrivateChat} privateFriendId={privateFriendId} onOpenRewards={onOpenRewards} />;
}

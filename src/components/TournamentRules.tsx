import { ShieldAlert } from 'lucide-react';

const rules = [
  'The leader or solo player must copy the room link assigned to their match. Admin is not responsible if the wrong room is chosen.',
  'Players must be in the game room at least 3 minutes before the tournament starts.',
  'No refunds. If a teammate leaves mid-match, the remaining player(s) must finish the match.',
  'All players must use their registered game tag in-game.',
  'Cheating, exploiting, or using unauthorized software results in immediate disqualification and ban.',
  'Players must have a stable internet connection. Lag or disconnection is the player’s responsibility.',
  'Only the designated leader may submit result screenshots.',
  'Verbal abuse or toxic behavior toward other players is not allowed.',
  'Players must join the correct room link. Joining the wrong room may result in a loss.',
  'Entry fees are non-refundable once the tournament has started.',
  'Admin decisions on results and disqualifications are final.',
  'Players must be ready and in the lobby before the match begins.',
  'Sharing room links with non-participants is prohibited.',
  'Clan tournaments are restricted to members of the entered clan. Team tournaments are restricted to members of the entered team.',
  'Sharing a clan or team tournament room link with a non-member can result in instant disqualification. Repeated sharing can result in a ban.',
  'If a non-member participates and the clan or team wins, the prize is forfeited and the prize funds are awarded to 2nd and 3rd place.',
];

export default function TournamentRules() {
  return <section className="tournament-rules-panel"><div className="tournament-rules-heading"><ShieldAlert size={21} /><div><span>OFFICIAL TOURNAMENT RULES</span><h2>Read before you enter</h2></div></div><ol>{rules.map((rule, index) => <li key={rule} className={index >= 13 ? 'group-rule' : undefined}>{rule}</li>)}</ol></section>;
}

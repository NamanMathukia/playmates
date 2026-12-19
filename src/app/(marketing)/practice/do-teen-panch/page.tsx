import { OfflinePanch } from '@/games/do-teen-panch/offline';
export const metadata = { title: 'Do Teen Panch practice' };
export default function PracticePage() {
  return (
    <div className="wrap section">
      <OfflinePanch />
    </div>
  );
}

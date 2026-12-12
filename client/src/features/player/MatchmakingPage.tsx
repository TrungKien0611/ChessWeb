import { useEffect, useState } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { vi } from '../../i18n/vi';
import { useWaitingRoom } from '../game/gameStore';
import { EngineMatchPanel } from './matchmaking/EngineMatchPanel';
import { PrivateRoomPanel } from './matchmaking/PrivateRoomPanel';
import { QuickMatchPanel } from './matchmaking/QuickMatchPanel';

type Tab = 'quick' | 'room' | 'engine';

export default function MatchmakingPage() {
  const t = vi.matchmaking;
  const [tab, setTab] = useState<Tab>('quick');
  const waiting = useWaitingRoom();
  // Phòng chờ được khôi phục sau F5: mở sẵn tab Phòng riêng để thấy mã phòng
  useEffect(() => {
    if (waiting) setTab('room');
  }, [waiting]);
  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <Tabs
        tabs={[
          { value: 'quick', label: t.tabs.quick },
          { value: 'room', label: t.tabs.room },
          { value: 'engine', label: t.tabs.engine },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="mt-6">
        {tab === 'quick' && <QuickMatchPanel />}
        {tab === 'room' && <PrivateRoomPanel />}
        {tab === 'engine' && <EngineMatchPanel />}
      </div>
    </>
  );
}

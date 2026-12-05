import { Trophy } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';

export default function TournamentsPage() {
  return (
    <>
      <PageHeader title={vi.tournaments.title} />
      <EmptyState icon={Trophy} title={vi.tournaments.comingSoon} description={vi.tournaments.desc} />
    </>
  );
}

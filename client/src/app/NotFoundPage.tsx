import { SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { vi } from '../i18n/vi';

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-5 px-4">
      <EmptyState icon={SearchX} title={vi.notFound.title} description={vi.notFound.desc} />
      <Link to="/">
        <Button>{vi.notFound.back}</Button>
      </Link>
    </div>
  );
}

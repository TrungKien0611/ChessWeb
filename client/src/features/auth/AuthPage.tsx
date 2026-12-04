import { AuthBoard } from './AuthBoard';
import { AuthCard } from './AuthCard';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  return (
    <main className="grid min-h-screen font-sans md:grid-cols-2">
      <section className="flex items-center justify-center bg-cream p-4 sm:p-8">
        <AuthCard mode={mode} />
      </section>
      <section className="hidden items-center justify-center bg-moss md:sticky md:top-0 md:flex md:h-screen md:self-start">
        <AuthBoard />
      </section>
    </main>
  );
}
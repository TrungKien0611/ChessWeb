import type { ReactNode } from 'react';
import { Card } from './Card';

interface Props {
  title: string;
  children: ReactNode;
  onClose?: () => void; // bỏ trống nếu hộp thoại bắt buộc phải chọn
}

export function Modal({ title, children, onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <Card className="w-full max-w-sm">
        <h2 className="mb-4 font-serif text-xl font-medium text-stone-900">{title}</h2>
        {children}
      </Card>
    </div>
  );
}

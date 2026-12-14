import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { getErrorMessage } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { vi } from '../../i18n/vi';

export const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export const selectClass = 'h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-500';

/** Thông báo thành công (xanh) hoặc lỗi (đỏ) sau một thao tác. */
export type Flash = { ok: boolean; text: string } | null;
export function FlashMessage({ flash }: { flash: Flash }) {
  if (!flash) return null;
  if (flash.ok) return <Notice>{flash.text}</Notice>;
  return <p className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{flash.text}</p>;
}

/** Trạng thái tải / lỗi dùng chung cho các trang admin; có dữ liệu thì hiển thị `children`. */
export function QueryState({ error, loading, hasData, onRetry, children }: { error: unknown; loading: boolean; hasData: boolean; onRetry: () => void; children: ReactNode }) {
  if (error)
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-red-200 bg-red-50 px-6 py-10 text-center">
        <p className="text-sm font-medium text-red-700">{getErrorMessage(error)}</p>
        <Button variant="outline" onClick={onRetry}>
          {vi.admin.retry}
        </Button>
      </div>
    );
  if (loading && !hasData) return <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>;
  return <div className={loading ? 'opacity-60 transition-opacity' : ''}>{children}</div>;
}

interface ConfirmProps {
  title: string;
  description: string;
  confirmLabel: string;
  withReason?: boolean; // bắt buộc nhập lý do
  danger?: boolean;
  onConfirm: (reason: string) => Promise<void>; // ném lỗi để hiển thị trong hộp thoại
  onClose: () => void;
}

/** Hộp thoại xác nhận, tùy chọn có ô nhập lý do. */
export function ConfirmDialog({ title, description, confirmLabel, withReason = false, danger = true, onConfirm, onClose }: ConfirmProps) {
  const t = vi.admin.dialog;
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (withReason && !reason.trim()) return setError(t.reasonRequired);
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={busy ? undefined : onClose}>
      <p className="text-sm text-stone-600">{description}</p>
      {withReason && (
        <label className="mt-4 block text-sm font-medium text-stone-700">
          {t.reason}
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            rows={3}
            placeholder={t.reasonPlaceholder}
            className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal outline-none focus:border-stone-500"
          />
        </label>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {vi.admin.cancel}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={submit}>
          {busy ? t.working : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

/** Giá trị chỉ đổi sau khi ngừng gõ `ms` mili giây (cho ô tìm kiếm). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

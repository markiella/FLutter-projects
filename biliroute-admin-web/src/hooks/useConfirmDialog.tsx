import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

interface DialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface DialogState extends DialogOptions {
  hideCancel: boolean;
  resolve: (result: boolean) => void;
}

/** Promise-based replacement for window.confirm()/window.alert(), rendered as the admin
 * panel's own ConfirmDialog instead of a native browser popup.
 *
 * Usage:
 *   const { confirm, alert, dialog } = useConfirmDialog();
 *   const ok = await confirm({ title: 'Delete', message: '...', danger: true });
 *   if (!ok) return;
 *   ...
 *   return <>{dialog}{...rest of page}</>;
 */
export function useConfirmDialog() {
  const [state, setState] = useState<DialogState | null>(null);

  const open = useCallback((opts: DialogOptions, hideCancel: boolean) => {
    return new Promise<boolean>((resolve) => {
      setState({ ...opts, hideCancel, resolve });
    });
  }, []);

  const confirm = useCallback((opts: DialogOptions) => open(opts, false), [open]);
  const alert = useCallback(
    (opts: Omit<DialogOptions, 'cancelLabel'>) => open({ ...opts, confirmLabel: opts.confirmLabel ?? 'OK' }, true),
    [open],
  );

  const close = (result: boolean) => {
    state?.resolve(result);
    setState(null);
  };

  const dialog = state ? (
    <ConfirmDialog
      isOpen
      title={state.title}
      message={state.message}
      confirmLabel={state.confirmLabel}
      cancelLabel={state.cancelLabel}
      danger={state.danger}
      hideCancel={state.hideCancel}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  ) : null;

  return { confirm, alert, dialog };
}

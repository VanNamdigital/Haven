import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { clsx } from 'clsx';
import { CheckIcon, XIcon } from './icons';
import { useI18n } from '../lib/i18n';

type ToastTone = 'success' | 'error' | 'info';

type Toast = {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
};

type ToastContextValue = {
  showToast: (toast: Omit<Toast, 'id'>) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = crypto.randomUUID();
    setToasts((current) => [...current, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed right-4 top-4 z-[80] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={clsx(
              'rounded-lg border bg-white p-3 shadow-lg',
              toast.tone === 'success' && 'border-emerald-200',
              toast.tone === 'error' && 'border-red-200',
              toast.tone === 'info' && 'border-blue-200',
            )}
          >
            <div className="flex items-start gap-2">
              <span
                className={clsx(
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                  toast.tone === 'success' && 'bg-emerald-50 text-emerald-600',
                  toast.tone === 'error' && 'bg-red-50 text-red-600',
                  toast.tone === 'info' && 'bg-blue-50 text-blue-600',
                )}
              >
                {toast.tone === 'error' ? <XIcon size={12} /> : <CheckIcon size={12} />}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{toast.title}</p>
                {toast.message && <p className="mt-0.5 text-xs text-slate-500">{toast.message}</p>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
}

type DialogField =
  | {
      name: string;
      label: string;
      defaultValue?: string;
      placeholder?: string;
      required?: boolean;
      type?: 'text' | 'email' | 'password' | 'number' | 'textarea';
    }
  | {
      name: string;
      label: string;
      defaultValue?: string;
      required?: boolean;
      type: 'select';
      options: Array<{ value: string; label: string }>;
    };

type PromptOptions = {
  title: string;
  description?: string;
  submitLabel?: string;
  fields: DialogField[];
};

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type DialogContextValue = {
  prompt: (options: PromptOptions) => Promise<Record<string, string> | null>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

type DialogState =
  | {
      kind: 'prompt';
      options: PromptOptions;
      resolve: (value: Record<string, string> | null) => void;
    }
  | {
      kind: 'confirm';
      options: ConfirmOptions;
      resolve: (value: boolean) => void;
    };

const DialogContext = createContext<DialogContextValue | null>(null);

export function DialogProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const { t } = useI18n();
  const [state, setState] = useState<DialogState | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const close = useCallback(() => {
    if (!state) return;
    if (state.kind === 'prompt') {
      state.resolve(null);
    } else {
      state.resolve(false);
    }
    setState(null);
  }, [state]);

  const prompt = useCallback((options: PromptOptions) => {
    return new Promise<Record<string, string> | null>((resolve) => {
      setState({ kind: 'prompt', options, resolve });
    });
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setState({ kind: 'confirm', options, resolve });
    });
  }, []);

  const value = useMemo(() => ({ prompt, confirm }), [prompt, confirm]);

  const title = state?.options.title ?? '';
  const description = state?.options.description;

  return (
    <DialogContext.Provider value={value}>
      {children}
      <Dialog.Root open={Boolean(state)} onOpenChange={(open) => !open && close()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[71] flex max-h-[calc(100dvh-2rem)] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl focus:outline-none">
            <div className="shrink-0 border-b border-slate-100 px-5 py-4">
              <Dialog.Title className="text-base font-semibold text-slate-900">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm leading-5 text-slate-500">
                  {description}
                </Dialog.Description>
              )}
            </div>

            {state?.kind === 'prompt' && (
              <form
                ref={formRef}
                className="min-h-0 space-y-4 overflow-y-auto px-5 py-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  const formData = new FormData(event.currentTarget);
                  const values = Object.fromEntries(
                    state.options.fields.map((field) => [field.name, String(formData.get(field.name) ?? '')]),
                  );
                  state.resolve(values);
                  setState(null);
                }}
              >
                {state.options.fields.map((field) => (
                  <label key={field.name} className="block">
                    <span className="text-sm font-medium text-slate-700">{field.label}</span>
                    {field.type === 'select' ? (
                      <select
                        name={field.name}
                        defaultValue={field.defaultValue}
                        required={field.required}
                        className="dms-input mt-1.5"
                      >
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        name={field.name}
                        defaultValue={field.defaultValue}
                        placeholder={field.placeholder}
                        required={field.required}
                        rows={4}
                        autoFocus={state.options.fields[0]?.name === field.name}
                        className="dms-input mt-1.5 min-h-24 resize-y leading-6"
                      />
                    ) : (
                      <input
                        name={field.name}
                        type={field.type ?? 'text'}
                        defaultValue={field.defaultValue}
                        placeholder={field.placeholder}
                        required={field.required}
                        autoFocus={state.options.fields[0]?.name === field.name}
                        className="dms-input mt-1.5"
                      />
                    )}
                  </label>
                ))}
              </form>
            )}

            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4">
              <button type="button" onClick={close} className="dms-button-secondary">
                {state?.kind === 'confirm' ? (state.options.cancelLabel ?? t('common.cancel')) : t('common.cancel')}
              </button>
              <button
                type={state?.kind === 'prompt' ? 'submit' : 'button'}
                onClick={() => {
                  if (state?.kind === 'prompt') {
                    formRef.current?.requestSubmit();
                    return;
                  }
                  if (state?.kind === 'confirm') {
                    state.resolve(true);
                    setState(null);
                  }
                }}
                className={clsx(
                  'dms-button-primary',
                  state?.kind === 'confirm' && state.options.destructive
                    ? 'bg-red-600 hover:bg-red-700 focus:ring-red-200'
                    : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-200',
                )}
              >
                {state?.kind === 'prompt'
                  ? state.options.submitLabel ?? t('common.save')
                  : state?.options.confirmLabel ?? t('common.confirm')}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogContextValue {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error('useDialog must be used within DialogProvider');
  }
  return context;
}

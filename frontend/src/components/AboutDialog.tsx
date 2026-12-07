import * as Dialog from '@radix-ui/react-dialog';

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-slate-950/40" />
        <Dialog.Content
          data-testid="about-haven-dialog"
          className="fixed left-1/2 top-1/2 z-[81] w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl bg-white p-6 shadow-xl"
        >
          <Dialog.Title className="text-lg font-semibold">Haven CE</Dialog.Title>
          <Dialog.Description className="text-sm text-slate-600">
            Developed by VanNamDigital and Haven contributors. Self-hosted construction Common Data
            Environment.
          </Dialog.Description>
          <p className="text-sm text-slate-600">
            Copyright © 2026 Van Nam Digital and contributors. Distributed under AGPL-3.0-only,
            without warranty. You may modify and redistribute it under that license. Third-party
            components retain their own licenses.
          </p>
          <div className="flex flex-wrap gap-4 text-sm">
            <a
              className="dms-link-button"
              href="https://github.com/VanNamdigital/Haven"
              target="_blank"
              rel="noopener noreferrer"
            >
              Source code
            </a>
            <a
              className="dms-link-button"
              href="https://github.com/VanNamdigital/Haven/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
            >
              License
            </a>
            <a
              className="dms-link-button"
              href="https://github.com/VanNamdigital/Haven/blob/main/THIRD_PARTY_NOTICES.md"
              target="_blank"
              rel="noopener noreferrer"
            >
              Third-party notices
            </a>
          </div>
          <Dialog.Close className="dms-button-secondary">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

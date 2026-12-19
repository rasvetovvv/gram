"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";

export function ChatSetupDialog({
  open,
  onClose,
  title,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="chat-setup-overlay" />
        <Dialog.Content
          ref={content}
          className="chat-setup-panel"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            const field = content.current?.querySelector<HTMLElement>("[data-setup-autofocus]");
            if (!field) return;
            event.preventDefault();
            field.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

"use client";

import { ArrowUp, Camera, ImageUp, Loader2, Paperclip, Square, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ChatAttachment } from "@/lib/chat/types";
import { ACCEPT_DOCUMENTS, ACCEPT_IMAGES, FILE_TYPES, fileExtension, isImageMime } from "@/lib/documents/types";

import { usePhotos } from "./use-attachments";

interface ComposerProps {
  onSend: (text: string, attachments: ChatAttachment[]) => void;
  /** Files that aren't photos go to the library. */
  onDocuments: (files: File[]) => void;
  busy?: boolean;
  onStop?: () => void;
  placeholder?: string;
  initialText?: string;
  /** Line above the text field, e.g. the exam clock. */
  status?: ReactNode;
  autoFocus?: boolean;
}

export function Composer({ onSend, onDocuments, busy = false, onStop, placeholder, initialText = "", status, autoFocus }: ComposerProps) {
  const t = useTranslations("chat");
  const [text, setText] = useState(initialText);
  const { photos, uploading, add, remove, clear } = usePhotos();
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const ready = !busy && !uploading && (text.trim().length > 0 || photos.length > 0);

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!ready) return;
    onSend(text.trim(), photos);
    setText("");
    clear();
  }

  function takeFiles(files: FileList | null) {
    const all = [...(files ?? [])];
    const isPhoto = (file: File) => {
      const extension = fileExtension(file.name);
      return extension ? isImageMime(FILE_TYPES[extension]) : file.type.startsWith("image/");
    };
    const images = all.filter(isPhoto);
    const others = all.filter((file) => !isPhoto(file));
    if (images.length > 0) void add(images);
    if (others.length > 0) onDocuments(others);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      {status}
      {photos.length > 0 || uploading ? (
        <ul className="flex flex-wrap gap-2">
          {photos.map((photo) => (
            <li key={photo.path} className="relative">
              {/* Signed link to a private file: the image optimizer can't and shouldn't cache it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={t("photoOf", { name: photo.name })} className="size-18 rounded-md border object-cover" />
              <button
                type="button"
                aria-label={t("removeAttachment", { name: photo.name })}
                onClick={() => remove(photo.path)}
                className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-foreground text-background after:absolute after:-inset-2"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
          {uploading ? (
            <li className="grid size-18 place-items-center rounded-md border">
              <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
            </li>
          ) : null}
        </ul>
      ) : null}

      <div className="flex items-end gap-1 rounded-xl border border-input bg-background p-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={t("attach")}>
              <Paperclip aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-64">
            <DropdownMenuItem onSelect={() => cameraInput.current?.click()}>
              <Camera aria-hidden />
              {t("attachPhoto")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
              <ImageUp aria-hidden />
              {t("attachFile")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <textarea
          name="message"
          rows={1}
          autoFocus={autoFocus}
          value={text}
          maxLength={12_000}
          aria-label={placeholder ?? t("placeholder")}
          placeholder={placeholder ?? t("placeholder")}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            if (event.clipboardData.files.length > 0) {
              event.preventDefault();
              takeFiles(event.clipboardData.files);
            }
          }}
          onKeyDown={(event) => {
            // On a phone, Enter is for new lines; there is a button for sending.
            const keyboard = window.matchMedia("(pointer: fine)").matches;
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && keyboard) submit(event);
          }}
          className="field-sizing-content max-h-44 min-h-11 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 outline-none placeholder:text-muted-foreground"
        />

        {busy && onStop ? (
          <Button type="button" size="icon" variant="secondary" aria-label={t("stop")} onClick={onStop}>
            <Square aria-hidden className="fill-current" />
          </Button>
        ) : (
          <Button type="submit" size="icon" aria-label={t("send")} disabled={!ready}>
            <ArrowUp aria-hidden />
          </Button>
        )}
      </div>

      <input
        ref={cameraInput}
        type="file"
        hidden
        accept={ACCEPT_IMAGES}
        capture="environment"
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={ACCEPT_DOCUMENTS}
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </form>
  );
}

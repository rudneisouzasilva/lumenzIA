"use client";

import { useRef, useState, useTransition } from "react";
import {
  ImagePlus,
  Images,
  Loader2,
  Pencil,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";

import {
  createImage,
  deleteImage,
  updateImageDescription,
} from "@/app/(painel)/painel/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_IMAGES } from "@/lib/painel/validation";
import { createClient } from "@/lib/supabase/client";
import { IMAGES_BUCKET as BUCKET, publicImageUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 1600;

export type Photo = {
  id: string;
  storage_path: string;
  description: string;
  album: string;
};

type Pending = {
  key: string;
  file: File;
  preview: string;
  description: string;
};

/**
 * Reduz a foto para no máximo 1600 px e converte para JPEG (o formato que o WhatsApp aceita em
 * qualquer aparelho). Fundo branco para PNGs transparentes.
 */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))),
      "image/jpeg",
      0.85,
    ),
  );
}

export function PhotoManager({
  clinicId,
  initialPhotos,
}: {
  clinicId: string;
  initialPhotos: Photo[];
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [pending, setPending] = useState<Pending[]>([]);
  const room = MAX_IMAGES - photos.length;
  const full = room <= 0;
  const albums = [...new Set(photos.map((p) => p.album).filter(Boolean))];

  const pick = (files: File[]) => {
    const valid: Pending[] = [];
    for (const file of files) {
      if (!ACCEPTED.includes(file.type)) {
        toast.error(`${file.name}: use JPG, PNG ou WebP.`);
        continue;
      }
      if (file.size > MAX_SOURCE_BYTES) {
        toast.error(`${file.name}: foto muito grande (até 20 MB).`);
        continue;
      }
      valid.push({
        key: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
        description: "",
      });
    }
    const space = room - pending.length;
    if (valid.length > space) {
      toast.error(
        `Você pode ter até ${MAX_IMAGES} fotos: ${Math.max(space, 0)} cabem agora.`,
      );
      valid
        .splice(Math.max(space, 0))
        .forEach((p) => URL.revokeObjectURL(p.preview));
    }
    if (valid.length) setPending((p) => [...p, ...valid]);
  };

  const clearPending = () => {
    pending.forEach((p) => URL.revokeObjectURL(p.preview));
    setPending([]);
  };

  return (
    <div className="space-y-6">
      <AnimatePresence mode="wait" initial={false}>
        {pending.length ? (
          <UploadForm
            key="form"
            clinicId={clinicId}
            items={pending}
            albums={albums}
            onChange={setPending}
            onAddMore={pick}
            onCancel={clearPending}
            onUploaded={(photo, key) => {
              setPhotos((p) => [...p, photo]);
              setPending((p) => {
                const done = p.find((x) => x.key === key);
                if (done) URL.revokeObjectURL(done.preview);
                return p.filter((x) => x.key !== key);
              });
            }}
          />
        ) : (
          <Dropzone key="drop" disabled={full} onFiles={pick} />
        )}
      </AnimatePresence>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {photos.length} de {MAX_IMAGES} fotos
          {albums.length > 0 &&
            ` · ${albums.length} ${albums.length === 1 ? "álbum" : "álbuns"}`}
        </span>
      </div>

      <motion.ul layout className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence initial={false}>
          {[...photos]
            .sort((a, b) =>
              (a.album || "\uffff").localeCompare(b.album || "\uffff", "pt-BR"),
            )
            .map((photo) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                albums={albums}
                onDeleted={() =>
                  setPhotos((p) => p.filter((x) => x.id !== photo.id))
                }
                onChanged={(changes) =>
                  setPhotos((p) =>
                    p.map((x) =>
                      x.id === photo.id ? { ...x, ...changes } : x,
                    ),
                  )
                }
              />
            ))}
        </AnimatePresence>
      </motion.ul>
    </div>
  );
}

function FileInput({
  inputRef,
  onFiles,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFiles: (files: File[]) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      multiple
      accept={ACCEPTED.join(",")}
      className="hidden"
      onChange={(e) => {
        onFiles([...(e.target.files ?? [])]);
        e.target.value = "";
      }}
    />
  );
}

function Dropzone({
  disabled,
  onFiles,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFiles([...e.dataTransfer.files]);
        }}
        className={cn(
          "flex w-full flex-col items-center rounded-2xl border-2 border-dashed bg-card/50 px-6 py-10 text-center transition-colors outline-none hover:border-primary/60 hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
          over && "border-primary bg-primary/5",
        )}
      >
        <motion.span
          animate={over ? { y: -4, scale: 1.08 } : { y: 0, scale: 1 }}
          className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"
        >
          <UploadCloud className="size-6" />
        </motion.span>
        <span className="mt-4 font-medium">
          {disabled
            ? `Você chegou ao limite de ${MAX_IMAGES} fotos`
            : "Arraste as fotos aqui ou clique para escolher"}
        </span>
        <span className="mt-1 text-sm text-muted-foreground">
          Pode escolher várias de uma vez. JPG, PNG ou WebP; reduzimos o tamanho
          sozinhos.
        </span>
      </button>
      <FileInput inputRef={input} onFiles={onFiles} />
    </motion.div>
  );
}

function UploadForm({
  clinicId,
  items,
  albums,
  onChange,
  onAddMore,
  onCancel,
  onUploaded,
}: {
  clinicId: string;
  items: Pending[];
  albums: string[];
  onChange: (items: Pending[]) => void;
  onAddMore: (files: File[]) => void;
  onCancel: () => void;
  onUploaded: (photo: Photo, key: string) => void;
}) {
  const more = useRef<HTMLInputElement>(null);
  const [album, setAlbum] = useState("");
  const [pending, startTransition] = useTransition();
  const missing = items.filter((i) => i.description.trim().length < 3).length;

  const setDescription = (key: string, description: string) =>
    onChange(items.map((i) => (i.key === key ? { ...i, description } : i)));
  const copyFirst = () =>
    onChange(items.map((i) => ({ ...i, description: items[0].description })));
  const remove = (key: string) => {
    const item = items.find((i) => i.key === key);
    if (item) URL.revokeObjectURL(item.preview);
    onChange(items.filter((i) => i.key !== key));
  };

  const upload = () =>
    startTransition(async () => {
      let sent = 0;
      for (const item of items) {
        try {
          const blob = await toJpeg(item.file);
          const path = `${clinicId}/${crypto.randomUUID()}.jpg`;
          const { error } = await createClient()
            .storage.from(BUCKET)
            .upload(path, blob, {
              contentType: "image/jpeg",
              cacheControl: "31536000",
            });
          if (error) throw error;

          const result = await createImage({
            storagePath: path,
            originalName: item.file.name,
            description: item.description,
            album,
          });
          if (!result.ok) {
            toast.error(`${item.file.name}: ${result.error}`);
            continue;
          }
          sent++;
          onUploaded(result.image, item.key);
        } catch (e) {
          console.error("[fotos]", e);
          toast.error(`${item.file.name}: não foi possível enviar.`);
        }
      }
      if (sent) {
        toast.success(
          sent === 1 ? "Foto adicionada." : `${sent} fotos adicionadas.`,
        );
      }
    });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="space-y-4 rounded-2xl border border-primary/40 bg-card p-5 shadow-sm"
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="grid gap-1.5">
          <label htmlFor="photo-album" className="text-sm font-medium">
            Álbum (opcional)
          </label>
          <Input
            id="photo-album"
            list="photo-albums"
            value={album}
            maxLength={60}
            onChange={(e) => setAlbum(e.target.value)}
            placeholder="Ex.: Micropigmentação labial"
          />
          <datalist id="photo-albums">
            {albums.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </div>
        <Button
          variant="outline"
          onClick={() => more.current?.click()}
          disabled={pending}
        >
          <ImagePlus />
          Mais fotos
        </Button>
        <FileInput inputRef={more} onFiles={onAddMore} />
      </div>
      <p className="text-xs text-muted-foreground">
        Fotos do mesmo álbum vão juntas: quando a assistente escolhe uma, ela
        envia todas as do álbum. Sem álbum, cada foto é enviada sozinha.
      </p>

      <ul className="grid gap-3">
        {items.map((item, i) => (
          <li
            key={item.key}
            className="grid gap-3 rounded-xl border p-3 sm:grid-cols-[7rem_1fr_auto]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
            <img
              src={item.preview}
              alt={`Prévia de ${item.file.name}`}
              className="aspect-square w-28 rounded-lg object-cover"
            />
            <div className="grid gap-1.5">
              <label
                htmlFor={`photo-description-${item.key}`}
                className="text-sm font-medium"
              >
                Quando a assistente deve enviar esta foto?
              </label>
              <Textarea
                id={`photo-description-${item.key}`}
                autoFocus={i === 0}
                value={item.description}
                maxLength={500}
                onChange={(e) => setDescription(item.key, e.target.value)}
                placeholder="Ex.: Antes e depois de preenchimento labial. Enviar quando perguntarem como fica o resultado."
                className="min-h-20 text-sm"
              />
              {i === 0 && items.length > 1 && (
                <button
                  type="button"
                  onClick={copyFirst}
                  disabled={item.description.trim().length < 3}
                  className="justify-self-start text-xs font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
                >
                  Usar esta descrição em todas
                </button>
              )}
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Tirar ${item.file.name}`}
              onClick={() => remove(item.key)}
              disabled={pending}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {missing > 0 && (
          <span className="mr-auto text-xs text-muted-foreground">
            {missing === 1
              ? "Falta a descrição de 1 foto."
              : `Falta a descrição de ${missing} fotos.`}
          </span>
        )}
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={upload} disabled={pending || missing > 0}>
          {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {pending
            ? "Enviando…"
            : items.length === 1
              ? "Adicionar foto"
              : `Adicionar ${items.length} fotos`}
        </Button>
      </div>
    </motion.div>
  );
}

function PhotoCard({
  photo,
  albums,
  onDeleted,
  onChanged,
}: {
  photo: Photo;
  albums: string[];
  onDeleted: () => void;
  onChanged: (changes: Pick<Photo, "description" | "album">) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(photo.description);
  const [album, setAlbum] = useState(photo.album);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await updateImageDescription(photo.id, {
        description: text,
        album,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onChanged({ description: text.trim(), album: album.trim() });
      setEditing(false);
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteImage(photo.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onDeleted();
    });

  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="group overflow-hidden rounded-2xl border bg-card shadow-xs"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- já reduzida no envio, servida pelo Storage */}
        <img
          src={publicImageUrl(photo.storage_path)}
          alt={photo.description}
          loading="lazy"
          className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {!editing && (
          <div className="absolute top-2 right-2 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <Button
              size="icon"
              variant="secondary"
              className="size-8 shadow"
              aria-label="Editar descrição e álbum"
              onClick={() => setEditing(true)}
            >
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="secondary"
              className="size-8 shadow hover:text-destructive"
              aria-label="Excluir foto"
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      <div className="p-4">
        {editing ? (
          <div className="grid gap-2">
            <Textarea
              value={text}
              maxLength={500}
              autoFocus
              onChange={(e) => setText(e.target.value)}
              aria-label="Quando enviar esta foto"
              className="min-h-20 text-sm"
            />
            <Input
              value={album}
              maxLength={60}
              list={`albums-${photo.id}`}
              onChange={(e) => setAlbum(e.target.value)}
              aria-label="Álbum"
              placeholder="Álbum (opcional)"
              className="text-sm"
            />
            <datalist id={`albums-${photo.id}`}>
              {albums.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setText(photo.description);
                  setAlbum(photo.album);
                  setEditing(false);
                }}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={save}
                disabled={pending || text.trim().length < 3}
              >
                {pending && <Loader2 className="animate-spin" />}
                Salvar
              </Button>
            </div>
          </div>
        ) : confirming ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">Excluir esta foto?</span>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirming(false)}
              >
                Manter
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={remove}
                disabled={pending}
              >
                {pending && <Loader2 className="animate-spin" />}
                Excluir
              </Button>
            </div>
          </div>
        ) : (
          <>
            {photo.album && (
              <p className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <Images className="size-3" />
                {photo.album}
              </p>
            )}
            <p className="line-clamp-3 text-sm text-muted-foreground">
              {photo.description}
            </p>
          </>
        )}
      </div>
    </motion.li>
  );
}

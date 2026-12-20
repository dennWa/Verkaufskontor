import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import {
  download,
  fetchBlob,
  listingDataSchema,
  today,
  type Attachment,
  type Item,
  type ListingPreview,
} from "./data";
import { Photo } from "./Photo";

type Platform = keyof Item["listings"];
type Attributes = NonNullable<Item["listings"][Platform]["attributes"]>;
export type ImportedListing = {
  name?: string;
  description?: string;
  category?: string;
  price?: number;
  platformPrice?: number;
  attributes?: Attributes;
  photos: Attachment[];
};

function endpoint(platform: Platform, url: string, image = false) {
  const params = new URLSearchParams({ plattform: platform, url });
  if (image) params.set("typ", "bild");
  return "/api/anzeigen-import?" + params;
}

const imageExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function photoSource(url: string) {
  const { origin, pathname } = new URL(url);
  return (
    origin +
    pathname.replace(/\/s-l\d+\.[a-z]+$/i, "").replace(/\/\$_\d+\.[a-z]+$/i, "")
  );
}

export async function captureListing(
  platform: Platform,
  url: string,
  previous?: ListingPreview,
  signal?: AbortSignal,
) {
  const response = await fetch(endpoint(platform, url), { signal });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Der Anzeigenimport ist hier derzeit nicht verfügbar.");
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  const listing = listingDataSchema.parse(data);
  const files: Record<string, File> = {};
  const photos: Attachment[] = [];
  // Fetch every available photo, including photos not selected for the article.
  for (let offset = 0; offset < listing.images.length; offset += 4) {
    signal?.throwIfAborted();
    const results = await Promise.allSettled(
      listing.images.slice(offset, offset + 4).map(async (url, index) => {
        const source = photoSource(url);
        try {
          const response = await fetch(endpoint(platform, url, true), {
            signal,
          });
          if (!response.ok) throw Error();
          const blob = await response.blob();
          const type = blob.type as keyof typeof imageExtensions;
          const extension = imageExtensions[type];
          if (!extension || !blob.size || blob.size > 15_000_000) throw Error();
          const name = platform + "-" + (offset + index + 1) + "." + extension;
          const id = crypto.randomUUID();
          files[id] = new File([blob], name, { type });
          return { id, name, type, receipt: false, source };
        } catch (error) {
          // Keep the already backed-up image if its server is now unavailable.
          const saved = previous?.photos.find(
            (photo) => photo.source === source,
          );
          if (saved) return saved;
          throw error;
        }
      }),
    );
    for (const result of results)
      if (result.status === "fulfilled") photos.push(result.value);
  }
  signal?.throwIfAborted();
  const preview: ListingPreview = {
    ...listing,
    url,
    capturedAt: today(),
    photos,
  };
  return { preview, files };
}

export function ListingImport({
  platform,
  url,
  item,
  pending,
  saved,
  archive,
  apply,
  setImporting,
}: {
  platform: Platform;
  url: string;
  item: Item;
  pending: Record<string, File>;
  saved: boolean;
  archive: (preview: ListingPreview, files: Record<string, File>) => void;
  apply: (listing: ImportedListing) => void;
  setImporting: (value: boolean) => void;
}) {
  const stored = item.listings[platform].preview;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function load() {
    setLoading(true);
    setImporting(true);
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const { preview, files } = await captureListing(
        platform,
        url,
        stored,
        controller.signal,
      );
      archive(preview, files);
      setPreviewOpen(true);
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : "Die Anzeige konnte nicht geladen werden.",
        );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setImporting(false);
      }
    }
  }
  const validUrl = /^https:\/\//i.test(url);
  if (!validUrl && !stored) return null;

  function confirm(selection: ImportedListing, missing: number, count: number) {
    apply(selection);
    setPreviewOpen(false);
    setArchiveOpen(false);
    setMessage(
      missing
        ? `${missing} von ${count} Fotos konnten nicht geladen werden.`
        : "Auswahl übernommen. Mit „Speichern“ sicherst du die Änderungen.",
    );
  }

  return (
    <div className="listing-import">
      <div className="actions listing-buttons">
        {validUrl && !previewOpen && (
          <button type="button" disabled={loading} onClick={load}>
            {loading ? "Vorschau und Fotos werden geladen …" : "Vorschau laden"}
          </button>
        )}
        {stored && (
          <button
            type="button"
            disabled={loading}
            onClick={() => setArchiveOpen(true)}
          >
            Gesicherte Vorschau öffnen
          </button>
        )}
      </div>
      {stored && (
        <small>
          Anzeigenkopie vom {stored.capturedAt.split("-").reverse().join(".")} ·{" "}
          {stored.photos.length} von {stored.images.length} Fotos
          {!saved && " · wird beim Speichern des Artikels gesichert"}
        </small>
      )}
      {previewOpen && stored && (
        <ImportPreview
          listing={stored}
          item={item}
          platform={platform}
          cancel={() => setPreviewOpen(false)}
          confirm={confirm}
        />
      )}
      {archiveOpen && stored && (
        <ArchiveDialog
          platform={platform}
          listing={stored}
          item={item}
          pending={pending}
          close={() => setArchiveOpen(false)}
          confirm={confirm}
        />
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function ArchiveDialog({
  platform,
  listing,
  item,
  pending,
  close,
  confirm,
}: {
  platform: Platform;
  listing: ListingPreview;
  item: Item;
  pending: Record<string, File>;
  close: () => void;
  confirm: (selection: ImportedListing, missing: number, count: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="archive-dialog"
      aria-label={`Gesicherte ${platform}-Vorschau`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <div>
          <small>
            {platform} · {listing.capturedAt.split("-").reverse().join(".")}
          </small>
          <h2>Gesicherte Vorschau</h2>
        </div>
        <button type="button" aria-label="Vorschau schließen" onClick={close}>
          <X />
        </button>
      </header>
      <div className="dialog-content">
        <a href={listing.url} target="_blank" rel="noreferrer">
          Ursprüngliche Anzeige öffnen ↗
        </a>
        {listing.photos.length > 0 && (
          <div className="archive-photos">
            {listing.photos.map((file) => (
              <div key={file.id}>
                <Photo file={file} local={pending[file.id]} />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      download(
                        pending[file.id] || (await fetchBlob(file)),
                        file.name,
                      );
                    } catch {
                      setError(
                        "Das gesicherte Foto konnte nicht geladen werden.",
                      );
                    }
                  }}
                >
                  <Download /> Foto speichern
                </button>
              </div>
            ))}
          </div>
        )}
        {listing.photos.length < listing.images.length && (
          <p>
            {listing.images.length - listing.photos.length} Fotos waren beim
            Sichern nicht abrufbar.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <ImportPreview
          listing={listing}
          item={item}
          platform={platform}
          cancel={close}
          confirm={confirm}
        />
      </div>
    </dialog>,
    document.body,
  );
}

function ImportPreview({
  listing,
  platform,
  item,
  cancel,
  confirm,
}: {
  listing: ListingPreview;
  platform: Platform;
  item: Item;
  cancel: () => void;
  confirm: (selection: ImportedListing, missing: number, count: number) => void;
}) {
  const current = item.listings[platform];
  const photoSources = new Set(item.files.map((file) => file.source));
  const images = listing.images.filter(
    (url) => !photoSources.has(photoSource(url)),
  );
  const photos = listing.photos.filter(
    (file) =>
      !item.files.some(
        (f) => f.id === file.id || (file.source && f.source === file.source),
      ),
  );
  const euro =
    listing.price === undefined
      ? ""
      : (listing.price / 100).toLocaleString("de-DE", {
          style: "currency",
          currency: "EUR",
        });
  const choices = [
    {
      field: "name",
      label: "Artikelname",
      text: listing.title,
      filled: Boolean(item.name),
    },
    {
      field: "description",
      label: listing.shortDescription
        ? "Beschreibung (Kurzfassung)"
        : "Beschreibung",
      text: listing.description,
      filled: Boolean(item.description),
    },
    {
      field: "category",
      label: "Kategorie",
      text: listing.category,
      filled: Boolean(item.category),
    },
    {
      field: "platformPrice",
      label: "Plattformpreis",
      text: euro,
      filled: Boolean(current.price),
    },
    {
      field: "price",
      label: "Wunschpreis",
      text: euro,
      filled: Boolean(item.price),
    },
    {
      field: "attributes",
      label: "Weitere Anzeigendetails",
      text: listing.attributes
        .map(({ label, value }) => `${label}: ${value}`)
        .join("\n"),
      filled: Boolean(current.attributes?.length),
    },
    {
      field: "photos",
      label: "Fotos",
      text: images.length
        ? `${photos.length} von ${images.length} verfügbar`
        : "",
      filled: false,
    },
  ] as const;
  const [checked, setChecked] = useState<string[]>(() =>
    choices
      .filter(({ text, filled }) => text && !filled)
      .map(({ field }) => field),
  );
  const selected = (field: string) => checked.includes(field);

  return (
    <>
      <button
        type="button"
        onClick={() =>
          setChecked(
            choices.filter(({ text }) => text).map(({ field }) => field),
          )
        }
      >
        Alles auswählen
      </button>
      {choices
        .filter(({ text }) => text)
        .map(({ field, label, text, filled }) => (
          <div className="import-choice" key={field}>
            <label className="check">
              <input
                type="checkbox"
                checked={selected(field)}
                onChange={(event) => {
                  const value = event.currentTarget.checked;
                  setChecked((previous) =>
                    value
                      ? [...previous, field]
                      : previous.filter((entry) => entry !== field),
                  );
                }}
              />
              {label}
              {filled ? " (vorhandenen Wert ersetzen)" : ""}
            </label>
            <div className="import-value">{text}</div>
          </div>
        ))}
      <div className="actions">
        <button type="button" onClick={cancel}>
          Abbrechen
        </button>
        <button
          className="primary"
          type="button"
          disabled={!checked.length}
          onClick={() =>
            confirm(
              {
                name: selected("name") ? listing.title : undefined,
                description: selected("description")
                  ? listing.description
                  : undefined,
                category: selected("category") ? listing.category : undefined,
                price: selected("price") ? listing.price : undefined,
                platformPrice: selected("platformPrice")
                  ? listing.price
                  : undefined,
                attributes: selected("attributes")
                  ? listing.attributes
                  : undefined,
                photos: selected("photos") ? photos : [],
              },
              selected("photos")
                ? Math.max(0, images.length - photos.length)
                : 0,
              images.length,
            )
          }
        >
          Auswahl übernehmen
        </button>
      </div>
    </>
  );
}

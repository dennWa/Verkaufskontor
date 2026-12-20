import { useEffect, useRef, useState } from "react";
import type { Item } from "./data";

type Platform = keyof Item["listings"];
type Attributes = NonNullable<Item["listings"][Platform]["attributes"]>;
type ListingData = {
  title: string;
  description: string;
  shortDescription: boolean;
  category: string;
  price?: number;
  attributes: Attributes;
  images: string[];
};
export type ImportedPhoto = { file: File; source: string };
export type ImportedListing = {
  name?: string;
  description?: string;
  category?: string;
  price?: number;
  platformPrice?: number;
  attributes?: Attributes;
  photos: ImportedPhoto[];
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

async function downloadPhotos(
  platform: Platform,
  urls: string[],
  signal: AbortSignal,
) {
  const photos: ImportedPhoto[] = [];
  for (let offset = 0; offset < urls.length && !signal.aborted; offset += 4) {
    const results = await Promise.allSettled(
      urls.slice(offset, offset + 4).map(async (url, index) => {
        const response = await fetch(endpoint(platform, url, true), { signal });
        if (!response.ok) throw Error();
        const blob = await response.blob();
        const extension =
          imageExtensions[blob.type as keyof typeof imageExtensions];
        if (!extension || !blob.size || blob.size > 15_000_000) throw Error();
        return {
          source: photoSource(url),
          file: new File(
            [blob],
            platform + "-" + (offset + index + 1) + "." + extension,
            { type: blob.type },
          ),
        };
      }),
    );
    for (const result of results)
      if (result.status === "fulfilled") photos.push(result.value);
  }
  return photos;
}

export function ListingImport({
  platform,
  url,
  item,
  apply,
  setImporting,
}: {
  platform: Platform;
  url: string;
  item: Item;
  apply: (listing: ImportedListing) => void;
  setImporting: (value: boolean) => void;
}) {
  const [preview, setPreview] = useState<ListingData>();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function load() {
    setLoading(true);
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(endpoint(platform, url), {
        signal: controller.signal,
      });
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Der Anzeigenimport ist hier derzeit nicht verfügbar.");
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (!controller.signal.aborted) setPreview(data);
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : "Die Anzeige konnte nicht geladen werden.",
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  if (!/^https:\/\//i.test(url)) return null;

  return (
    <div className="listing-import">
      {preview ? (
        <ImportPreview
          listing={preview}
          item={item}
          platform={platform}
          cancel={() => setPreview(undefined)}
          confirm={async (selection, urls) => {
            const controller = new AbortController();
            request.current = controller;
            setImporting(true);
            try {
              const photos = await downloadPhotos(
                platform,
                urls,
                controller.signal,
              );
              if (controller.signal.aborted) return;
              apply({ ...selection, photos });
              const skipped = urls.length - photos.length;
              setMessage(
                skipped
                  ? `${skipped} von ${urls.length} Fotos konnten nicht geladen werden.`
                  : "Auswahl übernommen. Mit „Speichern“ sicherst du die Änderungen.",
              );
              setPreview(undefined);
            } finally {
              if (!controller.signal.aborted) setImporting(false);
            }
          }}
        />
      ) : (
        <div className="actions">
          <span>Vorhandene Anzeigenangaben übernehmen?</span>
          <button type="button" disabled={loading} onClick={load}>
            {loading ? "Anzeige wird geladen …" : "Vorschau laden"}
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function ImportPreview({
  listing,
  platform,
  item,
  cancel,
  confirm,
}: {
  listing: ListingData;
  platform: Platform;
  item: Item;
  cancel: () => void;
  confirm: (
    selection: Omit<ImportedListing, "photos">,
    urls: string[],
  ) => Promise<void>;
}) {
  const current = item.listings[platform];
  const photoSources = new Set(item.files.map((file) => file.source));
  const images = listing.images.filter(
    (url) => !photoSources.has(photoSource(url)),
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
      text: images.length ? `${images.length} verfügbar` : "",
      filled: false,
    },
  ] as const;
  const [checked, setChecked] = useState<string[]>(() =>
    choices
      .filter(({ text, filled }) => text && !filled)
      .map(({ field }) => field),
  );
  const [applying, setApplying] = useState(false);
  const selected = (field: string) => checked.includes(field);

  return (
    <>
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
        <button type="button" disabled={applying} onClick={cancel}>
          Abbrechen
        </button>
        <button
          className="primary"
          type="button"
          disabled={!checked.length || applying}
          onClick={async () => {
            setApplying(true);
            try {
              await confirm(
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
                },
                selected("photos") ? images : [],
              );
            } finally {
              setApplying(false);
            }
          }}
        >
          {applying ? "Wird übernommen …" : "Auswahl übernehmen"}
        </button>
      </div>
    </>
  );
}

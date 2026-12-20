import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Camera, Paperclip, X, Trash2, Package, Download } from "lucide-react";
import { ListingImport, type ImportedListing } from "./ListingImport";
import {
  fetchBlob,
  download,
  upload,
  today,
  sold,
  nr,
  profit,
  states,
  platforms,
  schema,
  type Item,
  type Attachment,
} from "./data";
export const euro = (n: number) =>
  (n / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
export const datum = (s: string) => s.split("-").reverse().join(".");
const editorSectionsKey = "verkaufskontor.editorSections";
type Sections = Partial<Record<"listings" | "history", boolean>>;

function readSections(): Sections {
  try {
    const stored = JSON.parse(localStorage.getItem(editorSectionsKey) ?? "{}");
    return {
      listings:
        typeof stored?.listings === "boolean" ? stored.listings : undefined,
      history:
        typeof stored?.history === "boolean" ? stored.history : undefined,
    };
  } catch {
    return {};
  }
}
export function Photo({ file, local }: { file?: Attachment; local?: Blob }) {
  const [src, S] = useState("");
  useEffect(() => {
    let active = true,
      url = "";
    if (file)
      (local ? Promise.resolve(local) : fetchBlob(file))
        .then((b) => {
          if (active) S((url = URL.createObjectURL(b)));
        })
        .catch(() => S(""));
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file?.id, local]);
  return file && src ? <img src={src} alt={file.name} /> : <Package />;
}
function Price({
  label,
  value,
  change,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (
      input.current &&
      Math.round(Number(input.current.value) * 100) !== value
    ) {
      input.current.value = value ? String(value / 100) : "";
    }
  }, [value]);
  return (
    <label>
      {label} (€)
      <input
        ref={input}
        type="number"
        step=".01"
        min="0"
        max="9999999.99"
        placeholder="0,00"
        defaultValue={value ? value / 100 : ""}
        onChange={(e) => change(Math.round(Number(e.target.value) * 100))}
      />
    </label>
  );
}
export function Editor({
  item,
  close,
  commit,
}: {
  item: Item;
  close: () => void;
  commit: (a: Item) => Promise<void>;
}) {
  const [a, A] = useState(item),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [pending, P] = useState<Record<string, File>>({});
  const [sections, setSections] = useState(readSections);
  const [importing, setImporting] = useState(false);
  const locked = busy || importing;
  const openListings =
    sections.listings ?? (a.state === "Inseriert" || sold(a));
  const openHistory = sections.history ?? false;
  function remember(section: keyof Sections, open: boolean) {
    const next = { ...sections, [section]: open };
    setSections(next);
    try {
      localStorage.setItem(editorSectionsKey, JSON.stringify(next));
    } catch {
      // The current editor still remembers the choice.
    }
  }
  const patch = (v: Partial<Item>) => A((prev) => ({ ...prev, ...v }));
  const field = (
    k: keyof Item,
    label: string,
    type = "text",
    required = false,
  ) => (
    <label>
      {label}
      <input
        type={type}
        required={required}
        value={String(a[k])}
        onChange={(e) => patch({ [k]: e.target.value })}
      />
    </label>
  );
  const price = (k: keyof Item, label: string) => (
    <Price
      label={label}
      value={Number(a[k])}
      change={(v) => patch({ [k]: v })}
    />
  );
  async function submit() {
    B(true);
    E("");
    try {
      const history =
        a.history.at(-1)?.price === a.price
          ? a.history
          : [...a.history, { date: today(), price: a.price }];
      const parsed = schema.safeParse({ ...a, history });
      if (!parsed.success)
        throw Error("Bitte Namen, Preise, Datum und HTTPS-Links prüfen.");
      for (const f of a.files)
        if (pending[f.id]) {
          await upload(f, pending[f.id]);
          P((prev) => {
            const copy = { ...prev };
            delete copy[f.id];
            return copy;
          });
        }
      await commit(parsed.data);
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  function attach(
    files: { file: File; source?: string }[],
    receipt: boolean,
    fields: Partial<Item> = {},
  ) {
    const added: Attachment[] = [];
    const queued: Record<string, File> = {};
    for (const { file, source } of files) {
      if (
        ![
          "image/jpeg",
          "image/webp",
          "image/png",
          ...(receipt ? ["application/pdf"] : []),
        ].includes(file.type) ||
        file.size > 15000000
      ) {
        E(
          "Erlaubt sind JPG, PNG und WebP sowie PDF für Belege, je maximal 15 MB.",
        );
        return;
      }
      const id = crypto.randomUUID();
      queued[id] = file;
      added.push({
        id,
        name: file.name,
        type: file.type as Attachment["type"],
        receipt,
        source,
      });
    }
    E("");
    if (added.length) P((previous) => ({ ...previous, ...queued }));
    A((previous) => ({
      ...previous,
      ...fields,
      files: [...previous.files, ...added],
    }));
  }
  function applyListing(
    platform: keyof Item["listings"],
    imported: ImportedListing,
  ) {
    const {
      name,
      description,
      category,
      price,
      platformPrice,
      attributes,
      photos,
    } = imported;
    if (
      [name, description, category, price, platformPrice, attributes].every(
        (value) => value === undefined,
      ) &&
      !photos.length
    )
      return;
    const listing = a.listings[platform];
    attach(photos, false, {
      name: name ?? a.name,
      description: description ?? a.description,
      category: category ?? a.category,
      price: price ?? a.price,
      listings: {
        ...a.listings,
        [platform]: {
          ...listing,
          url: listing.url.trim(),
          price: platformPrice ?? listing.price,
          attributes: attributes ?? listing.attributes,
        },
      },
    });
  }
  return (
    <div className="shade">
      <form
        role="dialog"
        aria-label="Artikel bearbeiten"
        onSubmit={(e) => {
          e.preventDefault();
          if (!locked) submit();
        }}
      >
        <header>
          <div>
            <small>{nr(a)}</small>
            <h2>{item.name || "Neuer Artikel"}</h2>
          </div>
          <button
            type="button"
            disabled={locked}
            aria-label="Schließen"
            onClick={() => {
              if (a === item || confirm("Änderungen verwerfen?")) close();
            }}
          >
            <X />
          </button>
        </header>
        <fieldset disabled={locked}>
          <div className="fields">
            {field("name", "Artikelname", "text", true)}
            <label>
              Status
              <select
                value={a.state}
                onChange={(e) =>
                  patch({
                    state: e.target.value as Item["state"],
                    soldAt:
                      a.soldAt ||
                      (e.target.value === "Verkauft" ? today() : ""),
                  })
                }
              >
                {states.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {field("category", "Kategorie")}
            {field("location", "Lagerort")}
            {price("cost", "Einkauf")}
            {price("price", "Wunschpreis")}
          </div>
          <label>
            Beschreibung
            <textarea
              value={a.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <div className="actions">
            {[false, true].map((r) => (
              <label className="button" key={String(r)}>
                {r ? <Paperclip /> : <Camera />}
                {r ? "Belege" : "Fotos"} hinzufügen
                <input
                  hidden
                  multiple
                  type="file"
                  accept={
                    "image/png,image/jpeg,image/webp" +
                    (r ? ",application/pdf" : "")
                  }
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length)
                      attach(
                        files.map((file) => ({ file })),
                        r,
                      );
                    e.target.value = "";
                  }}
                />
              </label>
            ))}
          </div>
          {a.files.map((f) => (
            <div className="line" key={f.id}>
              {f.type !== "application/pdf" && (
                <Photo file={f} local={pending[f.id]} />
              )}
              <span>
                {f.receipt ? "Beleg" : "Foto"} · {f.name}
              </span>
              <button
                type="button"
                aria-label="Herunterladen"
                onClick={async () => {
                  try {
                    download(pending[f.id] || (await fetchBlob(f)), f.name);
                  } catch {
                    E("Download fehlgeschlagen");
                  }
                }}
              >
                <Download />
              </button>
              <button
                type="button"
                aria-label="Anhang entfernen"
                onClick={() => patch({ files: a.files.filter((x) => x !== f) })}
              >
                <X />
              </button>
            </div>
          ))}
          {sold(a) && (
            <section>
              <h3>Verkauf & Versand</h3>
              <div className="fields">
                <label>
                  Verkauft über
                  <select
                    value={a.channel}
                    onChange={(e) =>
                      patch({ channel: e.target.value as Item["channel"] })
                    }
                  >
                    {platforms.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {field("soldAt", "Verkauft am", "date", true)}
                {price("sale", "Verkaufspreis")}
                {price("received", "Porto erhalten")}
                {price("fees", "Gebühren")}
                {price("shipping", "Versandkosten")}
                {price("packing", "Verpackung")}
                <label>
                  Übergabe
                  <select
                    value={a.delivery}
                    onChange={(e) =>
                      patch({ delivery: e.target.value as Item["delivery"] })
                    }
                  >
                    {["Offen", "Versendet", "Abgeholt"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {field("tracking", "Sendungsnummer")}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={a.paid}
                    onChange={(e) => patch({ paid: e.target.checked })}
                  />
                  Bezahlt
                </label>
              </div>
              <h3>Ergebnis {euro(profit(a))}</h3>
            </section>
          )}
          <div className="fields">
            {field("reminder", "Wiedervorlage", "date")}
            {field("note", "Erinnerungstext")}
          </div>
          <details open={openHistory}>
            <summary
              onClick={(event) => {
                event.preventDefault();
                remember("history", !openHistory);
              }}
            >
              Preisverlauf & QR-Code
            </summary>
            {a.history.map((v, i) => (
              <p key={i}>
                {datum(v.date)} · {euro(v.price)}
              </p>
            ))}
            <QRCodeSVG
              value={location.origin + "/#" + a.id}
              size={160}
              marginSize={4}
            />
            <p>Artikel auf diesem Server öffnen</p>
          </details>
          <details open={openListings}>
            <summary
              onClick={(event) => {
                event.preventDefault();
                remember("listings", !openListings);
              }}
            >
              Anzeigen & Plattformpreise
            </summary>
            {platforms.map((platform) => {
              const listing = a.listings[platform];
              const edit = (value: Partial<typeof listing>) =>
                patch({
                  listings: {
                    ...a.listings,
                    [platform]: { ...listing, ...value },
                  },
                });
              return (
                <section
                  key={platform}
                  className="platform-listing"
                  aria-label={platform}
                >
                  <label>
                    {platform}-Anzeigenlink
                    <input
                      type="url"
                      placeholder="https://"
                      value={listing.url}
                      onChange={(event) => edit({ url: event.target.value })}
                    />
                  </label>
                  <ListingImport
                    key={listing.url.trim()}
                    platform={platform}
                    url={listing.url.trim()}
                    item={a}
                    apply={(imported) => applyListing(platform, imported)}
                    setImporting={setImporting}
                  />
                  <div className="fields">
                    <Price
                      label="Angebot"
                      value={listing.price}
                      change={(price) => edit({ price })}
                    />
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={listing.active}
                        onChange={(event) =>
                          edit({ active: event.target.checked })
                        }
                      />
                      {platform} aktiv
                    </label>
                  </div>
                  {/^https:\/\//i.test(listing.url) && (
                    <a target="_blank" rel="noreferrer" href={listing.url}>
                      Anzeige öffnen ↗
                    </a>
                  )}
                  {!!listing.attributes?.length && (
                    <dl className="listing-attributes">
                      {listing.attributes.map(({ label, value }) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>
              );
            })}
          </details>
        </fieldset>
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            {item.name && (
              <button
                type="button"
                disabled={locked}
                onClick={async () => {
                  B(true);
                  try {
                    await commit({ ...item, deleted: !item.deleted });
                  } catch (e) {
                    E((e as Error).message);
                  } finally {
                    B(false);
                  }
                }}
              >
                <Trash2 />
                {item.deleted ? "Zurückholen" : "Papierkorb"}
              </button>
            )}
            <button disabled={locked} className="primary">
              {busy ? "Speichert …" : "Speichern"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}

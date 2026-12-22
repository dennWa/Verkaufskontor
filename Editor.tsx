import { useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Camera,
  Paperclip,
  X,
  Trash2,
  Download,
  Check,
  Bell,
} from "lucide-react";
import {
  ListingImport,
  captureListing,
  type ImportedListing,
} from "./ListingImport";
import { Photo } from "./Photo";
import {
  fetchBlob,
  download,
  downloadPhoto,
  downloadArticlePhotos,
  upload,
  today,
  sold,
  nr,
  profit,
  states,
  platforms,
  schema,
  attachments,
  kleinanzeigenSince,
  kleinanzeigenDue,
  type ListingPreview,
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
function Price({
  label,
  value,
  change,
  required = false,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  required?: boolean;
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
        required={required}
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
  const [downloadingPhotos, setDownloadingPhotos] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const saleSection = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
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
  const price = (k: keyof Item, label: string, required = false) => (
    <Price
      label={label}
      value={Number(a[k])}
      change={(v) => patch({ [k]: v })}
      required={required}
    />
  );
  async function submit(next = a) {
    B(true);
    E("");
    try {
      const history =
        next.history.at(-1)?.price === next.price
          ? next.history
          : [...next.history, { date: today(), price: next.price }];
      const listings = { ...next.listings };
      for (const platform of platforms) {
        listings[platform] = {
          ...listings[platform],
          url: listings[platform].url.trim(),
        };
      }
      const parsed = schema.safeParse({ ...next, listings, history });
      if (!parsed.success)
        throw Error("Bitte Namen, Preise, Datum und HTTPS-Links prüfen.");
      const article = parsed.data;
      const queued = { ...pending };
      // Saving a link also captures its preview, even without choosing an import.
      await Promise.all(
        platforms.map(async (platform) => {
          const listing = article.listings[platform];
          if (!listing.url || listing.preview?.url === listing.url) return;
          try {
            const captured = await captureListing(
              platform,
              listing.url,
              listing.preview,
            );
            listing.preview = captured.preview;
            Object.assign(queued, captured.files);
          } catch {
            // An unavailable preview should not prevent saving the article.
          }
        }),
      );
      A(article);
      P({ ...queued });
      for (const f of attachments(article)) {
        if (!queued[f.id]) continue;
        await upload(f, queued[f.id]);
        delete queued[f.id];
        P((prev) => {
          const copy = { ...prev };
          delete copy[f.id];
          return copy;
        });
      }
      await commit(article);
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  function updateListing(
    platform: keyof Item["listings"],
    value: Partial<Item["listings"][typeof platform]>,
  ) {
    A((previous) => {
      const listing = previous.listings[platform];
      const updated = { ...listing, ...value };
      if (value.url !== undefined) {
        const hasLink = Boolean(value.url.trim());
        if (hasLink !== Boolean(listing.url.trim())) updated.active = hasLink;
      }
      if (platform === "Kleinanzeigen" && !updated.active)
        updated.activeSince = undefined;
      return {
        ...previous,
        listings: { ...previous.listings, [platform]: updated },
      };
    });
  }
  function archiveListing(
    platform: keyof Item["listings"],
    preview: ListingPreview,
    files: Record<string, File>,
  ) {
    P((prev) => ({ ...prev, ...files }));
    updateListing(platform, { preview });
  }
  function attach(files: { file: File; source?: string }[], receipt: boolean) {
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
    A((previous) => {
      const listing = previous.listings[platform];
      return {
        ...previous,
        name: name ?? previous.name,
        description: description ?? previous.description,
        category: category ?? previous.category,
        price: price ?? previous.price,
        files: [
          ...previous.files,
          ...photos.filter(
            (photo) =>
              !previous.files.some(
                (f) =>
                  f.id === photo.id ||
                  (photo.source && photo.source === f.source),
              ),
          ),
        ],
        listings: {
          ...previous.listings,
          [platform]: {
            ...listing,
            url: listing.url.trim(),
            price: platformPrice ?? listing.price,
            attributes: attributes ?? listing.attributes,
          },
        },
      };
    });
  }
  function markRenewed() {
    if (!form.current?.reportValidity()) return;
    void submit({
      ...a,
      listings: {
        ...a.listings,
        Kleinanzeigen: { ...a.listings.Kleinanzeigen, activeSince: today() },
      },
    });
  }
  function startSale() {
    const active = platforms.filter((p) => a.listings[p].active);
    patch({
      state: "Verkauft",
      soldAt: today(),
      channel: active.length === 1 ? active[0] : a.channel,
    });
    requestAnimationFrame(() => {
      if (scroll.current) scroll.current.scrollTop = 0;
      saleSection.current
        ?.querySelector("select")
        ?.focus({ preventScroll: true });
    });
  }
  return (
    <div className="shade">
      <form
        ref={form}
        className="editor-form"
        role="dialog"
        aria-label={item.name ? "Artikel bearbeiten" : "Neuer Artikel"}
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
          <div className="actions editor-header-actions">
            {item.name && !item.deleted && !sold(a) && (
              <button
                type="button"
                className="primary"
                disabled={locked}
                onClick={startSale}
              >
                <Check /> Verkaufen
              </button>
            )}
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
          </div>
        </header>
        <div className="editor-scroll" ref={scroll}>
          <fieldset disabled={locked}>
            {kleinanzeigenDue(a) && (
              <section className="renewal-banner">
                <div>
                  <h3>
                    <Bell /> Kleinanzeigen verlängern
                  </h3>
                  <small>
                    Aktiv seit {datum(kleinanzeigenSince(a))} · seit mindestens
                    52 Tagen
                  </small>
                </div>
                <button type="button" onClick={markRenewed}>
                  Als verlängert markieren
                </button>
              </section>
            )}
            {sold(a) && (
              <section ref={saleSection} className="sale-section">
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
                  {price("sale", "Verkaufspreis", !sold(item))}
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
            <div className="fields primary-fields">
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
              {a.files.some((f) => !f.receipt) && (
                <button
                  type="button"
                  title="Alle Fotos als PNG herunterladen"
                  aria-label="Alle Fotos als PNG herunterladen"
                  disabled={downloadingPhotos}
                  onClick={async () => {
                    setDownloadingPhotos(true);
                    E("");
                    try {
                      await downloadArticlePhotos(a, pending);
                    } catch {
                      E("Fotodownload fehlgeschlagen.");
                    } finally {
                      setDownloadingPhotos(false);
                    }
                  }}
                >
                  <Download /> {downloadingPhotos ? "…" : "PNG"}
                </button>
              )}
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
                      if (f.receipt)
                        download(pending[f.id] || (await fetchBlob(f)), f.name);
                      else await downloadPhoto(f, pending[f.id]);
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
                  onClick={() =>
                    patch({ files: a.files.filter((x) => x !== f) })
                  }
                >
                  <X />
                </button>
              </div>
            ))}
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
                  updateListing(platform, value);
                return (
                  <section
                    key={platform}
                    className="platform-listing"
                    data-platform={platform}
                    aria-label={platform}
                  >
                    <div className="platform-heading">
                      <h3>{platform}</h3>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={listing.active}
                          aria-label={platform + " aktiv"}
                          onChange={(event) =>
                            edit({ active: event.target.checked })
                          }
                        />
                        Aktiv
                      </label>
                    </div>
                    <div className="platform-fields">
                      <label>
                        Anzeigenlink
                        <input
                          type="url"
                          aria-label={platform + "-Anzeigenlink"}
                          placeholder="https://"
                          value={listing.url}
                          onChange={(event) =>
                            edit({ url: event.target.value })
                          }
                        />
                      </label>
                      <Price
                        label="Angebot"
                        value={listing.price}
                        change={(price) => edit({ price })}
                      />
                    </div>
                    <ListingImport
                      key={listing.url.trim()}
                      platform={platform}
                      url={listing.url.trim()}
                      item={a}
                      pending={pending}
                      saved={
                        listing.preview === item.listings[platform].preview
                      }
                      archive={(preview, files) =>
                        archiveListing(platform, preview, files)
                      }
                      apply={(imported) => applyListing(platform, imported)}
                      setImporting={setImporting}
                    />
                    {platform === "Kleinanzeigen" &&
                      listing.active &&
                      !sold(a) && (
                        <div className="fields renewal-fields">
                          <label>
                            Aktiv seit / zuletzt verlängert
                            <input
                              type="date"
                              max={today()}
                              value={kleinanzeigenSince(a)}
                              onChange={(event) =>
                                edit({
                                  activeSince: event.target.value || undefined,
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!listing.activeSince}
                            onClick={markRenewed}
                          >
                            Verlängert & speichern
                          </button>
                        </div>
                      )}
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
          </fieldset>
        </div>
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

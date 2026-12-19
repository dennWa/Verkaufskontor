import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Camera, Paperclip, X, Trash2, Package, Download } from "lucide-react";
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
  return (
    <label>
      {label} (€)
      <input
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
  function attach(files: FileList | null, receipt: boolean) {
    if (!files) return;
    const added: Attachment[] = [],
      next = { ...pending };
    for (const file of files) {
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
      next[id] = file;
      added.push({
        id,
        name: file.name,
        type: file.type as Attachment["type"],
        receipt,
      });
    }
    E("");
    P(next);
    patch({ files: [...a.files, ...added] });
  }
  return (
    <div className="shade">
      <form
        role="dialog"
        aria-label="Artikel bearbeiten"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <header>
          <div>
            <small>{nr(a)}</small>
            <h2>{item.name || "Neuer Artikel"}</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label="Schließen"
            onClick={() => {
              if (a === item || confirm("Änderungen verwerfen?")) close();
            }}
          >
            <X />
          </button>
        </header>
        <fieldset disabled={busy}>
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
                    attach(e.target.files, r);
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
          <details open={a.state === "Inseriert" || sold(a)}>
            <summary>Anzeigen & Plattformpreise</summary>
            {platforms.map((p) => {
              const l = a.listings[p];
              const edit = (v: Partial<typeof l>) =>
                patch({ listings: { ...a.listings, [p]: { ...l, ...v } } });
              return (
                <section key={p}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={l.active}
                      onChange={(e) => edit({ active: e.target.checked })}
                    />
                    {p} aktiv
                  </label>
                  <div className="fields">
                    <Price
                      label="Angebot"
                      value={l.price}
                      change={(price) => edit({ price })}
                    />
                    <label>
                      Anzeigenlink
                      <input
                        type="url"
                        placeholder="https://"
                        value={l.url}
                        onChange={(e) => edit({ url: e.target.value })}
                      />
                    </label>
                  </div>
                  {/^https:\/\//i.test(l.url) && (
                    <a target="_blank" rel="noreferrer" href={l.url}>
                      Anzeige öffnen ↗
                    </a>
                  )}
                </section>
              );
            })}
          </details>
          <div className="fields">
            {field("reminder", "Wiedervorlage", "date")}
            {field("note", "Erinnerungstext")}
          </div>
          <details>
            <summary>Preisverlauf & QR-Code</summary>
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
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            {item.name && (
              <button
                type="button"
                disabled={busy}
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
            <button disabled={busy} className="primary">
              {busy ? "Speichert …" : "Speichern"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}

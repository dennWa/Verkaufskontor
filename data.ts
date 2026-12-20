import { z } from "zod";
import { get, set, update } from "idb-keyval";
import { createClient } from "@supabase/supabase-js";
import { strToU8, strFromU8, zipSync, unzipSync } from "fflate";

const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key) : null;
export const platforms = ["Kleinanzeigen", "Vinted", "eBay"] as const;
export const states = [
  "Entwurf",
  "Inseriert",
  "Reserviert",
  "Verkauft",
] as const;
const money = z.number().int().min(0).max(999999999);
const string = z.string(),
  date = z.union([z.iso.date(), z.literal("")]);
const attachment = z.object({
  id: z.uuid(),
  name: string,
  type: z.enum(["image/jpeg", "image/webp", "image/png", "application/pdf"]),
  receipt: z.boolean(),
  source: string.optional(),
});
const listingAttributes = z.array(z.object({ label: string, value: string }));
const httpsUrl = z.url({ protocol: /^https$/ });
export const listingDataSchema = z.object({
  title: string,
  description: string,
  shortDescription: z.boolean(),
  category: string,
  price: money.optional(),
  attributes: listingAttributes,
  images: z.array(httpsUrl),
});
const listingPreview = listingDataSchema.extend({
  url: httpsUrl,
  capturedAt: z.iso.date(),
  photos: z.array(attachment),
});
const listing = z.object({
  active: z.boolean(),
  price: money,
  url: z.union([z.literal(""), httpsUrl]),
  attributes: listingAttributes.optional(),
  preview: listingPreview.optional(),
  activeSince: z.iso.date().optional(),
});
export const schema = z
  .object({
    id: z.uuid(),
    no: z.number().int().positive(),
    name: string.trim().min(1),
    category: string,
    location: string,
    description: string,
    state: z.enum(states),
    price: money,
    cost: money,
    fees: money,
    shipping: money,
    packing: money,
    received: money,
    sale: money,
    channel: z.enum(platforms),
    soldAt: date,
    paid: z.boolean(),
    delivery: z.enum(["Offen", "Versendet", "Abgeholt"]),
    tracking: string,
    deleted: z.boolean(),
    files: z.array(attachment),
    listings: z.record(z.enum(platforms), listing),
    history: z.array(z.object({ date: z.iso.date(), price: money })),
  })
  .refine((a) => a.state !== "Verkauft" || !!a.soldAt);
const snapshot = z.object({
  version: z.number().int().nonnegative(),
  items: z.array(schema),
});
export type Item = z.infer<typeof schema>;
export type Attachment = z.infer<typeof attachment>;
export type ListingPreview = z.infer<typeof listingPreview>;
export type Book = z.infer<typeof snapshot>;
export function today() {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export const sold = (a: Item) => a.state === "Verkauft";
export function kleinanzeigenSince(a: Item) {
  return a.listings.Kleinanzeigen.activeSince ?? "";
}
export function kleinanzeigenDue(a: Item) {
  return (
    !a.deleted &&
    !sold(a) &&
    a.listings.Kleinanzeigen.active &&
    !!kleinanzeigenSince(a) &&
    (Date.parse(today()) - Date.parse(kleinanzeigenSince(a))) / 86400000 >= 52
  );
}
export const profit = (a: Item) =>
  a.sale + a.received - a.cost - a.fees - a.shipping - a.packing;
export const nr = (a: Item) => "ART-" + String(a.no).padStart(4, "0");
export function fresh(items: Item[]): Item {
  const listing = { active: false, price: 0, url: "" };
  return {
    id: crypto.randomUUID(),
    no: 1 + Math.max(0, ...items.map((a) => a.no)),
    name: "",
    category: "",
    location: "",
    description: "",
    state: "Entwurf",
    price: 0,
    cost: 0,
    fees: 0,
    shipping: 0,
    packing: 0,
    received: 0,
    sale: 0,
    channel: "Kleinanzeigen",
    soldAt: "",
    paid: false,
    delivery: "Offen",
    tracking: "",
    deleted: false,
    files: [],
    listings: { Kleinanzeigen: listing, Vinted: listing, eBay: listing },
    history: [],
  };
}
const initial: Book = { version: 0, items: [] };
const conflict = "Stand geändert. Bitte neu laden und erneut versuchen.";
export async function read(): Promise<Book> {
  if (!cloud) return snapshot.parse((await get("kontor")) ?? initial);
  const { data, error } = await cloud
    .from("kontor")
    .select("items,version")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return snapshot.parse(data);
}
export async function save(old: Book, items: Item[]) {
  const next = snapshot.parse({ items, version: old.version + 1 });
  if (cloud) {
    const { data, error } = await cloud
      .from("kontor")
      .update(next)
      .eq("id", 1)
      .eq("version", old.version)
      .select("version");
    if (error) throw error;
    if (!data.length) throw Error(conflict);
  } else
    await update<Book>("kontor", (prev) => {
      if ((prev?.version ?? 0) !== old.version) throw Error(conflict);
      return next;
    });
  return next;
}
export async function upload(f: Attachment, b: Blob) {
  if (!cloud) return set(f.id, b);
  const { error } = await cloud.storage
    .from("dateien")
    .upload(f.id, b, { contentType: f.type });
  if (error) throw error;
}
export async function fetchBlob(f: Attachment): Promise<Blob> {
  if (!cloud) {
    const b = await get<Blob>(f.id);
    if (!b) throw Error("Datei fehlt");
    return b;
  }
  const { data, error } = await cloud.storage.from("dateien").download(f.id);
  if (error) throw error;
  return data;
}
export function download(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function pngName(name: string) {
  const stem = name.replace(/\.[^.]*$/, "").replace(/[\\/:*?"<>|]/g, "_");
  return (stem || "Foto") + ".png";
}
async function photoPng(file: Attachment, local?: Blob): Promise<Blob> {
  const blob = local ?? (await fetchBlob(file));
  const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (
    signature.length === 8 &&
    pngSignature.every((byte, i) => byte === signature[i])
  )
    return new Blob([blob], { type: "image/png" });

  const url = URL.createObjectURL(blob);
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw Error("PNG-Konvertierung fehlgeschlagen");
    context.drawImage(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(Error("PNG-Konvertierung fehlgeschlagen"));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}
export async function downloadPhoto(file: Attachment, local?: Blob) {
  download(await photoPng(file, local), pngName(file.name));
}
export async function downloadArticlePhotos(
  a: Item,
  pending: Record<string, File>,
) {
  const photos = a.files.filter((file) => !file.receipt);
  if (!photos.length) return;
  if (photos.length === 1) {
    await downloadPhoto(photos[0], pending[photos[0].id]);
    return;
  }
  const images: Record<string, Uint8Array> = {};
  for (const [index, file] of photos.entries()) {
    const blob = await photoPng(file, pending[file.id]);
    const name = String(index + 1).padStart(2, "0") + "-" + pngName(file.name);
    images[name] = new Uint8Array(await blob.arrayBuffer());
  }
  download(
    new Blob([new Uint8Array(zipSync(images, { level: 0 }))], {
      type: "application/zip",
    }),
    nr(a) + "-Fotos.zip",
  );
}
export function attachments(a: Item) {
  return [
    ...a.files,
    ...platforms.flatMap((p) => a.listings[p].preview?.photos ?? []),
  ];
}
export async function backup(book: Book) {
  const data: Record<string, Uint8Array> = {
    "kontor.json": strToU8(JSON.stringify(book)),
  };
  for (const a of book.items)
    for (const f of attachments(a))
      if (!data[f.id])
        data[f.id] = new Uint8Array(await (await fetchBlob(f)).arrayBuffer());
  download(
    new Blob([new Uint8Array(zipSync(data, { level: 0 }))]),
    "Kontor-" + today() + ".zip",
  );
}
export async function restore(file: File) {
  const data = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const { items } = snapshot.parse(JSON.parse(strFromU8(data["kontor.json"])));
  if (
    new Set(items.map((a) => a.id)).size !== items.length ||
    new Set(items.map((a) => a.no)).size !== items.length
  )
    throw Error("Doppelte Artikel");
  const restoredIds = new Map<string, string>();
  for (const a of items)
    for (const f of attachments(a)) {
      const previousId = f.id;
      const existing = restoredIds.get(previousId);
      if (existing) {
        f.id = existing;
        continue;
      }
      const bytes = data[previousId];
      if (!bytes) throw Error("Unvollständige Sicherung");
      f.id = crypto.randomUUID();
      await upload(f, new Blob([new Uint8Array(bytes)], { type: f.type }));
      restoredIds.set(previousId, f.id);
    }
  return items;
}
export async function excel(items: Item[]) {
  const { default: write } = await import("write-excel-file/browser");
  const rows = items.map((a) => [
    nr(a),
    a.name,
    a.category,
    a.location,
    a.state,
    a.cost / 100,
    a.price / 100,
    ...(sold(a)
      ? [
          a.soldAt,
          a.channel,
          a.sale / 100,
          a.received / 100,
          a.shipping / 100,
          a.packing / 100,
          a.fees / 100,
          profit(a) / 100,
          a.paid ? "Ja" : "Nein",
          a.delivery,
          a.tracking,
        ]
      : Array(11).fill(null)),
  ]);
  const titles = [
    "Nr.",
    "Artikel",
    "Kategorie",
    "Lagerort",
    "Status",
    "Einkauf",
    "Zielpreis",
    "Verkauft am",
    "Plattform",
    "Verkauf",
    "Porto erhalten",
    "Versand",
    "Verpackung",
    "Gebühren",
    "Ergebnis",
    "Bezahlt",
    "Übergabe",
    "Sendungsnr.",
  ];
  await write(
    [titles.map((value) => ({ value, fontWeight: "bold" as const })), ...rows],
    { columns: titles.map(() => ({ width: 20 })) },
  ).toFile("Verkaufskontor.xlsx");
}

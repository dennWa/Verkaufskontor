import { load } from "cheerio";

const platforms = {
  Kleinanzeigen: {
    hosts: ["www.kleinanzeigen.de", "kleinanzeigen.de", "m.kleinanzeigen.de"],
    path: /^\/s-anzeige\/[^/]+(?:\/[^/]+)?\/?$/,
    imageHost: /^(?:images|img)\.kleinanzeigen\.de$/,
    title: "#viewad-title",
    descriptions: ["#viewad-description-text"],
    price: "#viewad-price",
    photos:
      "#viewad-image, #viewad-image img, #viewad-image-gallery .galleryimage-element, #viewad-image-gallery img, .galleryimage-element",
  },
  Vinted: {
    hosts: ["www.vinted.de", "vinted.de"],
    path: /^\/items\/\d+(?:-[^/]+)?\/?$/,
    imageHost: /^images\d*\.vinted\.(?:net|de)$/,
    title: '[data-testid="item-title"]',
    descriptions: [
      '[data-testid="item-description-content"]',
      '[data-testid="item-description"]',
    ],
    price: '[data-testid="item-price"]',
    photos: '[data-testid^="item-photo"] img, img[data-testid^="item-photo"]',
  },
  eBay: {
    hosts: ["www.ebay.de", "ebay.de", "m.ebay.de", "www.ebay.com", "ebay.com"],
    path: /^\/itm\/(?:[^/]+\/)?\d{9,15}\/?$/,
    imageHost: /^i\.ebayimg\.com$/,
    title: ".x-item-title__mainTitle",
    descriptions: ["#itemDescription", "#desc_div"],
    price: ".x-price-primary",
    photos: ".ux-image-carousel-item img, #icImg",
  },
};

const noPage =
  "Die Anzeige ist gerade nicht öffentlich abrufbar. Du kannst die Daten weiterhin von Hand eintragen.";
const blocked = "Automatischer Anzeigenabruf blockiert";
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxPhotos = 20;

function https(value, base) {
  try {
    const url = new URL(value, base);
    if (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password
    ) {
      url.hash = "";
      return url;
    }
  } catch {
    // Invalid URLs cannot be imported.
  }
}

function listingUrl(url, platform, allowShortLink) {
  const { hosts, path } = platforms[platform];
  return (
    (hosts.includes(url.hostname) && path.test(url.pathname)) ||
    (allowShortLink &&
      platform === "eBay" &&
      url.hostname === "ebay.us" &&
      /^\/(?:m\/)?[a-z\d]+\/?$/i.test(url.pathname))
  );
}

function plainDescription(node) {
  let text = "";
  const block = new Set([
    "p",
    "div",
    "li",
    "ul",
    "ol",
    "section",
    "h1",
    "h2",
    "h3",
    "h4",
    "pre",
    "tr",
  ]);
  const paragraph = () => {
    text = text.trimEnd();
    if (text) text += "\n\n";
  };
  function visit(child) {
    if (child.type === "text") {
      text += child.data.replace(/\r\n?/g, "\n");
      return;
    }
    const tag = child.name;
    if (
      ["script", "style", "noscript", "template"].includes(tag) ||
      child.attribs?.hidden !== undefined ||
      child.attribs?.["aria-hidden"] === "true"
    )
      return;
    if (tag === "br") {
      text += "\n";
      return;
    }
    if (block.has(tag)) paragraph();
    for (const descendant of child.children ?? []) visit(descendant);
    if (block.has(tag)) paragraph();
  }
  for (const child of node?.children ?? []) visit(child);
  return text.replace(/^[\t ]+$/gm, "").trim();
}

function productData($) {
  function findProduct(value) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        const product = findProduct(entry);
        if (product) return product;
      }
    } else if (value && typeof value === "object") {
      if ([value["@type"]].flat().includes("Product")) return value;
      return findProduct(value["@graph"]) ?? findProduct(value.mainEntity);
    }
  }
  for (const script of $('script[type="application/ld+json"]')) {
    try {
      const product = findProduct(JSON.parse($(script).text()));
      if (product) return product;
    } catch {
      // Ignore malformed structured data and use the page instead.
    }
  }
  return {};
}

const clean = (value) => (typeof value === "string" ? value.trim() : "");
const singleLine = (value) => clean(value).replace(/\s+/g, " ");

function euros(value, currency) {
  currency = clean(currency).toUpperCase();
  if (currency && currency !== "EUR") return;
  if (typeof value !== "string" && typeof value !== "number") return;
  const text = String(value).trim();
  if (!currency && !/(?:€|\bEUR\b)/i.test(text)) {
    if (/^zu verschenken$/i.test(text)) return 0;
    return;
  }
  const amount = text.match(/\d[\d.,\u00a0\u202f ]*/)?.[0].replace(/\s/g, "");
  if (!amount) return;
  const decimal = amount.match(/([.,])(\d{1,2})$/);
  const normalized = decimal
    ? amount.slice(0, decimal.index).replace(/[.,]/g, "") + "." + decimal[2]
    : amount.replace(/[.,]/g, "");
  const cents = Math.round(Number(normalized) * 100);
  if (Number.isSafeInteger(cents) && cents >= 0 && cents <= 999999999)
    return cents;
}

function sourceUrls(values, base, allowed) {
  const images = new Map();
  for (const value of values) {
    if (!value) continue;
    const url = https(value, base);
    if (!url || !allowed(url)) continue;
    const path = url.pathname
      .replace(/\/s-l\d+\.[a-z]+$/i, "")
      .replace(/\/\$_\d+\.[a-z]+$/i, "");
    const key = url.origin + path;
    if (!images.has(key)) images.set(key, url.href);
  }
  return [...images.values()].slice(0, maxPhotos);
}

export function parseListing(html, platform, base) {
  const $ = load(html);
  const config = platforms[platform];
  const product = productData($);
  const offer = [product.offers]
    .flat()
    .find(
      (entry) =>
        entry?.price != null || entry?.priceSpecification?.price != null,
    );
  const meta = (name) =>
    clean(
      $("meta")
        .filter(
          (_, node) =>
            node.attribs.property === name || node.attribs.name === name,
        )
        .first()
        .attr("content"),
    );
  const text = (selector) => singleLine($(selector).first().text());
  const pageTitle = text(config.title) || singleLine(product.name);
  const pageDescription = config.descriptions
    .map((selector) => plainDescription($(selector).first().get(0)))
    .find(Boolean);
  const structuredDescription = clean(product.description);
  const description =
    pageDescription ||
    (structuredDescription &&
      plainDescription(load(structuredDescription, {}, false).root().get(0))) ||
    meta("og:description");
  const priceText = text(config.price);
  const price =
    euros(priceText, undefined) ??
    euros(
      offer?.price ?? offer?.priceSpecification?.price,
      offer?.priceCurrency ||
        offer?.priceSpecification?.priceCurrency ||
        meta("product:price:currency") ||
        undefined,
    ) ??
    euros(
      meta("product:price:amount"),
      meta("product:price:currency") || undefined,
    ) ??
    euros(meta("og:price:amount"), meta("og:price:currency") || undefined);
  const facts = new Map();
  function addFact(label, value) {
    label = singleLine(label).replace(/:$/, "");
    value = singleLine(value);
    if (label && value && !facts.has(label)) facts.set(label, value);
  }

  if (platform === "Kleinanzeigen") {
    $("#viewad-details li").each((_, node) => {
      const row = $(node);
      const value = row.find(".addetailslist--detail--value");
      addFact(
        row.clone().find(".addetailslist--detail--value").remove().end().text(),
        value.text(),
      );
    });
    if (/\bVB\b/i.test(priceText)) addFact("Preisart", "Verhandlungsbasis");
  } else if (platform === "Vinted") {
    $('[data-testid^="item-attributes-"]').each((_, node) => {
      const row = $(node);
      addFact(row.children().first().text(), row.children().eq(1).text());
    });
  } else {
    $(".ux-layout-section-evo__item--table-view dl").each((_, node) => {
      addFact($(node).find("dt").text(), $(node).find("dd").text());
    });
    addFact("Zustand", text(".x-item-condition-text"));
  }
  const condition = clean(offer?.itemCondition || product.itemCondition)
    .split("/")
    .at(-1);
  addFact(
    "Zustand",
    {
      NewCondition: "Neu",
      UsedCondition: "Gebraucht",
      RefurbishedCondition: "Generalüberholt",
      DamagedCondition: "Beschädigt",
    }[condition],
  );
  addFact("Marke", product.brand?.name ?? product.brand);
  addFact("Größe", product.size?.name ?? product.size);
  addFact("Farbe", product.color);
  for (const entry of [product.additionalProperty].flat())
    addFact(entry?.name, entry?.value);

  const breadcrumbs =
    platform === "Kleinanzeigen"
      ? "#vap-brdcrmb a"
      : platform === "Vinted"
        ? '[data-testid="breadcrumbs"] a'
        : ".seo-breadcrumb-text a";
  const category =
    singleLine(product.category?.name ?? product.category) ||
    singleLine($(breadcrumbs).last().text());
  const productImages = [product.image]
    .flat()
    .map((entry) =>
      typeof entry === "string" ? entry : (entry?.contentUrl ?? entry?.url),
    );
  const pageImages = $(config.photos)
    .toArray()
    .flatMap(({ attribs }) => [
      attribs["data-imgsrc"],
      attribs["data-zoom-src"],
      (attribs["data-srcset"] || attribs.srcset)
        ?.split(",")
        .at(-1)
        ?.trim()
        .split(/\s+/)[0],
      attribs["data-src"],
      attribs.src,
    ]);
  const images = sourceUrls(
    [
      ...pageImages,
      ...productImages,
      ...$('meta[property="og:image"]')
        .toArray()
        .map((node) => node.attribs.content),
    ],
    base,
    (url) => config.imageHost.test(url.hostname),
  );
  return {
    title:
      pageTitle ||
      (images.length || price !== undefined || pageDescription
        ? singleLine(meta("og:title"))
        : ""),
    description,
    shortDescription: Boolean(
      description && !pageDescription && !structuredDescription,
    ),
    category,
    price,
    attributes: [...facts]
      .slice(0, 40)
      .map(([label, value]) => ({ label, value })),
    images,
  };
}

async function publicResponse(url, allowed, signal, accept) {
  for (let hop = 0; hop <= 4; hop++) {
    if (!url || !allowed(url)) throw Error(noPage);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { Accept: accept, "Accept-Language": "de-DE,de;q=0.9" },
    });
    if (response.ok) return response;
    const next = response.headers.get("location");
    await response.body?.cancel();
    if (response.status === 403 || response.status === 429)
      throw Error(blocked);
    if (response.status < 300 || response.status >= 400 || !next)
      throw Error(noPage);
    url = https(next, url);
    if (
      url &&
      platforms.eBay.hosts.includes(url.hostname) &&
      url.pathname.startsWith("/splashui/challenge")
    )
      throw Error(blocked);
  }
  throw Error(noPage);
}

async function readBody(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) throw Error(noPage);
  try {
    if (Number(response.headers.get("content-length")) > maxBytes)
      throw Error(noPage);
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxBytes) throw Error(noPage);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
}

async function htmlResponse(response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!/^text\/html\b/i.test(contentType)) {
    await response.body?.cancel();
    throw Error(noPage);
  }
  const bytes = await readBody(response, 4_000_000);
  const charset = contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

async function ebayDescription(html, base, signal) {
  const $ = load(html);
  const id = new URL(base).pathname.split("/").filter(Boolean).at(-1);
  const allowed = (url) =>
    url.hostname === "vi.vipr.ebaydesc.com" &&
    url.pathname === "/itmdesc/" + id;
  const src = https($("#desc_ifr").attr("src") || "", base);
  if (!src || !allowed(src)) return "";
  try {
    const response = await publicResponse(src, allowed, signal, "text/html");
    const page = load(await htmlResponse(response));
    const content = page("#ds_div").first().get(0) ?? page("body").get(0);
    return plainDescription(content);
  } catch {
    return "";
  }
}

export async function listingImport(req, res) {
  const request = new URL(req.url, "http://localhost");
  if (request.pathname !== "/api/anzeigen-import") return false;

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  function json(status, data) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(data));
    return true;
  }
  if (req.method !== "GET")
    return json(405, { error: "Methode nicht verfügbar." });
  const platform = request.searchParams.get("plattform");
  if (!Object.hasOwn(platforms, platform))
    return json(400, { error: "Unbekannte Plattform." });
  const input = request.searchParams.get("url") || "";
  const url = input.length <= 2048 && https(input);
  const image = request.searchParams.get("typ") === "bild";
  const allowed = image
    ? (target) => platforms[platform].imageHost.test(target.hostname)
    : (target) => listingUrl(target, platform, true);
  if (!url || !allowed(url))
    return json(400, {
      error:
        "Bitte einen öffentlichen Anzeigenlink für " + platform + " einfügen.",
    });

  try {
    const signal = AbortSignal.timeout(9000);
    const response = await publicResponse(
      url,
      allowed,
      signal,
      image ? imageTypes.join(",") : "text/html",
    );
    const base = response.url;
    if (image) {
      const type = response.headers.get("content-type")?.split(";")[0];
      if (!imageTypes.includes(type)) {
        await response.body?.cancel();
        return json(422, {
          error: "Dieses Bildformat kann nicht übernommen werden.",
        });
      }
      const bytes = await readBody(response, 4_000_000);
      res.setHeader("Content-Type", type);
      res.end(bytes);
      return true;
    }

    if (!listingUrl(new URL(base), platform, false)) {
      await response.body?.cancel();
      throw Error(noPage);
    }
    const html = await htmlResponse(response);
    const data = parseListing(html, platform, base);
    if (platform === "eBay") {
      const description = await ebayDescription(html, base, signal);
      if (description)
        Object.assign(data, { description, shortDescription: false });
    }
    if (
      !data.title ||
      (!data.description && !data.images.length && data.price === undefined)
    )
      throw Error(noPage);
    return json(200, data);
  } catch (error) {
    return json(502, {
      error: image
        ? "Das Foto konnte nicht geladen werden."
        : error?.message === blocked
          ? `${platform} blockiert gerade den automatischen Abruf. Der Anzeigenlink kann trotzdem gespeichert werden.`
          : noPage,
    });
  }
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { listingImport, parseListing } from "./listing-import.mjs";

test("Kleinanzeigen preserves visible text, paragraphs, price and gallery order", () => {
  const first = "https://images.kleinanzeigen.de/api/v1/prod-ads/images/a";
  const second = "https://images.kleinanzeigen.de/api/v1/prod-ads/images/b";
  const listing = parseListing(
    `
    <meta property="og:description" content="Eine gekürzte Vorschau">
    <meta property="og:image" content="${first}">
    <h1 id="viewad-title">Kamera &amp; Tasche</h1>
    <div id="viewad-description-text"><p>Erste Zeile<br>Zweite Zeile</p><p>Ein <b>weiterer</b> Absatz.</p></div>
    <span id="viewad-price">1.234,56 € VB</span>
    <div id="vap-brdcrmb"><a>Elektronik</a><a>Foto</a></div>
    <ul id="viewad-details"><li>Zustand <span class="addetailslist--detail--value">Gut</span></li></ul>
    <div class="galleryimage-element" data-imgsrc="${first}"></div>
    <div class="galleryimage-element" data-imgsrc="${second}"></div>
  `,
    "Kleinanzeigen",
    "https://www.kleinanzeigen.de/s-anzeige/kamera/1234-245-101",
  );
  assert.deepEqual(listing, {
    title: "Kamera & Tasche",
    description: "Erste Zeile\nZweite Zeile\n\nEin weiterer Absatz.",
    shortDescription: false,
    price: 123456,
    category: "Foto",
    attributes: [
      { label: "Zustand", value: "Gut" },
      { label: "Preisart", value: "Verhandlungsbasis" },
    ],
    images: [first, second],
  });
});

test("Vinted reads structured data with newlines, image objects and EUR", () => {
  const photo = "https://images1.vinted.net/t/01_0001/photo.jpg?s=123";
  const listing = parseListing(
    `<script type="application/ld+json">${JSON.stringify({
      "@graph": [
        {
          "@type": ["Product"],
          name: "Wolljacke",
          description: "Wenig getragen.\n\nMaße siehe Foto.",
          category: "Jacken",
          size: "M",
          color: "Blau",
          image: [{ contentUrl: photo }],
          offers: { price: "19.50", priceCurrency: "EUR" },
        },
      ],
    })}</script>`,
    "Vinted",
    "https://www.vinted.de/items/123-wolljacke",
  );

  assert.equal(listing.description, "Wenig getragen.\n\nMaße siehe Foto.");
  assert.equal(listing.price, 1950);
  assert.deepEqual(listing.images, [photo]);
  assert.deepEqual(listing.attributes, [
    { label: "Größe", value: "M" },
    { label: "Farbe", value: "Blau" },
  ]);
});

test("eBay marks metadata descriptions as previews and does not treat USD as EUR", () => {
  const bigPhoto = "https://i.ebayimg.com/images/g/abc/s-l1600.jpg";
  const listing = parseListing(
    `
    <meta property="og:description" content="Kurztext">
    <meta property="og:image" content="https://i.ebayimg.com/images/g/abc/s-l500.jpg">
    <h1 class="x-item-title__mainTitle">Originaltitel</h1>
    <span class="x-price-primary">US $14.99</span>
    <div class="ux-image-carousel-item"><img src="${bigPhoto}"></div>
    <div class="ux-layout-section-evo__item--table-view"><dl><dt>Material</dt><dd>Holz</dd></dl></div>
  `,
    "eBay",
    "https://www.ebay.com/itm/123456789012",
  );
  assert.equal(listing.title, "Originaltitel");
  assert.equal(listing.shortDescription, true);
  assert.equal(listing.price, undefined);
  assert.deepEqual(listing.images, [bigPhoto]);
  assert.deepEqual(listing.attributes, [{ label: "Material", value: "Holz" }]);
});

test("the eBay route reads the full description from the matching listing iframe", async (t) => {
  const listing = "https://www.ebay.de/itm/123456789012";
  const description = "https://vi.vipr.ebaydesc.com/itmdesc/123456789012";
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    const body =
      url.href === listing
        ? `<h1 class="x-item-title__mainTitle">Originaltitel</h1>
         <div class="x-price-primary">EUR 14,99</div>
         <meta property="og:description" content="Kurzer Vorschautext">
         <iframe id="desc_ifr" src="${description}"></iframe>`
        : '<div id="ds_div"><p>Vollständiger Text</p><p>Zweiter Absatz</p></div>';
    const response = new Response(body, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    Object.defineProperty(response, "url", { value: url.href });
    return response;
  });
  let data;
  const response = {
    setHeader() {},
    end(body) {
      data = JSON.parse(body);
    },
  };
  await listingImport(
    {
      method: "GET",
      url:
        "/api/anzeigen-import?" +
        new URLSearchParams({ plattform: "eBay", url: listing }),
    },
    response,
  );
  assert.equal(response.statusCode, 200);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[0].href, description);
  assert.equal(data.description, "Vollständiger Text\n\nZweiter Absatz");
  assert.equal(data.shortDescription, false);
  assert.equal(data.price, 1499);
});

test("an eBay link with tracking parameters reports blocked access", async (t) => {
  const listing =
    "https://www.ebay.de/itm/800690819029?itmmeta=abc&hash=itemxyz";
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("Forbidden", { status: 403 }),
  );
  let data;
  const response = {
    setHeader() {},
    end(body) {
      data = JSON.parse(body);
    },
  };
  await listingImport(
    {
      method: "GET",
      url:
        "/api/anzeigen-import?" +
        new URLSearchParams({ plattform: "eBay", url: listing }),
    },
    response,
  );
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(response.statusCode, 502);
  assert.match(data.error, /eBay blockiert/);
});

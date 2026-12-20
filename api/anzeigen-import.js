import { listingImport } from "../server/listing-import.mjs";

export default async function handler(request, response) {
  await listingImport(request, response);
}

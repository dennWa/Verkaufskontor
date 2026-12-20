import { defineConfig } from "vite";
import { listingImport } from "./server/listing-import.mjs";

function mount(server) {
  server.middlewares.use((request, response, next) => {
    listingImport(request, response)
      .then((handled) => {
        if (!handled) next();
      })
      .catch(next);
  });
}

export default defineConfig({
  plugins: [
    {
      name: "anzeigen-import",
      configureServer: mount,
      configurePreviewServer: mount,
    },
  ],
});

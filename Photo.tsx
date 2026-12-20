import { useEffect, useState } from "react";
import { Package } from "lucide-react";
import { fetchBlob, type Attachment } from "./data";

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

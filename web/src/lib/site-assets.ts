"use client";

type Asset = "wallpaper" | "font";
let revision = 0;

export const siteAssetRevision = () => revision;
export const serverAssetRevision = () => 0;

export function subscribeSiteAssets(listener: () => void) {
  window.addEventListener("gram:site-asset", listener);
  return () => window.removeEventListener("gram:site-asset", listener);
}

async function store(mode: IDBTransactionMode, key: Asset, file?: Blob | null): Promise<Blob | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("gram-appearance", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("assets");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction("assets", mode);
      const assets = tx.objectStore("assets");
      const request = file === undefined ? assets.get(key) : file ? assets.put(file, key) : assets.delete(key);
      tx.oncomplete = () => resolve(file === undefined ? request.result as Blob | undefined : undefined);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveSiteAsset(key: Asset, file: File | null) {
  if (file) {
    if (key === "wallpaper") {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 ** 2) throw new Error("IMAGE");
      const image = await createImageBitmap(file);
      image.close();
    } else {
      if (!/\.(ttf|otf|woff2)$/i.test(file.name) || file.size > 3 * 1024 ** 2) throw new Error("FONT");
      await new FontFace("GRAM local font", await file.arrayBuffer()).load();
    }
  }
  await store("readwrite", key, file);
  revision += 1;
  window.dispatchEvent(new Event("gram:site-asset"));
}

export function readSiteAsset(key: Asset) {
  return store("readonly", key);
}


import { AwsClient } from "https://esm.sh/aws4fetch@1.0.20";

const getEnv = (key: string, fallback: string): string => {
  try {
    return (typeof process !== 'undefined' && process.env?.[key]) || fallback;
  } catch {
    return fallback;
  }
};

export const R2_CONFIG = {
  accountId: getEnv('VITE_R2_ACCOUNT_ID', '62b6d9afa718591cb73da40f3baf5080'), 
  accessKeyId: getEnv('VITE_R2_ACCESS_KEY_ID', '2d10557ff928a1f20025056e4f7cf500'), 
  secretAccessKey: getEnv('VITE_R2_SECRET_ACCESS_KEY', 'a59dea3487858f532016d0f33de3307e1328d7b50ec3ebd95b734e3c29d45caa'),
  bucketName: getEnv('VITE_R2_BUCKET_NAME', 'galeria-cliente'),
  publicUrl: getEnv('VITE_R2_PUBLIC_URL', 'https://pub-9082650379b84bf7a848577262e60686.r2.dev') 
};

const r2Client = new AwsClient({
  accessKeyId: R2_CONFIG.accessKeyId,
  secretAccessKey: R2_CONFIG.secretAccessKey,
  service: 's3',
  region: 'auto',
});

/**
 * Upload definitivo: Simples, limpo e assinado corretamente.
 */
export async function uploadToR2Direct(file: File | Blob, key: string): Promise<string> {
  const url = `https://${R2_CONFIG.accountId}.r2.cloudflarestorage.com/${R2_CONFIG.bucketName}/${key}`;
  
  try {
    // Passamos o Blob/File diretamente para evitar carregar MBs inteiros em um ArrayBuffer na memória
    // antes mesmo de a requisição começar (previne Out Of Memory).
    const headers: Record<string, string> = {};
    if (file instanceof File && file.type) {
      headers['Content-Type'] = file.type;
    }

    const response = await r2Client.fetch(url, {
      method: 'PUT',
      body: file,
      headers
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[R2 Error ${response.status}]:`, errorText);
      throw new Error(`R2 fail: ${response.status}`);
    }

    return `${R2_CONFIG.publicUrl}/${key}`;
  } catch (err: any) {
    console.error("Erro crítico no upload R2:", err);
    throw err;
  }
}

/**
 * Gera uma miniatura WebP otimizada
 */
async function createThumbnail(file: File, maxWidth = 600): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.src = objectUrl;
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error("Canvas failure"));
      
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Blob failure"));
      }, 'image/webp', 0.85);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Img load error"));
    };
  });
}

/**
 * Upload de foto com miniatura (Para fotos da galeria)
 */
export async function uploadPhotoWithThumbnail(
  file: File, 
  albumId: string,
  onProgress: (step: string) => void
): Promise<{ originalKey: string, thumbKey: string }> {
  const timestamp = Date.now();
  const safeName = file.name.replace(/[^a-zA-Z0-9.]/g, '_');
  
  const originalKey = `albums/${albumId}/originals/${timestamp}-${safeName}`;
  const thumbKey = `albums/${albumId}/thumbs/${timestamp}-${safeName}.webp`;

  onProgress('Original...');
  await uploadToR2Direct(file, originalKey);

  onProgress('Miniatura...');
  const thumbBlob = await createThumbnail(file);
  await uploadToR2Direct(thumbBlob, thumbKey);

  return { originalKey, thumbKey };
}

/**
 * Upload de arquivos únicos (Capa, Logo, etc)
 */
export async function uploadPhotoToR2(
  file: File, 
  path: string, 
  onProgress?: (p: number) => void
): Promise<{ url: string; key: string }> {
  if (onProgress) onProgress(50);
  const url = await uploadToR2Direct(file, path);
  if (onProgress) onProgress(100);
  return { url, key: path };
}

export interface R2ObjectInfo {
  key: string;
  size: number;
  lastModified: string;
}

const escapeXml = (str: string): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const unescapeXml = (str: string): string =>
  str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');

/**
 * Extrai a chave do objeto no R2 a partir de uma URL pública salva no banco.
 */
export function extractR2KeyFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const base = R2_CONFIG.publicUrl.replace(/\/+$/, '') + '/';
  if (!url.startsWith(base)) return null;
  const rawKey = url.slice(base.length).split('?')[0];
  if (!rawKey) return null;
  try {
    return decodeURIComponent(rawKey);
  } catch {
    return rawKey;
  }
}

/**
 * Lista todos os objetos do bucket R2 (opcionalmente filtrando por prefixo).
 */
export async function listR2Objects(
  prefix?: string,
  onProgress?: (loadedCount: number) => void
): Promise<R2ObjectInfo[]> {
  const objects: R2ObjectInfo[] = [];
  let continuationToken: string | undefined = undefined;

  while (true) {
    let url = `https://${R2_CONFIG.accountId}.r2.cloudflarestorage.com/${R2_CONFIG.bucketName}?list-type=2&max-keys=1000`;
    if (prefix) {
      url += `&prefix=${encodeURIComponent(prefix)}`;
    }
    if (continuationToken) {
      url += `&continuation-token=${encodeURIComponent(continuationToken)}`;
    }

    const response = await r2Client.fetch(url, { method: 'GET' });
    const xml = await response.text();
    if (!response.ok) {
      console.error(`[R2 List Error ${response.status}]:`, xml);
      throw new Error(`Falha ao listar R2: ${response.status}`);
    }

    const contentsMatches = xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g);
    for (const match of contentsMatches) {
      const block = match[1];
      const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/);
      const sizeMatch = block.match(/<Size>(\d+)<\/Size>/);
      const dateMatch = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/);

      if (keyMatch?.[1]) {
        objects.push({
          key: unescapeXml(keyMatch[1]),
          size: Number(sizeMatch?.[1] || 0),
          lastModified: dateMatch?.[1] || '',
        });
      }
    }

    if (onProgress) onProgress(objects.length);

    const isTruncated = xml.includes('<IsTruncated>true</IsTruncated>');
    const nextTokenMatch = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
    if (isTruncated && nextTokenMatch?.[1]) {
      continuationToken = unescapeXml(nextTokenMatch[1]);
    } else {
      break;
    }
  }

  return objects;
}

async function deleteR2SingleKey(key: string): Promise<boolean> {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  const url = `https://${R2_CONFIG.accountId}.r2.cloudflarestorage.com/${R2_CONFIG.bucketName}/${encodedKey}`;
  const res = await r2Client.fetch(url, { method: 'DELETE' });
  return res.ok || res.status === 404;
}

/**
 * Exclui uma lista de chaves no R2 em lotes de até 1.000 objetos por requisição.
 */
export async function deleteR2Keys(
  keys: string[],
  onProgress?: (deleted: number, total: number) => void
): Promise<{ deleted: number; failed: string[] }> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  const total = uniqueKeys.length;
  if (total === 0) return { deleted: 0, failed: [] };

  let deleted = 0;
  const failed: string[] = [];
  const batchSize = 1000;

  for (let i = 0; i < uniqueKeys.length; i += batchSize) {
    const batch = uniqueKeys.slice(i, i + batchSize);
    const xmlBody =
      `<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>false</Quiet>` +
      batch.map((k) => `<Object><Key>${escapeXml(k)}</Key></Object>`).join('') +
      `</Delete>`;

    let batchSucceeded = false;
    try {
      const url = `https://${R2_CONFIG.accountId}.r2.cloudflarestorage.com/${R2_CONFIG.bucketName}?delete`;
      const response = await r2Client.fetch(url, {
        method: 'POST',
        body: xmlBody,
        headers: { 'Content-Type': 'application/xml' },
      });

      if (response.ok) {
        const resXml = await response.text();
        const errorKeys = new Set<string>();
        const errMatches = resXml.matchAll(/<Error>[\s\S]*?<Key>([\s\S]*?)<\/Key>[\s\S]*?<\/Error>/g);
        for (const m of errMatches) {
          if (m[1]) errorKeys.add(unescapeXml(m[1]));
        }
        batch.forEach((k) => {
          if (errorKeys.has(k)) failed.push(k);
          else deleted++;
        });
        batchSucceeded = true;
      }
    } catch (err) {
      console.warn('Batch delete R2 falhou, usando fallback individual:', err);
    }

    if (!batchSucceeded) {
      const concurrency = 10;
      for (let j = 0; j < batch.length; j += concurrency) {
        const slice = batch.slice(j, j + concurrency);
        const results = await Promise.all(
          slice.map(async (k) => {
            try {
              const ok = await deleteR2SingleKey(k);
              return { k, ok };
            } catch {
              return { k, ok: false };
            }
          })
        );
        results.forEach(({ k, ok }) => {
          if (ok) deleted++;
          else failed.push(k);
        });
      }
    }

    if (onProgress) onProgress(deleted, total);
  }

  return { deleted, failed };
}

/**
 * Exclui todos os arquivos de um prefixo (ex: "albums/<albumId>/") no R2.
 */
export async function deleteR2Prefix(
  prefix: string,
  onProgress?: (deleted: number, total: number) => void
): Promise<{ deleted: number; failed: string[] }> {
  const objects = await listR2Objects(prefix);
  if (objects.length === 0) return { deleted: 0, failed: [] };
  return deleteR2Keys(
    objects.map((o) => o.key),
    onProgress
  );
}


import { S3Client } from "@aws-sdk/client-s3"

/**
 * Cliente S3 compatível com Cloudflare R2.
 * Requer as variáveis de ambiente:
 * - R2_ACCOUNT_ID
 * - R2_ACCESS_KEY_ID
 * - R2_SECRET_ACCESS_KEY
 * - R2_BUCKET_NAME
 * - R2_PUBLIC_BASE_URL  (URL pública do bucket ou domínio customizado)
 */

/** Lê uma variável de ambiente removendo espaços em branco acidentais (colagem). */
function env(name: string): string {
  return (process.env[name] ?? "").trim()
}

export const R2_BUCKET = env("R2_BUCKET_NAME")
export const R2_PUBLIC_BASE_URL = env("R2_PUBLIC_BASE_URL").replace(/\/+$/, "")

let cachedClient: S3Client | null = null

export function getR2Client(): S3Client {
  if (cachedClient) return cachedClient

  const accountId = env("R2_ACCOUNT_ID")
  const accessKeyId = env("R2_ACCESS_KEY_ID")
  const secretAccessKey = env("R2_SECRET_ACCESS_KEY")

  if (!accountId || !accessKeyId || !secretAccessKey || !R2_BUCKET) {
    throw new Error(
      "Configuração do R2 ausente. Defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_NAME.",
    )
  }

  cachedClient = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  })

  return cachedClient
}

export function isR2Configured(): boolean {
  return Boolean(
    env("R2_ACCOUNT_ID") &&
      env("R2_ACCESS_KEY_ID") &&
      env("R2_SECRET_ACCESS_KEY") &&
      env("R2_BUCKET_NAME") &&
      env("R2_PUBLIC_BASE_URL"),
  )
}

export function publicUrlFor(key: string): string {
  return `${R2_PUBLIC_BASE_URL}/${key}`
}

/** Prefixo (pasta) de uma coleção dentro do bucket. */
export function collectionPrefix(collectionId: string): string {
  return `collections/${collectionId}`
}

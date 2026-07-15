import { NextResponse } from "next/server"
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3"
import sharp from "sharp"
import {
  collectionPrefix,
  getR2Client,
  isR2Configured,
  publicUrlFor,
  R2_BUCKET,
} from "@/lib/r2"
import { DEFAULT_COLLECTION_ID, type CollectionManifest, type ManifestEntry } from "@/lib/types"

export const runtime = "nodejs"
export const maxDuration = 60

/** Remove todos os objetos existentes sob o prefixo da coleção. */
async function clearCollection(prefix: string) {
  const client = getR2Client()
  const list = await client.send(
    new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: `${prefix}/` }),
  )
  const objects = (list.Contents ?? []).map((o) => ({ Key: o.Key! })).filter((o) => o.Key)
  if (objects.length === 0) return
  await client.send(
    new DeleteObjectsCommand({
      Bucket: R2_BUCKET,
      Delete: { Objects: objects },
    }),
  )
}

export async function POST(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json(
      {
        error:
          "Cloudflare R2 não configurado. Defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME e R2_PUBLIC_BASE_URL.",
      },
      { status: 500 },
    )
  }

  try {
    const formData = await request.formData()
    const collectionId = (formData.get("collectionId") as string) || DEFAULT_COLLECTION_ID
    const files = formData.getAll("files").filter((f): f is File => f instanceof File)
    const originalNames = formData.getAll("originalNames").map((n) => String(n))

    if (files.length === 0) {
      return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 })
    }

    // A ordem de chegada (upload / grade) JÁ é a ordem final. NÃO ordenamos
    // nada aqui: sem sort por nome, data, tamanho ou id. O array é usado
    // exatamente como veio.
    const paired = files.map((file, i) => ({
      file,
      originalName: originalNames[i] ?? file.name,
    }))

    // Se TODOS os arquivos já vierem numerados (1.jpg, 2.jpg, ...), o número
    // original é preservado como nome final. Caso contrário, renumeramos pela
    // posição na ordem de upload.
    const numericBase = (name: string) => {
      const m = name.match(/^(\d+)\.(jpe?g|png|webp)$/i)
      return m ? m[1] : null
    }
    const allAlreadyNumbered = paired.every((p) => numericBase(p.originalName) !== null)

    const prefix = collectionPrefix(collectionId)
    const client = getR2Client()

    // Zera a coleção para que a nova ordem seja a única válida.
    await clearCollection(prefix)

    const savedAt = new Date().toISOString()
    const entries: ManifestEntry[] = []

    for (let i = 0; i < paired.length; i++) {
      // Se já numerado: o número do PRÓPRIO arquivo é o nome final E a ordem.
      // Assim o conteúdo nunca é remapeado — 1.jpg continua sendo o arquivo 1.
      // Se não numerado: usa a posição de upload (sem reordenar).
      const uploadPosition = i + 1
      const baseNumber = allAlreadyNumbered
        ? numericBase(paired[i].originalName)!
        : String(uploadPosition)
      const order = allAlreadyNumbered ? Number(baseNumber) : uploadPosition
      const finalName = `${baseNumber}.jpg`
      const key = `${prefix}/${finalName}`

      const inputBuffer = Buffer.from(await paired[i].file.arrayBuffer())
      // Força .jpg sempre, independente do formato original.
      const jpgBuffer = await sharp(inputBuffer)
        .rotate() // respeita orientação EXIF
        .jpeg({ quality: 90 })
        .toBuffer()

      await client.send(
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: key,
          Body: jpgBuffer,
          ContentType: "image/jpeg",
        }),
      )

      entries.push({
        original_name: paired[i].originalName,
        final_name: finalName,
        image_order: order,
        is_main: order === 1,
        created_at: savedAt,
        url: publicUrlFor(key),
      })
    }

    const manifest: CollectionManifest = {
      collection_id: collectionId,
      saved_at: savedAt,
      count: entries.length,
      entries,
    }

    // Persiste a ordem final oficial para exportações futuras.
    await client.send(
      new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: `${prefix}/manifest.json`,
        Body: JSON.stringify(manifest, null, 2),
        ContentType: "application/json",
      }),
    )

    return NextResponse.json(manifest)
  } catch (error) {
    console.error("[v0] Erro ao salvar no R2:", error)
    const message = error instanceof Error ? error.message : "Erro desconhecido ao salvar."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

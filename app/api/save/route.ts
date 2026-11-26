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

/** Remove todos os objetos existentes sob o prefixo informado. */
async function clearCollection(prefix: string) {
  const client = getR2Client()
  let continuationToken: string | undefined

  do {
    const list = await client.send(
      new ListObjectsV2Command({
        Bucket: R2_BUCKET,
        Prefix: `${prefix}/`,
        ContinuationToken: continuationToken,
      }),
    )

    const objects = (list.Contents ?? []).map((object) => ({ Key: object.Key! })).filter((object) => object.Key)

    if (objects.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: R2_BUCKET,
          Delete: { Objects: objects },
        }),
      )
    }

    continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined
  } while (continuationToken)
}

function sanitizePathSegment(value: string) {
  const sanitized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_./-]+|[_./-]+$/g, "")

  return sanitized || "SEM-CODIGO"
}

function numericBase(name: string) {
  const baseName = name.split("/").pop() ?? name
  const match = baseName.match(/^(\d+)\.(jpe?g|png|webp|avif|gif)$/i)
  return match ? match[1] : null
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
    const files = formData.getAll("files").filter((file): file is File => file instanceof File)
    const originalNames = formData.getAll("originalNames").map((name) => String(name))
    const folderCodes = formData.getAll("folderCodes").map((code) => String(code).trim())

    if (files.length === 0) {
      return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 })
    }

    const prefix = collectionPrefix(collectionId)
    const client = getR2Client()
    const savedAt = new Date().toISOString()

    const hasFolderCodes = folderCodes.some(Boolean)

    if (!hasFolderCodes) {
      const paired = files.map((file, index) => ({
        file,
        originalName: originalNames[index] ?? file.name,
      }))

      const allAlreadyNumbered = paired.every((pair) => numericBase(pair.originalName) !== null)

      await clearCollection(prefix)

      const entries: ManifestEntry[] = []

      for (let index = 0; index < paired.length; index++) {
        const uploadPosition = index + 1
        const baseNumber = allAlreadyNumbered
          ? numericBase(paired[index].originalName)!
          : String(uploadPosition)
        const order = allAlreadyNumbered ? Number(baseNumber) : uploadPosition
        const finalName = `${baseNumber}.jpg`
        const key = `${prefix}/${finalName}`

        const inputBuffer = Buffer.from(await paired[index].file.arrayBuffer())
        const jpgBuffer = await sharp(inputBuffer).rotate().jpeg({ quality: 90 }).toBuffer()

        await client.send(
          new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key: key,
            Body: jpgBuffer,
            ContentType: "image/jpeg",
          }),
        )

        entries.push({
          original_name: paired[index].originalName,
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

      await client.send(
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: `${prefix}/manifest.json`,
          Body: JSON.stringify(manifest, null, 2),
          ContentType: "application/json",
        }),
      )

      return NextResponse.json(manifest)
    }

    const groups = new Map<string, Array<{ file: File; originalName: string }>>()

    files.forEach((file, index) => {
      const rawCode = folderCodes[index] || "SEM-CODIGO"
      const code = sanitizePathSegment(rawCode)

      if (!groups.has(code)) groups.set(code, [])
      groups.get(code)!.push({
        file,
        originalName: originalNames[index] ?? file.name,
      })
    })

    const entries: ManifestEntry[] = []
    let globalOrder = 0

    for (const [code, group] of groups) {
      const codePrefix = `${prefix}/${code}`
      await clearCollection(codePrefix)

      const allAlreadyNumbered = group.every((item) => numericBase(item.originalName) !== null)

      for (let index = 0; index < group.length; index++) {
        const uploadPosition = index + 1
        const baseNumber = allAlreadyNumbered
          ? numericBase(group[index].originalName)!
          : String(uploadPosition)
        const imageOrder = allAlreadyNumbered ? Number(baseNumber) : uploadPosition
        const finalName = `${baseNumber}.jpg`
        const key = `${codePrefix}/${finalName}`

        const inputBuffer = Buffer.from(await group[index].file.arrayBuffer())
        const jpgBuffer = await sharp(inputBuffer).rotate().jpeg({ quality: 90 }).toBuffer()

        await client.send(
          new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key: key,
            Body: jpgBuffer,
            ContentType: "image/jpeg",
          }),
        )

        globalOrder += 1
        entries.push({
          original_name: group[index].originalName,
          final_name: `${code}/${finalName}`,
          image_order: globalOrder,
          is_main: imageOrder === 1,
          created_at: savedAt,
          url: publicUrlFor(key),
        })
      }
    }

    const manifest: CollectionManifest = {
      collection_id: collectionId,
      saved_at: savedAt,
      count: entries.length,
      entries,
    }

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
    console.error("[brk-link] Erro ao salvar no R2:", error)
    const message = error instanceof Error ? error.message : "Erro desconhecido ao salvar."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

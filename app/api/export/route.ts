import { GetObjectCommand } from "@aws-sdk/client-s3"
import JSZip from "jszip"
import { collectionPrefix, getR2Client, isR2Configured, R2_BUCKET } from "@/lib/r2"
import { DEFAULT_COLLECTION_ID, type CollectionManifest } from "@/lib/types"

export const runtime = "nodejs"
export const maxDuration = 60

/**
 * Gera um ZIP com as imagens já renomeadas (1.jpg, 2.jpg, ...),
 * respeitando exatamente a ordem final salva no manifesto.
 */
export async function GET(request: Request) {
  if (!isR2Configured()) {
    return new Response(JSON.stringify({ error: "Cloudflare R2 não configurado." }), {
      status: 500,
      headers: { "content-type": "application/json" },
    })
  }

  const { searchParams } = new URL(request.url)
  const collectionId = searchParams.get("collectionId") || DEFAULT_COLLECTION_ID
  const prefix = collectionPrefix(collectionId)
  const client = getR2Client()

  try {
    const manifestRes = await client.send(
      new GetObjectCommand({ Bucket: R2_BUCKET, Key: `${prefix}/manifest.json` }),
    )
    const manifestBody = await manifestRes.Body?.transformToString()
    if (!manifestBody) {
      return new Response(JSON.stringify({ error: "Nenhuma ordem salva." }), {
        status: 404,
        headers: { "content-type": "application/json" },
      })
    }

    const manifest: CollectionManifest = JSON.parse(manifestBody)
    const zip = new JSZip()

    // Ordena pela ordem final oficial antes de montar o ZIP.
    const ordered = [...manifest.entries].sort((a, b) => a.image_order - b.image_order)

    for (const entry of ordered) {
      const key = `${prefix}/${entry.final_name}`
      const obj = await client.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }))
      const bytes = await obj.Body?.transformToByteArray()
      if (bytes) {
        zip.file(entry.final_name, bytes)
      }
    }

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" })

    return new Response(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="imagens-${collectionId}.zip"`,
      },
    })
  } catch (error) {
    console.error("[v0] Erro ao exportar ZIP:", error)
    return new Response(JSON.stringify({ error: "Falha ao gerar o ZIP." }), {
      status: 500,
      headers: { "content-type": "application/json" },
    })
  }
}

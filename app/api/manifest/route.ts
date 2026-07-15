import { NextResponse } from "next/server"
import { GetObjectCommand } from "@aws-sdk/client-s3"
import { collectionPrefix, getR2Client, isR2Configured, R2_BUCKET } from "@/lib/r2"
import { DEFAULT_COLLECTION_ID } from "@/lib/types"

export const runtime = "nodejs"

/** Lê o manifesto persistido (ordem final oficial salva) de uma coleção. */
export async function GET(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json({ error: "Cloudflare R2 não configurado." }, { status: 500 })
  }

  const { searchParams } = new URL(request.url)
  const collectionId = searchParams.get("collectionId") || DEFAULT_COLLECTION_ID
  const prefix = collectionPrefix(collectionId)

  try {
    const client = getR2Client()
    const res = await client.send(
      new GetObjectCommand({ Bucket: R2_BUCKET, Key: `${prefix}/manifest.json` }),
    )
    const body = await res.Body?.transformToString()
    if (!body) {
      return NextResponse.json({ error: "Manifesto vazio." }, { status: 404 })
    }
    return NextResponse.json(JSON.parse(body))
  } catch {
    // Nenhum manifesto salvo ainda.
    return NextResponse.json({ error: "Nenhuma ordem salva encontrada." }, { status: 404 })
  }
}

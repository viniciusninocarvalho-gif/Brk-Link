/** Registro persistido por imagem — reflete a ordem final oficial. */
export interface ManifestEntry {
  original_name: string
  final_name: string // 1.jpg, 2.jpg, ...
  image_order: number // posição 1-based
  is_main: boolean // true apenas na posição 1
  created_at: string // ISO
  url: string // URL pública no R2
}

export interface CollectionManifest {
  collection_id: string
  saved_at: string
  count: number
  entries: ManifestEntry[]
}

/** Coleção padrão usada quando nenhuma é especificada. */
export const DEFAULT_COLLECTION_ID = "default"

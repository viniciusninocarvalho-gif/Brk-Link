"use client"

import { useCallback, useRef, useState } from "react"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable"
import { CheckCircle2, Download, ImagePlus, Loader2, Save, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SortableImageCard, type ImageItem } from "@/components/sortable-image-card"
import type { CollectionManifest } from "@/lib/types"

type Status = "idle" | "saving" | "saved" | "error"

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function ImageOrganizer() {
  const [items, setItems] = useState<ImageItem[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const [message, setMessage] = useState<string>("")
  const [manifest, setManifest] = useState<CollectionManifest | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith("image/"))
    if (incoming.length === 0) return
    const newItems: ImageItem[] = incoming.map((file) => ({
      id: makeId(),
      file,
      previewUrl: URL.createObjectURL(file),
      originalName: file.name,
    }))
    setItems((prev) => [...prev, ...newItems])
    setStatus("idle")
    setManifest(null)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragging(false)
      if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files)
    },
    [addFiles],
  )

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setItems((prev) => {
      const oldIndex = prev.findIndex((i) => i.id === active.id)
      const newIndex = prev.findIndex((i) => i.id === over.id)
      return arrayMove(prev, oldIndex, newIndex)
    })
    setStatus("idle")
    setManifest(null)
  }, [])

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((i) => i.id !== id)
    })
    setStatus("idle")
    setManifest(null)
  }, [])

  const clearAll = useCallback(() => {
    setItems((prev) => {
      prev.forEach((i) => URL.revokeObjectURL(i.previewUrl))
      return []
    })
    setStatus("idle")
    setManifest(null)
  }, [])

  const handleSave = useCallback(async () => {
    if (items.length === 0) return
    setStatus("saving")
    setMessage("")
    try {
      // A lista atual da grade (ordem de upload + rearranjo manual) JÁ é a
      // ordem final. Não aplicamos sort algum aqui — enviamos exatamente
      // nesta ordem. O servidor apenas persiste nessa mesma sequência.
      const finalImages = items // já na ordem correta

      const formData = new FormData()
      finalImages.forEach((item) => {
        formData.append("files", item.file)
        formData.append("originalNames", item.originalName)
      })

      const res = await fetch("/api/save", { method: "POST", body: formData })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Falha ao salvar.")

      setManifest(data as CollectionManifest)
      setStatus("saved")
      setMessage(`${data.count} imagens salvas no R2 na ordem final.`)
    } catch (err) {
      setStatus("error")
      setMessage(err instanceof Error ? err.message : "Erro ao salvar.")
    }
  }, [items])

  const handleDownloadZip = useCallback(() => {
    window.location.href = "/api/export"
  }, [])

  const isBusy = status === "saving"

  return (
    <div className="flex flex-col gap-6">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click()
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-border bg-card hover:border-primary/60 hover:bg-muted/40",
        )}
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Upload className="size-6" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">
            Arraste imagens aqui ou clique para selecionar
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Vários arquivos (JPG, PNG, WEBP). Todos serão exportados como .jpg
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ""
          }}
        />
      </div>

      {/* Barra de ações */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ImagePlus className="size-4" aria-hidden="true" />
            <span>
              <strong className="text-foreground">{items.length}</strong> imagens · posição{" "}
              <strong className="text-foreground">1</strong> = principal
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={clearAll} disabled={isBusy}>
              <Trash2 className="size-4" aria-hidden="true" />
              Limpar
            </Button>
            {status === "saved" && (
              <Button variant="outline" size="sm" onClick={handleDownloadZip}>
                <Download className="size-4" aria-hidden="true" />
                Baixar ZIP
              </Button>
            )}
            <Button size="sm" onClick={handleSave} disabled={isBusy}>
              {isBusy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {isBusy ? "Salvando..." : "Concluir e salvar"}
            </Button>
          </div>
        </div>
      )}

      {/* Mensagem de status */}
      {message && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
            status === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-primary/30 bg-primary/5 text-foreground",
          )}
          role="status"
        >
          {status === "saved" && <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />}
          <span>{message}</span>
        </div>
      )}

      {/* Grade com drag and drop */}
      {items.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((item, index) => (
                <SortableImageCard
                  key={item.id}
                  item={item}
                  position={index + 1}
                  onRemove={removeItem}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nenhuma imagem importada ainda.
        </p>
      )}

      {/* Resultado salvo (URLs públicas no R2) */}
      {manifest && (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Ordem final salva no R2</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Coleção <span className="font-mono">{manifest.collection_id}</span> ·{" "}
            {manifest.count} imagens
          </p>
          <ul className="mt-3 divide-y divide-border">
            {manifest.entries.map((entry) => (
              <li key={entry.final_name} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex h-6 min-w-6 items-center justify-center rounded bg-muted px-1 font-mono text-xs font-semibold text-foreground">
                  {entry.image_order}
                </span>
                <span className="font-mono text-xs font-semibold text-foreground">
                  {entry.final_name}
                </span>
                {entry.is_main && (
                  <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                    principal
                  </span>
                )}
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto truncate text-xs text-primary underline-offset-2 hover:underline"
                  title={entry.url}
                >
                  {entry.url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

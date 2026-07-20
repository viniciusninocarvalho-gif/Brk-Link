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
import { CheckCircle2, Copy, Download, ImagePlus, Loader2, Save, Trash2, Upload } from "lucide-react"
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
  const [message, setMessage] = useState("")
  const [manifest, setManifest] = useState<CollectionManifest | null>(null)
  const [copied, setCopied] = useState(false)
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
      const finalImages = items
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

  const handleCopyAllUrls = useCallback(() => {
    if (!manifest) return
    const text = manifest.entries.map((e) => e.url).join(" | ")
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }, [manifest])

  const isBusy = status === "saving"

  return (
    <div className="space-y-6">
      {/* Dropzone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click() }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          isDragging ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/60 hover:bg-muted/40",
        )}
      >
        <Upload className="h-8 w-8 text-muted-foreground" />
        <div>
          <p className="font-medium text-foreground">Arraste imagens aqui ou clique para selecionar</p>
          <p className="mt-1 text-xs text-muted-foreground">Vários arquivos (JPG, PNG, WEBP). Todos serão exportados como .jpg</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = "" }}
        />
      </div>

      {/* Barra de ações */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <p className="flex-1 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{items.length}</span> imagens · posição{" "}
            <span className="font-semibold text-foreground">1</span> = principal
          </p>
          <Button size="sm" variant="ghost" onClick={clearAll} disabled={isBusy}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Limpar
          </Button>
          {status === "saved" && (
            <Button size="sm" variant="outline" onClick={handleDownloadZip}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Baixar ZIP
            </Button>
          )}
          <Button size="sm" onClick={handleSave} disabled={isBusy}>
            {isBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            {isBusy ? "Salvando..." : "Concluir e salvar"}
          </Button>
        </div>
      )}

      {/* Mensagem de status */}
      {message && (
        <p className={cn("flex items-center gap-1.5 text-sm", status === "error" ? "text-destructive" : "text-emerald-500")}>
          {status === "saved" && <CheckCircle2 className="h-4 w-4" />} {message}
        </p>
      )}

      {/* Grade com drag and drop */}
      {items.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((item, index) => (
                <SortableImageCard key={item.id} item={item} index={index} onRemove={removeItem} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma imagem importada ainda.</p>
      )}

      {/* Resultado salvo (URLs publicas no R2) */}
      {manifest && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Ordem final salva no R2</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Coleção <span className="font-mono">{manifest.collection_id}</span> ·{" "}
                {manifest.count} imagens
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopyAllUrls}
              className="ml-4 shrink-0"
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              {copied ? "Copiado!" : "Copiar todos os links"}
            </Button>
          </div>
          <ol className="mt-3 space-y-1.5">
            {manifest.entries.map((entry) => (
              <li key={entry.final_name} className="flex items-center gap-3 rounded-md bg-muted/40 px-3 py-1.5">
                <span className="w-5 shrink-0 text-center text-xs font-bold text-muted-foreground">{entry.image_order}</span>
                <span className="w-16 shrink-0 font-mono text-xs text-foreground">{entry.final_name}</span>
                {entry.is_main && (
                  <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">principal</span>
                )}
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto truncate text-xs text-blue-400 hover:underline"
                >
                  {entry.url}
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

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
import {
  CheckCircle2,
  Copy,
  Download,
  FolderUp,
  Loader2,
  Save,
  Trash2,
  Upload,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SortableImageCard, type ImageItem } from "@/components/sortable-image-card"
import type { CollectionManifest } from "@/lib/types"

type Status = "idle" | "saving" | "saved" | "error"

type FolderGroup = {
  code: string
  files: File[]
  relativePaths: string[]
}

const imageFilePattern = /\.(avif|gif|jpe?g|png|webp)$/i

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function naturalCompare(a: string, b: string) {
  return a.localeCompare(b, "pt-BR", {
    numeric: true,
    sensitivity: "base",
  })
}

function getRelativePath(file: File) {
  const inputFile = file as File & { webkitRelativePath?: string }
  return inputFile.webkitRelativePath || file.name
}

function groupFolderFiles(fileList: FileList | File[]) {
  const groups = new Map<string, { files: File[]; relativePaths: string[] }>()

  Array.from(fileList).forEach((file) => {
    if (!file.type.startsWith("image/") && !imageFilePattern.test(file.name)) return

    const relativePath = getRelativePath(file)
    const segments = relativePath.split("/").filter(Boolean)
    const code = segments.length > 1 ? segments[segments.length - 2].trim() : "SEM-CODIGO"

    if (!groups.has(code)) {
      groups.set(code, { files: [], relativePaths: [] })
    }

    const group = groups.get(code)!
    group.files.push(file)
    group.relativePaths.push(relativePath)
  })

  return Array.from(groups, ([code, group]) => {
    const orderedFiles = group.files
      .map((file, index) => ({ file, relativePath: group.relativePaths[index] }))
      .sort(
        (a, b) =>
          naturalCompare(a.file.name, b.file.name) ||
          naturalCompare(a.relativePath, b.relativePath),
      )

    return {
      code,
      files: orderedFiles.map(({ file }) => file),
      relativePaths: orderedFiles.map(({ relativePath }) => relativePath),
    }
  }).sort((a, b) => naturalCompare(a.code, b.code))
}

export function ImageOrganizer() {
  const [items, setItems] = useState<ImageItem[]>([])
  const [folderGroups, setFolderGroups] = useState<FolderGroup[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const [message, setMessage] = useState("")
  const [manifest, setManifest] = useState<CollectionManifest | null>(null)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const resetSavedState = useCallback(() => {
    setStatus("idle")
    setMessage("")
    setManifest(null)
  }, [])

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).filter((file) => file.type.startsWith("image/"))
      if (incoming.length === 0) return

      const newItems: ImageItem[] = incoming.map((file) => ({
        id: makeId(),
        file,
        previewUrl: URL.createObjectURL(file),
        originalName: file.name,
      }))

      setItems((previous) => [...previous, ...newItems])
      setFolderGroups([])
      resetSavedState()
    },
    [resetSavedState],
  )

  const handleFolderSelection = useCallback(
    (fileList: FileList | File[]) => {
      const groups = groupFolderFiles(fileList)

      if (groups.length === 0) {
        setStatus("error")
        setMessage("Nenhuma imagem válida foi encontrada na pasta selecionada.")
        return
      }

      setItems((previous) => {
        previous.forEach((item) => URL.revokeObjectURL(item.previewUrl))
        return []
      })
      setFolderGroups(groups)
      resetSavedState()

      const imageCount = groups.reduce((total, group) => total + group.files.length, 0)
      setMessage(
        `${groups.length} códigos e ${imageCount} imagens identificados. Confira a lista e clique em salvar.`,
      )
    },
    [resetSavedState],
  )

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault()
      setIsDragging(false)
      if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files)
    },
    [addFiles],
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      if (!over || active.id === over.id) return

      setItems((previous) => {
        const oldIndex = previous.findIndex((item) => item.id === active.id)
        const newIndex = previous.findIndex((item) => item.id === over.id)
        return arrayMove(previous, oldIndex, newIndex)
      })
      resetSavedState()
    },
    [resetSavedState],
  )

  const removeItem = useCallback(
    (id: string) => {
      setItems((previous) => {
        const target = previous.find((item) => item.id === id)
        if (target) URL.revokeObjectURL(target.previewUrl)
        return previous.filter((item) => item.id !== id)
      })
      resetSavedState()
    },
    [resetSavedState],
  )

  const clearAll = useCallback(() => {
    setItems((previous) => {
      previous.forEach((item) => URL.revokeObjectURL(item.previewUrl))
      return []
    })
    setFolderGroups([])
    resetSavedState()
  }, [resetSavedState])

  const handleSave = useCallback(async () => {
    const filesToSave =
      folderGroups.length > 0
        ? folderGroups.flatMap((group) => group.files)
        : items.map((item) => item.file)

    if (filesToSave.length === 0) return

    setStatus("saving")
    setMessage("")

    try {
      const formData = new FormData()

      if (folderGroups.length > 0) {
        folderGroups.forEach((group) => {
          group.files.forEach((file, index) => {
            formData.append("files", file)
            formData.append("originalNames", `${group.code}/${file.name}`)
            formData.append("folderCodes", group.code)
            formData.append("relativePaths", group.relativePaths[index])
          })
        })
      } else {
        items.forEach((item) => {
          formData.append("files", item.file)
          formData.append("originalNames", item.originalName)
        })
      }

      const response = await fetch("/api/save", { method: "POST", body: formData })
      const responseText = await response.text()
      const contentType = response.headers.get("content-type") || ""
      let data: CollectionManifest | { error?: string } | null = null

      if (responseText) {
        try {
          data = JSON.parse(responseText) as CollectionManifest | { error?: string }
        } catch {
          data = null
        }
      }

      if (!response.ok) {
        const apiError = data && "error" in data ? data.error : undefined
        const responseType = contentType.includes("text/html")
          ? "HTML"
          : contentType || "conteúdo desconhecido"
        throw new Error(
          apiError ||
            `A rota /api/save retornou ${responseType} (status ${response.status}) em vez de uma resposta JSON. Verifique a proteção do preview da Vercel e as variáveis de ambiente do R2.`,
        )
      }

      if (!data || !contentType.includes("application/json")) {
        throw new Error(
          `A rota /api/save retornou ${contentType || "conteúdo não identificado"} (status ${response.status}) em vez de JSON. Verifique se o preview da Vercel está protegido.`,
        )
      }

      setManifest(data as CollectionManifest)
      setStatus("saved")
      setMessage(
        folderGroups.length > 0
          ? `${filesToSave.length} imagens de ${folderGroups.length} códigos foram salvas no R2, em ordem por código.`
          : `${(data as CollectionManifest).count} imagens salvas no R2 na ordem final.`,
      )
    } catch (error) {
      setStatus("error")
      setMessage(error instanceof Error ? error.message : "Erro ao salvar.")
    }
  }, [folderGroups, items])

  const handleDownloadZip = useCallback(() => {
    window.location.href = "/api/export"
  }, [])

  const handleCopyAllUrls = useCallback(() => {
    if (!manifest) return

    const text = manifest.entries.map((entry) => entry.url).join(" | ")
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }, [manifest])

  const isBusy = status === "saving"
  const folderImageCount = folderGroups.reduce((total, group) => total + group.files.length, 0)

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") inputRef.current?.click()
          }}
          className={cn(
            "flex min-h-52 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
            isDragging
              ? "border-primary bg-primary/5"
              : "border-border bg-card hover:border-primary/60 hover:bg-muted/40",
          )}
        >
          <Upload className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="font-medium text-foreground">Arraste imagens ou clique para selecionar</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Modo avulso: ordene as imagens manualmente antes de salvar.
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files)
              event.target.value = ""
            }}
          />
        </div>

        <div
          onClick={() => folderInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") folderInputRef.current?.click()
          }}
          className="flex min-h-52 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-card px-6 py-10 text-center transition-colors hover:border-primary/60 hover:bg-muted/40"
        >
          <FolderUp className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="font-medium text-foreground">Selecionar pasta com códigos</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Escolha uma pasta principal com subpastas como CAX001, CAX002 e CAX003.
            </p>
          </div>
          <input
            ref={folderInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) handleFolderSelection(event.target.files)
              event.target.value = ""
            }}
            {...({
              webkitdirectory: "",
              directory: "",
            } as React.InputHTMLAttributes<HTMLInputElement>)}
          />
        </div>
      </div>

      {folderGroups.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Pastas identificadas</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {folderGroups.length} códigos · {folderImageCount} imagens · ordem alfabética e numérica por código
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={clearAll} disabled={isBusy}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Limpar lote
            </Button>
          </div>
          <div className="mt-3 max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {folderGroups.map((group) => (
              <div key={group.code} className="flex items-center justify-between gap-4 px-3 py-2.5">
                <span className="font-mono text-sm font-semibold text-foreground">{group.code}</span>
                <span className="text-xs text-muted-foreground">{group.files.length} imagem(ns)</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(items.length > 0 || folderGroups.length > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <p className="flex-1 text-xs text-muted-foreground">
            {folderGroups.length > 0 ? (
              <>
                <span className="font-semibold text-foreground">{folderImageCount}</span> imagens em{" "}
                <span className="font-semibold text-foreground">{folderGroups.length}</span> códigos
              </>
            ) : (
              <>
                <span className="font-semibold text-foreground">{items.length}</span> imagens · posição{" "}
                <span className="font-semibold text-foreground">1</span> = principal
              </>
            )}
          </p>
          {folderGroups.length === 0 && (
            <Button size="sm" variant="ghost" onClick={clearAll} disabled={isBusy}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Limpar
            </Button>
          )}
          {status === "saved" && (
            <Button size="sm" variant="outline" onClick={handleDownloadZip}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Baixar ZIP
            </Button>
          )}
          <Button size="sm" onClick={handleSave} disabled={isBusy}>
            {isBusy ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-3.5 w-3.5" />
            )}
            {isBusy
              ? "Salvando..."
              : folderGroups.length > 0
                ? `Salvar ${folderGroups.length} códigos`
                : "Concluir e salvar"}
          </Button>
        </div>
      )}

      {message && (
        <p
          className={cn(
            "flex items-center gap-1.5 text-sm",
            status === "error" ? "text-destructive" : "text-emerald-500",
          )}
        >
          {status === "saved" && <CheckCircle2 className="h-4 w-4" />} {message}
        </p>
      )}

      {items.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((item) => item.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((item, index) => (
                <SortableImageCard key={item.id} item={item} index={index} onRemove={removeItem} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : folderGroups.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nenhuma imagem ou pasta importada ainda.
        </p>
      ) : null}

      {manifest && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Ordem final salva no R2</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Coleção <span className="font-mono">{manifest.collection_id}</span> · {manifest.count} imagens
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={handleCopyAllUrls} className="shrink-0">
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              {copied ? "Copiado!" : "Copiar todos os links"}
            </Button>
          </div>
          <ol className="mt-3 space-y-1.5">
            {manifest.entries.map((entry) => (
              <li
                key={entry.final_name}
                className="flex items-center gap-3 rounded-md bg-muted/40 px-3 py-1.5"
              >
                <span className="w-5 shrink-0 text-center text-xs font-bold text-muted-foreground">
                  {entry.image_order}
                </span>
                <span className="w-24 shrink-0 truncate font-mono text-xs text-foreground">
                  {entry.final_name}
                </span>
                {entry.is_main && (
                  <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    principal
                  </span>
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

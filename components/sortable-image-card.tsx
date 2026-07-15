"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical, Star, X } from "lucide-react"
import { cn } from "@/lib/utils"

export interface ImageItem {
  id: string
  file: File
  previewUrl: string
  originalName: string
}

interface SortableImageCardProps {
  item: ImageItem
  position: number
  onRemove: (id: string) => void
}

export function SortableImageCard({ item, position, onRemove }: SortableImageCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })

  const isMain = position === 1

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative overflow-hidden rounded-lg border bg-card",
        isMain ? "border-primary ring-2 ring-primary/40" : "border-border",
        isDragging && "z-10 opacity-60 shadow-lg",
      )}
    >
      {/* Badge de posição */}
      <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
        <span
          className={cn(
            "flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-sm font-semibold tabular-nums",
            isMain ? "bg-primary text-primary-foreground" : "bg-foreground/80 text-background",
          )}
        >
          {position}
        </span>
        {isMain && (
          <span className="flex items-center gap-1 rounded-md bg-primary px-1.5 py-1 text-xs font-medium text-primary-foreground">
            <Star className="size-3 fill-current" aria-hidden="true" />
            Principal
          </span>
        )}
      </div>

      {/* Botão remover */}
      <button
        type="button"
        onClick={() => onRemove(item.id)}
        aria-label={`Remover imagem na posição ${position}`}
        className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 transition-opacity hover:bg-destructive hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
      >
        <X className="size-4" aria-hidden="true" />
      </button>

      {/* Alça de arraste */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Arrastar imagem na posição ${position}`}
        className="absolute bottom-2 right-2 z-10 flex size-7 cursor-grab touch-none items-center justify-center rounded-md bg-background/80 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>

      {/* Imagem */}
      <div className="aspect-square w-full bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.previewUrl || "/placeholder.svg"}
          alt={item.originalName}
          className="h-full w-full object-cover"
          draggable={false}
        />
      </div>

      {/* Rodapé: nome final (autoritativo, segue a posição visual) + original */}
      <div className="flex items-center justify-between gap-2 border-t border-border px-2.5 py-1.5">
        <span
          className={cn(
            "rounded px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
            isMain ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
          )}
        >
          {position}.jpg
        </span>
        <span
          className="truncate text-xs text-muted-foreground line-through decoration-muted-foreground/40"
          title={`Nome original: ${item.originalName}`}
        >
          {item.originalName}
        </span>
      </div>
    </div>
  )
}

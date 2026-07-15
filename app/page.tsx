import { Layers } from "lucide-react"
import { ImageOrganizer } from "@/components/image-organizer"

export default function Page() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <header className="mb-8 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Layers className="size-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground text-balance">
            Organizador de Imagens
          </h1>
          <p className="text-sm text-muted-foreground">
            Importe, reordene por arraste e salve a ordem final como 1.jpg, 2.jpg...
          </p>
        </div>
      </header>

      <ImageOrganizer />
    </main>
  )
}

import { getAnnouncementImage } from "@/lib/data/announcements";

/** Obrázek oznámení z databáze (veřejný – zobrazuje se hostům na webu). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const image = await getAnnouncementImage(id);
  if (!image) return new Response("Obrázek nenalezen", { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.type,
      // adresa obsahuje verzi, takže se může dlouho ukládat
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

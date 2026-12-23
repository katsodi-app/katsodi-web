import { uuid } from "@/lib/server/contracts";
import { reportedImage } from "@/lib/server/moderation";
export const runtime = "nodejs";

/** The reported picture, for the administrator while the report is open. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ reportId: string }> },
) {
  const { reportId } = await params;
  const image = uuid.safeParse(reportId).success
    ? await reportedImage(reportId).catch(() => null)
    : null;
  if (!image)
    return Response.json(
      { error: "unavailable" },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="report.webp"',
    },
  });
}

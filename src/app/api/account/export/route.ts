import { requireApiUser, respond } from "@/lib/api";
import { exportAccount } from "@/lib/account/export";

export const maxDuration = 300;

/** Everything we know about the signed-in student, as a ZIP file. */
export async function GET() {
  return respond(async () => {
    const user = await requireApiUser();
    return new Response(exportAccount(user.id, user.email), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="lernbuddy-${new Date().toISOString().slice(0, 10)}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  });
}

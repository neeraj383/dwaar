import { apiAdmin, route } from "@/lib/http";
import { templateCsv } from "@/lib/importListings";

// GET /api/admin/import/template — any admin. Downloads a starter CSV with the right columns.
export const GET = route(async () => {
  await apiAdmin("import");
  return new Response(templateCsv(), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="homes-import-template.csv"',
    },
  });
});

import { handleFeedback } from "@/lib/case-share/http";
import { getCaseService } from "@/lib/case-share/server-runtime";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  return handleFeedback(request, getCaseService(), id);
}

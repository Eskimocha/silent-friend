import { handleStatus } from "@/lib/case-share/http";
import { getCaseService } from "@/lib/case-share/server-runtime";

export async function GET(request: Request) {
  return handleStatus(request, getCaseService());
}

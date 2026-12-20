import { handleAdminList } from "@/lib/case-share/http";
import { adminGuard, getCaseService } from "@/lib/case-share/server-runtime";

export async function GET(request: Request) {
  return handleAdminList(request, getCaseService(), adminGuard);
}

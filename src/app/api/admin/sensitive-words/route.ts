import { handleAddWord } from "@/lib/case-share/http";
import { adminGuard, getCaseService } from "@/lib/case-share/server-runtime";

export async function POST(request: Request) {
  return handleAddWord(request, getCaseService(), adminGuard);
}

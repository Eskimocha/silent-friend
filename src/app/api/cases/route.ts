import { handlePublicList, handleSubmit } from "@/lib/case-share/http";
import { publicCorsPreflight } from "@/lib/gallery-cors";
import { getCaseService } from "@/lib/case-share/server-runtime";

export async function GET(request: Request) {
  return handlePublicList(request, getCaseService());
}

export async function POST(request: Request) {
  return handleSubmit(request, getCaseService());
}

export async function OPTIONS(request: Request) {
  return publicCorsPreflight(request);
}

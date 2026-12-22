/** 公开只读接口的 CORS：博客或其它站点可拉列表；投票仍须同源（见 /embed iframe）。 */

const ALLOW_HEADERS = "content-type";
const ALLOW_METHODS = "GET, OPTIONS";

export function publicCorsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  headers.set("Access-Control-Allow-Origin", origin && origin.length > 0 ? origin : "*");
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", ALLOW_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOW_HEADERS);
  return headers;
}

export function publicCorsPreflight(request: Request): Response {
  return new Response(null, { status: 204, headers: publicCorsHeaders(request) });
}

export function withPublicCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of publicCorsHeaders(request)) {
    headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

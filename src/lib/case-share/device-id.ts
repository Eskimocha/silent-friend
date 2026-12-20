/** 客户端生成的匿名设备编号。用来判断同一台设备是否已经对这篇案例投过票。 */

export const DEVICE_ID_HEADER = "x-silent-friend-device-id";

const DEVICE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeDeviceId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return DEVICE_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/** 头和正文都带时必须一致；缺一边就用另一边。 */
export function readVoteDeviceId(headerValue: string | null, bodyValue: unknown): string | null {
  const header = headerValue == null || headerValue.trim() === "" ? null : normalizeDeviceId(headerValue);
  const body = bodyValue === undefined || bodyValue === null || bodyValue === "" ? null : normalizeDeviceId(bodyValue);
  if (headerValue != null && headerValue.trim() !== "" && header === null) return null;
  if (bodyValue !== undefined && bodyValue !== null && bodyValue !== "" && body === null) return null;
  if (header && body && header !== body) return null;
  return header ?? body;
}

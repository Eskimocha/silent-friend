/**
 * 会话内可以走到做法页和文字稿。整页刷新后模块重新加载，标记消失，那些页面回到 /。
 */
let alive = false;

export function markSession(): void {
  alive = true;
}

export function isSessionAlive(): boolean {
  return alive;
}

export function resetSessionForTests(): void {
  alive = false;
}

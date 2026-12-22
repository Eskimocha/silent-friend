type StatusListener = (message: string) => void;

let listener: StatusListener | null = null;

export function setRefineStatusListener(next: StatusListener | null) {
  listener = next;
}

export function reportRefineStatus(message: string) {
  try {
    listener?.(message);
  } catch {
    // 状态回调不得拖垮模型加载或页面
  }
}

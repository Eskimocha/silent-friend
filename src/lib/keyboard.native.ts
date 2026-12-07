import { Capacitor } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";

let prepared = false;

export type KeyboardHeightListener = (heightPx: number) => void;

/**
 * iOS：关掉 accessory 横栏；监听键盘高度，便于把「输入框+写下」钉在键盘上方。
 * resize 模式由 capacitor.config 的 KeyboardResize.Body 控制（若未真正缩窗，仍靠 JS 高度）。
 */
export async function prepareNativeKeyboard(
  onHeight?: KeyboardHeightListener,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => undefined;

  if (!prepared) {
    prepared = true;
    try {
      await Keyboard.setAccessoryBarVisible({ isVisible: false });
    } catch (error) {
      console.warn("keyboard accessory hide failed", error);
    }
    try {
      await Keyboard.setScroll({ isDisabled: false });
    } catch {
      // 旧插件可无此方法
    }
  }

  if (!onHeight) return () => undefined;

  const show = await Keyboard.addListener("keyboardWillShow", (info) => {
    onHeight(info.keyboardHeight);
  });
  const didShow = await Keyboard.addListener("keyboardDidShow", (info) => {
    onHeight(info.keyboardHeight);
  });
  const hide = await Keyboard.addListener("keyboardWillHide", () => {
    onHeight(0);
  });

  return () => {
    void show.remove();
    void didShow.remove();
    void hide.remove();
  };
}

/** 把整块写作区（输入框+写下）滚进可视区，优先露出底部按钮。 */
export function scrollFieldIntoView(el: HTMLElement | null) {
  if (!el) return;
  try {
    el.scrollIntoView({ block: "end", inline: "nearest", behavior: "smooth" });
  } catch {
    try {
      el.scrollIntoView(false);
    } catch {
      // 忽略
    }
  }
}

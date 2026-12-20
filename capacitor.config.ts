import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

/**
 * Capacitor 壳加载 Next 静态导出目录 out/。
 * 业务 UI 仍是现有 Web 应用，不另起一套。
 * iOS 本地通知由 @capacitor/local-notifications 提供。
 * Keyboard.resize=Body：只缩 body，避免 native 整窗缩放在真机输入时丢焦点。
 */
const config: CapacitorConfig = {
  appId: "com.silentfriend.app",
  appName: "寂静的朋友",
  webDir: "out",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  ios: {
    // 默认 never；显式写出，避免键盘/safe-area 改 contentInset 顶布局。
    contentInset: "never",
  },
  plugins: {
    Keyboard: {
      resize: KeyboardResize.Body,
    },
    LocalNotifications: {
      smallIcon: "ic_stat_icon_config_sample",
      iconColor: "#5B6B4A",
    },
  },
};

export default config;

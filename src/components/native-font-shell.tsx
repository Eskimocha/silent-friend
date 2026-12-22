"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

/** 原生壳给 html 加上 native-shell，字体改走系统默认。网页不加这个类。 */
export function NativeFontShell() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    document.documentElement.classList.add("native-shell");
    return () => document.documentElement.classList.remove("native-shell");
  }, []);
  return null;
}

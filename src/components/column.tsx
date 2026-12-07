import type { ReactNode } from "react";

/** 主栏：吃满一屏高度，顶部避开刘海；子内容用 flex 自己分配，避免整页先被顶出视口。 */
export function Column({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
      {children}
    </main>
  );
}

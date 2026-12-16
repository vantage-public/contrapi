import { Toast, Toaster as ArkToaster, createToaster } from "@ark-ui/react/toast";
import { CircleCheck, X } from "lucide-react";

const toaster = createToaster({ placement: "top-end", gap: 12, overlap: false });

export function showToast(title: string) {
  toaster.create({ title, type: "success", duration: 4000 });
}

/** Mount once: the app's success notices (Strapi's top-right toasts). */
export function Toaster() {
  return (
    <ArkToaster toaster={toaster}>
      {(toast) => (
        <Toast.Root className="flex min-w-72 items-center gap-3 rounded-md border border-[#c6f0c2] bg-[#eafbe7] px-4 py-3 text-neutral-800 shadow-lg">
          <CircleCheck size={18} className="text-[#2f6846]" />
          <Toast.Title className="flex-1 font-semibold">{toast.title}</Toast.Title>
          <Toast.CloseTrigger aria-label="Close" className="text-neutral-600 hover:text-neutral-800">
            <X size={14} />
          </Toast.CloseTrigger>
        </Toast.Root>
      )}
    </ArkToaster>
  );
}

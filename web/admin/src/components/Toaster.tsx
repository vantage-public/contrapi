import { Toast, Toaster as ArkToaster, createToaster } from "@ark-ui/react/toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";

const toaster = createToaster({ placement: "top-end", gap: 12, overlap: false });

export function showToast(title: string, type: "success" | "error" = "success", description?: string) {
  toaster.create({ title, type, description, duration: type === "error" ? 6000 : description ? 6000 : 4000 });
}

/** Mount once: the app's notices (Strapi's top-right toasts), green for success, red for errors. */
export function Toaster() {
  return (
    <ArkToaster toaster={toaster}>
      {(toast) => {
        const error = toast.type === "error";
        return (
          <Toast.Root
            className={`flex max-w-md min-w-72 items-center gap-3 rounded-md border px-4 py-3 text-neutral-800 shadow-lg ${
              error ? "border-red-200 bg-red-50" : "border-[#c6f0c2] bg-[#eafbe7]"
            }`}
          >
            {error ? <CircleAlert size={18} className="shrink-0 text-red-600" /> : <CircleCheck size={18} className="shrink-0 text-[#2f6846]" />}
            <div className="flex-1">
              <Toast.Title className="font-semibold">{toast.title}</Toast.Title>
              {toast.description && <Toast.Description className="text-sm">{toast.description}</Toast.Description>}
            </div>
            <Toast.CloseTrigger aria-label="Close" className="text-neutral-600 hover:text-neutral-800">
              <X size={14} />
            </Toast.CloseTrigger>
          </Toast.Root>
        );
      }}
    </ArkToaster>
  );
}

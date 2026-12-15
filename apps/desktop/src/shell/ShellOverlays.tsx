import { Button, Dialog, floatingTheme, ToastViewport, useI18n } from "@voltip/ui";
import { useAppearance } from "../app/appearance";
import { useShell } from "../app/shell-context";

/** Confirmation dialog and toast viewport shared by the desktop shell. */
export function ShellOverlays() {
  const shell = useShell();
  const appearance = useAppearance();
  const { t } = useI18n();
  return (
    <>
      <Dialog
        open={shell.pending !== undefined}
        title={shell.pending?.title ?? ""}
        facts={shell.pending?.facts}
        onClose={shell.closeConfirm}
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={shell.closeConfirm} data-autofocus>
              {shell.pending?.cancelLabel ?? t("common.cancel")}
            </Button>
            <Button
              size="sm"
              variant={shell.pending?.tone === "primary" ? "primary" : "danger"}
              onClick={() => {
                shell.pending?.onConfirm();
                shell.closeConfirm();
              }}>
              {shell.pending?.confirmLabel}
            </Button>
          </>
        }>
        {shell.pending?.body}
      </Dialog>
      <div data-voltip-floating="">
        <ToastViewport
          toasts={shell.toasts.toasts}
          onDismiss={shell.toasts.dismiss}
          theme={floatingTheme(appearance.resolvedTheme)}
        />
      </div>
    </>
  );
}

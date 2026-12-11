"use client";

import { IconCopy } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** A message to paste into Instagram or an email, with a copy button. */
export function MessageBox({ text, label }: { text: string; label?: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("dashboard.outreachPage.copied"));
    } catch {
      toast.error(t("dashboard.outreachPage.notCopied"));
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs font-medium">
          {label}
        </span>
        <Button variant="outline" size="xs" onClick={() => void copy()}>
          <IconCopy />
          {t("dashboard.outreachPage.copy")}
        </Button>
      </div>
      <p className="bg-muted/40 rounded-md border p-3 text-sm break-words whitespace-pre-wrap">
        {text}
      </p>
    </div>
  );
}

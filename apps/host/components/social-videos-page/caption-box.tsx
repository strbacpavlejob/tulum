"use client";

import { IconCopy } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface CaptionBoxProps {
  label: string;
  caption: string;
}

/** A caption to paste into a post, with a button that copies it. */
export function CaptionBox({ label, caption }: CaptionBoxProps) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      toast.success(t("dashboard.socialVideosPage.publication.copied"));
    } catch {
      toast.error(t("dashboard.socialVideosPage.publication.notCopied"));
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
          {t("dashboard.socialVideosPage.publication.copy")}
        </Button>
      </div>
      <p className="bg-muted/40 max-h-40 overflow-y-auto rounded-md border p-2 text-xs break-words whitespace-pre-wrap">
        {caption}
      </p>
    </div>
  );
}

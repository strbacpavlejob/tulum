"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ConfirmPostDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (permalink: string) => void;
}

/** After posting the video in the TikTok app: marks it posted, with its link if given. */
export function ConfirmPostDialog({
  open,
  onClose,
  onConfirm,
}: ConfirmPostDialogProps) {
  const { t } = useTranslation();
  const [permalink, setPermalink] = useState("");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard.socialVideosPage.actions.confirmTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("dashboard.socialVideosPage.actions.confirmDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="tiktok-permalink">
            {t("dashboard.socialVideosPage.actions.linkLabel")}
          </Label>
          <Input
            id="tiktok-permalink"
            type="url"
            inputMode="url"
            placeholder="https://www.tiktok.com/@…/video/…"
            value={permalink}
            onChange={(event) => setPermalink(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("dashboard.socialVideosPage.actions.cancel")}
          </Button>
          <Button onClick={() => onConfirm(permalink.trim())}>
            {t("dashboard.socialVideosPage.actions.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

-- =========================================================================
-- Beynoun — gallery photos left behind by a deleted site (Anas, 2026-12-11)
-- =========================================================================
-- Deleting a site asks «هل تحذف الصور معه؟». Ticked: its photos go with it
-- (app/api/themes/[id] DELETE ?deleteImages=1). Unticked: the photos that no
-- other site of the owner uses stay in the gallery for 15 days, marked here.
-- The daily sweep (app/api/cron/gallery-sweep) then deletes the ones still
-- unused, and clears the mark on any the owner has put back on a site.
-- =========================================================================

ALTER TABLE public.gallery_images
  ADD COLUMN IF NOT EXISTS orphaned_at timestamptz;

CREATE INDEX IF NOT EXISTS gallery_images_orphaned_idx
  ON public.gallery_images(orphaned_at)
  WHERE orphaned_at IS NOT NULL;

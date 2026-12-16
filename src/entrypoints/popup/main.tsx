import { draftRoute } from '@/ui/library/use-draft';
import { mountPage } from '@/ui/mount';
import { PopupPage } from './PopupPage';

// The popup closed while an editor was open: reopen on it, with the unsaved form (D65).
const draft = draftRoute();
if (draft && window.location.hash === '') {
  window.location.hash = draft;
}

void mountPage(PopupPage);

// Telegram's page on some Android phones refuses the clipboard, but still
// allows the older way of copying a selection.
function copySelection(text, doc) {
  const box = doc.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
  doc.body.append(box);
  try {
    box.select();
    box.setSelectionRange(0, text.length);
    return doc.execCommand("copy");
  } catch {
    return false;
  } finally {
    box.remove();
  }
}

/** True when the text is now on the clipboard. */
export async function copyText(text, { clipboard = globalThis.navigator?.clipboard, doc = globalThis.document } = {}) {
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return copySelection(text, doc);
  }
}

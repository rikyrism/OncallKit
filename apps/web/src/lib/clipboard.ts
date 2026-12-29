/**
 * Copy text and say whether it worked. `navigator.clipboard` only exists on HTTPS and localhost, so
 * a self-hosted install opened over plain HTTP falls back to copying a selection.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const focused = document.activeElement;
    const area = document.createElement("textarea");
    area.value = text;
    area.readOnly = true;
    area.className = "sr-only";
    // Inside the open dialog, if there is one: its focus trap would take the selection back.
    (focused?.closest("[role=dialog]") ?? document.body).append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    if (focused instanceof HTMLElement) focused.focus();
    return copied;
  }
}

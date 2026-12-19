/** Each badged button of a server render: its words and the user-signature badges in the strip beside it, where the panel's rows carry none. */
export function badgedButtons(html: string): { label: string; badges: number }[] {
  return html
    .split('<span class="mc-button-badged')
    .slice(1)
    .map((wrapper) => ({
      label: wrapper.match(/<button[^>]*>([^<]*)/)?.[1] ?? "",
      badges: wrapper.match(/<span class="mc-badge" data-badge="user-signature">/g)?.length ?? 0,
    }));
}

/** The badges of the one button named `label`. */
export function badgesOn(html: string, label: string): number {
  const found = badgedButtons(html).filter((button) => button.label === label);
  if (found.length !== 1) throw new Error(`${found.length} badged buttons named ${label}`);
  return found[0].badges;
}

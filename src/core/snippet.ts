// A teaser, not the message: enough to tell the visitor what it's about, so the card stays one
// small line and the reply itself is read in the chat. Cut at a word, never mid-word.
const SNIPPET = 60

export function snippet(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim()
  if (flat.length <= SNIPPET) return flat
  const cut = flat.slice(0, SNIPPET)
  const space = cut.lastIndexOf(' ')
  return `${(space > SNIPPET / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?—–-]+$/, '')}…`
}

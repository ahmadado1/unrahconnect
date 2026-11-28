// Ask the AI guide from inside a guide page (Umrah steps, Hajj days, Madinah visits...).
// Same server function and the same weekly free limit as the AI Guide screen; the page the
// user is reading is sent along, so the answer is about that page.
import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase"

const LINK_MARKER_RE = /\[LINK:\s*([^|\]]+?)\s*\|\s*([^\]]+?)\]/gi

export const AI_LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  ar: "Arabic",
  fr: "French",
  ur: "Urdu",
  tr: "Turkish",
  bn: "Bangla",
}

/** Hide [LINK: ...] buttons (and a half-received one while streaming). */
export function cleanAiText(raw: string) {
  let text = String(raw || "").replace(LINK_MARKER_RE, "")
  const idx = text.lastIndexOf("[LINK:")
  if (idx !== -1 && !text.slice(idx).includes("]")) text = text.slice(0, idx)
  return text.replace(/\n{3,}/g, "\n\n").trim()
}

export type InlineAskResult = { text: string; remaining: number | null }

/**
 * Streams the answer. onText gets the whole answer so far.
 * Throws Error("ai_limit") when the free questions of the week are used up,
 * Error("ai_login") when the user must log in, or another Error on failure.
 */
export async function askAiInline(opts: {
  question: string
  history?: { role: "user" | "assistant"; content: string }[]
  pageContext: string
  language: string
  userName?: string
  accountType: string
  onText: (text: string) => void
  signal?: AbortSignal
}): Promise<InlineAskResult> {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token || supabaseAnonKey
  const messages = [...(opts.history ?? []), { role: "user" as const, content: opts.question }]
  const response = await fetch(`${supabaseUrl}/functions/v1/ai-guide`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supabaseAnonKey,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      messages,
      language: opts.language,
      currentLanguage: opts.language,
      userName: opts.userName,
      accountType: opts.accountType,
      pageContext: opts.pageContext,
      stream: true,
    }),
    signal: opts.signal,
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      if (body?.error) message = String(body.error)
    } catch {}
    throw new Error(message)
  }

  const header = response.headers.get("x-ai-remaining")
  const remaining = header !== null && header !== "" ? Number(header) : null

  const contentType = response.headers.get("content-type") || ""
  if (contentType.includes("application/json")) {
    const body = await response.json()
    if (body?.error) throw new Error(String(body.error))
    const text = cleanAiText(body?.reply ?? "")
    opts.onText(text)
    return { text, remaining }
  }

  let assembled = ""
  const handleLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith("data:")) return
    const payload = trimmed.slice(5).trim()
    if (!payload) return
    let event: { type?: string; text?: string; error?: string }
    try {
      event = JSON.parse(payload)
    } catch {
      return
    }
    if (event.type === "text" && event.text) {
      assembled += event.text
      opts.onText(cleanAiText(assembled))
    } else if (event.type === "error") {
      throw new Error(event.error || "Stream error")
    }
  }

  const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader?.()
  if (!reader) {
    const full = await response.text()
    full.split("\n").forEach(handleLine)
    if (!assembled && full.trim()) {
      assembled = full.trim()
      opts.onText(cleanAiText(assembled))
    }
    return { text: cleanAiText(assembled), remaining }
  }
  const decoder = new TextDecoder()
  let buffer = ""
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    lines.forEach(handleLine)
  }
  if (buffer) handleLine(buffer)
  return { text: cleanAiText(assembled), remaining }
}

// "Ask about this step": a small AI box at the end of a guide page (Umrah steps, Madinah
// visits, Hajj days). The AI already knows the app and the rituals, and is told which page the
// user is reading, so the answer appears right here. "Continue in AI Guide" carries the
// question and answer over to the full chat.
import TouchableOpacity from "@/app/components/AppPressable"
import { useAIGuide } from "@/context/AIGuideContext"
import { useTheme } from "@/context/themeContext"
import { AI_LANGUAGE_NAMES, askAiInline } from "@/lib/aiGuideInline"
import { usePremium } from "@/lib/premium"
import { showPremiumPrompt } from "@/lib/premiumPrompt"
import { getUserFast } from "@/lib/supabase"
import { Ionicons } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native"
import Markdown from "react-native-markdown-display"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"

type Turn = { q: string; a: string; error?: string; streaming?: boolean }

export default function AskAIInline({
  topic,
  pageContext,
  suggestions = [],
  style,
}: {
  /** Shown in the title: "Questions about Tawaf?" */
  topic: string
  /** Sent to the AI: which page the user is reading (English is fine) */
  pageContext: string
  /** 2–3 quick questions to tap */
  suggestions?: string[]
  style?: ViewStyle
}) {
  const { theme } = useTheme()
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const { agency, isPremium } = usePremium()
  const { messages, setMessages } = useAIGuide() as unknown as { messages: object[]; setMessages: (next: object[]) => void }
  const [input, setInput] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [userName, setUserName] = useState<string | undefined>(undefined)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    void getUserFast()
      .then(({ data: { user } }) => {
        const name = (user?.user_metadata?.full_name || user?.user_metadata?.name || "").split(" ")[0]
        if (name) setUserName(name)
      })
      .catch(() => {})
    return () => abortRef.current?.abort()
  }, [])

  const accountType =
    agency === "verified" ? "agency" : agency === "pending" ? "agency-pending" : isPremium ? "pilgrim-premium" : "pilgrim-free"
  const language = AI_LANGUAGE_NAMES[i18n.language?.split("-")[0] ?? "en"] ?? "English"

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    setInput("")
    setBusy(true)
    const history = turns
      .filter(turn => turn.a && !turn.error)
      .flatMap(turn => [
        { role: "user" as const, content: turn.q },
        { role: "assistant" as const, content: turn.a },
      ])
    setTurns(prev => [...prev, { q, a: "", streaming: true }])
    const controller = new AbortController()
    abortRef.current = controller
    const update = (patch: Partial<Turn>) =>
      setTurns(prev => prev.map((turn, i) => (i === prev.length - 1 ? { ...turn, ...patch } : turn)))
    try {
      const result = await askAiInline({
        question: q,
        history,
        pageContext,
        language,
        userName,
        accountType,
        signal: controller.signal,
        onText: text => update({ a: text }),
      })
      update({ a: result.text, streaming: false })
      setRemaining(result.remaining)
    } catch (e) {
      const msg = e instanceof Error ? e.message : ""
      if (msg === "ai_limit") {
        update({ streaming: false, error: t("aiInlineLimit") })
        setRemaining(0)
        showPremiumPrompt()
      } else if (msg === "ai_login") {
        update({ streaming: false, error: t("aiInlineLogin") })
      } else if (!controller.signal.aborted) {
        update({ streaming: false, error: t("somethingWentWrong") })
      }
    } finally {
      setBusy(false)
    }
  }

  // Carry this little conversation over to the full AI Guide chat.
  const continueInGuide = () => {
    const now = Date.now()
    const carried = turns
      .filter(turn => turn.a && !turn.error)
      .flatMap((turn, i) => [
        { id: `inline-${now}-${i}-q`, role: "user", content: turn.q, links: [] },
        { id: `inline-${now}-${i}-a`, role: "assistant", content: turn.a, rawContent: turn.a, links: [] },
      ])
    if (carried.length) setMessages([...(messages || []), ...carried])
    router.push("/AIGuideScreen" as any)
  }

  const md = {
    body: { color: theme.text, fontSize: 15, lineHeight: 23 },
    strong: { fontWeight: "700" as const, color: theme.text },
    bullet_list: { marginVertical: 4 },
    paragraph: { marginTop: 0, marginBottom: 8 },
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: GOLD }, style]}>
      <View style={styles.head}>
        <View style={styles.spark}>
          <Ionicons name="sparkles" size={16} color={NAVY} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>{t("aiInlineTitle", { topic })}</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>{t("aiInlineSub")}</Text>
        </View>
      </View>

      {turns.map((turn, i) => (
        <View key={i} style={styles.turn}>
          <View style={styles.qBubble}>
            <Text style={styles.qText}>{turn.q}</Text>
          </View>
          {turn.error ? (
            <Text style={[styles.error, { color: "#C0392B" }]}>{turn.error}</Text>
          ) : turn.a ? (
            <View style={[styles.aBubble, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <Markdown style={md}>{turn.a}</Markdown>
            </View>
          ) : (
            <View style={styles.thinking}>
              <ActivityIndicator size="small" color={GOLD} />
              <Text style={[styles.sub, { color: theme.textSecondary }]}>{t("aiInlineThinking")}</Text>
            </View>
          )}
        </View>
      ))}

      {turns.length === 0 && suggestions.length ? (
        <View style={styles.chips}>
          {suggestions.slice(0, 3).map(s => (
            <TouchableOpacity key={s} style={[styles.chip, { borderColor: theme.border }]} onPress={() => void ask(s)}>
              <Text style={[styles.chipText, { color: theme.text }]} numberOfLines={2}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <View style={[styles.inputRow, { borderColor: theme.border, backgroundColor: theme.background }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={t("aiInlinePlaceholder")}
          placeholderTextColor="#9CA3AF"
          style={[styles.input, { color: theme.text }]}
          multiline
          maxLength={500}
          editable={!busy}
          returnKeyType="send"
          blurOnSubmit
          onSubmitEditing={() => void ask(input)}
        />
        <TouchableOpacity
          onPress={() => void ask(input)}
          disabled={busy || !input.trim()}
          style={[styles.send, (busy || !input.trim()) && { opacity: 0.45 }]}
          accessibilityRole="button"
          accessibilityLabel={t("aiInlineSend")}
        >
          {busy ? <ActivityIndicator size="small" color={NAVY} /> : <Ionicons name="arrow-up" size={18} color={NAVY} />}
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        {remaining !== null && !isPremium && !agency ? (
          <Text style={[styles.sub, { color: theme.textSecondary, flex: 1 }]}>{t("aiInlineLeft", { count: remaining })}</Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {turns.some(turn => turn.a) ? (
          <TouchableOpacity onPress={continueInGuide} hitSlop={8}>
            <Text style={styles.more}>{t("aiInlineContinue")} →</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1.2, padding: 16, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  spark: { width: 34, height: 34, borderRadius: 17, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "700" },
  sub: { fontSize: 12.5 },
  turn: { gap: 8 },
  qBubble: { alignSelf: "flex-end", backgroundColor: NAVY, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 8, maxWidth: "88%" },
  qText: { color: "#fff", fontSize: 14.5 },
  aBubble: { borderRadius: 14, borderWidth: 0.5, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 },
  thinking: { flexDirection: "row", alignItems: "center", gap: 8 },
  error: { fontSize: 13 },
  chips: { gap: 8 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  chipText: { fontSize: 13.5 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", borderWidth: 1, borderRadius: 22, paddingLeft: 14, paddingRight: 5, paddingVertical: 5 },
  input: { flex: 1, fontSize: 15, maxHeight: 110, paddingVertical: 7 },
  send: { width: 34, height: 34, borderRadius: 17, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", alignItems: "center", gap: 8 },
  more: { color: GOLD, fontWeight: "700", fontSize: 13.5 },
})

// "Check your email": after signing up with email + password, the user types the 6-digit code
// Supabase emailed them. Only a real inbox gets the code, so made-up emails can't make accounts.
// Needs, in Supabase: Authentication → Email → "Confirm email" ON, and the "Confirm signup"
// email showing {{ .Token }} (the code).
import AppButton from "@/app/components/AppButton"
import TouchableOpacity from "@/app/components/AppPressable"
import { AnimatedHeroIcon } from "@/components/AnimatedHeroIcon"
import { useTheme } from "@/context/themeContext"
import { isNetworkError } from "@/lib/networkError"
import { supabase } from "@/lib/supabase"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, I18nManager, Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableWithoutFeedback, View } from "react-native"
import { KeyboardAvoidingView } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const CODE_LENGTH = 6
const RESEND_SECONDS = 60

type Props = {
  email: string
  /** Code accepted: the user is now signed in. */
  onVerified: () => void
  /** "Use a different email": back to the sign-up form. */
  onBack: () => void
  /** Send a fresh code as soon as the screen opens (e.g. after "Email not confirmed" on login). */
  sendOnOpen?: boolean
}

export default function EmailCodeScreen({ email, onVerified, onBack, sendOnOpen }: Props) {
  const { theme } = useTheme()
  const insets = useSafeAreaInsets()
  const { t } = useTranslation()
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [verifying, setVerifying] = useState(false)
  const [sending, setSending] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS)
  const codeRef = useRef<TextInput>(null)
  const verifyingRef = useRef(false)

  // Count down until "Resend" can be tapped again.
  useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setTimeout(() => setSecondsLeft(s => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  const resend = async () => {
    setSending(true)
    setError("")
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email })
    setSending(false)
    if (resendError) {
      setError(isNetworkError(resendError) ? t("networkError") : t("somethingWentWrong"))
      return
    }
    setSecondsLeft(RESEND_SECONDS)
  }

  // Opened from the login screen ("Email not confirmed"): send a fresh code right away.
  const sentOnOpen = useRef(false)
  useEffect(() => {
    if (!sendOnOpen || sentOnOpen.current) return
    sentOnOpen.current = true
    void supabase.auth.resend({ type: "signup", email }).catch(() => {})
    const focus = setTimeout(() => codeRef.current?.focus(), 400)
    return () => clearTimeout(focus)
  }, [sendOnOpen, email])

  const verify = async (value: string) => {
    if (verifyingRef.current) return
    verifyingRef.current = true
    setVerifying(true)
    setError("")
    const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: value, type: "signup" })
    verifyingRef.current = false
    setVerifying(false)
    if (verifyError) {
      setCode("")
      setError(isNetworkError(verifyError) ? t("networkError") : t("emailCodeWrong"))
      setTimeout(() => codeRef.current?.focus(), 100)
      return
    }
    Keyboard.dismiss()
    onVerified()
  }

  const onCodeChange = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH)
    setCode(digits)
    setError("")
    if (digits.length === CODE_LENGTH) void verify(digits)
  }

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <KeyboardAvoidingView style={[styles.screen, { backgroundColor: theme.background }]} behavior="padding">
        <ScrollView
          keyboardDismissMode="on-drag"
          style={[styles.container, { paddingTop: insets.top + 12 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t("back")}>
            <Ionicons name={I18nManager.isRTL ? "chevron-forward" : "chevron-back"} size={22} color="#C9A84C" />
            <Text style={styles.backText}>{t("back")}</Text>
          </TouchableOpacity>

          <View style={styles.header}>
            <AnimatedHeroIcon name="mail" size={60} accent="gold" style={{ marginBottom: 12 }} />
            <Text style={[styles.title, { color: theme.text }]}>{t("emailCodeTitle")}</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t("emailCodeSubtitle", { email })}</Text>
          </View>

          {/* Six boxes; one hidden field underneath receives the typing (and iOS code autofill). */}
          <TouchableOpacity activeOpacity={1} onPress={() => codeRef.current?.focus()} style={styles.codeWrap} accessibilityRole="none">
            <View style={styles.codeRow} pointerEvents="none">
              {Array.from({ length: CODE_LENGTH }, (_, index) => {
                const filled = index < code.length
                const active = index === code.length
                return (
                  <View
                    key={index}
                    style={[styles.codeBox, { backgroundColor: theme.card, borderColor: active || filled ? "#C9A84C" : theme.border }]}
                  >
                    <Text style={[styles.codeDigit, { color: theme.text }]}>{code[index] || ""}</Text>
                  </View>
                )
              })}
            </View>
            <TextInput
              ref={codeRef}
              value={code}
              onChangeText={onCodeChange}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={CODE_LENGTH}
              caretHidden
              autoFocus={!sendOnOpen}
              editable={!verifying}
              style={styles.codeCapture}
              accessibilityLabel={t("emailCodeTitle")}
            />
          </TouchableOpacity>

          {verifying ? <ActivityIndicator color="#C9A84C" style={styles.waiting} /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Text style={[styles.hint, { color: theme.textSecondary }]}>{t("emailCodeSpam")}</Text>

          <AppButton
            label={secondsLeft > 0 ? t("resendCodeIn", { seconds: secondsLeft }) : t("resendCode")}
            onPress={resend}
            loading={sending}
            disabled={secondsLeft > 0 || verifying}
            variant="outline"
            style={styles.btn}
          />
          <TouchableOpacity onPress={onBack} style={styles.changeBtn} accessibilityRole="button">
            <Text style={styles.changeText}>{t("emailCodeChange")}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </TouchableWithoutFeedback>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24 },
  backBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginBottom: 12, gap: 2 },
  backText: { color: "#C9A84C", fontSize: 15, fontWeight: "600" },
  header: { alignItems: "center", marginBottom: 28 },
  title: { fontSize: 26, fontWeight: "bold", marginBottom: 6, textAlign: "center" },
  subtitle: { fontSize: 15, textAlign: "center", lineHeight: 21 },
  codeWrap: { marginTop: 8, marginBottom: 8 },
  codeRow: { flexDirection: "row", direction: "ltr", justifyContent: "space-between", gap: 8 },
  codeBox: { flex: 1, aspectRatio: 0.85, maxWidth: 52, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  codeDigit: { fontSize: 22, fontWeight: "700" },
  codeCapture: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, color: "transparent", fontSize: 16 },
  waiting: { marginBottom: 8 },
  error: { color: "#E24B4A", fontSize: 13, marginBottom: 8, marginTop: 8, textAlign: "center" },
  hint: { fontSize: 12.5, textAlign: "center", marginTop: 6, marginBottom: 10 },
  btn: { marginBottom: 12, marginTop: 8 },
  changeBtn: { alignSelf: "center", paddingVertical: 8 },
  changeText: { color: "#C9A84C", fontSize: 15, fontWeight: "600" },
})

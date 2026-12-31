import TouchableOpacity from "@/app/components/AppPressable";
import LanguagePill from "@/app/components/LanguagePill"
import LegalAgreementText from "@/app/components/LegalAgreementText";
import { AnimatedHeroIcon } from "@/components/AnimatedHeroIcon";
import { useTheme } from "@/context/themeContext";
import { errorMessageKey, isNetworkError } from "@/lib/networkError";
import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next"
import EmailCodeScreen from "@/app/components/EmailCodeScreen";
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
// Keyboard handling from react-native-keyboard-controller: works the same on every Android version (edge-to-edge).
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isExpoGo } from "../../lib/runtime";
import { getUserFast, supabase, supabaseAnonKey, supabaseUrl } from "../../lib/supabase";
import AppButton from "../components/AppButton";
import PhoneLogin from "../components/PhoneLogin";
import SelectDropdown from "../components/SelectDropdown";

// ─── GOOGLE SIGN IN ───────────────────────────────────────────────────────────
// Native module only exists in dev/production builds — not Expo Go.

let GoogleSignin: any = null
let statusCodes: any = null

if (!isExpoGo) {
  try {
    const googleSignIn = require("@react-native-google-signin/google-signin")
    GoogleSignin = googleSignIn.GoogleSignin
    statusCodes = googleSignIn.statusCodes
  } catch (e) {
    // Not available in this environment
  }
}

// ─── WELCOME EMAIL ────────────────────────────────────────────────────────────
// Sends the welcome email through our Supabase Edge Function.
// Uses the same key as lib/supabase.ts (the old hard-coded key was out of date).
function sendWelcomeEmail(name: string, email: string) {
  if (!email) return
  fetch(`${supabaseUrl}/functions/v1/send-welcome-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify({
      guest_name: name || "Pilgrim",
      guest_email: email,
    }),
  })
    .then(r => r.text())
    .then(txt => console.log("Welcome email response:", txt))
    .catch(e => console.log("Welcome email error:", e))
}

export default function LoginScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [isSignUp, setIsSignUp] = useState(false)
  const [fullName, setFullName] = useState("")
  const [gender, setGender] = useState<"male" | "female">("male")
  const [phoneOpen, setPhoneOpen] = useState(false)
  // "Enter the code we emailed you" (sign-up needs a real inbox). sendOnOpen: came from login.
  const [codeFor, setCodeFor] = useState<{ email: string; name: string; sendOnOpen?: boolean } | null>(null)
  // Phone login button is hidden until the switch in Supabase (app_config) is turned on
  const [phoneEnabled, setPhoneEnabled] = useState(false)
  const { t } = useTranslation()

  // Configure Google Sign In on mount
  useEffect(() => {
    if (GoogleSignin) {
      GoogleSignin.configure({
        webClientId: "655574174670-j7sbj6stpb9fglnon5mkb20ikui15nt2.apps.googleusercontent.com",
        iosClientId: "655574174670-0776g80gopifqrtltranoa1ao570co22.apps.googleusercontent.com",
      })
    }
  }, [])

  // Read the phone login on/off switch from Supabase.
  // If the table doesn't exist or there's no internet, the button simply stays hidden.
  useEffect(() => {
    let active = true
    supabase
      .from("app_config")
      .select("value")
      .eq("key", "phone_login_enabled")
      .maybeSingle()
      .then(({ data, error }) => {
        if (active && !error) setPhoneEnabled(data?.value === true)
      })
    return () => {
      active = false
    }
  }, [])

  // ─── RESET PASSWORD ────────────────────────────────────────────────────────

  const handleResetPassword = async () => {
    setError("")
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail) { setError("Please enter your email first"); return }
    if (!cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      setError("Please enter a valid email address.")
      return
    }
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail)
    if (error) {
      if (error.message.includes("validate") || error.message.includes("invalid")) {
        setError("Please enter a valid email address.")
      } else {
        setError(error.message)
      }
    } else {
      setError("")
      router.push({ pathname: "/auth/reset-password", params: { email: cleanEmail } })
    }
    setLoading(false)
  }

  // ─── EMAIL AUTH ────────────────────────────────────────────────────────────

  const handleAuth = async () => {
    // Keyboards often add a trailing space (or a capital letter) after autocomplete; Supabase rejects that as "invalid format".
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !password) { setError(t("fillAllFields")); return }
    if (isSignUp && !fullName) { setError(t("enterFullName")); return }
    if (password.length < 6) { setError(t("passwordMinLength")); return }
    setLoading(true)
    setError("")

    try {
      if (isSignUp) {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail, password,
          options: { data: { full_name: fullName.trim(), gender } }
        })
        if (signUpError) {
          if (isNetworkError(signUpError)) {
            setError(t("networkError"))
          } else if (signUpError.message.includes("already registered") || signUpError.message.includes("already exists")) {
            setError(t("emailAlreadyRegistered"))
          } else if (/disposable|Database error saving new user/i.test(signUpError.message)) {
            // Throwaway / temp-mail address (blocked on the server: blocked_email_domains).
            setError(t("useRealEmail"))
          } else {
            console.log("Signup error:", signUpError.message)
            setError(t("somethingWentWrong"))
          }
        } else if (!signUpData.session) {
          // "Confirm email" is on in Supabase: the account works once the emailed code is entered.
          setCodeFor({ email: cleanEmail, name: fullName })
        } else {
          sendWelcomeEmail(fullName, cleanEmail)
          // Agent code is collected on the profile setup screen
          router.replace("/auth/setup" as any)
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password })
        if (error) {
          if (isNetworkError(error)) {
            setError(t("networkError"))
          } else if (error.message.includes("Invalid login")) {
            setError(t("wrongEmailOrPassword"))
          } else if (error.message.includes("Email not confirmed")) {
            // Signed up but never entered the code: send a fresh one and ask for it.
            setCodeFor({ email: cleanEmail, name: "", sendOnOpen: true })
          } else {
            setError(t(errorMessageKey(error)))
          }
        } else {
          router.replace("/(tabs)")
        }
      }
    } catch (e) {
      setError(t(errorMessageKey(e)))
    } finally {
      setLoading(false)
    }
  }

  // ─── GOOGLE SIGN IN ────────────────────────────────────────────────────────

  const handleGoogleSignIn = async () => {
    if (!GoogleSignin) {
      setError("Google Sign In only works in the installed app. Please use email/password.")
      return
    }
    try {
      await GoogleSignin.hasPlayServices()
      const userInfo = await GoogleSignin.signIn()
      const idToken = userInfo.data?.idToken ?? (userInfo as any).idToken
      if (!idToken) return // user closed the Google sheet

      const { error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: idToken,
      })
      if (error) {
        console.log("Supabase Google error:", error.message)
        setError(isNetworkError(error) ? t("networkError") : t("somethingWentWrong"))
        return
      }

      const { data: { user } } = await getUserFast()
      const profileComplete = user?.user_metadata?.profile_complete
      if (!profileComplete) {
        sendWelcomeEmail(user?.user_metadata?.full_name || "Pilgrim", user?.email || "")
        router.replace("/auth/setup" as any)
      } else {
        router.replace("/(tabs)")
      }
    } catch (err: any) {
      console.log("Google Sign-In error:", err?.code, err?.message)
      if (statusCodes && err?.code === statusCodes.SIGN_IN_CANCELLED) {
        // User cancelled — do nothing
      } else if (isNetworkError(err)) {
        setError(t("networkError"))
      } else {
        setError(t("somethingWentWrong"))
      }
    }
  }

  // ─── APPLE SIGN IN ─────────────────────────────────────────────────────────

  const handleAppleSignIn = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      })

      // Apple only returns name/email on first authorization — persist immediately.
      const givenName = credential.fullName?.givenName?.trim() || ""
      const familyName = credential.fullName?.familyName?.trim() || ""
      const appleFullName = [givenName, familyName].filter(Boolean).join(" ")

      const { identityToken } = credential
      if (!identityToken) {
        setError(t("appleSignInFailed"))
        return
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: identityToken,
      })
      if (error) {
        setError(isNetworkError(error) ? t("networkError") : error.message)
        return
      }

      const {
        data: { user: signedInUser },
      } = await getUserFast()
      const existingName = (signedInUser?.user_metadata?.full_name || "").trim()
      if (appleFullName && !existingName) {
        await supabase.auth.updateUser({ data: { full_name: appleFullName } }).catch(e =>
          console.log("Apple name save error:", e),
        )
      }

      const {
        data: { user },
      } = await getUserFast()
      const profileComplete = user?.user_metadata?.profile_complete
      const resolvedName = user?.user_metadata?.full_name || appleFullName || "Pilgrim"

      if (!profileComplete) {
        sendWelcomeEmail(resolvedName, user?.email || "")
        router.replace("/auth/setup" as any)
      } else {
        router.replace("/(tabs)")
      }
    } catch (e: any) {
      if (e.code === "ERR_REQUEST_CANCELED") {
        // User cancelled — do nothing
      } else if (isNetworkError(e)) {
        setError(t("networkError"))
      } else {
        setError(t("appleSignInFailed"))
      }
    }
  }

  // ─── PHONE LOGIN SCREEN ────────────────────────────────────────────────────

  if (phoneOpen) {
    return <PhoneLogin onBack={() => setPhoneOpen(false)} />
  }

  // ─── EMAIL CODE SCREEN (after sign-up) ─────────────────────────────────────

  if (codeFor) {
    return (
      <EmailCodeScreen
        email={codeFor.email}
        sendOnOpen={codeFor.sendOnOpen}
        onBack={() => setCodeFor(null)}
        onVerified={async () => {
          const target = codeFor
          setCodeFor(null)
          const { data } = await supabase.auth.getUser()
          const meta = data.user?.user_metadata ?? {}
          if (!target.sendOnOpen) sendWelcomeEmail(target.name || String(meta.full_name || ""), target.email)
          // Profile not set up yet (normal right after sign-up): the setup screen, else Home.
          router.replace((meta.profile_complete ? "/(tabs)" : "/auth/setup") as any)
        }}
      />
    )
  }

  // ─── MAIN SCREEN ───────────────────────────────────────────────────────────

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: theme.background }]}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        <ScrollView keyboardDismissMode="on-drag"
          style={[styles.container, { paddingTop: insets.top + 20 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >

          {/* Language: first-time users can switch before signing in */}
          <LanguagePill />

          {/* Header */}
          <View style={styles.header}>
            <AnimatedHeroIcon name="moon" size={60} accent="gold" style={{ marginBottom: 12 }} />
            <Text style={[styles.title, { color: theme.text }]}>UmrahConnect</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {isSignUp ? t("createAccount") : t("welcomeBackAuth")}
            </Text>
          </View>

          {/* Login / Sign up switch. Login first and selected by default */}
          <View style={[styles.modeSwitch, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <TouchableOpacity
              style={[styles.modeTab, !isSignUp && styles.modeTabActive]}
              onPress={() => { setIsSignUp(false); setError("") }}
              accessibilityRole="button"
              accessibilityState={{ selected: !isSignUp }}
            >
              <Text style={[styles.modeTabText, { color: theme.textSecondary }, !isSignUp && styles.modeTabTextActive]}>
                {t("login")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeTab, isSignUp && styles.modeTabActive]}
              onPress={() => { setIsSignUp(true); setError("") }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSignUp }}
            >
              <Text style={[styles.modeTabText, { color: theme.textSecondary }, isSignUp && styles.modeTabTextActive]}>
                {t("signUp")}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Form */}
          <View style={styles.form}>

            {/* Full Name */}
            {isSignUp && (
              <View style={styles.inputGroup}>
                <Text style={[styles.label, { color: theme.text }]}>{t("fullName")}</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.card, borderColor: theme.border, color: theme.text }]}
                  placeholder={t("enterFullName")}
                  placeholderTextColor={theme.textSecondary}
                  value={fullName}
                  onChangeText={setFullName}
                  autoCapitalize="words"
                />
              </View>
            )}

            {/* Gender */}
            {isSignUp && (
              <View style={styles.inputGroup}>
                <SelectDropdown
                  label={t("iAm")}
                  placeholder={t("gender")}
                  value={gender}
                  options={[
                    { id: "male", label: t("male"), icon: "male" },
                    { id: "female", label: t("female"), icon: "female" },
                  ]}
                  onChange={id => setGender(id as "male" | "female")}
                  variant="menu"
                  searchable={false}
                />
              </View>
            )}

            {/* Email */}
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.text }]}>{t("emailLabel")}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.card, borderColor: theme.border, color: theme.text }]}
                placeholder={t("enterEmail")}
                placeholderTextColor={theme.textSecondary}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
              />
            </View>

            {/* Password */}
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.text }]}>{t("passwordLabel")}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.card, borderColor: theme.border, color: theme.text }]}
                placeholder={t("enterPassword")}
                placeholderTextColor={theme.textSecondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
            </View>

            {/* Forgot password */}
            {!isSignUp && (
              <TouchableOpacity onPress={handleResetPassword} style={styles.forgotBtn}>
                <Text style={styles.forgotText}>{t("forgotPassword")}</Text>
              </TouchableOpacity>
            )}

            {/* Error */}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <AppButton
              label={isSignUp ? t("signUp") : t("login")}
              onPress={handleAuth}
              loading={loading}
              style={styles.btn}
            />

            {isSignUp ? (
              <LegalAgreementText style={[styles.legalText, { color: theme.textSecondary }]} />
            ) : null}

            {/* Social sign-in, always visible (below primary CTA) */}
            <View style={styles.socialSection}>
              <View style={styles.divider}>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
                <Text style={[styles.dividerText, { color: theme.textSecondary }]}>
                  {t("orContinueWith", { defaultValue: "or" })}
                </Text>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
              </View>

              {/* Apple first on iOS, platform convention */}
              {Platform.OS === "ios" && (
                <TouchableOpacity
                  style={[styles.socialBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
                  onPress={handleAppleSignIn}
                  accessibilityRole="button"
                  accessibilityLabel={t("continueWithApple", { defaultValue: "Continue with Apple" })}
                >
                  <Ionicons name="logo-apple" size={20} color={theme.text} />
                  <Text style={[styles.socialBtnText, { color: theme.text }]}>
                    {t("continueWithApple", { defaultValue: "Continue with Apple" })}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.socialBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
                onPress={handleGoogleSignIn}
                accessibilityRole="button"
                accessibilityLabel={t("continueWithGoogle", { defaultValue: "Continue with Google" })}
              >
                <Text style={styles.googleIcon}>G</Text>
                <Text style={[styles.socialBtnText, { color: theme.text }]}>
                  {t("continueWithGoogle", { defaultValue: "Continue with Google" })}
                </Text>
              </TouchableOpacity>

              {/* Phone login, only shown when phone_login_enabled is true in Supabase */}
              {phoneEnabled && (
                <TouchableOpacity
                  style={styles.phoneBtn}
                  onPress={() => setPhoneOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t("continueWithPhone")}
                >
                  <Ionicons name="call-outline" size={20} color="#C9A84C" />
                  <Text style={styles.phoneBtnText}>{t("continueWithPhone")}</Text>
                </TouchableOpacity>
              )}

              <LegalAgreementText style={[styles.legalText, { color: theme.textSecondary }]} />
            </View>

          </View>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </TouchableWithoutFeedback>
  )
}

// ─── STYLES ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, padding: 24 },
  header: { alignItems: "center", marginBottom: 24 },
  title: { fontSize: 28, fontWeight: "bold", marginBottom: 6 },
  subtitle: { fontSize: 15 },
  modeSwitch: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: 0.5,
    padding: 4,
    marginBottom: 28,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTabActive: {
    backgroundColor: "#1E3A5F",
  },
  modeTabText: {
    fontSize: 15,
    fontWeight: "600",
  },
  modeTabTextActive: {
    color: "#fff",
  },
  genderRow: { flexDirection: "row", gap: 12 },
  genderBtn: { flex: 1, padding: 12, borderRadius: 12, borderWidth: 1, alignItems: "center" },
  genderBtnActive: { backgroundColor: "#1E3A5F", borderColor: "#1E3A5F" },
  genderBtnText: { fontSize: 14, fontWeight: "500" },
  genderBtnTextActive: { color: "#fff" },
  form: { flex: 1 },
  inputGroup: { marginBottom: 20 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 8 },
  input: { borderRadius: 12, padding: 14, fontSize: 15, borderWidth: 0.5 },
  error: { color: "#E24B4A", fontSize: 13, marginBottom: 16, textAlign: "center" },
  btn: { marginBottom: 12, marginTop: 8 },
  legalText: { marginBottom: 16, paddingHorizontal: 8 },
  forgotBtn: { alignSelf: "flex-end", marginBottom: 16 },
  forgotText: { color: "#C9A84C", fontSize: 13 },
  socialSection: { marginTop: 4, marginBottom: 24 },
  divider: { flexDirection: "row", alignItems: "center", marginVertical: 16, gap: 12 },
  dividerLine: { flex: 1, height: 0.5 },
  dividerText: { fontSize: 13 },
  socialBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    borderRadius: 16,
    padding: 14,
    borderWidth: 0.5,
    marginBottom: 12,
  },
  socialBtnText: { fontSize: 15, fontWeight: "500" },
  googleIcon: { fontSize: 16, fontWeight: "bold", color: "#4285F4" },
  phoneBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    borderRadius: 16,
    padding: 14,
    borderWidth: 0.5,
    marginBottom: 12,
    backgroundColor: "#1E3A5F",
    borderColor: "#C9A84C",
  },
  phoneBtnText: { fontSize: 15, fontWeight: "500", color: "#C9A84C" },
})
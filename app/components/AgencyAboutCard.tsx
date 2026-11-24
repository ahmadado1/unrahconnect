// Agency dashboard: the "About" part of the public profile (description, cities, years).
// Pilgrims see it on the agency profile. When the description is empty the card stands out
// in gold and asks the agency to write one.
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { updateMyAgencyAbout, type AgentProfile } from "@/lib/agents"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const MAX = 800

export default function AgencyAboutCard({
  agent,
  onSaved,
  style,
}: {
  agent: AgentProfile
  onSaved: (next: AgentProfile) => void
  style?: ViewStyle
}) {
  const { theme } = useTheme()
  const { t } = useTranslation()
  const empty = !agent.description?.trim()
  const [editing, setEditing] = useState(empty)
  const [description, setDescription] = useState(agent.description || "")
  const [cities, setCities] = useState(agent.cities.join(", "))
  const [years, setYears] = useState(agent.years_experience ? String(agent.years_experience) : "")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState("")

  useEffect(() => {
    setDescription(agent.description || "")
    setCities(agent.cities.join(", "))
    setYears(agent.years_experience ? String(agent.years_experience) : "")
  }, [agent.id, agent.description, agent.cities, agent.years_experience])

  const save = async () => {
    setSaving(true)
    setMsg("")
    try {
      const values = {
        description: description.slice(0, MAX),
        cities: cities.split(/[,،\n]/).map(c => c.trim()).filter(Boolean).slice(0, 12),
        years_experience: Number(years.replace(/\D/g, "")) || 0,
      }
      await updateMyAgencyAbout(agent.id, values)
      onSaved({ ...agent, description: values.description.trim() || null, cities: values.cities, years_experience: values.years_experience })
      setEditing(false)
      setMsg(t("agencyAboutSaved"))
    } catch (e) {
      console.log("About save error:", e)
      setMsg(t("somethingWentWrong"))
    } finally {
      setSaving(false)
    }
  }

  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]

  return (
    <View style={[styles.card, empty ? styles.cardEmpty : { backgroundColor: theme.card, borderColor: theme.border }, style]}>
      <View style={styles.titleRow}>
        <Ionicons name="storefront-outline" size={18} color={empty ? NAVY : GOLD} />
        <Text style={[styles.title, { color: empty ? NAVY : theme.text }]}>{t("agencyAboutTitle")}</Text>
        {!editing ? (
          <TouchableOpacity onPress={() => setEditing(true)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.edit}>{t("agencyAboutEdit")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {empty ? <Text style={[styles.note, { color: NAVY }]}>{t("agencyAboutEmptyNote")}</Text> : null}

      {editing ? (
        <>
          <Text style={[styles.label, { color: empty ? NAVY : theme.textSecondary }]}>{t("agencyAboutDescLabel")}</Text>
          <TextInput
            value={description}
            onChangeText={v => setDescription(v.slice(0, MAX))}
            placeholder={t("agencyAboutDescPlaceholder")}
            placeholderTextColor="#9CA3AF"
            multiline
            textAlignVertical="top"
            style={[inputStyle, styles.multi]}
          />
          <Text style={styles.counter}>{description.length}/{MAX}</Text>
          <Text style={[styles.label, { color: empty ? NAVY : theme.textSecondary }]}>{t("agencyAboutCitiesLabel")}</Text>
          <TextInput value={cities} onChangeText={setCities} placeholder="Makkah, Madinah" placeholderTextColor="#9CA3AF" style={inputStyle} />
          <Text style={[styles.label, { color: empty ? NAVY : theme.textSecondary }]}>{t("agencyAboutYearsLabel")}</Text>
          <TextInput value={years} onChangeText={v => setYears(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" placeholder="5" placeholderTextColor="#9CA3AF" style={[inputStyle, { width: 90 }]} />
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving} accessibilityRole="button">
            {saving ? <ActivityIndicator color={NAVY} /> : <Text style={styles.saveText}>{t("agencyAboutSave")}</Text>}
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: theme.textSecondary }]} numberOfLines={4}>{agent.description}</Text>
          {agent.cities.length ? <Text style={[styles.meta, { color: theme.text }]}>{t("agentCitiesServed")}: {agent.cities.join(", ")}</Text> : null}
        </>
      )}
      {msg ? <Text style={[styles.msg, { color: empty ? NAVY : theme.textSecondary }]}>{msg}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, borderWidth: 0.5 },
  cardEmpty: { backgroundColor: "#FBF3DF", borderColor: GOLD, borderWidth: 1.5 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  title: { flex: 1, fontSize: 16, fontWeight: "700" },
  edit: { color: GOLD, fontWeight: "700", fontSize: 14 },
  note: { fontSize: 13, lineHeight: 19, marginBottom: 6 },
  label: { fontSize: 12, fontWeight: "700", marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  multi: { minHeight: 110 },
  counter: { alignSelf: "flex-end", fontSize: 11, color: "#9CA3AF", marginTop: 4 },
  saveBtn: { backgroundColor: GOLD, borderRadius: 22, paddingVertical: 12, alignItems: "center", marginTop: 14 },
  saveText: { color: NAVY, fontWeight: "800", fontSize: 15 },
  body: { fontSize: 13, lineHeight: 20 },
  meta: { fontSize: 13, marginTop: 6 },
  msg: { fontSize: 12, marginTop: 8 },
})

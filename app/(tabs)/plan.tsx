import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Platform,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { apiRequest } from "@/lib/query-client";
import { useAuth } from "@/context/AuthContext";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";

interface CustomNote {
  id: string;
  text: string;
  completed: boolean;
}

interface PlanItem {
  title: string;
  description: string;
  category: string;
  priority: string;
  biomarkers: string[];
  confidence?: "high" | "medium" | "low";
  confidenceReason?: string;
}

const CATEGORY_ICONS: Record<string, { name: string; color: string; bg: string }> = {
  nutrition: { name: "nutrition", color: "#2E7D32", bg: "#E8F5E9" },
  exercise: { name: "run", color: "#1565C0", bg: "#E3F2FD" },
  supplement: { name: "pill", color: "#7B1FA2", bg: "#F3E5F5" },
  lifestyle: { name: "sleep", color: "#E65100", bg: "#FFF3E0" },
  medical: { name: "medical-bag", color: "#C62828", bg: "#FFEBEE" },
};

const CUSTOM_NOTE_COLOR = "#5C6BC0";
const CUSTOM_NOTE_BG = "#E8EAF6";

export default function PlanScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;
  const { isAuthenticated } = useAuth();

  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [planConfidence, setPlanConfidence] = useState<"high" | "medium" | "low" | null>(null);
  const [completedItems, setCompletedItems] = useState<Set<number>>(new Set());
  const [customNotes, setCustomNotes] = useState<CustomNote[]>([]);
  const [noteInput, setNoteInput] = useState("");

  const { data: results } = useQuery<any[]>({
    queryKey: ["/api/results"],
    enabled: isAuthenticated,
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!results || results.length === 0) throw new Error("No blood work data to generate plan from");
      const latestResults = new Map<string, any>();
      for (const r of results) {
        if (!latestResults.has(r.biomarkerName)) latestResults.set(r.biomarkerName, r);
      }
      const res = await apiRequest("POST", "/api/action-plan", {
        results: Array.from(latestResults.values()),
      });
      return res.json();
    },
    onSuccess: (data: PlanItem[]) => {
      setPlan(data);
      setCompletedItems(new Set());
      const levels = data.map((i) => i.confidence ?? "medium") as ("high" | "medium" | "low")[];
      const hasLow = levels.some((c) => c === "low");
      const hasMedium = levels.some((c) => c === "medium");
      setPlanConfidence(hasLow ? "low" : hasMedium ? "medium" : levels.length > 0 ? "high" : "medium");
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
  });

  const toggleComplete = (index: number) => {
    setCompletedItems((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const addCustomNote = () => {
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    setCustomNotes((prev) => [...prev, { id, text: trimmed, completed: false }]);
    setNoteInput("");
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const toggleCustomNote = (id: string) => {
    setCustomNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, completed: !n.completed } : n))
    );
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const deleteCustomNote = (id: string) => {
    setCustomNotes((prev) => prev.filter((n) => n.id !== id));
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const totalItems = plan.length + customNotes.length;
  const totalCompleted = completedItems.size + customNotes.filter((n) => n.completed).length;
  const progress = totalItems > 0 ? (totalCompleted / totalItems) * 100 : 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + webTopInset + 16,
        paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
      }}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Action Plan</Text>
        <Text style={styles.subtitle}>AI-powered health recommendations</Text>
      </View>

      {plan.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <MaterialCommunityIcons name="clipboard-check-outline" size={48} color={Colors.primaryLight} />
          </View>
          <Text style={styles.emptyTitle}>Your Daily Health Plan</Text>
          <Text style={styles.emptySubtitle}>
            Generate a personalized action plan based on your blood work results
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.generateButton,
              pressed && { opacity: 0.9 },
              generateMutation.isPending && { opacity: 0.6 },
              (!results || results.length === 0) && { opacity: 0.4 },
            ]}
            onPress={() => generateMutation.mutate()}
            disabled={generateMutation.isPending || !results || results.length === 0}
          >
            {generateMutation.isPending ? (
              <ActivityIndicator color={Colors.textInverse} />
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color={Colors.textInverse} />
                <Text style={styles.generateText}>Generate Plan</Text>
              </>
            )}
          </Pressable>
          {(!results || results.length === 0) && (
            <Text style={styles.noDataText}>Add blood work results first to generate a plan</Text>
          )}
          {generateMutation.isError && (
            <Pressable
              style={styles.unavailableRow}
              onPress={() => generateMutation.mutate()}
              disabled={generateMutation.isPending || !results || results.length === 0}
            >
              <Ionicons name="cloud-offline-outline" size={18} color={Colors.textTertiary} />
              <Text style={styles.unavailableText}>AI unavailable — tap to retry</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <View style={styles.progressCard}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressTitle}>Today's Progress</Text>
              <Text style={styles.progressPercent}>{Math.round(progress)}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progress}%` }]} />
            </View>
            <Text style={styles.progressSubtext}>
              {totalCompleted} of {totalItems} completed
            </Text>
            {planConfidence && (
              <View style={styles.planConfidenceRow}>
                <ConfidenceBadge level={planConfidence} />
                {planConfidence === "low" && (
                  <View style={styles.lowConfidenceWarning}>
                    <Ionicons name="alert-circle-outline" size={13} color={Colors.statusYellow} />
                    <Text style={styles.lowConfidenceText}>
                      This is a general summary only. Consult your healthcare provider before making changes.
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {plan.map((item, index) => {
            const isComplete = completedItems.has(index);
            const isLowConfidence = item.confidence === "low";

            return (
              <Pressable
                key={index}
                style={({ pressed }) => [
                  styles.planItem,
                  isComplete && styles.planItemComplete,
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => toggleComplete(index)}
              >
                <Pressable
                  style={[styles.checkbox, isComplete && styles.checkboxChecked]}
                  onPress={() => toggleComplete(index)}
                >
                  {isComplete && <Feather name="check" size={14} color={Colors.textInverse} />}
                </Pressable>

                <View style={styles.planItemContent}>
                  <View style={styles.planItemHeader}>
                    <Text style={[styles.planItemTitle, isComplete && styles.planItemTitleComplete]}>
                      {item.title}
                    </Text>
                    <View style={styles.planItemBadges}>
                      {isLowConfidence && (
                        <Ionicons name="alert-circle-outline" size={15} color={Colors.statusYellow} style={{ marginRight: 4 }} />
                      )}
                      <View style={[styles.priorityBadge, {
                        backgroundColor: item.priority === "high" ? Colors.criticalBg :
                          item.priority === "medium" ? Colors.warningBg : Colors.successBg,
                      }]}>
                        <Text style={[styles.priorityText, {
                          color: item.priority === "high" ? Colors.statusRed :
                            item.priority === "medium" ? Colors.statusYellow : Colors.statusGreen,
                        }]}>
                          {item.priority}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <Text style={[styles.planItemDesc, isComplete && styles.planItemDescComplete]}>
                    {item.description}
                  </Text>
                  {item.biomarkers && item.biomarkers.length > 0 && (
                    <View style={styles.biomarkerTags}>
                      {item.biomarkers.slice(0, 3).map((b: string, bi: number) => (
                        <View key={bi} style={styles.biomarkerTag}>
                          <Text style={styles.biomarkerTagText}>{b}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}

          <MedicalDisclaimer />

          <Pressable
            style={({ pressed }) => [styles.regenerateButton, pressed && { opacity: 0.7 }]}
            onPress={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
          >
            {generateMutation.isPending ? (
              <ActivityIndicator color={Colors.primary} size="small" />
            ) : (
              <>
                <Ionicons name="refresh" size={16} color={Colors.primary} />
                <Text style={styles.regenerateText}>Regenerate Plan</Text>
              </>
            )}
          </Pressable>
        </>
      )}

      <View style={styles.notesSeparator}>
        <View style={styles.separatorLine} />
        <View style={styles.separatorLabelWrap}>
          <Feather name="edit-3" size={14} color={CUSTOM_NOTE_COLOR} />
          <Text style={styles.separatorLabel}>Your Notes</Text>
        </View>
        <View style={styles.separatorLine} />
      </View>

      <View style={styles.noteInputCard}>
        <TextInput
          style={styles.noteInput}
          placeholder="Add a recommendation or note..."
          placeholderTextColor={Colors.textTertiary}
          value={noteInput}
          onChangeText={setNoteInput}
          onSubmitEditing={addCustomNote}
          returnKeyType="done"
          multiline={false}
        />
        <Pressable
          style={({ pressed }) => [
            styles.addNoteButton,
            pressed && { opacity: 0.8 },
            !noteInput.trim() && { opacity: 0.4 },
          ]}
          onPress={addCustomNote}
          disabled={!noteInput.trim()}
        >
          <Feather name="plus" size={20} color={Colors.textInverse} />
        </Pressable>
      </View>

      {customNotes.map((note) => (
        <Pressable
          key={note.id}
          style={({ pressed }) => [
            styles.planItem,
            styles.customNoteItem,
            note.completed && styles.planItemComplete,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => toggleCustomNote(note.id)}
        >
          <Pressable
            style={[styles.checkbox, note.completed && styles.customCheckboxChecked]}
            onPress={() => toggleCustomNote(note.id)}
          >
            {note.completed && <Feather name="check" size={14} color={Colors.textInverse} />}
          </Pressable>

          <View style={styles.planItemContent}>
            <View style={styles.planItemHeader}>
              <Text style={[styles.planItemTitle, note.completed && styles.planItemTitleComplete]}>
                {note.text}
              </Text>
              <View style={styles.customNoteActions}>
                <View style={[styles.priorityBadge, { backgroundColor: CUSTOM_NOTE_BG }]}>
                  <Text style={[styles.priorityText, { color: CUSTOM_NOTE_COLOR }]}>custom</Text>
                </View>
                <Pressable
                  style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.6 }]}
                  onPress={() => deleteCustomNote(note.id)}
                  hitSlop={8}
                >
                  <Feather name="x" size={16} color={Colors.textTertiary} />
                </Pressable>
              </View>
            </View>
          </View>
        </Pressable>
      ))}

      {customNotes.length === 0 && (
        <Text style={styles.noNotesText}>
          Add your doctor's recommendations or personal health notes
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: 20, marginBottom: 20 },
  title: { fontSize: 28, fontWeight: "700" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  emptyState: { alignItems: "center", paddingHorizontal: 40, paddingTop: 60 },
  emptyIcon: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: Colors.secondary, alignItems: "center", justifyContent: "center", marginBottom: 20,
  },
  emptyTitle: { fontSize: 20, fontWeight: "600" as const, color: Colors.text, marginBottom: 8 },
  emptySubtitle: { fontSize: 15, color: Colors.textSecondary, textAlign: "center", lineHeight: 22, marginBottom: 24 },
  generateButton: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.primary,
    paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14, gap: 8,
  },
  generateText: { color: Colors.textInverse, fontSize: 16, fontWeight: "600" as const },
  noDataText: { fontSize: 13, color: Colors.textTertiary, marginTop: 12 },
  errorText: { fontSize: 13, color: Colors.statusRed, marginTop: 12 },
  unavailableRow: {
    flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12,
    paddingVertical: 6,
  },
  unavailableText: { fontSize: 13, color: Colors.textTertiary, fontStyle: "italic" as const },
  progressCard: {
    backgroundColor: Colors.card, borderRadius: 16, padding: 18,
    marginHorizontal: 20, marginBottom: 20,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  progressTitle: { fontSize: 16, fontWeight: "600" as const, color: Colors.text },
  progressPercent: { fontSize: 16, fontWeight: "700" as const, color: Colors.primary },
  progressTrack: { height: 6, backgroundColor: Colors.surfaceElevated, borderRadius: 3, overflow: "hidden" },
  progressFill: { height: 6, backgroundColor: Colors.primary, borderRadius: 3 },
  progressSubtext: { fontSize: 12, color: Colors.textTertiary, marginTop: 8 },
  planConfidenceRow: { marginTop: 12, gap: 6 },
  lowConfidenceWarning: {
    flexDirection: "row", alignItems: "flex-start", gap: 5,
    backgroundColor: Colors.warningBg, borderRadius: 8, padding: 8,
  },
  lowConfidenceText: { flex: 1, fontSize: 12, color: "#E65100", lineHeight: 17 },
  planItem: {
    flexDirection: "row", backgroundColor: Colors.card, borderRadius: 14,
    padding: 14, marginHorizontal: 20, marginBottom: 10,
    borderWidth: 1, borderColor: Colors.cardBorder, alignItems: "flex-start",
  },
  planItemComplete: { opacity: 0.6 },
  checkbox: {
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 2, borderColor: Colors.border,
    alignItems: "center", justifyContent: "center", marginRight: 12, marginTop: 2,
  },
  checkboxChecked: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  planItemContent: { flex: 1 },
  planItemHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  planItemTitle: { fontSize: 15, fontWeight: "600" as const, color: Colors.text, flex: 1 },
  planItemTitleComplete: { textDecorationLine: "line-through" },
  planItemDesc: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19, marginBottom: 8 },
  planItemDescComplete: { textDecorationLine: "line-through" },
  planItemBadges: { flexDirection: "row", alignItems: "center" },
  priorityBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  priorityText: { fontSize: 10, fontWeight: "600" as const, textTransform: "uppercase" as const },
  biomarkerTags: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  biomarkerTag: { backgroundColor: Colors.surfaceElevated, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  biomarkerTagText: { fontSize: 11, color: Colors.textSecondary },
  regenerateButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingVertical: 14, marginHorizontal: 20, marginTop: 8, gap: 6,
    borderRadius: 14, backgroundColor: Colors.secondary,
  },
  regenerateText: { fontSize: 14, fontWeight: "600" as const, color: Colors.primary },
  notesSeparator: {
    flexDirection: "row", alignItems: "center", marginHorizontal: 20,
    marginTop: 28, marginBottom: 16,
  },
  separatorLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  separatorLabelWrap: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12,
  },
  separatorLabel: { fontSize: 13, fontWeight: "600" as const, color: CUSTOM_NOTE_COLOR, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  noteInputCard: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.card,
    borderRadius: 14, marginHorizontal: 20, marginBottom: 14,
    borderWidth: 1, borderColor: Colors.cardBorder, paddingLeft: 14, paddingRight: 6, paddingVertical: 6,
  },
  noteInput: {
    flex: 1, fontSize: 14, color: Colors.text, paddingVertical: 8,
  },
  addNoteButton: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: CUSTOM_NOTE_COLOR, alignItems: "center", justifyContent: "center",
  },
  customNoteItem: {
    borderLeftWidth: 3, borderLeftColor: CUSTOM_NOTE_COLOR,
  },
  customCheckboxChecked: { backgroundColor: CUSTOM_NOTE_COLOR, borderColor: CUSTOM_NOTE_COLOR },
  customNoteActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  deleteButton: { padding: 2 },
  noNotesText: {
    fontSize: 13, color: Colors.textTertiary, textAlign: "center",
    marginHorizontal: 40, marginTop: 4, marginBottom: 16,
  },
});

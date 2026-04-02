import React, { useState, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Feather, Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { apiRequest } from "@/lib/query-client";
import { queryClient } from "@/lib/query-client";
import { COMMON_BIOMARKERS, searchBiomarkers } from "@/constants/biomarkers";

interface PendingResult {
  biomarkerName: string;
  biomarkerCategory: string;
  value: string;
  unit: string;
  referenceMin: string;
  referenceMax: string;
}

export default function AddScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;

  const [mode, setMode] = useState<"choose" | "scan" | "manual" | "review">("choose");
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ current: 0, total: 0 });
  const [testDate, setTestDate] = useState(new Date().toISOString().split("T")[0]);
  const [labName, setLabName] = useState("");
  const [results, setResults] = useState<PendingResult[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        testDate: new Date(testDate).toISOString(),
        labName: labName || null,
        notes: null,
        results: results
          .filter((r) => r.value.trim() !== "")
          .map((r) => ({
            biomarkerName: r.biomarkerName,
            biomarkerCategory: r.biomarkerCategory,
            value: parseFloat(r.value),
            unit: r.unit,
            referenceMin: r.referenceMin ? parseFloat(r.referenceMin) : null,
            referenceMax: r.referenceMax ? parseFloat(r.referenceMax) : null,
          })),
        tags,
      };
      const res = await apiRequest("POST", "/api/sessions", payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/results"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMode("choose");
      setResults([]);
      setLabName("");
      setTestDate(new Date().toISOString().split("T")[0]);
      setTags([]);
      setTagInput("");
      Alert.alert("Saved", "Blood work results saved successfully.");
    },
    onError: (err: any) => {
      Alert.alert("Error", err.message || "Failed to save results");
    },
  });

  const handleScanPhoto = useCallback(async (source: "camera" | "library") => {
    try {
      let result;
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          if (!perm.canAskAgain) {
            Alert.alert(
              "Camera Access Required",
              "Camera permission was denied. Please enable it in your device Settings to scan lab reports.",
            );
          } else {
            Alert.alert("Permission needed", "Camera access is required to scan lab reports.");
          }
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.8,
          base64: true,
        });
      } else {
        const mediaPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!mediaPerm.granted) {
          if (!mediaPerm.canAskAgain) {
            Alert.alert(
              "Photo Access Required",
              "Photo library permission was denied. Please enable it in your device Settings.",
            );
          } else {
            Alert.alert("Permission needed", "Photo library access is required to select lab reports.");
          }
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.8,
          base64: true,
        });
      }

      if (result.canceled || !result.assets[0]?.base64) return;

      setScanning(true);
      setMode("scan");

      const asset = result.assets[0];
      const mimeType = asset.mimeType || "image/jpeg";

      const res = await apiRequest("POST", "/api/parse-lab-report", {
        imageBase64: asset.base64,
        mimeType,
      });
      const parsed = await res.json();

      if (parsed.testDate) setTestDate(parsed.testDate.split("T")[0]);
      if (parsed.labName) setLabName(parsed.labName);

      if (parsed.results && parsed.results.length > 0) {
        setResults(
          parsed.results.map((r: any) => ({
            biomarkerName: r.biomarkerName || "",
            biomarkerCategory: r.biomarkerCategory || "Other",
            value: r.value?.toString() || "",
            unit: r.unit || "",
            referenceMin: r.referenceMin?.toString() || "",
            referenceMax: r.referenceMax?.toString() || "",
          })),
        );
        setMode("review");
        if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        Alert.alert("No results found", "Could not extract biomarker data from this image. Try a clearer photo.");
        setMode("choose");
      }
    } catch (err: any) {
      Alert.alert("Scan Failed", err.message || "Failed to process the image.");
      setMode("choose");
    } finally {
      setScanning(false);
    }
  }, []);

  const parsePdfToBase64 = useCallback(async (uri: string): Promise<string> => {
    const response = await fetch(uri);
    const blob = await response.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        resolve(dataUrl.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }, []);

  const processSinglePdf = useCallback(async (assets: DocumentPicker.DocumentPickerAsset[]) => {
    try {
      const asset = assets[0];
      setScanning(true);
      setMode("scan");
      setScanProgress({ current: 1, total: 1 });

      const fileBase64 = await parsePdfToBase64(asset.uri);
      const res = await apiRequest("POST", "/api/parse-lab-report", {
        imageBase64: fileBase64,
        mimeType: "application/pdf",
      });
      const parsed = await res.json();

      if (parsed.testDate) setTestDate(parsed.testDate.split("T")[0]);
      if (parsed.labName) setLabName(parsed.labName);

      if (parsed.results && parsed.results.length > 0) {
        setResults(
          parsed.results.map((r: any) => ({
            biomarkerName: r.biomarkerName || "",
            biomarkerCategory: r.biomarkerCategory || "Other",
            value: r.value?.toString() || "",
            unit: r.unit || "",
            referenceMin: r.referenceMin?.toString() || "",
            referenceMax: r.referenceMax?.toString() || "",
          })),
        );
        setMode("review");
        if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        Alert.alert("No results found", "Could not extract biomarker data from this PDF.");
        setMode("choose");
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to process the PDF file.");
      setMode("choose");
    } finally {
      setScanning(false);
      setScanProgress({ current: 0, total: 0 });
    }
  }, [parsePdfToBase64]);

  const processMultiPdfMerged = useCallback(async (assets: DocumentPicker.DocumentPickerAsset[]) => {
    try {
      setScanning(true);
      setMode("scan");
      setScanProgress({ current: 1, total: assets.length });

      let mergedResults: PendingResult[] = [];
      let mergedTestDate = "";
      let mergedLabName = "";

      for (let i = 0; i < assets.length; i++) {
        setScanProgress({ current: i + 1, total: assets.length });
        const fileBase64 = await parsePdfToBase64(assets[i].uri);
        const res = await apiRequest("POST", "/api/parse-lab-report", {
          imageBase64: fileBase64,
          mimeType: "application/pdf",
        });
        const parsed = await res.json();

        if (!mergedTestDate && parsed.testDate) mergedTestDate = parsed.testDate.split("T")[0];
        if (!mergedLabName && parsed.labName) mergedLabName = parsed.labName;

        if (parsed.results && parsed.results.length > 0) {
          mergedResults = [
            ...mergedResults,
            ...parsed.results.map((r: any) => ({
              biomarkerName: r.biomarkerName || "",
              biomarkerCategory: r.biomarkerCategory || "Other",
              value: r.value?.toString() || "",
              unit: r.unit || "",
              referenceMin: r.referenceMin?.toString() || "",
              referenceMax: r.referenceMax?.toString() || "",
            })),
          ];
        }
      }

      const seen = new Set<string>();
      mergedResults = mergedResults.filter((r) => {
        if (seen.has(r.biomarkerName)) return false;
        seen.add(r.biomarkerName);
        return true;
      });

      if (mergedTestDate) setTestDate(mergedTestDate);
      if (mergedLabName) setLabName(mergedLabName);

      if (mergedResults.length > 0) {
        setResults(mergedResults);
        setMode("review");
        if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        Alert.alert("No results found", "Could not extract biomarker data from the selected PDFs.");
        setMode("choose");
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to process the PDF files.");
      setMode("choose");
    } finally {
      setScanning(false);
      setScanProgress({ current: 0, total: 0 });
    }
  }, [parsePdfToBase64]);

  const processMultiPdfSeparate = useCallback(async (assets: DocumentPicker.DocumentPickerAsset[]) => {
    try {
      setScanning(true);
      setMode("scan");
      setScanProgress({ current: 1, total: assets.length });

      let sessionsCreated = 0;
      let totalBiomarkers = 0;
      let failures = 0;

      for (let i = 0; i < assets.length; i++) {
        setScanProgress({ current: i + 1, total: assets.length });
        try {
          const fileBase64 = await parsePdfToBase64(assets[i].uri);
          const res = await apiRequest("POST", "/api/parse-lab-report", {
            imageBase64: fileBase64,
            mimeType: "application/pdf",
          });
          const parsed = await res.json();

          if (parsed.results && parsed.results.length > 0) {
            const sessionDate = parsed.testDate
              ? new Date(parsed.testDate).toISOString()
              : new Date().toISOString();

            const payload = {
              testDate: sessionDate,
              labName: parsed.labName || null,
              notes: null,
              results: parsed.results
                .filter((r: any) => r.value != null && String(r.value).trim() !== "" && !isNaN(parseFloat(String(r.value))))
                .map((r: any) => ({
                  biomarkerName: r.biomarkerName || "Unknown",
                  biomarkerCategory: r.biomarkerCategory || "Other",
                  value: parseFloat(String(r.value)),
                  unit: r.unit || "",
                  referenceMin: r.referenceMin != null ? parseFloat(String(r.referenceMin)) : null,
                  referenceMax: r.referenceMax != null ? parseFloat(String(r.referenceMax)) : null,
                })),
            };

            await apiRequest("POST", "/api/sessions", payload);
            sessionsCreated++;
            totalBiomarkers += payload.results.length;
          } else {
            failures++;
          }
        } catch {
          failures++;
        }
      }

      queryClient.invalidateQueries({ queryKey: ["/api/results"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });

      if (sessionsCreated > 0) {
        if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const failText = failures > 0 ? `\n${failures} file(s) could not be processed.` : "";
        Alert.alert(
          "Sessions Created",
          `${sessionsCreated} session(s) saved with ${totalBiomarkers} biomarkers total.${failText}`,
        );
      } else {
        Alert.alert("No results found", "Could not extract biomarker data from the selected PDFs.");
      }
      setMode("choose");
    } finally {
      setScanning(false);
      setScanProgress({ current: 0, total: 0 });
    }
  }, [parsePdfToBase64]);

  const handleUploadPdf = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const assets = result.assets;

      if (assets.length === 1) {
        await processSinglePdf(assets);
      } else {
        Alert.alert(
          `${assets.length} PDFs Selected`,
          "How would you like to handle these files?",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Merge into One",
              onPress: () => processMultiPdfMerged(assets),
            },
            {
              text: "Separate Sessions",
              style: "default",
              onPress: () => processMultiPdfSeparate(assets),
            },
          ],
        );
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to process the PDF file.");
      setMode("choose");
    }
  }, [processSinglePdf, processMultiPdfMerged, processMultiPdfSeparate]);

  const addBiomarker = useCallback((biomarker: typeof COMMON_BIOMARKERS[0]) => {
    setResults((prev) => [
      ...prev,
      {
        biomarkerName: biomarker.name,
        biomarkerCategory: biomarker.category,
        value: "",
        unit: biomarker.unit,
        referenceMin: biomarker.referenceMin?.toString() || "",
        referenceMax: biomarker.referenceMax?.toString() || "",
      },
    ]);
    setShowSearch(false);
    setSearchQuery("");
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const updateResult = useCallback((index: number, field: keyof PendingResult, value: string) => {
    setResults((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  }, []);

  const removeResult = useCallback((index: number) => {
    setResults((prev) => prev.filter((_, i) => i !== index));
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const addTag = useCallback((text: string) => {
    const trimmed = text.trim().toLowerCase();
    if (trimmed && !tags.includes(trimmed) && tags.length < 8) {
      setTags((prev) => [...prev, trimmed]);
    }
    setTagInput("");
  }, [tags]);

  const removeTag = useCallback((tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
  }, []);

  const getResultStatus = useCallback((r: PendingResult): "normal" | "warning" | "critical" => {
    const val = parseFloat(r.value);
    if (isNaN(val)) return "normal";
    const min = parseFloat(r.referenceMin);
    const max = parseFloat(r.referenceMax);
    const hasMin = !isNaN(min);
    const hasMax = !isNaN(max);
    if (!hasMin && !hasMax) return "normal";
    if (hasMin && hasMax) {
      const range = max - min;
      const margin = range * 0.1;
      if (val < min || val > max) return "critical";
      if (val < min + margin || val > max - margin) return "warning";
    } else if (hasMin && val < min) {
      return "critical";
    } else if (hasMax && val > max) {
      return "critical";
    }
    return "normal";
  }, []);

  const statusColors = {
    normal: { border: Colors.successLight, bg: Colors.successBg, accent: Colors.success },
    warning: { border: Colors.warningLight, bg: Colors.warningBg, accent: Colors.warning },
    critical: { border: Colors.criticalLight, bg: Colors.criticalBg, accent: Colors.critical },
  };

  const filteredBiomarkers = searchQuery
    ? searchBiomarkers(searchQuery).filter(
        (b) => !results.some((r) => r.biomarkerName === b.name),
      )
    : [];

  if (scanning) {
    return (
      <View style={[styles.centerContainer, { paddingTop: insets.top + webTopInset }]}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.scanningText}>
          {scanProgress.total > 1
            ? `Analyzing ${scanProgress.current} of ${scanProgress.total}...`
            : "Analyzing your lab report..."}
        </Text>
        <Text style={styles.scanningSubtext}>AI is extracting biomarker data. This may take a few seconds.</Text>
        {scanProgress.total > 1 && (
          <View style={styles.progressBarContainer}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${(scanProgress.current / scanProgress.total) * 100}%` as any },
              ]}
            />
          </View>
        )}
      </View>
    );
  }

  if (mode === "choose") {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{
          paddingTop: insets.top + webTopInset + 16,
          paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
        }}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.header}>
          <Text style={styles.title}>Add Results</Text>
          <Text style={styles.subtitle}>Choose how to add your blood work</Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.optionCard, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          onPress={() => handleScanPhoto("camera")}
        >
          <View style={[styles.optionIcon, { backgroundColor: "#E3F2FD" }]}>
            <Ionicons name="camera" size={28} color="#1565C0" />
          </View>
          <View style={styles.optionInfo}>
            <Text style={styles.optionTitle}>Take a Photo</Text>
            <Text style={styles.optionDesc}>Snap a picture of your lab report for instant scanning</Text>
          </View>
          <Feather name="chevron-right" size={20} color={Colors.textTertiary} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.optionCard, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          onPress={() => handleScanPhoto("library")}
        >
          <View style={[styles.optionIcon, { backgroundColor: "#F3E5F5" }]}>
            <Ionicons name="image" size={28} color="#7B1FA2" />
          </View>
          <View style={styles.optionInfo}>
            <Text style={styles.optionTitle}>Upload Image</Text>
            <Text style={styles.optionDesc}>Select a photo of your lab report from your gallery</Text>
          </View>
          <Feather name="chevron-right" size={20} color={Colors.textTertiary} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.optionCard, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          onPress={handleUploadPdf}
        >
          <View style={[styles.optionIcon, { backgroundColor: "#FFF3E0" }]}>
            <Ionicons name="document-text" size={28} color="#E65100" />
          </View>
          <View style={styles.optionInfo}>
            <Text style={styles.optionTitle}>Upload PDFs</Text>
            <Text style={styles.optionDesc}>Select one or more PDF lab reports for AI-powered extraction</Text>
          </View>
          <Feather name="chevron-right" size={20} color={Colors.textTertiary} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.optionCard, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          onPress={() => {
            setMode("manual");
            setResults([]);
          }}
        >
          <View style={[styles.optionIcon, { backgroundColor: Colors.secondary }]}>
            <Feather name="edit-3" size={24} color={Colors.primary} />
          </View>
          <View style={styles.optionInfo}>
            <Text style={styles.optionTitle}>Manual Entry</Text>
            <Text style={styles.optionDesc}>Type in your blood work values one by one</Text>
          </View>
          <Feather name="chevron-right" size={20} color={Colors.textTertiary} />
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + webTopInset + 16,
        paddingBottom: Platform.OS === "web" ? 34 + 84 : 120,
      }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => setMode("choose")}>
            <Feather name="arrow-left" size={24} color={Colors.text} />
          </Pressable>
          <Text style={styles.title}>
            {mode === "review" ? "Review Results" : "Manual Entry"}
          </Text>
          <View style={{ width: 24 }} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Test Date</Text>
        <TextInput
          style={styles.input}
          value={testDate}
          onChangeText={setTestDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={Colors.textTertiary}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Lab Name (optional)</Text>
        <TextInput
          style={styles.input}
          value={labName}
          onChangeText={setLabName}
          placeholder="e.g., Quest Diagnostics"
          placeholderTextColor={Colors.textTertiary}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Tags (optional)</Text>
        <View style={styles.tagInputRow}>
          <TextInput
            style={styles.tagInput}
            value={tagInput}
            onChangeText={setTagInput}
            onSubmitEditing={() => addTag(tagInput)}
            placeholder="fasting, exercise, stressed..."
            placeholderTextColor={Colors.textTertiary}
            returnKeyType="done"
            blurOnSubmit={false}
          />
          {tagInput.trim() !== "" && (
            <Pressable style={styles.tagAddBtn} onPress={() => addTag(tagInput)}>
              <Feather name="plus" size={18} color={Colors.primary} />
            </Pressable>
          )}
        </View>
        {tags.length > 0 && (
          <View style={styles.tagChipsRow}>
            {tags.map((tag) => (
              <View key={tag} style={styles.tagChipItem}>
                <Text style={styles.tagChipText}>{tag}</Text>
                <Pressable onPress={() => removeTag(tag)} hitSlop={8}>
                  <Feather name="x" size={12} color={Colors.primary} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.resultsHeader}>
        <Text style={styles.sectionTitle}>Biomarkers ({results.length})</Text>
        <Pressable
          style={({ pressed }) => [styles.addChip, pressed && { opacity: 0.7 }]}
          onPress={() => setShowSearch(true)}
        >
          <Feather name="plus" size={14} color={Colors.primary} />
          <Text style={styles.addChipText}>Add</Text>
        </Pressable>
      </View>

      {showSearch && (
        <View style={styles.searchContainer}>
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search biomarkers..."
            placeholderTextColor={Colors.textTertiary}
            autoFocus
          />
          {searchQuery.length > 0 && (
            <View style={styles.searchResults}>
              {filteredBiomarkers.slice(0, 8).map((b) => (
                <Pressable
                  key={b.name}
                  style={({ pressed }) => [styles.searchResultRow, pressed && { backgroundColor: Colors.surfaceElevated }]}
                  onPress={() => addBiomarker(b)}
                >
                  <Text style={styles.searchResultName}>{b.name}</Text>
                  <Text style={styles.searchResultCat}>{b.category}</Text>
                </Pressable>
              ))}
              {filteredBiomarkers.length === 0 && (
                <Text style={styles.noResults}>No biomarkers found</Text>
              )}
            </View>
          )}
          <Pressable onPress={() => { setShowSearch(false); setSearchQuery(""); }}>
            <Text style={styles.cancelSearch}>Cancel</Text>
          </Pressable>
        </View>
      )}

      {results.map((r, i) => {
        const status = getResultStatus(r);
        const colors = statusColors[status];
        return (
          <View key={i} style={[styles.resultCard, { borderColor: colors.border, backgroundColor: colors.bg }]}>
            <View style={[styles.resultCardStatusBar, { backgroundColor: colors.accent }]} />
            <View style={styles.resultCardContent}>
              <View style={styles.resultCardHeader}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => router.push(`/biomarker/${encodeURIComponent(r.biomarkerName)}`)}
                >
                  <View style={styles.resultCardNameRow}>
                    <Text style={styles.resultCardName}>{r.biomarkerName}</Text>
                    <Feather name="info" size={14} color={colors.accent} style={{ marginLeft: 6 }} />
                  </View>
                </Pressable>
                <Pressable onPress={() => removeResult(i)}>
                  <Feather name="x" size={18} color={Colors.textTertiary} />
                </Pressable>
              </View>
              <View style={styles.resultCardMeta}>
                <Text style={styles.resultCardCategory}>{r.biomarkerCategory}</Text>
                {status === "critical" && (
                  <View style={[styles.statusChip, { backgroundColor: Colors.criticalLight }]}>
                    <Feather name="alert-triangle" size={10} color={Colors.critical} />
                    <Text style={[styles.statusChipText, { color: Colors.critical }]}>Out of range</Text>
                  </View>
                )}
                {status === "warning" && (
                  <View style={[styles.statusChip, { backgroundColor: Colors.warningLight }]}>
                    <Feather name="alert-circle" size={10} color={Colors.warning} />
                    <Text style={[styles.statusChipText, { color: Colors.warning }]}>Borderline</Text>
                  </View>
                )}
                {status === "normal" && r.value.trim() !== "" && (
                  <View style={[styles.statusChip, { backgroundColor: Colors.successLight }]}>
                    <Feather name="check-circle" size={10} color={Colors.success} />
                    <Text style={[styles.statusChipText, { color: Colors.success }]}>Normal</Text>
                  </View>
                )}
              </View>
              <View style={styles.resultCardFields}>
                <View style={styles.valueField}>
                  <Text style={styles.miniLabel}>Value</Text>
                  <TextInput
                    style={[styles.miniInput, status === "critical" && { color: Colors.critical, fontWeight: "700" as const }]}
                    value={r.value}
                    onChangeText={(v) => updateResult(i, "value", v)}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
                <View style={styles.unitField}>
                  <Text style={styles.miniLabel}>Unit</Text>
                  <TextInput
                    style={styles.miniInput}
                    value={r.unit}
                    onChangeText={(v) => updateResult(i, "unit", v)}
                    placeholder="mg/dL"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
                <View style={styles.refField}>
                  <Text style={styles.miniLabel}>Min</Text>
                  <TextInput
                    style={styles.miniInput}
                    value={r.referenceMin}
                    onChangeText={(v) => updateResult(i, "referenceMin", v)}
                    keyboardType="decimal-pad"
                    placeholder="-"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
                <View style={styles.refField}>
                  <Text style={styles.miniLabel}>Max</Text>
                  <TextInput
                    style={styles.miniInput}
                    value={r.referenceMax}
                    onChangeText={(v) => updateResult(i, "referenceMax", v)}
                    keyboardType="decimal-pad"
                    placeholder="-"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
              </View>
            </View>
          </View>
        );
      })}

      {results.length > 0 && (
        <Pressable
          style={({ pressed }) => [
            styles.saveButton,
            pressed && { opacity: 0.9 },
            saveMutation.isPending && { opacity: 0.6 },
          ]}
          onPress={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
        >
          {saveMutation.isPending ? (
            <ActivityIndicator color={Colors.textInverse} />
          ) : (
            <>
              <Feather name="check" size={18} color={Colors.textInverse} />
              <Text style={styles.saveButtonText}>Save Results</Text>
            </>
          )}
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background,
    gap: 12,
  },
  scanningText: { fontSize: 18, fontWeight: "600" as const, color: Colors.text, textAlign: "center" as const },
  scanningSubtext: { fontSize: 14, color: Colors.textSecondary, textAlign: "center" as const, paddingHorizontal: 40 },
  progressBarContainer: {
    width: 200,
    height: 6,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 3,
    marginTop: 8,
    overflow: "hidden" as const,
  },
  progressBarFill: {
    height: 6,
    backgroundColor: Colors.primary,
    borderRadius: 3,
  },
  header: { paddingHorizontal: 20, marginBottom: 20 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 28, fontWeight: "700" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    marginHorizontal: 20,
    marginBottom: 12,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  optionIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  optionInfo: { flex: 1 },
  optionTitle: { fontSize: 16, fontWeight: "600" as const, color: Colors.text },
  optionDesc: { fontSize: 13, color: Colors.textSecondary, marginTop: 3, lineHeight: 18 },
  fieldGroup: { paddingHorizontal: 20, marginBottom: 16 },
  fieldLabel: { fontSize: 13, fontWeight: "600" as const, color: Colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  resultsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 12,
    marginTop: 8,
  },
  sectionTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text },
  addChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.secondary,
  },
  addChipText: { fontSize: 13, fontWeight: "600" as const, color: Colors.primary },
  searchContainer: { paddingHorizontal: 20, marginBottom: 16 },
  searchInput: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  searchResults: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    marginTop: 4,
    overflow: "hidden",
  },
  searchResultRow: { padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  searchResultName: { fontSize: 14, fontWeight: "600" as const, color: Colors.text },
  searchResultCat: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  noResults: { padding: 16, fontSize: 14, color: Colors.textTertiary, textAlign: "center" },
  cancelSearch: { fontSize: 14, color: Colors.primary, fontWeight: "600" as const, textAlign: "center", marginTop: 8 },
  resultCard: {
    borderRadius: 14,
    marginHorizontal: 20,
    marginBottom: 10,
    borderWidth: 1.5,
    flexDirection: "row",
    overflow: "hidden",
  },
  resultCardStatusBar: {
    width: 4,
  },
  resultCardContent: {
    flex: 1,
    padding: 14,
  },
  resultCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultCardNameRow: { flexDirection: "row", alignItems: "center" },
  resultCardName: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  resultCardMeta: { flexDirection: "row", alignItems: "center", marginTop: 2, marginBottom: 10, gap: 8 },
  resultCardCategory: { fontSize: 12, color: Colors.textTertiary },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusChipText: { fontSize: 10, fontWeight: "700" as const },
  resultCardFields: { flexDirection: "row", gap: 8 },
  valueField: { flex: 2 },
  unitField: { flex: 2 },
  refField: { flex: 1 },
  miniLabel: { fontSize: 10, fontWeight: "600" as const, color: Colors.textTertiary, marginBottom: 4 },
  miniInput: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 8,
    padding: 8,
    fontSize: 14,
    color: Colors.text,
    textAlign: "center",
  },
  saveButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primary,
    marginHorizontal: 20,
    marginTop: 16,
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  saveButtonText: { color: Colors.textInverse, fontSize: 16, fontWeight: "600" as const },
  tagInputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tagInput: {
    flex: 1, backgroundColor: Colors.card, borderRadius: 12,
    padding: 12, fontSize: 15, color: Colors.text,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  tagAddBtn: { padding: 10, backgroundColor: Colors.secondary, borderRadius: 10 },
  tagChipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  tagChipItem: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: Colors.secondary, borderRadius: 20,
  },
  tagChipText: { fontSize: 13, color: Colors.primary, fontWeight: "600" as const },
});

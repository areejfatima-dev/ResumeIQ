import React, { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "framer-motion";
import { Upload, FileText, AlertCircle, ArrowRight, Trophy, Users, ChevronDown, ChevronUp, X } from "lucide-react";
import api from "../api";

// Same cap as UploadPage (server/LLM side uses 4000; we keep the UI consistent).
const JD_MAX = 4000;
const MAX_FILES = 10;

function scoreColor(score) {
  if (score >= 75) return "#5EEAD4";
  if (score >= 50) return "#F5C451";
  return "#F87171";
}

function rankBadgeStyle(rank) {
  if (rank === 1) return { bg: "#F5C45122", border: "#F5C45166", color: "#F5C451", label: "1" };
  if (rank === 2) return { bg: "#C0C7D122", border: "#C0C7D166", color: "#C0C7D1", label: "2" };
  if (rank === 3) return { bg: "#CD7F3222", border: "#CD7F3266", color: "#CD7F32", label: "3" };
  return { bg: "#1A222B", border: "#22303A", color: "#7C8A96", label: String(rank) };
}

export default function ScreeningPage() {
  const [files, setFiles] = useState([]);
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { ranking, skipped, totalScreened }
  const [focused, setFocused] = useState(false);
  const [showMissing, setShowMissing] = useState({}); // rank/name -> bool

  const hasJobDescription = jobDescription.trim().length > 0;
  const canScreen = files.length > 0 && hasJobDescription && !loading;
  const overLimit = jobDescription.length > JD_MAX;

  const onDrop = useCallback((acceptedFiles, rejectedFiles) => {
    setError(null);

    if (rejectedFiles.length > 0) {
      const first = rejectedFiles[0];
      const code = first?.errors?.[0]?.code;
      if (code === "file-too-large") {
        setError("One or more files are too large. Max size is 5MB per file.");
      } else if (code === "file-invalid-type") {
        setError("Only PDF files are allowed.");
      } else if (code === "too-many-files") {
        setError(`Maximum ${MAX_FILES} files allowed.`);
      } else {
        setError("Some files were rejected. Use PDFs up to 5MB each (max 10).");
      }
    }

    if (acceptedFiles.length > 0) {
      setFiles((prev) => {
        // Deduplicate by name+size, then cap at MAX_FILES.
        const merged = [...prev];
        for (const f of acceptedFiles) {
          const exists = merged.some((p) => p.name === f.name && p.size === f.size);
          if (!exists) merged.push(f);
        }
        if (merged.length > MAX_FILES) {
          setError(`Maximum ${MAX_FILES} files allowed. Extra files were ignored.`);
        }
        return merged.slice(0, MAX_FILES);
      });
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    maxSize: 5 * 1024 * 1024,
    multiple: true,
    maxFiles: MAX_FILES,
    disabled: loading,
  });

  function removeFile(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function toggleMissing(key) {
    setShowMissing((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleScreen() {
    if (!canScreen) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setShowMissing({});

    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("resumes", f));
      formData.append("jobDescription", jobDescription.trim());

      const { data } = await api.post("/api/screening", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (!data.success) {
        throw new Error(data.message || "Screening failed");
      }

      setResult({
        ranking: Array.isArray(data.ranking) ? data.ranking : [],
        skipped: Array.isArray(data.skipped) ? data.skipped : [],
        totalScreened: data.totalScreened ?? (data.ranking?.length || 0),
      });
    } catch (err) {
      const detail = err.response?.data?.message || (err.response ? err.message : null);
      const skipped = err.response?.data?.skipped;
      setError(detail || "Screening failed. Is the backend running on port 5000?");
      if (Array.isArray(skipped) && skipped.length > 0) {
        setResult({ ranking: [], skipped, totalScreened: 0 });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={styles.page}>
      <FloatingOrb size={420} color="#5EEAD422" top="-10%" left="-8%" duration={14} />
      <FloatingOrb size={320} color="#F5C45118" bottom="-12%" right="-6%" duration={18} />
      <div style={styles.grid} />

      <div style={styles.container}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          style={styles.card}
        >
          <motion.div
            initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ delay: 0.15, type: "spring", stiffness: 200, damping: 14 }}
            style={styles.iconBadge}
          >
            <Users size={26} color="#0B0F14" strokeWidth={2.4} />
          </motion.div>

          <motion.h1 initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25, duration: 0.5 }} style={styles.title}>
            Screen candidates
          </motion.h1>
          <motion.p initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.32, duration: 0.5 }} style={styles.subtitle}>
            Upload multiple resumes and rank them against one job description using classical NLP.
          </motion.p>

          {/* Drop zone */}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.4 }}>
            <div
              {...getRootProps()}
              style={{
                ...styles.dropzone,
                borderColor: isDragActive ? "#5EEAD4" : files.length > 0 ? "#2DD4BF44" : "#22303A",
                background: isDragActive ? "#5EEAD40d" : "#0B0F14",
                opacity: loading ? 0.6 : 1,
                pointerEvents: loading ? "none" : "auto",
              }}
            >
              <input {...getInputProps()} />
              <div style={styles.dropPrompt}>
                <Upload size={28} color={isDragActive ? "#5EEAD4" : "#7C8A96"} />
                <p style={{ color: isDragActive ? "#5EEAD4" : "#7C8A96", fontSize: 14, margin: 0 }}>
                  {isDragActive ? "Drop PDFs here..." : "Drag & drop resume PDFs here, or click to browse"}
                </p>
                <p style={{ color: "#556270", fontSize: 12, margin: 0 }}>PDF only · max 5 MB each · up to {MAX_FILES} files</p>
              </div>
            </div>
          </motion.div>

          {/* Selected files */}
          {files.length > 0 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={styles.fileList}>
              {files.map((f, i) => (
                <div key={`${f.name}-${f.size}-${i}`} style={styles.fileRow}>
                  <FileText size={15} color="#5EEAD4" style={{ flexShrink: 0 }} />
                  <span style={styles.fileName}>{f.name}</span>
                  <span style={styles.fileSize}>{(f.size / 1024).toFixed(1)} KB</span>
                  <button type="button" onClick={() => removeFile(i)} style={styles.removeBtn} aria-label={`Remove ${f.name}`} disabled={loading}>
                    <X size={14} />
                  </button>
                </div>
              ))}
            </motion.div>
          )}

          {/* Job description */}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.48, duration: 0.4 }} style={{ marginTop: 16 }}>
            <div style={styles.labelRow}>
              <label htmlFor="jd-screening" style={styles.label}>Job Description</label>
              <span style={overLimit ? styles.counterOver : styles.counter}>
                {jobDescription.length.toLocaleString()}{overLimit ? ` / ${JD_MAX.toLocaleString()} — extra text will be ignored` : " characters"}
              </span>
            </div>
            <textarea
              id="jd-screening"
              placeholder="Paste the job description here..."
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              disabled={loading}
              style={{ ...styles.textarea, borderColor: focused ? "#5EEAD4" : "#22303A", opacity: loading ? 0.6 : 1 }}
            />
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.54, duration: 0.4 }} style={{ marginTop: 18 }}>
            <motion.button
              whileHover={canScreen ? { scale: 1.015, boxShadow: "0 10px 30px -8px #5EEAD466" } : {}}
              whileTap={canScreen ? { scale: 0.98 } : {}}
              onClick={handleScreen}
              disabled={!canScreen}
              style={{ ...styles.primaryBtn, opacity: canScreen ? 1 : 0.5, cursor: canScreen ? "pointer" : "default" }}
            >
              {loading ? (
                <>
                  <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }} style={styles.spinner} />
                  Ranking candidates...
                </>
              ) : (
                <>Screen candidates <ArrowRight size={16} /></>
              )}
            </motion.button>
          </motion.div>

          <p style={styles.note}>
            Ranked using TF-IDF cosine similarity, JD coverage, and skill matching. No LLM is used for ranking.
          </p>

          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} style={styles.errorBox}>
                <AlertCircle size={16} color="#F87171" style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Results */}
        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} style={styles.resultsWrap}>
              <div style={styles.resultsHeader}>
                <h2 style={styles.resultsTitle}>Ranking</h2>
                <span style={styles.resultsMeta}>{result.totalScreened} candidate{result.totalScreened === 1 ? "" : "s"} screened</span>
              </div>

              {result.ranking.length === 0 && (
                <div style={styles.emptyResults}>No readable resumes to rank.</div>
              )}

              <div style={styles.rankingList}>
                {result.ranking.map((item, i) => {
                  const badge = rankBadgeStyle(item.rank);
                  const color = scoreColor(item.nlpScore);
                  const key = `${item.rank}-${item.name}`;
                  const missingOpen = !!showMissing[key];
                  const missing = Array.isArray(item.missingSkills) ? item.missingSkills : [];
                  const matched = Array.isArray(item.matchedSkills) ? item.matchedSkills : [];
                  return (
                    <motion.div
                      key={key}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.05 * i, duration: 0.35 }}
                      style={{
                        ...styles.rankCard,
                        borderColor: item.rank === 1 ? "#F5C45155" : "#22303A",
                        boxShadow: item.rank === 1 ? "0 0 0 1px #F5C45122, 0 16px 40px -16px #00000088" : "0 12px 30px -16px #00000088",
                      }}
                    >
                      <div style={styles.rankTop}>
                        <div style={styles.rankLeft}>
                          <div style={{ ...styles.rankBadge, background: badge.bg, border: `1px solid ${badge.border}`, color: badge.color }}>
                            {item.rank <= 3 ? <Trophy size={13} /> : null}
                            <span>{badge.label}</span>
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={styles.rankNameRow}>
                              <span style={styles.rankName}>{item.name}</span>
                              {item.rank === 1 && <span style={styles.topMatch}>Top match</span>}
                            </div>
                            <div style={styles.rankSub}>
                              Skill match: <span style={{ color: "#E7ECEF" }}>{item.skillMatchPercent}%</span>
                              {typeof item.coverageScore === "number" && (
                                <span style={{ marginLeft: 10 }}>JD coverage: <span style={{ color: "#E7ECEF" }}>{item.coverageScore}%</span></span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div style={styles.scoreBlock}>
                          <span style={{ ...styles.scoreNum, color }}>{item.nlpScore}</span>
                          <span style={styles.scoreDenom}>/100</span>
                        </div>
                      </div>

                      {/* Score bar */}
                      <div style={styles.barTrack}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(0, Math.min(100, item.nlpScore))}%` }}
                          transition={{ delay: 0.1 + 0.05 * i, duration: 0.6, ease: "easeOut" }}
                          style={{ ...styles.barFill, background: `linear-gradient(90deg, ${color}, ${color}cc)` }}
                        />
                      </div>

                      {/* Matched skills */}
                      {matched.length > 0 && (
                        <div style={styles.skillSection}>
                          <div style={styles.skillLabel}>Matched skills</div>
                          <div style={styles.chipWrap}>
                            {matched.map((s, idx) => (
                              <span key={`${s}-${idx}`} style={styles.chipMatched}>{s}</span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Missing skills (collapsed toggle) */}
                      {missing.length > 0 && (
                        <div style={styles.skillSection}>
                          <button type="button" onClick={() => toggleMissing(key)} style={styles.toggleBtn}>
                            {missingOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            {missingOpen ? "Hide missing skills" : `Show missing skills (${missing.length})`}
                          </button>
                          {missingOpen && (
                            <div style={{ ...styles.chipWrap, marginTop: 8 }}>
                              {missing.map((s, idx) => (
                                <span key={`${s}-${idx}`} style={styles.chipMissing}>{s}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>

              {result.skipped.length > 0 && (
                <div style={styles.skippedBox}>
                  <div style={styles.skippedTitle}>Skipped files</div>
                  <ul style={styles.skippedList}>
                    {result.skipped.map((s, i) => (
                      <li key={`${s.name}-${i}`} style={styles.skippedItem}>
                        <span style={styles.skippedName}>{s.name}</span>
                        <span style={styles.skippedReason}> — {s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {!result && !loading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} style={styles.emptyState}>
            <div style={styles.emptyIcon}><FileText size={22} color="#5EEAD4" /></div>
            <p style={styles.emptyText}>Add resumes and a job description, then run screening to see the ranked results here.</p>
          </motion.div>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    width: "100%",
    background: "#0B0F14",
    fontFamily: "'Inter', 'Segoe UI', sans-serif",
    position: "relative",
    overflow: "hidden",
    padding: "96px 24px 60px 24px",
  },
  grid: {
    position: "absolute",
    inset: 0,
    backgroundImage: "linear-gradient(#ffffff08 1px, transparent 1px), linear-gradient(90deg, #ffffff08 1px, transparent 1px)",
    backgroundSize: "48px 48px",
    maskImage: "radial-gradient(circle at 50% 40%, black, transparent 75%)",
    pointerEvents: "none",
  },
  container: { position: "relative", maxWidth: 980, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 },
  card: {
    position: "relative",
    width: "100%",
    borderRadius: 20,
    padding: "36px 32px",
    background: "linear-gradient(160deg, #12181F 0%, #0E1319 100%)",
    border: "1px solid #22303A",
    boxShadow: "0 30px 80px -20px #000000aa, 0 0 0 1px #ffffff05",
  },
  iconBadge: { width: 52, height: 52, borderRadius: 14, background: "linear-gradient(135deg, #5EEAD4, #2DD4BF)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 24px -6px #5EEAD466", marginBottom: 22 },
  title: { fontSize: 26, fontWeight: 700, color: "#E7ECEF", letterSpacing: "-0.02em", margin: 0 },
  subtitle: { color: "#7C8A96", fontSize: 14, margin: "8px 0 24px", lineHeight: 1.5 },
  dropzone: { border: "2px dashed", borderRadius: 14, padding: "28px 20px", textAlign: "center", cursor: "pointer", transition: "border-color 0.2s, background 0.2s" },
  dropPrompt: { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
  fileList: { marginTop: 12, display: "flex", flexDirection: "column", gap: 8 },
  fileRow: { display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, background: "#0B0F14", border: "1px solid #1A222B" },
  fileName: { color: "#E7ECEF", fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  fileSize: { color: "#7C8A96", fontSize: 12, flexShrink: 0 },
  removeBtn: { background: "#F8717112", border: "1px solid #F8717133", color: "#F87171", width: 26, height: 26, borderRadius: 7, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 },
  labelRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 8 },
  label: { color: "#7C8A96", fontSize: 13, fontWeight: 500 },
  counter: { color: "#556270", fontSize: 12, fontVariantNumeric: "tabular-nums" },
  counterOver: { color: "#F5C451", fontSize: 12, fontVariantNumeric: "tabular-nums", textAlign: "right" },
  textarea: { width: "100%", minHeight: 140, padding: "14px", borderRadius: 12, border: "1px solid #22303A", background: "#0B0F14", color: "#E7ECEF", fontSize: 13, lineHeight: 1.6, fontFamily: "'Inter', 'Segoe UI', sans-serif", resize: "vertical", outline: "none", transition: "border-color 0.2s, opacity 0.2s" },
  primaryBtn: { width: "100%", padding: "13px 0", borderRadius: 12, border: "none", background: "linear-gradient(135deg, #5EEAD4, #2DD4BF)", color: "#0B0F14", fontWeight: 600, fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 },
  spinner: { width: 16, height: 16, border: "2px solid #0B0F1440", borderTopColor: "#0B0F14", borderRadius: "50%", display: "inline-block", flexShrink: 0 },
  note: { marginTop: 14, color: "#7C8A96", fontSize: 12, lineHeight: 1.5 },
  errorBox: { marginTop: 14, padding: "12px 14px", borderRadius: 10, background: "#F8717115", border: "1px solid #F8717133", color: "#FCA5A5", fontSize: 13, lineHeight: 1.5, display: "flex", alignItems: "flex-start", gap: 8 },
  resultsWrap: { display: "flex", flexDirection: "column", gap: 14 },
  resultsHeader: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "0 4px" },
  resultsTitle: { margin: 0, fontSize: 20, fontWeight: 700, color: "#E7ECEF" },
  resultsMeta: { color: "#7C8A96", fontSize: 13 },
  rankingList: { display: "flex", flexDirection: "column", gap: 12 },
  rankCard: { background: "linear-gradient(160deg, #12181F 0%, #0E1319 100%)", border: "1px solid #22303A", borderRadius: 16, padding: "20px 22px" },
  rankTop: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 14, flexWrap: "wrap" },
  rankLeft: { display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0, flex: 1 },
  rankBadge: { minWidth: 42, height: 42, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, fontWeight: 700, fontSize: 14, flexShrink: 0 },
  rankNameRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
  rankName: { color: "#E7ECEF", fontSize: 15, fontWeight: 600, wordBreak: "break-word" },
  topMatch: { fontSize: 11, fontWeight: 700, color: "#F5C451", background: "#F5C45118", border: "1px solid #F5C45144", padding: "3px 8px", borderRadius: 999 },
  rankSub: { color: "#7C8A96", fontSize: 12, marginTop: 4 },
  scoreBlock: { display: "flex", alignItems: "baseline", gap: 2, flexShrink: 0 },
  scoreNum: { fontSize: 30, fontWeight: 700, lineHeight: 1, letterSpacing: "-0.02em" },
  scoreDenom: { fontSize: 13, color: "#7C8A96" },
  barTrack: { width: "100%", height: 10, borderRadius: 999, background: "#1A222B", border: "1px solid #22303A", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  skillSection: { marginTop: 14 },
  skillLabel: { color: "#7C8A96", fontSize: 12, marginBottom: 8, fontWeight: 500 },
  chipWrap: { display: "flex", flexWrap: "wrap", gap: 8 },
  chipMatched: { display: "inline-flex", alignItems: "center", padding: "5px 10px", borderRadius: 8, fontSize: 12, fontWeight: 500, color: "#5EEAD4", background: "#5EEAD412", border: "1px solid #5EEAD422" },
  chipMissing: { display: "inline-flex", alignItems: "center", padding: "5px 10px", borderRadius: 8, fontSize: 12, fontWeight: 500, color: "#F87171", background: "#F8717112", border: "1px solid #F8717122" },
  toggleBtn: { display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", color: "#9CA3AF", fontSize: 12, cursor: "pointer", padding: 0, fontFamily: "inherit" },
  skippedBox: { marginTop: 4, padding: "14px 16px", borderRadius: 12, background: "#F5C45110", border: "1px solid #F5C45133" },
  skippedTitle: { color: "#F5C451", fontSize: 13, fontWeight: 600, marginBottom: 8 },
  skippedList: { margin: 0, paddingLeft: 18, color: "#D6C28A", fontSize: 12, lineHeight: 1.7 },
  skippedItem: { marginBottom: 2 },
  skippedName: { color: "#E7ECEF" },
  skippedReason: { color: "#C9B97A" },
  emptyState: { padding: "28px 20px", borderRadius: 16, border: "1px dashed #22303A", background: "#0E131988", textAlign: "center" },
  emptyIcon: { width: 44, height: 44, borderRadius: 12, background: "#5EEAD412", border: "1px solid #5EEAD422", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" },
  emptyText: { color: "#7C8A96", fontSize: 13, lineHeight: 1.6, margin: 0 },
  emptyResults: { padding: "18px", color: "#7C8A96", fontSize: 13, textAlign: "center", border: "1px dashed #22303A", borderRadius: 12 },
};

function FloatingOrb({ size, color, top, left, right, bottom, duration }) {
  return (
    <motion.div
      animate={{ y: [0, -24, 0], x: [0, 14, 0] }}
      transition={{ repeat: Infinity, duration, ease: "easeInOut" }}
      style={{ position: "absolute", width: size, height: size, borderRadius: "50%", background: color, filter: "blur(60px)", top, left, right, bottom, pointerEvents: "none" }}
    />
  );
}

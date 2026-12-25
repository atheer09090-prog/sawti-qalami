import { ActivityHeader, DictationArtwork } from "@/components/ActivityUI";
import { ArrowLeft, Gamepad2, SpellCheck, PenLine } from "lucide-react";
import { SkillLibraryHeader } from "@/components/SkillLibraryHeader";
import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { checkSpelling, evaluateWriting, getWritingTopics, describeError, getToken, type SpellError } from "@/lib/api";
import { playSound, stopSound, playEffect, stopAll, audioFile } from "@/lib/audio";
import { setState } from "@/lib/store";
import { ResultSkeleton } from "@/components/ResultSkeleton";
import { DICTATION_QUESTIONS } from "@/lib/dictation-data";

/* ── Writing topics ── */
const DEFAULT_TOPICS = [
  { id: "home", title: "وَصْفُ الْمَنْزِلِ", icon: "🏠", image: "/assets/topics/home.jpg", hints: ["الْمَوْقِعُ وَالْحَيُّ", "الشَّكْلُ الْخَارِجِيُّ", "الْغُرَفُ", "مَا يُمَيِّزُهُ"] },
  { id: "neighborhood", title: "وَصْفُ النَّخْلَةِ", icon: "🌴", image: "/assets/topics/palm-tree.jpg", hints: ["مَوْقِعُ النَّخْلَةِ", "شَكْلُهَا", "فَوَائِدُهَا", "أَهَمِّيَّتُهَا"] },
  { id: "mosque", title: "وَصْفُ الْمَسْجِدِ", icon: "🕌", image: "/assets/topics/mosque.jpg", hints: ["الشَّكْلُ الْمَعْمَارِيُّ", "الأَجْوَاءُ الرُّوحَانِيَّةُ", "الْخَدَمَاتُ", "الأَهَمِّيَّةُ"] },
];


const TYPE_COLORS: Record<string, string> = {
  "التَّاءُ الْمَرْبُوطَةُ": "#887247",
  "التَّنْوِينُ": "#8a7247",
  "الشَّدَّةُ": "#dc2626",
  "الْهَمْزَةُ": "#ea580c",
  "الْمُثَبَّطُ": "#557f6b",
};

const WHEEL_COLORS = ["#46654f", "#697344", "#826a3c", "#7b6150", "#607358", "#4c756b"];

/* ── Spinning Wheel component ── */
function SpinWheel({ questions, onSelect }: { questions: typeof DICTATION_QUESTIONS; onSelect: (i: number) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const rafRef = useRef<number>(0);

  useEffect(() => { drawWheel(rotation); }, [rotation]);

  function drawWheel(rot: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const cx = canvas.width / 2, cy = canvas.height / 2, r = cx - 10;
    const sliceAngle = (2 * Math.PI) / questions.length;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    questions.forEach((q, i) => {
      const start = rot + i * sliceAngle;
      const end = start + sliceAngle;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length];
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + sliceAngle / 2);
      ctx.textAlign = "right";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px 'IBM Plex Sans Arabic', sans-serif";
      ctx.fillText(q.word.slice(0, 5) + "...", r - 12, 5);
      ctx.restore();
    });

    // Center circle
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, 2 * Math.PI);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.font = "bold 24px 'IBM Plex Sans Arabic', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#355a43";
    ctx.fillText("أ", cx, cy + 9);

    // Pointer
    ctx.beginPath();
    ctx.moveTo(cx, 4);
    ctx.lineTo(cx - 10, 20);
    ctx.lineTo(cx + 10, 20);
    ctx.closePath();
    ctx.fillStyle = "#8a7247";
    ctx.fill();
  }

  function spin() {
    if (spinning) return;
    setSpinning(true);
    const extra = Math.PI * 2 * (6 + Math.random() * 4);
    const duration = 3500;
    const start = performance.now();
    const startRot = rotation;

    function animate(now: number) {
      const elapsed = now - start;
      const t = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const newRot = startRot + extra * ease;
      setRotation(newRot);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        setSpinning(false);
        const sliceAngle = (2 * Math.PI) / questions.length;
        const normalised = ((newRot % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const idx = Math.floor(((2 * Math.PI - normalised) / sliceAngle)) % questions.length;
        onSelect(idx);
      }
    }
    rafRef.current = requestAnimationFrame(animate);
  }

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-bold text-[#8a7247]">🎡 أَدِرِ الْعَجَلَةَ لِاخْتِيَارِ سُؤَالٍ!</p>
      <canvas ref={canvasRef} width={300} height={300} className="drop-shadow-sm" />
      <button onClick={spin} disabled={spinning}
        className="px-8 py-3 rounded-xl text-white font-bold text-lg transition-all disabled:opacity-60"
        style={{ background: spinning ? "#9ca3af" : "var(--primary)" }}>
        {spinning ? "🎡 جَارٍ الدَّوَرَانُ..." : "🎡 أَدِرِ الْعَجَلَةَ!"}
      </button>
    </div>
  );
}

/* ── Dictation Game ── */
function DictationGame({ onBack }: { onBack: () => void }) {
  const [phase, setPhase] = useState<"intro"|"wheel"|"question"|"done">("intro");
  const [currentQ, setCurrentQ] = useState<typeof DICTATION_QUESTIONS[0] | null>(null);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [answered, setAnswered] = useState<boolean[]>(Array(DICTATION_QUESTIONS.length).fill(false));
  const [selected, setSelected] = useState<string | null>(null);
  const [correct, setCorrect] = useState(0);
  const [total, setTotal] = useState(0);

  function handleWheelSelect(idx: number) {
    // If already answered, auto-spin again to find an unanswered question
    if (answered[idx]) {
      const unanswered = DICTATION_QUESTIONS.map((_, i) => i).filter(i => !answered[i]);
      if (unanswered.length === 0) { setPhase("done" as any); return; }
      const next = unanswered[Math.floor(Math.random() * unanswered.length)];
      setCurrentQ(DICTATION_QUESTIONS[next]);
      setCurrentIdx(next);
    } else {
      setCurrentQ(DICTATION_QUESTIONS[idx]);
      setCurrentIdx(idx);
    }
    setSelected(null);
    setPhase("question");
  }

  function handleAnswer(opt: string) {
    if (selected) return;
    setSelected(opt);
    const isCorrect = opt === currentQ?.correct;
    const newAnswered = [...answered];
    newAnswered[currentIdx] = true;
    setAnswered(newAnswered);
    setTotal(t => t + 1);
    if (isCorrect) {
      setCorrect(c => c + 1);
      playEffect(audioFile("/assets/correct.mp3"), 0.7);
    } else {
      playEffect(audioFile("/assets/tryagain.mp3"), 0.6);
    }
  }

  const remaining = answered.filter(a => !a).length;

  /* ── Intro ── */
  if (phase === "intro") return (
    <div dir="rtl" className="activity-page dictation-page">
      <ActivityHeader title="رِحْلَةُ الإِمْلَاءِ" eyebrow="مهارة الكتابة" description="أدر العجلة، وتأمل الصورة، واختر الكتابة الصحيحة." backLabel="مهارة الكتابة" onBack={onBack} icon={SpellCheck} />
      <div className="page-container dictation-intro-layout">
        <section className="dictation-instructions"><p className="studio-eyebrow">كلمات صغيرة، وتعلّم يتجدد</p><h2>كيف تبدأ رحلتك؟</h2><ol>{["أدر العجلة لاختيار سؤال.","تأمل الصورة والكلمة المطلوبة.","اختر الكتابة الصحيحة، واقرأ الملاحظة.","واصل المحاولة، وتابع نتيجتك في النهاية."].map((step,i)=><li key={step}><span>{i+1}</span><p>{step}</p></li>)}</ol><button onClick={()=>setPhase("wheel")} className="sawti-btn-primary">ابْدَأِ الرِّحْلَةَ <ArrowLeft size={18} aria-hidden="true" /></button></section>
        <aside className="dictation-art-panel"><DictationArtwork /><p>{DICTATION_QUESTIONS.length} سؤالًا لتجربة ما تعرفه</p><div className="dictation-category-list">{Object.keys(TYPE_COLORS).map(type=><span key={type}>{type}</span>)}</div></aside>
      </div>
    </div>
  );

  /* ── Wheel ── */
  if (phase === "wheel") return (
    <div dir="rtl" className="activity-page dictation-page">
      <ActivityHeader title="رِحْلَةُ الإِمْلَاءِ" eyebrow="مهارة الكتابة" description="أدر العجلة، وتأمل الصورة، واختر الكتابة الصحيحة." backLabel="مهارة الكتابة" onBack={onBack} icon={SpellCheck} />
      <div className="dictation-progress page-container"><span><strong>{correct}</strong> إجابات صحيحة</span><span dir="ltr">{total} / {DICTATION_QUESTIONS.length}</span><div role="progressbar" aria-label="تقدم رحلة الإملاء" aria-valuenow={total} aria-valuemin={0} aria-valuemax={DICTATION_QUESTIONS.length}><span style={{width:`${total/DICTATION_QUESTIONS.length*100}%`}} /></div></div>
      <div className="activity-body activity-body--narrow">
        {/* Question status */}
        <div className="surface-card bg-white rounded-2xl p-4 shadow mb-4">
          <p className="text-right text-sm font-bold text-gray-500 mb-2">📊 حَالَةُ الأَسْئِلَةِ:</p>
          <div className="flex gap-2 flex-wrap justify-end">
            {DICTATION_QUESTIONS.map((_, i) => (
              <div key={i} className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold"
                style={{ background: answered[i] ? "#e9f0df" : "#f7f7f2", color: answered[i] ? "#075348" : "#6b7280", border: answered[i] ? "2px solid #9dbb83" : "2px solid #e5e7eb" }}>
                {i + 1}
              </div>
            ))}
          </div>
        </div>
        {remaining === 0 ? (
          <div className="surface-card bg-white rounded-2xl p-6 shadow text-center">
            <p className="text-4xl mb-3">🎉</p>
            <h2 className="font-bold text-xl text-[#73603b] mb-2">أَكْمَلْتَ الرِّحْلَةَ!</h2>
            <p className="text-gray-600 mb-1">نَتِيجَتُكَ: <strong className="text-green-600">{correct}</strong> / {DICTATION_QUESTIONS.length}</p>
            <p className="text-gray-400 text-sm mb-4">{correct >= 6 ? "مُمْتَازٌ! أَنْتَ بَطَلُ الإِمْلَاءِ 🏆" : "جَيِّدٌ! تَدَرَّبْ أَكْثَرَ 💪"}</p>
            <button onClick={() => { setAnswered(Array(DICTATION_QUESTIONS.length).fill(false)); setCorrect(0); setTotal(0); }}
              className="px-6 py-3 rounded-xl text-white font-bold" style={{ background: "#8a7247" }}>
              🔄 ابْدَأْ مِنْ جَدِيدٍ
            </button>
          </div>
        ) : (
          <SpinWheel questions={DICTATION_QUESTIONS} onSelect={handleWheelSelect} />
        )}
      </div>
    </div>
  );

  /* ── Question ── */
  if (phase === "question" && currentQ) return (
    <div dir="rtl" className="activity-page dictation-page">
      <ActivityHeader title="رِحْلَةُ الإِمْلَاءِ" eyebrow="مهارة الكتابة" description="أدر العجلة، وتأمل الصورة، واختر الكتابة الصحيحة." backLabel="العودة إلى العجلة" onBack={()=>setPhase("wheel")} icon={SpellCheck} />
      <div className="dictation-progress page-container"><span><strong>{correct}</strong> إجابات صحيحة</span><span dir="ltr">{total} / {DICTATION_QUESTIONS.length}</span><div role="progressbar" aria-label="تقدم رحلة الإملاء" aria-valuenow={total} aria-valuemin={0} aria-valuemax={DICTATION_QUESTIONS.length}><span style={{width:`${total/DICTATION_QUESTIONS.length*100}%`}} /></div></div>
      <div className="activity-body activity-body--narrow">
        <div className="surface-card bg-white rounded-2xl overflow-hidden shadow">
          {/* Header */}
          <div className="flex justify-between items-center px-4 py-2 border-b border-gray-100">
            <span className="text-xs font-bold px-2 py-1 rounded-full text-white"
              style={{ background: TYPE_COLORS[currentQ.type] || "#6b7280" }}>{currentQ.type}</span>
            <p className="text-sm text-gray-400">سُؤَالٌ {currentIdx + 1} مِنْ {DICTATION_QUESTIONS.length}</p>
          </div>
          {/* Image or Emoji */}
          <div className="relative">
            {currentQ.img ? (
              <img src={currentQ.img} alt="" className="w-full h-52 object-cover" />
            ) : (
              <div className="w-full h-52 flex items-center justify-center" style={{ background: "#fef3e2" }}>
                <span className="text-8xl">{currentQ.emoji}</span>
              </div>
            )}
          </div>
          {/* Question */}
          <div className="p-4">
            <div className="bg-[#faf6e9] rounded-xl p-3 mb-4 text-right border border-[#f3ecd5]">
              <p className="font-bold text-[#73603b] text-sm mb-1">✏️ اخْتَرِ الْكِتَابَةَ الصَّحِيحَةَ لِلْكَلِمَةِ فِي الصُّورَةِ:</p>
              <p className="text-xs text-gray-500">💡 {currentQ.hint}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {currentQ.opts.map((opt) => {
                let bg = "#f9fafb", border = "#e5e7eb", color = "#374151";
                if (selected) {
                  if (opt === currentQ.correct) { bg = "#e9f0df"; border = "#9dbb83"; color = "#075348"; }
                  else if (opt === selected && opt !== currentQ.correct) { bg = "#fee2e2"; border = "#fca5a5"; color = "#dc2626"; }
                }
                return (
                  <button key={opt} onClick={() => handleAnswer(opt)} disabled={!!selected}
                    className="p-3 rounded-xl text-center font-bold transition-all relative"
                    style={{ background: bg, border: `2px solid ${border}`, color, fontFamily: "var(--font-brand)", fontSize: "1rem" }}>
                    {selected && opt === currentQ.correct && <span className="absolute top-1 right-1 text-green-600 text-xs">✓</span>}
                    {opt}
                  </button>
                );
              })}
            </div>
            {selected && (
              <div className="rounded-xl p-3 text-right mb-3"
                style={{ background: selected === currentQ.correct ? "#e9f0df" : "#fee2e2" }}>
                <p className="font-bold text-sm" style={{ color: selected === currentQ.correct ? "#075348" : "#dc2626" }}>
                  {selected === currentQ.correct ? "✅ أَحْسَنْتَ! الْكِتَابَةُ صَحِيحَةٌ!" : `❌ الْإِجَابَةُ الصَّحِيحَةُ: ${currentQ.correct}`}
                </p>
                <p className="text-xs text-gray-500 mt-1">💡 {currentQ.hint}</p>
              </div>
            )}
            {selected && (
              <button onClick={() => setPhase("wheel")}
                className="w-full py-3 rounded-xl text-white font-bold mb-2"
                style={{ background: "var(--primary)" }}>
                🎡 الْعَوْدَةُ إِلَى الْعَجَلَةِ
              </button>
            )}
            {!selected && (
              <button onClick={() => { setSelected(null); setPhase("wheel"); }}
                className="w-full py-2 rounded-xl text-[#73603b] font-bold text-sm border-2 border-[#e8dbb7] bg-[#faf6e9] hover:bg-[#f3ecd5] transition-all">
                ↩️ تَخَطَّ هَذَا السُّؤَالَ وَعُدْ لِلْعَجَلَةِ
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return null;
}


/* ── Explainable Writing Result Component ── */
function errorCountLabel(n: number): string {
  if (n === 1) return "خَطَأٌ وَاحِدٌ";
  if (n === 2) return "خَطَأَانِ";
  if (n >= 3 && n <= 10) return `${n} أَخْطَاءٍ`;
  return `${n} خَطَأً`;
}

function LiveSpellingFeedback({ errors, checking }: { errors: SpellError[]; checking: boolean }) {
  if (checking) {
    return <p className="text-xs text-[#607358] text-right mb-2" aria-live="polite">يُراجِعُ الإِمْلَاءَ الآن…</p>;
  }
  if (errors.length === 0) return null;

  return (
    <div className="mb-3 rounded-xl border border-[#f1c9bd] bg-[#fff7f4] p-3 text-right" aria-live="polite">
      <p className="mb-2 text-sm font-bold text-[#9f3824]">مُرَاجَعَةٌ إِمْلَائِيَّةٌ فَوْرِيَّةٌ — {errors.length} {errors.length === 1 ? "مُلَاحَظَةٌ" : "مُلَاحَظَاتٌ"}</p>
      <div className="space-y-2">
        {errors.slice(0, 4).map((error, index) => (
          <div key={`${error.start}-${error.end}-${index}`} className="rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
            <span className="font-bold text-red-600 line-through">{error.wrong}</span>
            <span className="mx-2 text-gray-400">←</span>
            <span className="font-bold text-[#075348]">{error.correct}</span>
            <p className="mt-1 text-xs leading-relaxed text-[#66756c]">{error.explanation}</p>
          </div>
        ))}
      </div>
      {errors.length > 4 && <p className="mt-2 text-xs text-[#7a6850]">و{errors.length - 4} ملاحظات أخرى ستظهر عند تقييم الكتابة.</p>}
    </div>
  );
}

function WritingResult({ result, originalText, contextSuggestions }: { result: any; originalText: string; contextSuggestions: Array<{original: string; suggested: string; rule: string}> }) {
  const [activeError, setActiveError] = useState<number | null>(null);

  function renderAnnotatedText() {
    if (errors.length === 0) {
      return <span className="text-gray-700 leading-relaxed">{originalText}</span>;
    }
    // الخادم يعيد مواضع الأخطاء الدقيقة. نستخدمها أولاً حتى لا نُميّز كل
    // تكرار للكلمة نفسها في النص، بل الموضع الذي يحتاج إلى تصحيح فقط.
    const positioned = errors
      .filter((error: any) => Number.isInteger(error.start) && Number.isInteger(error.end) && error.start >= 0 && error.end > error.start)
      .sort((a: any, b: any) => a.start - b.start);
    if (positioned.length > 0) {
      const nodes: JSX.Element[] = [];
      let cursor = 0;
      positioned.forEach((error: any, index: number) => {
        if (error.start < cursor || error.end > originalText.length) return;
        if (cursor < error.start) nodes.push(<span key={`text-${index}`}>{originalText.slice(cursor, error.start)}</span>);
        nodes.push(
          <span key={`error-${index}`} className="underline decoration-wavy decoration-red-500 px-0.5 rounded cursor-help"
            title={`${error.wrong} ← ${error.correct}: ${error.explanation}`}
            style={{ background: "#fee2e2", color: "#dc2626" }}>
            {originalText.slice(error.start, error.end)}
          </span>
        );
        cursor = error.end;
      });
      if (cursor < originalText.length) nodes.push(<span key="text-end">{originalText.slice(cursor)}</span>);
      return <span className="leading-loose text-base" style={{ fontFamily: "var(--font-brand)" }}>{nodes}</span>;
    }
    const words = originalText.split(/(\s+)/);
    // بناء قائمة الكلمات التي تنتمي لخطأ متعدد الكلمات
    const multiWordErrorRanges = new Set<number>();
    const multiWordErrorMap = new Map<number, {wrong:string,correct:string,explanation:string}>();
    errors.filter(e => e.wrong && e.wrong.includes(" ")).forEach(e => {
      const idx = originalText.indexOf(e.wrong);
      if (idx === -1) return;
      // نحسب index الكلمة في مصفوفة words
      let pos = 0, start = -1;
      for (let wi = 0; wi < words.length; wi++) {
        if (pos === idx) start = wi;
        if (start !== -1) {
          multiWordErrorRanges.add(wi);
          if (!multiWordErrorMap.has(start)) multiWordErrorMap.set(start, e);
        }
        pos += words[wi].length;
        if (start !== -1 && pos >= idx + e.wrong.length) break;
      }
    });
    return (
      <span className="leading-loose text-base" style={{ fontFamily: "var(--font-brand)" }}>
        {words.map((word, i) => {
          const stripD = (s: string) => s.replace(/[\u064B-\u065F\u0670]/g, "");
          const cleanWord = stripD(word.replace(/[.,،؛:!؟٣٢١٠0-9]/g, ""));
          // خطأ متعدد الكلمات
          const multiError = multiWordErrorMap.get(i);
          const inMulti = multiWordErrorRanges.has(i) && !multiWordErrorMap.has(i);
          if (inMulti) return <span key={i} className="underline decoration-wavy decoration-red-500 px-0.5 rounded" style={{ background: "#fee2e2", color: "#dc2626" }}>{word}</span>;
          if (multiError && word.trim()) {
            const isOpen = activeError === i;
            return (
              <span key={i} className="relative inline-block">
                <span
                  className="underline decoration-wavy decoration-red-500 cursor-pointer px-0.5 rounded"
                  style={{ background: "#fee2e2", color: "#dc2626" }}
                  onClick={() => setActiveError(isOpen ? null : i)}
                >{word}</span>
                {isOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setActiveError(null); }} />
                    <span className="fixed bottom-4 left-1/2 z-50 bg-gray-900 text-white text-xs rounded-xl p-3 text-right shadow-sm"
                      style={{ width: "min(300px, 90vw)", transform: "translateX(-50%)" }}>
                      <span className="flex items-center gap-2 mb-2">
                        <span className="line-through text-red-400 font-bold text-sm">{multiError.wrong}</span>
                        <span className="text-gray-400">←</span>
                        <span className="text-green-400 font-bold text-sm">{multiError.correct}</span>
                      </span>
                      <span className="block text-yellow-200 text-xs mb-2 leading-relaxed">📌 {multiError.explanation}</span>
                      <span className="block bg-gray-800 rounded-lg p-2 text-xs leading-relaxed text-gray-300">
                        ✍️ اكتب: <span className="text-green-300 font-bold">{multiError.correct}</span>
                      </span>
                      <span className="block text-gray-500 text-xs mt-2 cursor-pointer text-center" onClick={(e) => { e.stopPropagation(); setActiveError(null); }}>✕ إغلاق</span>
                    </span>
                  </>
                )}
              </span>
            );
          }
          const error = multiError || errors.find(e => !e.wrong?.includes(" ") && (e.wrong === cleanWord || stripD(e.wrong) === cleanWord));
          if (error && word.trim()) {
            const isOpen = activeError === i;
            return (
              <span key={i} className="relative inline-block">
                <span
                  className="underline decoration-wavy decoration-red-500 cursor-pointer px-0.5 rounded"
                  style={{ background: "#fee2e2", color: "#dc2626" }}
                  onClick={() => setActiveError(isOpen ? null : i)}
                >{word}</span>
                {isOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setActiveError(null); }} />
                    <span className="fixed bottom-4 left-1/2 z-50 bg-gray-900 text-white text-xs rounded-xl p-3 text-right shadow-sm"
                      style={{ width: "min(300px, 90vw)", transform: "translateX(-50%)" }}>
                      {/* الخطأ والصحيح */}
                      <span className="flex items-center gap-2 mb-2">
                        <span className="line-through text-red-400 font-bold text-sm">{error.wrong}</span>
                        <span className="text-gray-400">←</span>
                        <span className="text-green-400 font-bold text-sm">{error.correct}</span>
                      </span>
                      {/* الشرح */}
                      <span className="block text-yellow-200 text-xs mb-2 leading-relaxed">📌 {error.explanation}</span>
                      {/* طريقة الكتابة */}
                      <span className="block bg-gray-800 rounded-lg p-2 text-xs leading-relaxed text-gray-300">
                        ✍️ اكتب: <span className="text-green-300 font-bold">{error.correct}</span>
                      </span>
                      <span className="block text-gray-500 text-xs mt-2 cursor-pointer text-center" onClick={(e) => { e.stopPropagation(); setActiveError(null); }}>✕ إغلاق</span>
                    </span>
                  </>
                )}
              </span>
            );
          }
          return <span key={i}>{word}</span>;
        })}
      </span>
    );
  }

  const overall  = result.overall_score  ?? result.overall  ?? 0;
  const structure= result.structure_score?? result.structure?? 0;
  const contentS = result.content_score  ?? result.content  ?? structure;

  // القائمة الموحّدة للأخطاء: أخطاء الباكند + كشف محلي إضافي (نفس القائمة تُستخدم للعداد،
  // ولقائمة "الأخطاء المكتشفة"، ولتمييز الكلمات في النص — لضمان تطابق الأرقام في كل مكان
  const errors: any[] = (() => {
    const backendErrors: Array<{ wrong: string; correct: string; explanation: string }> = result.errors || [];
    const stripDiacritics = (s: string) => s.replace(/[\u064B-\u065F\u0670]/g, "");

    const commonFixes: Array<{ wrong: string; correct: string; explanation: string }> = [
      // همزة القطع في أول الكلمة
      { wrong: "ايضا",    correct: "أيضاً",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "ايضاً",   correct: "أيضاً",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اشجار",   correct: "أشجار",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "العاب",   correct: "ألعاب",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اطفال",   correct: "أطفال",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اكثر",    correct: "أكثر",    explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اجمل",    correct: "أجمل",    explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "امام",    correct: "أمام",    explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اسرتي",   correct: "أسرتي",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "احيانا",  correct: "أحياناً", explanation: "همزة قطع وتنوين" },
      { wrong: "اولا",    correct: "أولاً",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اخيرا",   correct: "أخيراً",  explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "اصدقاء",  correct: "أصدقاء",  explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "الوان",   correct: "ألوان",   explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "الوانها", correct: "ألوانها", explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "ابي",     correct: "أبي",     explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "امي",     correct: "أمي",     explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "وايضا",   correct: "وأيضاً",  explanation: "همزة قطع وتنوين" },
      { wrong: "والعاب",  correct: "وألعاب",  explanation: "همزة قطع في أوّل الكلمة" },
      { wrong: "واشجار",  correct: "وأشجار",  explanation: "همزة قطع في أوّل الكلمة" },
      // حرف الجر
      { wrong: "علي",     correct: "على",     explanation: "حرف الجر يُكتب بألف مقصورة" },
      { wrong: "الي",     correct: "إلى",     explanation: "همزة قطع وألف مقصورة" },
      { wrong: "اليهم",   correct: "إليهم",   explanation: "همزة القطع في أوّل الكلمة" },
      // اسم الإشارة
      { wrong: "هاذا",    correct: "هذا",     explanation: "اسم الإشارة لا يحتوي ألفاً" },
      { wrong: "هاذه",    correct: "هذه",     explanation: "اسم الإشارة لا يحتوي ألفاً" },
      { wrong: "ذالك",    correct: "ذلك",     explanation: "اسم الإشارة بدون ألف" },
      // حروف عطف وأدوات
      { wrong: "لاكن",    correct: "لكن",     explanation: "حرف العطف بدون ألف" },
      { wrong: "لأكن",    correct: "لكن",     explanation: "حرف العطف بدون ألف" },
      { wrong: "دائما",   correct: "دائماً",  explanation: "تنوين في آخر الكلمة" },
      // التاء المربوطة — الأسماء والصفات
      { wrong: "ولايه",   correct: "ولاية",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "حديقه",   correct: "حديقة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "جميله",   correct: "جميلة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "كبيره",   correct: "كبيرة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "صغيره",   correct: "صغيرة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "واسعه",   correct: "واسعة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "طويله",   correct: "طويلة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "قصيره",   correct: "قصيرة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "كثيره",   correct: "كثيرة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "قليله",   correct: "قليلة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "متنوعه",  correct: "متنوعة",  explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "مدرسه",   correct: "مدرسة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "غرفه",    correct: "غرفة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "شجره",    correct: "شجرة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "مدينه",   correct: "مدينة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "قريه",    correct: "قرية",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "نافذه",   correct: "نافذة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "طاوله",   correct: "طاولة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "سياره",   correct: "سيارة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "عائله",   correct: "عائلة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "مكتبه",   correct: "مكتبة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "صاله",    correct: "صالة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "طيبه",    correct: "طيبة",    explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "عظيمه",   correct: "عظيمة",   explanation: "الصفة تنتهي بتاء مربوطة لا هاء" },
      { wrong: "نخله",    correct: "نخلة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "فرصه",    correct: "فرصة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "رياضه",   correct: "رياضة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "قصه",     correct: "قصة",     explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "لعبه",    correct: "لعبة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "رحله",    correct: "رحلة",    explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "جزيره",   correct: "جزيرة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "مزرعه",   correct: "مزرعة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
      { wrong: "منطقه",   correct: "منطقة",   explanation: "الاسم ينتهي بتاء مربوطة لا هاء" },
    ];

    const words = originalText.split(/\s+/);
    const localErrors = commonFixes.filter(fix =>
      words.some(w => {
        const clean = stripDiacritics(w.replace(/[.,،؛:!؟٣٢١٠0-9]/g, ""));
        return clean === fix.wrong ||
          clean === "و" + fix.wrong ||
          clean === "ف" + fix.wrong ||
          clean === "ل" + fix.wrong ||
          clean === "ب" + fix.wrong;
      })
    );
    const backendWrongs = new Set(backendErrors.map(e => e.wrong));
    return [...backendErrors, ...localErrors.filter(e => !backendWrongs.has(e.wrong))];
  })();

  // حساب درجة الإملاء الفعلية بناءً على الأخطاء المكتشفة
  function calcSpellingScore() {
    const apiScore = result.spelling_score ?? result.spelling ?? 0;
    // نحسب الأخطاء الإملائية المكتشفة محلياً
    const stripDiacritics = (s: string) => s.replace(/[\u064B-\u065F\u0670]/g, "");
    const words = originalText.split(/\s+/).filter(Boolean);
    const totalWords = words.length || 1;
    // نعد كم خطأ إملائي موجود في النص
    const spellingErrorCount = errors.filter(e =>
      e.explanation?.includes("همزة") ||
      e.explanation?.includes("تاء مربوطة") ||
      e.explanation?.includes("ألف") ||
      e.explanation?.includes("إملاء") ||
      e.explanation?.includes("تنوين")
    ).length;
    if (spellingErrorCount === 0) return apiScore;
    // كل خطأ يخصم نسبة من الدرجة بحسب حجم النص
    const penalty = Math.min(spellingErrorCount * Math.max(8, Math.round(60 / totalWords)), 60);
    return Math.max(apiScore - penalty, apiScore * 0.4);
  }

  const spelling = Math.round(calcSpellingScore());

  return (
    <div className="surface-card bg-white rounded-2xl shadow mt-4 overflow-hidden text-right">
      {/* Score header */}
      <div className="p-5" style={{ background: overall >= 70 ? "linear-gradient(135deg,#e9f0df,#f4f7ed)" : "linear-gradient(135deg,#fef3e2,#fffbeb)" }}>
        <div className="flex justify-between items-center mb-3">
          <div className="flex gap-1">
            {[1,2,3,4,5].map(i => (
              <span key={i} style={{ color: i <= Math.ceil(overall/20) ? "#c6a260" : "#d1d5db", fontSize: "20px" }}>★</span>
            ))}
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-500">📊 نَتِيجَةُ التَّقْيِيمِ</p>
            <p className="text-4xl font-bold" style={{ color: overall >= 70 ? "#075348" : "#8a7247" }}>{overall}%</p>
          </div>
        </div>
        <p className="text-gray-700 text-sm">{result.feedback || result.general_feedback}</p>
      </div>

      {/* Score breakdown */}
      <div className="p-4 border-b border-gray-100">
        <p className="font-bold text-gray-700 mb-3">📈 تَفْصِيلُ الدَّرَجَاتِ:</p>
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "الإِمْلَاءُ",   value: spelling,  color: "#8a7247", bg: "#fef3e2" },
            { label: "التَّرْكِيبُ",  value: structure, color: "#887247", bg: "#f2efdf" },
            { label: "الْمُحْتَوَى", value: contentS,  color: "#436444", bg: "#e6eddc" },
          ].map(({ label, value, color, bg }) => (
            <div key={label} className="rounded-xl p-3 text-center" style={{ background: bg }}>
              <p className="text-xs text-gray-500 mb-1">{label}</p>
              <p className="text-2xl font-bold" style={{ color }}>{value}%</p>
              <div className="w-full h-1.5 bg-white rounded-full mt-1.5 overflow-hidden">
                <div className="h-1.5 rounded-full" style={{ width: `${value}%`, background: color }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {result.topic_feedback && (
        <div className={`mx-4 mb-4 rounded-xl p-3 text-sm leading-relaxed ${contentS >= 75 ? "bg-green-50 text-green-800 border border-green-100" : "bg-amber-50 text-amber-900 border border-amber-200"}`}>
          <strong>📌 ارتباط النص بالموضوع:</strong> {result.topic_feedback}
        </div>
      )}

      {/* Annotated text */}
      <div className="p-4 border-b border-gray-100">
        <p className="font-bold text-gray-700 mb-2">
          🔍 نَصُّكَ مَعَ تَمْيِيزِ الأَخْطَاءِ:
          {errors.length > 0 && (
            <span className="mr-2 text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-bold">
              {errorCountLabel(errors.length)}
            </span>
          )}
        </p>
        <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 leading-relaxed" dir="rtl">
          {renderAnnotatedText()}
        </div>
        {errors.length > 0 && (
          <p className="text-xs text-gray-400 mt-1 text-center">💡 اضْغَطْ عَلَى الْكَلِمَاتِ الْحَمْرَاءِ لِرُؤْيَةِ التَّصْحِيحِ</p>
        )}
      </div>

      {/* Errors list */}
      {errors.length > 0 && (
        <div className="p-4 border-b border-gray-100">
          <p className="font-bold text-red-700 mb-3">❌ الأَخْطَاءُ الإِمْلَائِيَّةُ الْمُكْتَشَفَةُ:</p>
          <div className="space-y-2">
            {errors.map((err: any, i: number) => (
              <div key={i} className="flex items-center justify-between bg-red-50 rounded-lg px-3 py-2 border border-red-100">
                <p className="text-xs text-gray-500">{err.explanation}</p>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <span className="text-green-600">{err.correct}</span>
                  <span className="text-gray-400">←</span>
                  <span className="text-red-500 line-through">{err.wrong}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Strengths & improvements */}
      <div className="p-4">
        {result.strengths?.length > 0 && (
          <div className="mb-3">
            <p className="font-bold text-green-700 text-sm mb-2">✅ نِقَاطُ الْقُوَّةِ:</p>
            <div className="space-y-1">
              {result.strengths.map((s: string, i: number) => (
                <div key={i} className="flex items-start gap-2 bg-green-50 rounded-lg px-3 py-2">
                  <span className="text-green-500">•</span>
                  <p className="text-sm text-gray-700">{s}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        {result.improvements?.length > 0 && (
          <div>
            <p className="font-bold text-[#8a7247] text-sm mb-2">💡 اقْتِرَاحَاتُ التَّحْسِينِ:</p>
            <div className="space-y-1">
              {result.improvements.map((s: string, i: number) => {
                // Convert generic "صحح N خطأ" messages to friendlier Arabic
                const friendly = s
                  .replace(/صحح\s*(\d+)\s*خط[أا]\s*إملائي/g, (_, n) => {
                    const num = parseInt(n, 10);
                    if (num === 1) return "لَدَيْكَ خَطَأٌ إِمْلَائِيٌّ وَاحِدٌ — اضْغَطْ عَلَى الْكَلِمَاتِ الْحَمْرَاءِ لِمَعْرِفَتِهِ";
                    if (num === 2) return "لَدَيْكَ خَطَأَانِ إِمْلَائِيَّانِ — اضْغَطْ عَلَى الْكَلِمَاتِ الْحَمْرَاءِ لِمَعْرِفَتِهِمَا";
                    if (num <= 10) return `لَدَيْكَ ${num} أَخْطَاءٍ إِمْلَائِيَّةٍ — اضْغَطْ عَلَى الْكَلِمَاتِ الْحَمْرَاءِ لِمَعْرِفَتِهَا`;
                    return `لَدَيْكَ ${num} خَطَأً إِمْلَائِيًّا — اضْغَطْ عَلَى الْكَلِمَاتِ الْحَمْرَاءِ لِمَعْرِفَتِهَا`;
                  })
                  .replace(/أضف\s*(\d+)\s*كلمة/g, (_, n) => `أَضِفْ ${n} كَلِمَاتٍ عَلَى الْأَقَلِّ لِإِثْرَاءِ النَّصِّ`)
                  .replace(/أضف\s*أدوات\s*ربط/g, "أَضِفْ أَدَوَاتِ رَبْطٍ بَيْنَ الْجُمَلِ")
                  .replace(/استخدم\s*علامات\s*الترقيم/g, "اسْتَخْدِمْ عَلَامَاتِ التَّرْقِيمِ بِشَكْلٍ صَحِيحٍ (. ، ؟ !)")
                  .replace(/وسّع\s*المفردات/gi, "حَاوِلْ اسْتِخْدَامَ كَلِمَاتٍ أَكْثَرَ تَنَوُّعاً وَثَرَاءً");
                return (
                  <div key={i} className="flex items-start gap-2 bg-[#faf6e9] rounded-lg px-3 py-2">
                    <span className="text-[#536344]">•</span>
                    <p className="text-sm text-gray-700">{friendly}</p>
                  </div>
                );
              })}

            </div>
          </div>
        )}

        {/* اقتراحات السياق */}
        {contextSuggestions.length > 0 && (
          <div className="px-4 pb-4">
            <div className="bg-[#f1f5e9] rounded-xl p-4 border border-[#e6eddc]">
              <p className="font-bold text-[#436444] text-sm mb-3">🔵 اقْتِرَاحَاتٌ أُسْلُوبِيَّةٌ:</p>
              <div className="space-y-3">
                {contextSuggestions.map((s, i) => (
                  <div key={i} className="bg-white rounded-lg p-3 border border-[#e6eddc] text-right">
                    <div className="flex items-center gap-2 mb-1 flex-row-reverse">
                      <span className="text-red-400 text-sm line-through">{s.original}</span>
                      <span className="text-gray-400">←</span>
                      <span className="text-green-600 font-bold text-sm">{s.suggested}</span>
                    </div>
                    <p className="text-xs text-[#52744e]">📌 {s.rule}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Main Writing Page ── */
export default function Writing() {
  const [, setLocation] = useLocation();
  const [view, setView] = useState<"topics"|"dictation"|"writing">("topics");
  const [topics, setTopics] = useState(DEFAULT_TOPICS);
  const [selectedTopic, setSelectedTopic] = useState<typeof DEFAULT_TOPICS[0] | null>(null);

  useEffect(() => {
    getWritingTopics().then(data => {
      if (!data || !Array.isArray(data)) return;
      // ندمج بيانات الباكند مع الافتراضية: نُبقي على حقل الصورة (وأي حقل محلي جديد)
      // بدل فقدانه عند استبدال كامل بنسخة الباكند الأقدم التي لا تحتوي عليه.
      const merged = data.map((backendTopic: any) => {
        const local = DEFAULT_TOPICS.find(t => t.id === backendTopic.id);
        return local ? { ...local, ...backendTopic, image: backendTopic.image || local.image } : backendTopic;
      });
      setTopics(merged);
    });
  }, []);
  const [text, setText] = useState("");
  const [result, setResult] = useState<any>(null);
  const [contextSuggestions, setContextSuggestions] = useState<Array<{original: string; suggested: string; rule: string}>>([]);
  const [loading, setLoading] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [liveSpellingErrors, setLiveSpellingErrors] = useState<SpellError[]>([]);
  const [checkingSpelling, setCheckingSpelling] = useState(false);

  useEffect(() => {
    if (!selectedTopic) return;
    playSound(audioFile("/assets/lesson-writing-intro.mp3"), 0.5);
    // No cleanup on unmount — sound persists when navigating
  }, [selectedTopic?.id]);

  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const sentenceCount = text.split(/[.!؟]/).filter(s => s.trim()).length;

  const evaluationVersion = useRef(0);
  const spellingVersion = useRef(0);
  useEffect(() => { evaluationVersion.current += 1; setLoading(false); return () => { evaluationVersion.current += 1; }; }, [view, selectedTopic?.id]);

  // ننتظر توقف الكتابة قليلاً قبل الفحص، فلا نرهق الخادم بطلب مع كل حرف.
  useEffect(() => {
    const version = ++spellingVersion.current;
    const draft = text.trim();
    if (!selectedTopic || draft.split(/\s+/).filter(Boolean).length < 3) {
      setLiveSpellingErrors([]);
      setCheckingSpelling(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setCheckingSpelling(true);
      const response = await checkSpelling(draft);
      if (version !== spellingVersion.current) return;
      setLiveSpellingErrors(response.ok ? response.errors : []);
      setCheckingSpelling(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [text, selectedTopic?.id]);

  async function handleEvaluate() {
    if (wordCount < 10 || loading) return;
    const version = evaluationVersion.current;
    const ownerToken = getToken(); // الزر معطَّل أصلًا قبل الوصول لهذا الحد، فلا حاجة لتنبيه منبثق
    setLoading(true);
    setWriteError("");
    try {
      const res = await evaluateWriting(text, 20, 0, selectedTopic?.id || "");
      if (version !== evaluationVersion.current || ownerToken !== getToken()) return;
      setResult(res);
      const score = res.overall_score || 0;
      const newStars = score >= 90 ? 5 : score >= 70 ? 4 : score >= 50 ? 3 : score >= 30 ? 2 : 1;
      setState((prev) => ({
        ...prev,
        writingProgress: Math.max(prev.writingProgress, score),
        completedLessons: Array.from(new Set([...prev.completedLessons, `writing:${selectedTopic?.id}`])),
        stars: Math.max(prev.stars, newStars),
        points: prev.points + Math.round(score / 10),
      }));
      if (score >= 70) playEffect(audioFile("/assets/achievement.mp3"), 0.7);
    } catch (e) {
      // لا نُظهِر نتيجةً وَهْمِيَّةً عند فشل الاتصال بالخادم — كانت التجربة
      // السابقة تعرض تقييمًا إيجابيًا مُلَفَّقًا (75%) وتحفظه في تقدُّم
      // الطالب الفعلي حتى لو تعطَّل الخادم، وهذا يُفسِد دقّة سجلّ تقدُّمه.
      if (version === evaluationVersion.current) setWriteError(describeError(e, "تَعَذَّرَ الِاتِّصَالُ بِالْخَادِمِ لِتَقْيِيمِ نَصِّكَ. تَحَقَّقْ مِنِ اتِّصَالِكَ بِالإِنْتَرْنِتِ وَحَاوِلْ مَرَّةً أُخْرَى."));
    }
    if (version === evaluationVersion.current) setLoading(false);
  }

  /* Dictation view */
  if (view === "dictation") return <DictationGame onBack={() => setView("topics")} />;

  /* Writing view */
  if (view === "writing" && selectedTopic) return (
    <div dir="rtl" className="activity-page writing-workspace-page">
      <ActivityHeader title={selectedTopic.title} eyebrow="مهارة الكتابة" description="رتّب أفكارك، واكتب نصك، ثم راجع ما يمكنك تحسينه." backLabel="اختر موضوعًا آخر" onBack={()=>{setView("topics");setResult(null);setText("");stopAll();}} icon={PenLine} />
      <div className="activity-body">
        <div className="surface-card writing-editor-layout">


          <aside className="writing-context" aria-label="الصورة وعناصر الوصف">
          {selectedTopic.image && (
            <div className="writing-context-photo">
              <img src={selectedTopic.image} alt={selectedTopic.title} className="w-full h-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
          )}

          <div className="writing-context-hints">
            <p className="text-sm text-[#8a7247] font-semibold mb-2">📌 اسْتَعِنْ بِهَذِهِ الْعَنَاصِرِ:</p>
            <div className="flex gap-2 flex-wrap">
              {selectedTopic.hints.map(h => <span key={h} className="text-xs bg-white text-[#8a7247] px-2 py-1 rounded-full border border-[#e8dbb7]">{h}</span>)}
            </div>
          </div>
          </aside>
          <section className="writing-composer" aria-label="الكتابة والتقييم">
          <label htmlFor="writing-draft" className="writing-draft-label">مساحة لنصّك</label>
          <textarea id="writing-draft" value={text} disabled={loading} onChange={(e) => { setText(e.target.value); setResult(null); setLiveSpellingErrors([]); }}
            placeholder="اكْتُبْ هُنَا..."
            aria-label="مساحة كتابة النص" className="writing-workspace w-full rounded-xl text-right resize-y focus:outline-none"
            style={{ fontFamily: "var(--font-brand)", fontSize: "16px" }} />
          <div className="flex justify-between text-sm text-gray-500 mt-1">
            <span>{sentenceCount} جُمَلٌ</span>
            <span>{wordCount} / 200 كَلِمَةٌ</span>
          </div>
          <div className="w-full h-2 bg-gray-200 rounded-full mt-1 mb-3 overflow-hidden">
            <div className="h-2 rounded-full transition-all" style={{ width: `${Math.min(wordCount / 200 * 100, 100)}%`, background: "#8a7247" }} />
          </div>

          <LiveSpellingFeedback errors={liveSpellingErrors} checking={checkingSpelling} />

          {/* تدقيق إملائي فوري أثناء الكتابة */}
          {writeError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-2.5 mb-2 text-center">
              <p className="text-red-600 text-sm">⚠️ {writeError}</p>
            </div>
          )}
          {wordCount > 0 && wordCount < 10 && (
            <p className="text-[#a08b55] text-xs text-center mb-2">
              ✏️ اكْتُبْ {10 - wordCount} كَلِمَاتٍ إِضَافِيَّةٍ عَلَى الْأَقَلِّ لِتَتَمَكَّنَ مِنَ التَّقْيِيمِ
            </p>
          )}
          <button onClick={handleEvaluate} disabled={loading || wordCount < 10}
            className="w-full py-3 rounded-xl text-white font-bold text-lg transition-all hover:opacity-90 disabled:opacity-50"
            style={{ background: "var(--primary)" }}>
            {loading ? "⏳ جَارٍ التَّقْيِيمُ..." : "🏛️ تَقْيِيمُ الْكِتَابَةِ"}
          </button>
          </section>
        </div>
        {loading && <ResultSkeleton label="جَارٍ تَحْلِيلُ نَصِّكَ..." />}
        {result && !loading && <WritingResult result={result} originalText={text} contextSuggestions={contextSuggestions} />}
      </div>
    </div>
  );

  /* Topics view (default) */
  return (
    <div className="page-container writing-library" dir="rtl">
      <SkillLibraryHeader kind="writing" onBack={() => setLocation("/skills")} />
      <div className="writing-playgrounds">
        <button className="writing-playground" onClick={() => setLocation("/writing-games")}><span className="writing-playground-icon"><Gamepad2 size={28} strokeWidth={1.5} /></span><span><small>تعلّم بالتجربة</small><h2>أَلْعَابُ الْهَمْزَةِ</h2><p>ثلاث رحلات لاكتشاف قواعد الهمزة.</p></span><ArrowLeft size={20} aria-hidden="true" /></button>
        <button className="writing-playground writing-playground--dictation" onClick={() => setView("dictation")}><span className="writing-playground-icon"><SpellCheck size={28} strokeWidth={1.5} /></span><span><small>تحدٍّ لغوي قصير</small><h2>رِحْلَةُ الإِمْلَاءِ</h2><p>أدر العجلة، واختر الكتابة الصحيحة.</p></span><ArrowLeft size={20} aria-hidden="true" /></button>
      </div>
      <div className="speaking-library-heading"><div><p className="studio-eyebrow">حكاية تنتظر قلمك</p><h2>مَوَاضِيعُ الْكِتَابَةِ</h2></div><span>حتى 200 كلمة لكل نص</span></div>
      <div className="writing-topic-grid">{topics.map(t => <button key={t.id} className="writing-topic-card" onClick={() => { setSelectedTopic(t); setView("writing"); }}>
        <div className="writing-topic-photo">{t.image ? <img src={t.image} alt="" loading="lazy" /> : <PenFallback />}<span>وصف وتعبير</span></div>
        <div className="writing-topic-copy"><h3>{t.title}</h3><p>{t.hints.join(" · ")}</p><span className="speaking-lesson-action">ابدأ الكتابة <ArrowLeft size={18} aria-hidden="true" /></span></div>
      </button>)}</div>
    </div>
  );
}
function PenFallback() { return <SpellCheck size={48} strokeWidth={1.3} aria-hidden="true" />; }

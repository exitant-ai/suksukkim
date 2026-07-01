import { useState, useEffect, useRef } from "react";

/* ============================================================
   命理 × 塔羅  —  사주 · 타로 리딩 테이블
   정통 사주팔자(4주) + 켈틱크로스식 6카드 스프레드 + AI 대가 리딩
   ============================================================ */

/* ---------- 색 / 폰트 토큰 ---------- */
const C = {
  night: "#0b0a16",
  obsidian: "#080611",
  panel: "#14111f",
  panel2: "#1b1730",
  gold: "#c8a24a",
  goldBright: "#e6c877",
  cream: "#ece2c9",
  jade: "#7fae95",
  oxblood: "#8f2d2d",
  line: "rgba(200,162,74,0.28)",
  dim: "rgba(236,226,201,0.55)",
};
const SERIF = "'Gowun Batang','Nanum Myeongjo',ui-serif,Georgia,serif";
const CINZEL = "'Cinzel',ui-serif,Georgia,serif";

/* ---------- 사주 상수 ---------- */
const STEMS = ["갑","을","병","정","무","기","경","신","임","계"];
const STEMS_H = ["甲","乙","丙","丁","戊","己","庚","辛","壬","癸"];
const BR = ["자","축","인","묘","진","사","오","미","신","유","술","해"];
const BR_H = ["子","丑","寅","卯","辰","巳","午","未","申","酉","戌","亥"];
const ZODIAC = ["쥐","소","호랑이","토끼","용","뱀","말","양","원숭이","닭","개","돼지"];
const STEM_EL = ["목","목","화","화","토","토","금","금","수","수"];
const BR_EL   = ["수","토","목","목","토","화","화","토","금","금","토","수"];
const EL_COLOR = { 목:"#5c9e6b", 화:"#c05442", 토:"#c8a24a", 금:"#c9cdd4", 수:"#4d7fb0" };

const mod = (n, m) => ((n % m) + m) % m;
const TZ = 9; // 한국 표준시(KST) 기준

// 정수 율리우스 적일 (일주용, 자정 경계)
function jdn(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy +
    Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

// 시각 포함 율리우스일 (UT)
function toJD(y, m, d, H = 0, Min = 0) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  const dayFrac = (H + Min / 60) / 24;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) +
    d + dayFrac + B - 1524.5;
}

// 태양 겉보기 황경 (도, 0~360) — Meeus 저정밀식 (정밀도 ~0.01°)
function sunLongitude(jd) {
  const T = (jd - 2451545.0) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * Math.PI / 180;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M)
    + 0.000289 * Math.sin(3 * M);
  const Omega = (125.04 - 1934.136 * T) * Math.PI / 180;
  const app = L0 + C - 0.00569 - 0.00478 * Math.sin(Omega);
  return mod(app, 360);
}

// 특정 황경(target°)이 되는 순간의 JD(UT) — guess 부근에서 수렴
function termJD(guess, target) {
  let jd = guess;
  for (let i = 0; i < 8; i++) {
    const L = sunLongitude(jd);
    const diff = mod(target - L + 540, 360) - 180;
    jd += diff * 1.0146;
    if (Math.abs(diff) < 1e-6) break;
  }
  return jd;
}

// 12절기(節)의 황경·근사월일·월지지
const NODES = [
  { deg: 315, m: 2,  d: 4, br: 2  }, // 입춘 인
  { deg: 345, m: 3,  d: 6, br: 3  }, // 경칩 묘
  { deg: 15,  m: 4,  d: 5, br: 4  }, // 청명 진
  { deg: 45,  m: 5,  d: 6, br: 5  }, // 입하 사
  { deg: 75,  m: 6,  d: 6, br: 6  }, // 망종 오
  { deg: 105, m: 7,  d: 7, br: 7  }, // 소서 미
  { deg: 135, m: 8,  d: 8, br: 8  }, // 입추 신
  { deg: 165, m: 9,  d: 8, br: 9  }, // 백로 유
  { deg: 195, m: 10, d: 8, br: 10 }, // 한로 술
  { deg: 225, m: 11, d: 7, br: 11 }, // 입동 해
  { deg: 255, m: 12, d: 7, br: 0  }, // 대설 자
  { deg: 285, m: 1,  d: 6, br: 1  }, // 소한 축
];

function computeSaju(y, mo, d, hour, minute, hasTime) {
  // 출생 순간 JD(UT). 시간 모르면 정오로 둠.
  const birthJD = toJD(y, mo, d, (hasTime ? hour : 12) - TZ, hasTime ? minute : 0);

  // 년주: 입춘 순간을 기준으로 경계 판정
  const ipchunJD = termJD(toJD(y, 2, 4, 12, 0), 315);
  const solarYear = birthJD < ipchunJD ? y - 1 : y;
  const yStem = mod(solarYear - 4, 10);
  const yBr = mod(solarYear - 4, 12);

  // 월주: 출생 이전의 가장 최근 節을 찾음 (전년~당년 범위)
  let bestJD = -1e12, mBr = 0;
  for (const yr of [y - 1, y]) {
    for (const n of NODES) {
      const jd = termJD(toJD(yr, n.m, n.d, 12, 0), n.deg);
      if (jd <= birthJD && jd > bestJD) { bestJD = jd; mBr = n.br; }
    }
  }
  const off = mod(mBr - 2, 12); // 인월 기준 몇 번째 달인지
  const mStem = mod((yStem % 5) * 2 + 2 + off, 10);

  // 일주 (자정 경계, 로컬 달력일)
  const dIdx = mod(jdn(y, mo, d) - 2445733, 60);
  const dStem = dIdx % 10;
  const dBr = dIdx % 12;

  const pillars = {
    year:  { s: yStem, b: yBr },
    month: { s: mStem, b: mBr },
    day:   { s: dStem, b: dBr },
  };

  // 시주 (2시간 단위, 자시 23:00~00:59)
  if (hasTime) {
    const hBr = Math.floor(mod(hour + 1, 24) / 2);
    const hStem = mod((dStem % 5) * 2 + hBr, 10);
    pillars.hour = { s: hStem, b: hBr };
  }

  // 오행 집계
  const el = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  Object.values(pillars).forEach((p) => {
    el[STEM_EL[p.s]]++;
    el[BR_EL[p.b]]++;
  });

  return {
    pillars,
    el,
    dayMaster: STEMS[dStem],
    dayMasterEl: STEM_EL[dStem],
    zodiac: ZODIAC[yBr],
    solarYear,
  };
}

/* ---------- 타로 덱 78장 ---------- */
const MAJORS = [
  ["바보","The Fool","🃏"],["마법사","The Magician","🎩"],["여사제","The High Priestess","🌙"],
  ["여황제","The Empress","👑"],["황제","The Emperor","🏛️"],["교황","The Hierophant","⛪"],
  ["연인","The Lovers","💞"],["전차","The Chariot","🛡️"],["힘","Strength","🦁"],
  ["은둔자","The Hermit","🏮"],["운명의 수레바퀴","Wheel of Fortune","🎡"],["정의","Justice","⚖️"],
  ["매달린 사람","The Hanged Man","🙃"],["죽음","Death","🦋"],["절제","Temperance","🍷"],
  ["악마","The Devil","😈"],["탑","The Tower","🗼"],["별","The Star","⭐"],
  ["달","The Moon","🌕"],["태양","The Sun","☀️"],["심판","Judgement","📯"],["세계","The World","🌍"],
];
const ROMAN = ["0","I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII","XIII","XIV","XV","XVI","XVII","XVIII","XIX","XX","XXI"];
const SUITS = {
  wands:     { ko:"완드", el:"불", sym:"🔥", color:"#b4471f" },
  cups:      { ko:"컵",   el:"물", sym:"🍷", color:"#3a76a8" },
  swords:    { ko:"소드", el:"바람", sym:"⚔️", color:"#6b7482" },
  pentacles: { ko:"펜타클", el:"흙", sym:"🪙", color:"#a3822e" },
};
const RANKS = [
  ["A","에이스"],["2","2"],["3","3"],["4","4"],["5","5"],["6","6"],["7","7"],
  ["8","8"],["9","9"],["10","10"],["P","페이지"],["N","나이트"],["Q","퀸"],["K","킹"],
];

/* 위키미디어 공용(퍼블릭 도메인) RWS 1909 스캔본 파일명 */
const MAJOR_FILE = [
  "00_Fool","01_Magician","02_High_Priestess","03_Empress","04_Emperor",
  "05_Hierophant","06_Lovers","07_Chariot","08_Strength","09_Hermit",
  "10_Wheel_of_Fortune","11_Justice","12_Hanged_Man","13_Death","14_Temperance",
  "15_Devil","16_Tower","17_Star","18_Moon","19_Sun","20_Judgement","21_World",
];
const SUIT_FILE = { wands:"Wands", cups:"Cups", swords:"Swords", pentacles:"Pents" };
const RANK_NUM = { A:"01","2":"02","3":"03","4":"04","5":"05","6":"06","7":"07",
  "8":"08","9":"09","10":"10", P:"11", N:"12", Q:"13", K:"14" };
const wm = (file) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${file}.jpg?width=500`;

function buildDeck() {
  const deck = [];
  MAJORS.forEach(([ko, en, sym], i) =>
    deck.push({ id:`M${i}`, type:"major", ko, en, sym, roman:ROMAN[i], color:"#7c5bd0",
      img: wm(`RWS_Tarot_${MAJOR_FILE[i]}`) })
  );
  Object.entries(SUITS).forEach(([key, s]) =>
    RANKS.forEach(([r, rko]) =>
      deck.push({ id:`${key}-${r}`, type:"minor", suit:key, ko:`${s.ko} ${rko}`,
        en:`${r} of ${key}`, sym:s.sym, rank:r, color:s.color,
        img: wm(`${SUIT_FILE[key]}${RANK_NUM[r]}`) })
    )
  );
  return deck; // 22 + 56 = 78
}
const DECK = buildDeck();

const POSITIONS = [
  { key:"past",     ko:"과거",      sub:"흘러온 흐름" },
  { key:"present",  ko:"현재",      sub:"지금의 자리" },
  { key:"future",   ko:"미래",      sub:"다가올 국면" },
  { key:"inner",    ko:"내면",      sub:"마음 속 상황" },
  { key:"outer",    ko:"외부",      sub:"둘러싼 환경" },
  { key:"obstacle", ko:"방해",      sub:"넘어야 할 벽" },
];

/* ---------- 리빌 사운드 (AudioContext) ---------- */
let _actx = null;
function ensureAudio() {
  try {
    if (!_actx) _actx = new (window.AudioContext || window.webkitAudioContext)();
    if (_actx.state === "suspended") _actx.resume();
  } catch (e) {}
}
function chime(muted) {
  if (muted || !_actx) return;
  try {
    const ctx = _actx, now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      o.connect(g); g.connect(ctx.destination);
      const t = now + i * 0.05;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      o.start(t); o.stop(t + 1.05);
    });
  } catch (e) {}
}

/* ============================================================
   카드 그림 — 실제 라이더-웨이트(퍼블릭 도메인) 이미지, 실패 시 폴백
   ============================================================ */
function CardFace({ card, reversed, w = 118 }) {
  const [err, setErr] = useState(false);
  const h = w * 1.62;
  return (
    <div style={{
      width:w, height:h, borderRadius:10, position:"relative", overflow:"hidden",
      background:"#efe7cf", border:`2px solid ${C.gold}`,
      boxShadow:"0 10px 26px rgba(0,0,0,.55)",
    }}>
      {!err ? (
        <img src={card.img} alt={card.en} loading="eager" referrerPolicy="no-referrer"
          onError={() => setErr(true)}
          style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }} />
      ) : (
        <FallbackFace card={card} w={w} />
      )}

      {/* 한글 이름 캡션 */}
      <div style={{
        position:"absolute", left:0, right:0, bottom:0,
        background:"linear-gradient(to top, rgba(16,12,22,.94), rgba(16,12,22,.55) 60%, transparent)",
        color:C.cream, fontFamily:SERIF, fontSize:Math.max(11, w*0.12), fontWeight:700,
        textAlign:"center", padding:`${w*0.16}px 2px ${w*0.055}px`, letterSpacing:.3,
      }}>{card.ko}</div>

      {/* 역방향 태그 (카드는 정면 유지) */}
      {reversed && (
        <div style={{
          position:"absolute", top:6, left:6,
          background:C.oxblood, color:"#fff", fontSize:Math.max(9, w*0.082), fontWeight:700,
          padding:"2px 7px", borderRadius:5, fontFamily:SERIF,
          boxShadow:"0 2px 6px rgba(0,0,0,.45)",
        }}>역방향</div>
      )}
    </div>
  );
}

/* 이미지 로딩 실패 시 사용하는 스타일 카드면 */
function FallbackFace({ card, w = 118 }) {
  return (
    <div style={{
      width:"100%", height:"100%",
      background:`linear-gradient(160deg,#efe7cf,#ddd0ab)`,
      display:"flex", flexDirection:"column", alignItems:"center",
      justifyContent:"space-between", padding:"9px 6px",
    }}>
      <div style={{
        position:"absolute", inset:4, borderRadius:7,
        border:`1px solid ${card.color}55`, pointerEvents:"none",
      }} />
      <div style={{
        fontFamily:CINZEL, fontSize:w*0.11, letterSpacing:1, color:card.color,
        fontWeight:600, opacity:.9,
      }}>
        {card.type === "major" ? card.roman : card.rank}
      </div>
      <div style={{ fontSize:w*0.42, lineHeight:1, filter:"drop-shadow(0 2px 3px rgba(0,0,0,.25))" }}>
        {card.sym}
      </div>
      <div style={{ textAlign:"center", lineHeight:1.15, marginBottom:w*0.14 }}>
        <div style={{ fontFamily:CINZEL, fontSize:w*0.082, color:card.color }}>{card.en}</div>
      </div>
    </div>
  );
}

function CardBack({ w = 118, style = {} }) {
  const h = w * 1.62;
  return (
    <div style={{
      width:w, height:h, borderRadius:10,
      background:`repeating-linear-gradient(45deg,${C.panel2},${C.panel2} 6px,#221c3a 6px,#221c3a 12px)`,
      border:`2px solid ${C.gold}`,
      boxShadow:"0 8px 20px rgba(0,0,0,.5)", position:"relative",
      display:"flex", alignItems:"center", justifyContent:"center", ...style,
    }}>
      <div style={{
        position:"absolute", inset:5, borderRadius:7, border:`1px solid ${C.gold}66`,
      }} />
      <div style={{ fontSize:w*0.34, color:C.gold, opacity:.85, filter:"drop-shadow(0 0 6px rgba(200,162,74,.5))" }}>✶</div>
    </div>
  );
}

/* 3D 플립 카드: 뒷면 → 앞면 뒤집기 */
function FlipCard({ card, reversed, revealed, w = 118 }) {
  const h = w * 1.62;
  return (
    <div style={{ width:w, height:h, perspective:1100 }}>
      <div style={{
        position:"relative", width:"100%", height:"100%", transformStyle:"preserve-3d",
        transition:"transform .82s cubic-bezier(.42,.05,.2,1)",
        transform: revealed ? "rotateY(180deg)" : "rotateY(0deg)",
      }}>
        <div style={{ position:"absolute", inset:0, backfaceVisibility:"hidden", WebkitBackfaceVisibility:"hidden" }}>
          <CardBack w={w} />
        </div>
        <div style={{ position:"absolute", inset:0, backfaceVisibility:"hidden", WebkitBackfaceVisibility:"hidden", transform:"rotateY(180deg)" }}>
          <CardFace card={card} reversed={reversed} w={w} />
        </div>
      </div>
    </div>
  );
}

/* 금빛 스파클 폭발 */
function Sparkles() {
  const n = 11;
  return (
    <div style={{ position:"absolute", inset:0, pointerEvents:"none", zIndex:5 }}>
      {Array.from({ length: n }).map((_, i) => {
        const a = (i / n) * Math.PI * 2 + 0.3;
        return (
          <span key={i} style={{
            position:"absolute", left:"50%", top:"46%", fontSize: i % 2 ? 12 : 17,
            color: i % 3 ? C.goldBright : "#fff",
            textShadow:"0 0 6px rgba(200,162,74,.9)",
            "--tx": `${Math.cos(a) * (60 + (i % 3) * 22)}px`,
            "--ty": `${Math.sin(a) * (78 + (i % 3) * 22)}px`,
            animation: "spark 1s ease-out forwards", animationDelay: `${i * 0.018}s`,
          }}>✦</span>
        );
      })}
    </div>
  );
}

/* ============================================================
   메인
   ============================================================ */
export default function App() {
  const [stage, setStage] = useState("intro"); // intro form shuffle draw reading
  const [form, setForm] = useState({
    name:"", y:"1995", mo:"1", d:"1", h:"12", min:"0", noTime:false, q:"",
  });
  const [saju, setSaju] = useState(null);
  const [drawn, setDrawn] = useState([]); // {card, reversed}
  const [reading, setReading] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [muted, setMuted] = useState(false);
  const shuffleRef = useRef(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const years = [];
  for (let i = 2026; i >= 1930; i--) years.push(i);
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = Array.from({ length: 60 }, (_, i) => i);

  /* 폼 제출 → 사주 계산 → 셔플 */
  function startShuffle() {
    if (!form.name.trim()) { setError("이름을 적어주세요."); return; }
    if (!form.q.trim())   { setError("무엇이 궁금한지 한 줄 적어주세요."); return; }
    setError(null);
    const s = computeSaju(+form.y, +form.mo, +form.d, +form.h, +form.min, !form.noTime);
    setSaju(s);
    setStage("shuffle");
  }

  /* 셔플 10초 */
  useEffect(() => {
    if (stage === "shuffle") {
      shuffleRef.current = setTimeout(() => setStage("draw"), 10000);
      return () => clearTimeout(shuffleRef.current);
    }
  }, [stage]);

  /* 카드 한 장 뽑기 (딜링 → 0.55s 후 뒤집기 + 사운드) */
  function drawOne() {
    if (drawn.length >= 6) return;
    ensureAudio();
    const used = new Set(drawn.map((x) => x.card.id));
    let pick;
    do { pick = DECK[Math.floor(Math.random() * DECK.length)]; } while (used.has(pick.id));
    const idx = drawn.length;
    setDrawn((prev) => [...prev, { card: pick, reversed: Math.random() < 0.5, revealed: false }]);
    setTimeout(() => {
      setDrawn((prev) => prev.map((x, i) => (i === idx ? { ...x, revealed: true } : x)));
      chime(muted);
    }, 560);
  }

  /* AI 리딩 */
  async function getReading() {
    setStage("reading");
    setLoading(true); setError(null); setReading("");
    const p = saju.pillars;
    const pillarStr = (name, o) =>
      o ? `${name}주 ${STEMS_H[o.s]}${BR_H[o.b]}(${STEMS[o.s]}${BR[o.b]})` : `${name}주 미상`;
    const elStr = Object.entries(saju.el).map(([k, v]) => `${k}${v}`).join(" ");
    const cardStr = drawn.map((x, i) =>
      `${i + 1}) [${POSITIONS[i].ko}·${POSITIONS[i].sub}] ${x.card.ko}(${x.card.en}) ${x.reversed ? "역방향" : "정방향"}`
    ).join("\n");

    const prompt =
`당신은 30년 경력의 사주명리·타로 대가입니다. 말투는 따뜻하되 관록이 묻어나는 존댓말로, 두루뭉술한 점집 화법이 아니라 근거를 짚어가며 이야기합니다.

[상담자]
- 이름: ${form.name}
- 고민/질문: ${form.q}

[사주팔자 · 약식 만세력]
- ${pillarStr("년", p.year)} / ${pillarStr("월", p.month)} / ${pillarStr("일", p.day)} / ${p.hour ? pillarStr("시", p.hour) : "시주 미상(태어난 시각 모름)"}
- 일간(본원): ${saju.dayMaster}(${saju.dayMasterEl}) — 이 사람의 중심 기운
- 오행 분포: ${elStr}
- 띠: ${saju.zodiac}

[타로 6카드 스프레드]
${cardStr}

아래 형식으로 리딩해 주세요. 각 소제목은 반드시 【 】 로 감싸고, 내용은 자연스러운 문단으로. 전체적으로 사주와 카드를 계속 엮으면서 풀어주세요.

【총평】 (사주 일간·오행 흐름과 카드 전체 기운을 한데 묶어 3~4문장)
【사주 풀이】 (일간과 오행 강약, 성향, 지금 시기의 운을 간결히)
【과거】 (첫 카드 · 정/역 반영)
【현재】 (둘째 카드)
【미래】 (셋째 카드)
【내면】 (넷째 카드)
【외부】 (다섯째 카드)
【방해】 (여섯째 카드)
【대가의 조언】 (질문에 대한 구체적이고 실천 가능한 한 마디로 마무리)

각 카드 풀이는 2~3문장으로 밀도 있게. 겁주지 말고, 방향을 제시하세요.`;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 3000,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const data = await res.json();
      const text = (data.content || []).map((b) => (b.type === "text" ? b.text : "")).join("\n").trim();
      if (!text) throw new Error("empty");
      setReading(text);
    } catch (e) {
      setError("리딩을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setStage("intro"); setSaju(null); setDrawn([]); setReading(""); setError(null);
  }

  /* ---------- 공통 래퍼 ---------- */
  return (
    <div style={{
      minHeight:"100vh", width:"100%", background:
        `radial-gradient(1200px 700px at 50% -10%, #1a1330 0%, ${C.night} 45%, ${C.obsidian} 100%)`,
      color:C.cream, fontFamily:SERIF, position:"relative", overflow:"hidden",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Gowun+Batang:wght@400;700&display=swap');
        * { box-sizing:border-box; }
        .star { position:absolute; border-radius:50%; background:#fff; animation:tw 3.5s infinite ease-in-out; }
        @keyframes tw { 0%,100%{opacity:.15} 50%{opacity:.9} }
        @keyframes floaty { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-7px)} }
        @keyframes flipin { from{transform:rotateY(90deg);opacity:0} to{transform:rotateY(0);opacity:1} }
        @keyframes deal {
          0%{transform:translateY(-340px) rotate(-16deg) scale(.68);opacity:0}
          55%{opacity:1}
          80%{transform:translateY(9px) rotate(3deg) scale(1.05)}
          100%{transform:translateY(0) rotate(0) scale(1);opacity:1} }
        @keyframes spark {
          0%{transform:translate(-50%,-50%) scale(.2);opacity:0}
          25%{opacity:1}
          100%{transform:translate(calc(-50% + var(--tx)),calc(-50% + var(--ty))) scale(1);opacity:0} }
        @keyframes ring {
          0%{transform:translate(-50%,-50%) scale(.5);opacity:0}
          40%{opacity:.8}
          100%{transform:translate(-50%,-50%) scale(1.6);opacity:0} }
        @keyframes shk { 0%{transform:translate(-50%,0) rotate(var(--r))}
          25%{transform:translate(calc(-50% - 10px),-8px) rotate(calc(var(--r) - 6deg))}
          50%{transform:translate(calc(-50% + 8px),4px) rotate(calc(var(--r) + 5deg))}
          75%{transform:translate(calc(-50% - 4px),-3px) rotate(calc(var(--r) - 2deg))}
          100%{transform:translate(-50%,0) rotate(var(--r))} }
        @keyframes fill { from{width:0} to{width:100%} }
        @keyframes glow { 0%,100%{filter:drop-shadow(0 0 8px rgba(200,162,74,.35))}
          50%{filter:drop-shadow(0 0 20px rgba(200,162,74,.75))} }
        .btn { font-family:${SERIF}; cursor:pointer; border:none; transition:transform .15s, box-shadow .2s; }
        .btn:hover { transform:translateY(-2px); }
        .btn:active { transform:translateY(0); }
        .btn:focus-visible, select:focus-visible, input:focus-visible, textarea:focus-visible {
          outline:2px solid ${C.goldBright}; outline-offset:2px; }
        input, select, textarea { font-family:${SERIF}; }
        .fadeup { animation:up .6s ease both; }
        @keyframes up { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
        @media (prefers-reduced-motion: reduce) {
          .star,.btn,*{animation:none!important; transition:none!important} }
      `}</style>

      {/* 별 배경 */}
      <Stars />

      <div style={{ position:"relative", maxWidth:1000, margin:"0 auto", padding:"34px 18px 70px" }}>
        <Header stage={stage} onReset={reset} />

        {stage === "intro"   && <Intro onStart={() => setStage("form")} />}
        {stage === "form"     && (
          <Form form={form} set={set} years={years} days={days} hours={hours} minutes={minutes}
            error={error} onSubmit={startShuffle} />
        )}
        {stage === "shuffle" && <Shuffle name={form.name} />}
        {stage === "draw"    && (
          <Draw drawn={drawn} onDraw={drawOne} onDone={getReading}
            muted={muted} setMuted={setMuted} />
        )}
        {stage === "reading" && (
          <Reading saju={saju} drawn={drawn} reading={reading} loading={loading}
            error={error} onRetry={getReading} onReset={reset} name={form.name} q={form.q} />
        )}
      </div>
    </div>
  );
}

/* ---------- 배경 별 ---------- */
function Stars() {
  const stars = useRef(
    Array.from({ length: 46 }, () => ({
      top: Math.random() * 100, left: Math.random() * 100,
      s: Math.random() * 2 + 1, d: Math.random() * 3,
    }))
  ).current;
  return (
    <>
      {stars.map((s, i) => (
        <span key={i} className="star" style={{
          top:`${s.top}%`, left:`${s.left}%`, width:s.s, height:s.s, animationDelay:`${s.d}s`,
        }} />
      ))}
    </>
  );
}

/* ---------- 헤더 ---------- */
function Header({ stage, onReset }) {
  return (
    <div style={{ textAlign:"center", marginBottom:26, position:"relative" }}>
      <div style={{
        fontFamily:CINZEL, letterSpacing:8, fontSize:12, color:C.gold, opacity:.8,
      }}>命 理 · 塔 羅</div>
      <h1 style={{
        margin:"6px 0 4px", fontSize:34, fontWeight:700, color:C.goldBright,
        textShadow:"0 0 24px rgba(200,162,74,.35)", letterSpacing:2,
      }}>사주 타로 리딩 테이블</h1>
      <div style={{ fontSize:13, color:C.dim }}>사주팔자와 타로 여섯 장으로 읽는 당신의 흐름</div>
      {stage !== "intro" && (
        <button className="btn" onClick={onReset} style={{
          position:"absolute", right:0, top:0, background:"transparent",
          color:C.dim, border:`1px solid ${C.line}`, borderRadius:8,
          padding:"6px 12px", fontSize:12,
        }}>처음으로</button>
      )}
    </div>
  );
}

/* ---------- 인트로 ---------- */
function Intro({ onStart }) {
  return (
    <div className="fadeup" style={{ textAlign:"center", padding:"40px 12px" }}>
      <div style={{ fontSize:70, animation:"floaty 4s ease-in-out infinite" }}>🔮</div>
      <p style={{ maxWidth:520, margin:"22px auto", lineHeight:1.9, color:C.cream, fontSize:16 }}>
        태어난 날과 시각으로 <b style={{ color:C.goldBright }}>사주팔자</b>를 세우고,
        마스터가 78장의 타로를 섞어 <b style={{ color:C.goldBright }}>여섯 장</b>을 뽑습니다.
        과거·현재·미래·내면·외부·방해의 자리에 놓인 카드를,
        대가가 당신의 사주와 함께 읽어 드립니다.
      </p>
      <button className="btn" onClick={onStart} style={primaryBtn}>테이블에 앉기</button>
    </div>
  );
}

/* ---------- 입력 폼 ---------- */
function Form({ form, set, years, days, hours, minutes, error, onSubmit }) {
  const BR_NAME = ["자시","축시","인시","묘시","진시","사시","오시","미시","신시","유시","술시","해시"];
  const hourBr = BR_NAME[Math.floor(mod(+form.h + 1, 24) / 2)];
  return (
    <div className="fadeup" style={panel}>
      <Label>이름</Label>
      <input value={form.name} onChange={(e) => set("name", e.target.value)}
        placeholder="상담자의 이름" style={inp} />

      <Label>생년월일 (양력)</Label>
      <div style={{ display:"flex", gap:8 }}>
        <Sel value={form.y} onChange={(v) => set("y", v)} opts={years} suffix="년" flex={1.4} />
        <Sel value={form.mo} onChange={(v) => set("mo", v)} opts={[...Array(12)].map((_, i) => i + 1)} suffix="월" />
        <Sel value={form.d} onChange={(v) => set("d", v)} opts={days} suffix="일" />
      </div>

      <Label>태어난 시각 {!form.noTime && <span style={{ color:C.jade, fontSize:12 }}>· {hourBr}</span>}</Label>
      <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
        <Sel value={form.h} onChange={(v) => set("h", v)} opts={hours} suffix="시"
          disabled={form.noTime} flex={1} />
        <Sel value={form.min} onChange={(v) => set("min", v)} opts={minutes} suffix="분"
          disabled={form.noTime} flex={1} />
        <label style={{ display:"flex", alignItems:"center", gap:6, color:C.dim, fontSize:13, cursor:"pointer", whiteSpace:"nowrap" }}>
          <input type="checkbox" checked={form.noTime}
            onChange={(e) => set("noTime", e.target.checked)} />
          시간 모름
        </label>
      </div>
      <div style={{ color:"rgba(236,226,201,.35)", fontSize:11, marginTop:6 }}>
        ※ 한국 표준시(KST) 기준 · 분까지 넣으면 절기·시주 경계가 더 정확해집니다.
      </div>

      <Label>지금의 상황 · 궁금한 일</Label>
      <textarea value={form.q} onChange={(e) => set("q", e.target.value)}
        placeholder="예) 지금 다니는 회사를 옮겨야 할지 고민이에요. 올해 안에 좋은 변화가 있을까요?"
        style={{ ...inp, minHeight:96, resize:"vertical", lineHeight:1.6 }} />

      {error && <div style={errBox}>{error}</div>}

      <button className="btn" onClick={onSubmit} style={{ ...primaryBtn, width:"100%", marginTop:18 }}>
        카드 섞기 시작 →
      </button>
    </div>
  );
}

/* ---------- 셔플 ---------- */
function Shuffle({ name }) {
  const backs = Array.from({ length: 16 }, (_, i) => i);
  return (
    <div className="fadeup" style={{ textAlign:"center", padding:"18px 0" }}>
      <div style={{ color:C.gold, fontSize:17, marginBottom:6 }}>
        마스터가 <b style={{ color:C.goldBright }}>{name}</b> 님을 위해 카드를 섞습니다
      </div>
      <div style={{ color:C.dim, fontSize:13, marginBottom:26 }}>78장의 기운이 정돈되는 중… (약 10초)</div>

      <div style={{ position:"relative", height:210, maxWidth:520, margin:"0 auto" }}>
        {backs.map((i) => {
          const r = (i - 7.5) * 3.4;
          return (
            <div key={i} style={{
              position:"absolute", left:"50%", top:20,
              "--r": `${r}deg`,
              animation:`shk ${1.1 + (i % 4) * 0.12}s ease-in-out infinite`,
              animationDelay:`${i * 0.05}s`,
            }}>
              <CardBack w={92} />
            </div>
          );
        })}
      </div>

      <div style={{
        maxWidth:340, height:6, background:"rgba(255,255,255,.08)",
        borderRadius:99, margin:"30px auto 0", overflow:"hidden",
      }}>
        <div style={{
          height:"100%", background:`linear-gradient(90deg,${C.gold},${C.goldBright})`,
          animation:"fill 10s linear forwards",
        }} />
      </div>
    </div>
  );
}

/* ---------- 카드 뽑기 ---------- */
function Draw({ drawn, onDraw, onDone, muted, setMuted }) {
  const done = drawn.length >= 6;
  const allRevealed = done && drawn.every((d) => d.revealed);
  const reduceMotion = typeof window !== "undefined" && window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="fadeup">
      <div style={{ position:"relative", textAlign:"center", marginBottom:18 }}>
        <div style={{ color:C.gold, fontSize:16 }}>
          {done ? "여섯 장이 모두 놓였습니다" : "뽑기 버튼을 눌러 카드를 한 장씩 뒤집으세요"}
        </div>
        <div style={{ color:C.dim, fontSize:13, marginTop:4 }}>{drawn.length} / 6</div>
        <button className="btn" onClick={() => setMuted((m) => !m)} title="소리"
          style={{
            position:"absolute", right:0, top:-2, background:"transparent",
            border:`1px solid ${C.line}`, borderRadius:8, padding:"5px 9px",
            color:C.dim, fontSize:15,
          }}>{muted ? "🔕" : "🔔"}</button>
      </div>

      {/* 부채꼴 덱 */}
      {!done && (
        <div style={{ position:"relative", height:150, marginBottom:20 }}>
          {Array.from({ length: 13 }).map((_, i) => (
            <div key={i} style={{
              position:"absolute", left:"50%", top:10,
              transform:`translateX(-50%) rotate(${(i - 6) * 6}deg) translateY(${Math.abs(i - 6) * 3}px)`,
              transformOrigin:"bottom center",
            }}>
              <CardBack w={66} style={{ animation:"floaty 5s ease-in-out infinite", animationDelay:`${i * .1}s` }} />
            </div>
          ))}
        </div>
      )}

      {/* 6 자리 */}
      <div style={{
        display:"flex", flexWrap:"wrap", gap:14, justifyContent:"center",
        padding:"20px 10px", background:"rgba(0,0,0,.22)",
        borderRadius:16, border:`1px solid ${C.line}`,
      }}>
        {POSITIONS.map((pos, i) => {
          const d = drawn[i];
          return (
            <div key={pos.key} style={{ width:132, textAlign:"center" }}>
              <div style={{
                fontFamily:CINZEL, fontSize:11, color:C.gold, marginBottom:3, letterSpacing:1,
              }}>{i + 1}</div>
              <div style={{ height:214, display:"flex", alignItems:"center", justifyContent:"center", position:"relative" }}>
                {d ? (
                  <div style={{ position:"relative", animation:"deal .58s cubic-bezier(.2,.7,.3,1) both" }}>
                    {/* 리빌 글로우 링 */}
                    {d.revealed && !reduceMotion && (
                      <div style={{
                        position:"absolute", left:"50%", top:"50%", width:150, height:150,
                        borderRadius:"50%", pointerEvents:"none",
                        background:`radial-gradient(circle,${C.gold}55,transparent 65%)`,
                        animation:"ring 1s ease-out forwards",
                      }} />
                    )}
                    <FlipCard card={d.card} reversed={d.reversed} revealed={d.revealed} w={118} />
                    {d.revealed && !reduceMotion && <Sparkles />}
                  </div>
                ) : (
                  <div style={{
                    width:118, height:191, borderRadius:10,
                    border:`1.5px dashed ${C.line}`, display:"flex",
                    alignItems:"center", justifyContent:"center", color:"rgba(200,162,74,.35)", fontSize:26,
                  }}>✦</div>
                )}
              </div>
              <div style={{ color:C.goldBright, fontSize:14, fontWeight:700, marginTop:2 }}>{pos.ko}</div>
              <div style={{ color:C.dim, fontSize:11 }}>{pos.sub}</div>
            </div>
          );
        })}
      </div>

      <div style={{ textAlign:"center", marginTop:24 }}>
        {!done ? (
          <button className="btn" onClick={onDraw} style={{ ...primaryBtn, animation:"glow 2.4s infinite" }}>
            🂠 카드 뽑기 ({drawn.length}/6)
          </button>
        ) : (
          <button className="btn" onClick={onDone} disabled={!allRevealed}
            style={{ ...primaryBtn, opacity: allRevealed ? 1 : .5,
              background:`linear-gradient(135deg,${C.oxblood},#b8492f)` }}>
            🔮 대가의 리딩 받기
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- 리딩 결과 ---------- */
function Reading({ saju, drawn, reading, loading, error, onRetry, onReset, name, q }) {
  return (
    <div className="fadeup">
      {/* 사주 요약 */}
      <SajuChart saju={saju} name={name} />

      {/* 카드 스트립 */}
      <div style={{
        display:"flex", gap:10, overflowX:"auto", padding:"14px 4px 18px", justifyContent:"center", flexWrap:"wrap",
      }}>
        {drawn.map((d, i) => (
          <div key={i} style={{ textAlign:"center", flex:"0 0 auto" }}>
            <div style={{ color:C.goldBright, fontSize:12, fontWeight:700, marginBottom:4 }}>
              {POSITIONS[i].ko}
            </div>
            <CardFace card={d.card} reversed={d.reversed} w={92} />
          </div>
        ))}
      </div>

      {/* 본문 */}
      <div style={{ ...panel, marginTop:8 }}>
        <div style={{ color:C.dim, fontSize:13, marginBottom:14, borderLeft:`2px solid ${C.gold}`, paddingLeft:10 }}>
          “{q}”
        </div>

        {loading && (
          <div style={{ textAlign:"center", padding:"30px 0", color:C.gold }}>
            <div style={{ fontSize:38, animation:"floaty 2.5s infinite" }}>🕯️</div>
            <div style={{ marginTop:12 }}>대가가 당신의 사주와 카드를 들여다보고 있습니다…</div>
          </div>
        )}

        {error && !loading && (
          <div style={{ textAlign:"center", padding:"20px 0" }}>
            <div style={errBox}>{error}</div>
            <button className="btn" onClick={onRetry} style={{ ...primaryBtn, marginTop:14 }}>다시 시도</button>
          </div>
        )}

        {reading && !loading && <FormattedReading text={reading} />}
      </div>

      {reading && !loading && (
        <div style={{ textAlign:"center", marginTop:22, display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
          <button className="btn" onClick={onRetry} style={ghostBtn}>다시 리딩</button>
          <button className="btn" onClick={onReset} style={primaryBtn}>새로 보기</button>
        </div>
      )}
    </div>
  );
}

/* 사주 만세력 차트 */
function SajuChart({ saju, name }) {
  const p = saju.pillars;
  const cols = [
    ["시주", p.hour], ["일주", p.day], ["월주", p.month], ["년주", p.year],
  ];
  return (
    <div style={{ ...panel, marginBottom:14 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        <div style={{ color:C.goldBright, fontSize:18, fontWeight:700 }}>{name} 님의 사주팔자</div>
        <div style={{ color:C.dim, fontSize:12 }}>
          {saju.solarYear}년생 · {saju.zodiac}띠 · 일간 <b style={{ color:EL_COLOR[saju.dayMasterEl] }}>{saju.dayMaster}({saju.dayMasterEl})</b>
        </div>
      </div>

      <div style={{ display:"flex", gap:8, justifyContent:"center" }}>
        {cols.map(([label, o], i) => (
          <div key={i} style={{ flex:1, maxWidth:92, textAlign:"center" }}>
            <div style={{ color:C.dim, fontSize:11, marginBottom:6 }}>{label}</div>
            {o ? (
              <>
                <HanjaCell el={STEM_EL[o.s]} han={STEMS_H[o.s]} kr={STEMS[o.s]} />
                <HanjaCell el={BR_EL[o.b]} han={BR_H[o.b]} kr={BR[o.b]} />
              </>
            ) : (
              <div style={{ color:"rgba(236,226,201,.3)", fontSize:12, padding:"18px 0" }}>미상</div>
            )}
          </div>
        ))}
      </div>

      {/* 오행 막대 */}
      <div style={{ marginTop:16, display:"flex", gap:6, justifyContent:"center", flexWrap:"wrap" }}>
        {Object.entries(saju.el).map(([k, v]) => (
          <div key={k} style={{
            display:"flex", alignItems:"center", gap:5, background:"rgba(0,0,0,.25)",
            padding:"4px 10px", borderRadius:20, fontSize:13,
          }}>
            <span style={{ width:9, height:9, borderRadius:99, background:EL_COLOR[k], display:"inline-block" }} />
            <b style={{ color:C.cream }}>{k}</b>
            <span style={{ color:C.gold }}>{v}</span>
          </div>
        ))}
      </div>
      <div style={{ textAlign:"center", color:"rgba(236,226,201,.35)", fontSize:11, marginTop:10 }}>
        ※ 절기·입춘 보정을 적용한 약식 만세력입니다.
      </div>
    </div>
  );
}
function HanjaCell({ el, han, kr }) {
  return (
    <div style={{
      background:`${EL_COLOR[el]}22`, border:`1px solid ${EL_COLOR[el]}66`,
      borderRadius:8, padding:"7px 0", marginBottom:5,
    }}>
      <div style={{ fontSize:24, color:EL_COLOR[el], fontWeight:700, lineHeight:1 }}>{han}</div>
      <div style={{ fontSize:11, color:C.dim, marginTop:2 }}>{kr}·{el}</div>
    </div>
  );
}

/* 【 】 헤더 파싱 렌더 */
function FormattedReading({ text }) {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  return (
    <div style={{ lineHeight:1.95, fontSize:15.5 }}>
      {lines.map((line, i) => {
        const m = line.match(/^\s*【\s*(.+?)\s*】\s*(.*)$/);
        if (m) {
          return (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 20 }}>
              <div style={{
                fontFamily:SERIF, color:C.goldBright, fontSize:17, fontWeight:700,
                display:"flex", alignItems:"center", gap:8,
              }}>
                <span style={{ color:C.gold }}>❖</span>{m[1]}
              </div>
              {m[2] && <p style={{ margin:"6px 0 0", color:C.cream }}>{m[2]}</p>}
            </div>
          );
        }
        return <p key={i} style={{ margin:"6px 0 0", color:C.cream }}>{line}</p>;
      })}
    </div>
  );
}

/* ---------- 작은 컴포넌트 & 스타일 ---------- */
function Label({ children }) {
  return <div style={{ color:C.gold, fontSize:13, margin:"16px 0 7px", letterSpacing:.5 }}>{children}</div>;
}
function Sel({ value, onChange, opts, suffix, flex = 1, disabled }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
      style={{ ...inp, flex, opacity: disabled ? .4 : 1, padding:"11px 8px" }}>
      {opts.map((o) => <option key={o} value={o}>{o}{suffix}</option>)}
    </select>
  );
}

const panel = {
  background:`linear-gradient(180deg,${C.panel},${C.panel2})`,
  border:`1px solid ${C.line}`, borderRadius:16, padding:"22px 20px",
  boxShadow:"0 18px 50px rgba(0,0,0,.4)", maxWidth:640, margin:"0 auto",
};
const inp = {
  width:"100%", padding:"11px 13px", borderRadius:10,
  background:"rgba(0,0,0,.32)", border:`1px solid ${C.line}`,
  color:C.cream, fontSize:15, outline:"none",
};
const primaryBtn = {
  background:`linear-gradient(135deg,${C.gold},${C.goldBright})`,
  color:"#241a05", fontWeight:700, fontSize:16, padding:"13px 30px",
  borderRadius:12, boxShadow:"0 10px 26px rgba(200,162,74,.35)", letterSpacing:.5,
};
const ghostBtn = {
  background:"transparent", color:C.gold, border:`1px solid ${C.gold}`,
  fontWeight:700, fontSize:15, padding:"12px 26px", borderRadius:12,
};
const errBox = {
  background:"rgba(143,45,45,.2)", border:`1px solid ${C.oxblood}`,
  color:"#e8a9a9", padding:"10px 14px", borderRadius:10, fontSize:14, marginTop:14,
};

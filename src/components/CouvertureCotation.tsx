import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Button from "../ds/Button";
import PanoraLogo from "../ds/PanoraLogo";
import Badge, { type BadgeTone } from "../ds/Badge";
import OptButton from "./OptButton";
import {
  STATUS,
  LOGOS,
  MONTHS_ABBR,
  SHORT_MONTHS,
  defaultDataset,
  initials as initialsFn,
  dateLabel as dateLabelFn,
  monthFull,
  norm,
  joinAnd,
  emojiFor,
  type Couple,
  type Product,
  type StatusKey,
  type Dataset,
} from "./couvertureData";

type S = CSSProperties;

const VIEWS = ["Matrice", "Par assureur", "Par produit", "Par statut", "Par date", "Timeline"] as const;
type ViewName = (typeof VIEWS)[number];

// The "être prévenu" email capture writes to Notion via /api/notify, which needs
// a server-side NOTION_TOKEN + a hosted endpoint. Off until that exists — flip to
// true to restore the notify links, the "Soyez prévenus" footer, and the modal.
const CAPTURE_ENABLED = false;

export interface CouvertureCotationProps {
  defaultView?: ViewName;
  dimStrength?: number;
  expansionMode?: "Estompé" | "Masqué";
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export default function CouvertureCotation({
  defaultView = "Matrice",
  dimStrength = 0.35,
  expansionMode = "Estompé",
}: CouvertureCotationProps) {
  // ---- state ----
  const [view, setView] = useState<ViewName | null>(null);
  const [selI, setSelI] = useState<Record<string, boolean>>({});
  const [selP, setSelP] = useState<Record<string, boolean>>({});
  const [query] = useState(""); // search input is not surfaced in this screen but logic is preserved
  const [loaded, setLoaded] = useState(false);
  const [openIns, setOpenIns] = useState(false);
  const [openProd, setOpenProd] = useState(false);
  const [qIns, setQIns] = useState("");
  const [qProd, setQProd] = useState("");
  const [teaser, setTeaser] = useState<Record<string, boolean>>({});
  // "être prévenu" — the modal is contextual: either one specific couple clicked
  // in the grid/cards, or the whole "pas encore couvert" selection from the footer.
  type CapContext = { kind: "couple"; i: string; p: string } | { kind: "selection" } | null;
  const [capContext, setCapContext] = useState<CapContext>(null);
  const [capDone, setCapDone] = useState(false);
  const [capEmail, setCapEmail] = useState(""); // shared across the modal + footer form
  const [capError, setCapError] = useState("");
  const [capBusy, setCapBusy] = useState(false);
  const [capOpen, setCapOpen] = useState(false);
  // footer inline capture (the "pas encore couvert" section) — its own status
  const [footerDone, setFooterDone] = useState(false);
  const [footerError, setFooterError] = useState("");
  const [footerBusy, setFooterBusy] = useState(false);

  // matrix data — starts from the bundled snapshot, then swaps to the live
  // Notion feed (/api/matrix) once it resolves. Notion is the source of truth.
  const [dataset, setDataset] = useState<Dataset>(defaultDataset);

  // measured geometry
  const [darkH, setDarkH] = useState<number | null>(null);
  const [tabInd, setTabInd] = useState<Rect | null>(null);

  // refs
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const tabEls = useRef<Record<number, HTMLButtonElement | null>>({});

  const activeView: ViewName = view ?? defaultView;
  const activeTabIdx = VIEWS.indexOf(activeView);

  // ---- load shimmer ----
  useEffect(() => {
    const t = setTimeout(() => setLoaded(true), 550);
    return () => clearTimeout(t);
  }, []);

  // ---- live Notion feed ----
  useEffect(() => {
    let alive = true;
    fetch("/api/matrix")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Dataset) => {
        if (alive && d && Array.isArray(d.INSURERS) && Array.isArray(d.COUPLES)) setDataset(d);
      })
      .catch(() => {
        /* no token / offline — keep the bundled fallback dataset */
      });
    return () => {
      alive = false;
    };
  }, []);

  // ---- measure dark hero height + sliding tab indicator ----
  const measure = useCallback(() => {
    const card = cardRef.current;
    const wrap = wrapRef.current;
    if (card && wrap) {
      const cr = card.getBoundingClientRect();
      const wr = wrap.getBoundingClientRect();
      const h = Math.round(cr.top - wr.top + cr.height / 2);
      setDarkH((prev) => (prev == null || Math.abs(h - prev) > 1 ? h : prev));
    }
    const el = tabEls.current[activeTabIdx];
    if (el) {
      const r: Rect = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
      setTabInd((cur) =>
        !cur || cur.left !== r.left || cur.width !== r.width || cur.top !== r.top || cur.height !== r.height ? r : cur
      );
    }
  }, [activeTabIdx]);

  useLayoutEffect(() => {
    const raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
    };
  });

  // ---- "être prévenu" — open the capture modal scoped to the clicked couple.
  // Kept in a ref so closures created inside the memo below never go stale.
  const notifyRef = useRef<(i: string, p: string) => void>(() => {});
  notifyRef.current = (i: string, p: string) => {
    setCapContext({ kind: "couple", i, p });
    setCapError("");
    setCapDone(false);
    setCapOpen(true);
  };

  // ============================================================
  // Derived render values — ported from the prototype renderVals()
  // ============================================================
  const vals = useMemo(() => {
    const { INSURERS, PRODUCTS, COUPLES, ROADMAP_I, ROADMAP_P, INSURERS_EXTRA } = dataset;
    const AVAIL_I = INSURERS.concat(INSURERS_EXTRA);
    const PROD_NAMES = PRODUCTS.map((p) => p.name);
    const RM_I_SET: Record<string, boolean> = {};
    ROADMAP_I.forEach((n) => (RM_I_SET[n] = true));
    const RM_P_SET: Record<string, boolean> = {};
    ROADMAP_P.forEach((p) => (RM_P_SET[p.name] = true));
    const prodByName: Record<string, Product> = {};
    PRODUCTS.concat(ROADMAP_P).forEach((p) => (prodByName[p.name] = p));
    const dim = Math.max(0.1, Math.min(0.9, dimStrength ?? 0.35));
    const hideExp = (expansionMode ?? "Estompé") === "Masqué";

    const selIns = AVAIL_I.concat(ROADMAP_I).filter((n) => selI[n]);
    const selProds = PROD_NAMES.concat(ROADMAP_P.map((p) => p.name)).filter((n) => selP[n]);
    const nI = selIns.length;
    const nP = selProds.length;
    const active = nI > 0 || nP > 0;
    const map: Record<string, Couple> = {};
    COUPLES.forEach((c) => (map[c.i + "|" + c.p] = c));
    const inPerim = (i: string, p: string) => active && (nI === 0 || !!selI[i]) && (nP === 0 || !!selP[p]);

    // ---- search (accent-insensitive) ----
    const q = norm(query.trim());
    const allI = AVAIL_I.concat(ROADMAP_I);
    const allP = PRODUCTS.concat(ROADMAP_P);
    const mAllI = q ? allI.filter((n) => norm(n).includes(q)) : [];
    const mAllP = q ? allP.filter((p) => norm(p.name).includes(q)) : [];
    const mAvailI = mAllI.filter((n) => !RM_I_SET[n]);
    const mAvailP = mAllP.filter((p) => !RM_P_SET[p.name]);

    let visI = INSURERS as string[];
    let visP = PRODUCTS as Product[];
    if (q) {
      visI = mAvailI.length ? mAvailI : INSURERS;
      visP = mAvailP.length ? mAvailP : PRODUCTS;
      if (mAvailI.length && !mAvailP.length) {
        visP = PRODUCTS.filter((p) => visI.some((i) => map[i + "|" + p.name]));
      }
      if (mAvailP.length && !mAvailI.length) {
        visI = INSURERS.filter((i) => visP.some((p) => map[i + "|" + p.name]));
      }
    }

    // ---- subtractive selection ----
    if (active) {
      if (nI > 0) visI = visI.filter((n) => !!selI[n]);
      if (nP > 0) visP = visP.filter((p) => !!selP[p.name]);
      selIns.forEach((n) => {
        if (!visI.includes(n)) visI = visI.concat(n);
      });
      selProds.forEach((n) => {
        if (!visP.some((p) => p.name === n)) visP = visP.concat(prodByName[n]);
      });
    }

    // ---- cascade detection ----
    const hasCoupleI = (n: string) => COUPLES.some((c) => c.i === n);
    const hasCoupleP = (n: string) => COUPLES.some((c) => c.p === n);
    const selNoOfferI = selIns.filter((n) => !hasCoupleI(n));
    const selNoOfferP = selProds.filter((n) => !hasCoupleP(n));
    const selNoOffer = selNoOfferI.concat(selNoOfferP);
    // the selection's roadmap items, split for the footer's "Me prévenir" modal
    const selNoOfferInsurerItems = selNoOfferI.map((n) => ({ key: n, name: n }));
    const selNoOfferProductItems = selNoOfferP.map((n) => ({ key: n, name: n, emoji: (prodByName[n] || ({} as Product)).emoji || "" }));
    const searchNoMatch = !!q && mAllI.length === 0 && mAllP.length === 0;

    // ---- shared style helpers ----
    const pill = (s: StatusKey, extra?: S): S => ({
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      padding: "4px 10px",
      borderRadius: 150,
      background: STATUS[s].bg,
      color: STATUS[s].text,
      fontSize: 12.5,
      fontWeight: 600,
      whiteSpace: "nowrap",
      lineHeight: 1.3,
      ...(extra || {}),
    });
    const dot = (s: StatusKey): S => ({
      width: 7,
      height: 7,
      borderRadius: "50%",
      background: STATUS[s].dot,
      flex: "none",
      animation: s === "En cours" ? "paPulse 2.2s infinite" : "none",
    });
    const disc = (sel: boolean): S => ({
      width: 26,
      height: 26,
      borderRadius: "50%",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 10,
      fontWeight: 700,
      letterSpacing: "0.02em",
      flex: "none",
      background: sel ? "rgba(251,251,248,0.16)" : "var(--grey-100)",
      color: sel ? "#FBFBF8" : "var(--grey-700)",
    });
    const smallDisc: S = {
      width: 22,
      height: 22,
      borderRadius: "50%",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 9,
      fontWeight: 700,
      flex: "none",
      background: "var(--grey-100)",
      color: "var(--grey-700)",
    };
    const withLogo = (name: string, base: S): S =>
      LOGOS[name]
        ? {
            ...base,
            background: "#fff",
            backgroundImage: "url('" + LOGOS[name] + "')",
            backgroundSize: "contain",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            borderRadius: 6,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
          }
        : base;
    const inits = (name: string) => (LOGOS[name] ? "" : initialsFn(name));
    const logoIcon = (name: string): ReactNode =>
      LOGOS[name] ? (
        <span
          style={{
            width: 15,
            height: 15,
            borderRadius: 4,
            flex: "none",
            background: "#fff",
            backgroundImage: "url('" + LOGOS[name] + "')",
            backgroundSize: "contain",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
          }}
        />
      ) : (
        <span
          style={{
            width: 15,
            height: 15,
            borderRadius: "50%",
            flex: "none",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 8,
            fontWeight: 700,
            background: "rgba(0,0,0,0.06)",
            color: "currentColor",
          }}
        >
          {initialsFn(name)}
        </span>
      );

    // ---- comboboxes ----
    const qi = norm((qIns || "").trim());
    const qp = norm((qProd || "").trim());

    const comboField = (open: boolean): S => ({
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      height: 46,
      padding: "0 8px 0 18px",
      borderRadius: 150,
      cursor: "pointer",
      fontFamily: "var(--font-sans)",
      fontSize: 14,
      textAlign: "left",
      background: "#fff",
      border: "none",
      boxShadow: open ? "inset 0 0 0 1.5px var(--brand-strong)" : "inset 0 0 0 1px rgba(11,38,33,0.14)",
      transition: "box-shadow 180ms",
    });
    const comboChev = (open: boolean): S => ({
      display: "inline-flex",
      alignItems: "center",
      cursor: "pointer",
      color: "var(--ink-soft)",
      flex: "none",
      transform: open ? "rotate(180deg)" : "none",
      transition: "transform 180ms",
      paddingRight: 6,
    });
    const dropdownPanelStyle: S = {
      position: "absolute",
      top: "100%",
      left: 0,
      right: 0,
      marginTop: 8,
      zIndex: 200,
      background: "#fff",
      borderRadius: 16,
      border: "1px solid rgba(11,38,33,0.08)",
      boxShadow: "0 26px 64px -16px rgba(11,38,33,0.18)",
      padding: 8,
      maxHeight: 320,
      display: "flex",
      flexDirection: "column",
    };
    const dropdownListStyle: S = { overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 };
    const optStyle = (sel: boolean): S => ({
      display: "flex",
      alignItems: "center",
      gap: 10,
      width: "100%",
      textAlign: "left",
      padding: "8px 10px",
      borderRadius: 10,
      cursor: "pointer",
      border: "none",
      fontFamily: "var(--font-sans)",
      fontSize: 14,
      fontWeight: 500,
      background: sel ? "var(--brand-soft)" : "transparent",
      color: "var(--ink)",
      transition: "background 140ms",
    });
    const optHover: S = { background: "var(--grey-100)" };
    const checkBox = (sel: boolean): S => ({
      width: 18,
      height: 18,
      borderRadius: 5,
      flex: "none",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 12,
      fontWeight: 700,
      background: sel ? "var(--brand-strong)" : "transparent",
      color: "#fff",
      boxShadow: sel ? "none" : "inset 0 0 0 1.5px rgba(11,38,33,0.22)",
    });
    const tagStyle: S = {
      display: "inline-flex",
      alignItems: "center",
      gap: 7,
      padding: "5px 6px 5px 6px",
      borderRadius: 150,
      background: "var(--grey-100)",
      color: "var(--ink)",
      fontSize: 13,
      fontWeight: 500,
      boxShadow: "inset 0 0 0 1px rgba(11,38,33,0.08)",
    };
    const tagRemoveStyle: S = {
      border: "none",
      cursor: "pointer",
      background: "rgba(11,38,33,0.10)",
      color: "var(--ink-soft)",
      width: 18,
      height: 18,
      borderRadius: "50%",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 15,
      lineHeight: 1,
      padding: 0,
    };
    const tagDisc: S = {
      width: 20,
      height: 20,
      borderRadius: "50%",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 9,
      fontWeight: 700,
      flex: "none",
      background: "#fff",
      color: "var(--grey-700)",
    };

    const insFilteredOpts = AVAIL_I.filter((n) => (!qi || norm(n).includes(qi)) && hasCoupleI(n));
    const insOptions = insFilteredOpts.map((n) => ({
      key: n,
      name: n,
      initials: inits(n),
      check: selI[n] ? "✓" : "",
      style: optStyle(!!selI[n]),
      hoverStyle: optHover,
      boxStyle: checkBox(!!selI[n]),
      discStyle: withLogo(n, smallDisc),
      onClick: () => setSelI((s) => ({ ...s, [n]: !s[n] })),
    }));
    const insRoadmapOptions = AVAIL_I.concat(ROADMAP_I)
      .filter((n) => (!qi || norm(n).includes(qi)) && !hasCoupleI(n))
      .map((n) => ({
        key: n,
        name: n,
        initials: initialsFn(n),
        check: selI[n] ? "✓" : "",
        style: optStyle(!!selI[n]),
        hoverStyle: optHover,
        boxStyle: checkBox(!!selI[n]),
        discStyle: { ...withLogo(n, smallDisc), opacity: 0.6 },
        onClick: () => setSelI((s) => ({ ...s, [n]: !s[n] })),
      }));
    const insTags = selIns.map((n) => ({
      key: n,
      name: n,
      initials: inits(n),
      discStyle: { ...withLogo(n, tagDisc), borderRadius: "50%" } as S,
      onRemove: () =>
        setSelI((s) => {
          const c = { ...s };
          delete c[n];
          return c;
        }),
    }));

    const prodFilteredOpts = PRODUCTS.filter((p) => !qp || norm(p.name).includes(qp));
    const prodOptions = prodFilteredOpts.map((p) => ({
      key: p.name,
      name: p.name,
      emoji: p.emoji,
      check: selP[p.name] ? "✓" : "",
      style: optStyle(!!selP[p.name]),
      hoverStyle: optHover,
      boxStyle: checkBox(!!selP[p.name]),
      onClick: () => setSelP((s) => ({ ...s, [p.name]: !s[p.name] })),
    }));
    const prodRoadmapOptions = ROADMAP_P.filter((p) => !qp || norm(p.name).includes(qp)).map((p) => ({
      key: p.name,
      name: p.name,
      emoji: p.emoji,
      check: selP[p.name] ? "✓" : "",
      style: optStyle(!!selP[p.name]),
      hoverStyle: optHover,
      boxStyle: checkBox(!!selP[p.name]),
      onClick: () => setSelP((s) => ({ ...s, [p.name]: !s[p.name] })),
    }));
    const prodTags = selProds.map((n) => ({
      key: n,
      name: n,
      emoji: (PRODUCTS.find((p) => p.name === n) || ({} as Product)).emoji,
      onRemove: () =>
        setSelP((s) => {
          const c = { ...s };
          delete c[n];
          return c;
        }),
    }));

    // ---- view tabs (sliding pill) ----
    const viewTabs = VIEWS.map((v, i) => ({
      key: v,
      label: v,
      idx: i,
      style: {
        position: "relative",
        zIndex: 1,
        border: "none",
        cursor: "pointer",
        borderRadius: 150,
        padding: "8px 15px",
        fontFamily: "var(--font-sans)",
        fontSize: 13,
        fontWeight: 600,
        background: "transparent",
        color: v === activeView ? "#FBFBF8" : "var(--ink-soft)",
        transition: "color 200ms",
        whiteSpace: "nowrap",
      } as S,
      onClick: () => setView(v),
    }));
    const ti = tabInd;
    const tabIndStyle: S = {
      position: "absolute",
      left: (ti ? ti.left : 4) + "px",
      top: (ti ? ti.top : 4) + "px",
      width: (ti ? ti.width : 0) + "px",
      height: (ti ? ti.height : 0) + "px",
      background: "var(--grey-800)",
      borderRadius: 150,
      zIndex: 0,
      pointerEvents: "none",
      boxShadow: "0 1px 3px rgba(11,38,33,0.12), inset 0 1px 0 rgba(255,255,255,0.12)",
      opacity: ti ? 1 : 0,
      transition:
        "left 280ms cubic-bezier(0.22,1,0.36,1), width 280ms cubic-bezier(0.22,1,0.36,1), top 200ms, opacity 200ms",
    };

    const cellOpacity = (i: string, p: string) => (!active || inPerim(i, p) ? 1 : dim);
    const showCouple = (i: string, p: string) => !(hideExp && active && !inPerim(i, p));

    // ---- 1. matrice ----
    const gridStyle: S = {
      display: "grid",
      minWidth: 170 + visP.length * 148,
      gridTemplateColumns: "minmax(190px, 1.3fr) repeat(" + Math.max(visP.length, 1) + ", minmax(140px, 1fr))",
    };
    const prodCols = visP.map((p) => {
      const cs = COUPLES.filter((c) => c.p === p.name);
      const nAv = cs.filter((c) => c.s === "Disponible").length;
      const nSoon = cs.length - nAv;
      return {
        key: p.name,
        name: p.name,
        emoji: p.emoji,
        sub: (nAv ? nAv + " dispo" : "") + (nAv && nSoon ? " · " : "") + (nSoon ? nSoon + " en route" : ""),
        style: {
          padding: "16px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 3,
          fontSize: 13,
          fontWeight: 600,
          color: "var(--grey-800)",
          borderLeft: "1px solid rgba(11,38,33,0.05)",
          opacity: active && nP > 0 && !selP[p.name] ? dim : 1,
          transition: "opacity 220ms",
          background: "#fff",
          position: "sticky",
          top: 0,
          zIndex: 2,
        } as S,
      };
    });
    const matrixRows = visI.map((iName) => {
      const rowDim = active && nI > 0 && !selI[iName];
      const cs = COUPLES.filter((c) => c.i === iName);
      const nAv = cs.filter((c) => c.s === "Disponible").length;
      const soonest = cs.filter((c) => c.d).sort((a, b) => (a.d! < b.d! ? -1 : a.d! > b.d! ? 1 : 0))[0];
      return {
        key: iName,
        name: iName,
        initials: inits(iName),
        sub: nAv
          ? nAv + " produit" + (nAv > 1 ? "s" : "") + " cotable" + (nAv > 1 ? "s" : "")
          : soonest
          ? "dès " + dateLabelFn(soonest).replace(/^Q\d · /, "")
          : "",
        discStyle: withLogo(iName, smallDisc),
        headerStyle: {
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          borderTop: "1px solid rgba(11,38,33,0.06)",
          position: "sticky",
          left: 0,
          zIndex: 1,
          background: "#fff",
          opacity: rowDim ? dim : 1,
          transition: "opacity 220ms",
        } as S,
        cells: visP.map((p) => {
          const c = map[iName + "|" + p.name];
          const op = cellOpacity(iName, p.name);
          const visible = c && showCouple(iName, p.name);
          return {
            key: iName + "|" + p.name,
            has: !!visible,
            empty: !visible,
            label: c ? STATUS[c.s].label : "",
            hasDate: !!(visible && c.d),
            dateLabel: c ? dateLabelFn(c) : "",
            pillStyle: c ? pill(c.s) : {},
            dotStyle: c ? dot(c.s) : {},
            onNotify: () => notifyRef.current(iName, p.name),
            style: {
              padding: "12px 12px",
              borderTop: "1px solid rgba(11,38,33,0.06)",
              borderLeft: "1px solid rgba(11,38,33,0.05)",
              display: "flex",
              flexDirection: "column",
              gap: 4,
              justifyContent: "center",
              alignItems: "flex-start",
              minHeight: 56,
              background: "transparent",
              opacity: op,
              transition: "opacity 220ms, background 220ms",
            } as S,
          };
        }),
      };
    });

    // ---- grouped card helpers ----
    const cardStyle = (dimmed: boolean, highlighted: boolean): S => ({
      background: "#fff",
      border: "1px solid rgba(11,38,33,0.08)",
      borderRadius: 16,
      boxShadow: "var(--shadow-card)",
      padding: 20,
      opacity: dimmed ? dim : 1,
      transition: "opacity 220ms, outline 220ms",
      outline: highlighted ? "2px solid rgba(15,174,146,0.45)" : "2px solid transparent",
      outlineOffset: -1,
    });
    const itemRow = (dimmed: boolean, first: boolean): S => ({
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      padding: "9px 0",
      borderTop: first ? "none" : "1px solid rgba(11,38,33,0.06)",
      opacity: dimmed ? dim : 1,
      transition: "opacity 220ms",
    });
    const prodMeta: Record<string, Product> = {};
    PRODUCTS.forEach((p) => (prodMeta[p.name] = p));
    const prodOrder: Record<string, number> = {};
    PRODUCTS.forEach((p, k) => (prodOrder[p.name] = k));
    const insOrderIdx: Record<string, number> = {};
    INSURERS.forEach((n, k) => (insOrderIdx[n] = k));

    const sortPerimFirst = <T,>(arr: T[], isSel: (x: T) => boolean) =>
      arr.slice().sort((a, b) => (isSel(b) ? 1 : 0) - (isSel(a) ? 1 : 0));

    // ---- 2. par assureur ----
    const insOrdered = active && nI > 0 ? sortPerimFirst(visI, (n) => !!selI[n]) : visI;
    const insurerGroups = insOrdered
      .map((iName) => {
        const rowDim = active && nI > 0 && !selI[iName];
        if (hideExp && rowDim) return null;
        let items = COUPLES.filter((c) => c.i === iName && visP.some((p) => p.name === c.p));
        items = items.slice().sort((a, b) => STATUS[a.s].order - STATUS[b.s].order || prodOrder[a.p] - prodOrder[b.p]);
        const nAv = items.filter((c) => c.s === "Disponible").length;
        const mapped = items
          .map((c, iIdx) => {
            const itemDim = !rowDim && active && !inPerim(c.i, c.p);
            if (hideExp && active && !inPerim(c.i, c.p) && !rowDim) return null;
            return {
              key: c.i + "|" + c.p,
              emoji: prodMeta[c.p].emoji,
              name: c.p,
              label: STATUS[c.s].label,
              hasDate: !!c.d,
              dateLabel: dateLabelFn(c),
              pillStyle: pill(c.s),
              dotStyle: dot(c.s),
              rowStyle: itemRow(itemDim, iIdx === 0),
            };
          })
          .filter(Boolean) as any[];
        // selected couples that don't exist render as "Pas disponible" rows —
        // a selected entry never disappears when switching views
        const missingRows = (active
          ? visP.filter((p) => inPerim(iName, p.name) && !map[iName + "|" + p.name])
          : []
        ).map((p, k) => ({
          key: iName + "|" + p.name + "|na",
          emoji: p.emoji,
          name: p.name,
          empty: true,
          rowStyle: itemRow(false, mapped.length === 0 && k === 0),
          onNotify: () => notifyRef.current(iName, p.name),
        }));
        if (!mapped.length && !missingRows.length) return null;
        return {
          key: iName,
          name: iName,
          initials: inits(iName),
          discStyle: withLogo(iName, {
            width: 44,
            height: 44,
            borderRadius: 10,
            background: "var(--grey-100)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: "0.02em",
            color: "var(--grey-700)",
            flex: "none",
          }),
          sub: items.length
            ? nAv + " cotable" + (nAv > 1 ? "s" : "") + " · " + (items.length - nAv) + " en route"
            : "Pas encore cotable",
          cardStyle: cardStyle(rowDim, false),
          items: mapped.concat(missingRows),
        };
      })
      .filter(Boolean) as any[];

    // ---- 3. par produit ----
    const prodOrdered = active && nP > 0 ? sortPerimFirst(visP, (p) => !!selP[p.name]) : visP;
    const productGroups = prodOrdered
      .map((p) => {
        const colDim = active && nP > 0 && !selP[p.name];
        if (hideExp && colDim) return null;
        let items = COUPLES.filter((c) => c.p === p.name && visI.includes(c.i));
        items = items.slice().sort((a, b) => STATUS[a.s].order - STATUS[b.s].order || insOrderIdx[a.i] - insOrderIdx[b.i]);
        const nAv = items.filter((c) => c.s === "Disponible").length;
        const mapped = items
          .map((c, iIdx) => {
            const itemDim = !colDim && active && !inPerim(c.i, c.p);
            if (hideExp && active && !inPerim(c.i, c.p) && !colDim) return null;
            return {
              key: c.i + "|" + c.p,
              initials: inits(c.i),
              name: c.i,
              label: STATUS[c.s].label,
              hasDate: !!c.d,
              dateLabel: dateLabelFn(c),
              pillStyle: pill(c.s),
              dotStyle: dot(c.s),
              discStyle: withLogo(c.i, smallDisc),
              rowStyle: itemRow(itemDim, iIdx === 0),
            };
          })
          .filter(Boolean) as any[];
        const missingRows = (active
          ? visI.filter((i) => inPerim(i, p.name) && !map[i + "|" + p.name])
          : []
        ).map((i, k) => ({
          key: i + "|" + p.name + "|na",
          initials: inits(i),
          name: i,
          empty: true,
          discStyle: withLogo(i, smallDisc),
          rowStyle: itemRow(false, mapped.length === 0 && k === 0),
          onNotify: () => notifyRef.current(i, p.name),
        }));
        if (!mapped.length && !missingRows.length) return null;
        return {
          key: p.name,
          name: p.name,
          emoji: p.emoji,
          sub: items.length
            ? nAv + " assureur" + (nAv > 1 ? "s" : "") + " cotable" + (nAv > 1 ? "s" : "") + " · " + (items.length - nAv) + " en route"
            : hasCoupleP(p.name) ? "" : "Pas encore cotable",
          cardStyle: cardStyle(colDim, false),
          items: mapped.concat(missingRows),
        };
      })
      .filter(Boolean) as any[];

    // ---- 4. par statut ----
    const prodChip = (c: Couple, dimmed: boolean, noDate?: boolean) => ({
      key: c.i + "|" + c.p,
      emoji: prodMeta[c.p].emoji,
      label: c.p + (!noDate && c.d ? " · " + dateLabelFn(c) : ""),
      style: { ...pill(c.s, { fontSize: 12, padding: "3px 9px" }), opacity: dimmed ? dim : 1, transition: "opacity 220ms" } as S,
    });
    const statusCols = (["Disponible", "En cours", "Prévu"] as StatusKey[]).map((sKey) => {
      const cs = COUPLES.filter((c) => c.s === sKey && visI.includes(c.i) && visP.some((p) => p.name === c.p));
      const byIns: Record<string, Couple[]> = {};
      cs.forEach((c) => (byIns[c.i] = byIns[c.i] || []).push(c));
      let insList = Object.keys(byIns).sort((a, b) => insOrderIdx[a] - insOrderIdx[b]);
      if (active) insList = sortPerimFirst(insList, (n) => cs.some((c) => c.i === n && inPerim(c.i, c.p)));
      const groups = insList
        .map((iName) => {
          const items = byIns[iName].slice().sort((a, b) => prodOrder[a.p] - prodOrder[b.p]);
          const anyPerim = items.some((c) => inPerim(c.i, c.p));
          const groupDim = active && !anyPerim;
          if (hideExp && groupDim) return null;
          return {
            key: iName,
            name: iName,
            initials: inits(iName),
            discStyle: withLogo(iName, smallDisc),
            cardStyle: {
              background: "#fff",
              border: "1px solid rgba(11,38,33,0.08)",
              borderRadius: 12,
              boxShadow: "0 8px 24px -10px rgba(11,38,33,0.10)",
              padding: "12px 14px",
              opacity: groupDim ? dim : 1,
              transition: "opacity 220ms",
            } as S,
            chips: items.map((c) => prodChip(c, active && !groupDim && !inPerim(c.i, c.p))),
          };
        })
        .filter(Boolean) as any[];
      const visCount = groups.reduce((n, g) => n + g.chips.length, 0);
      return {
        key: sKey,
        label: STATUS[sKey].label,
        count: String(hideExp ? visCount : cs.length),
        dotStyle: { ...dot(sKey), width: 9, height: 9 } as S,
        headStyle: {
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          fontWeight: 700,
          fontSize: 14,
          color: "var(--grey-800)",
          whiteSpace: "nowrap",
        } as S,
        colStyle: { background: STATUS[sKey].bg, border: "none", borderRadius: 16, padding: "16px 14px" } as S,
        groups,
      };
    }).filter((col) => col.groups.length > 0); // hide empty status columns

    // ---- 5. par date ----
    const datedVis = COUPLES.filter((c) => visI.includes(c.i) && visP.some((p) => p.name === c.p));
    const periods: any[] = [];
    const avail = datedVis.filter((c) => c.s === "Disponible");
    const monthKeys = [...new Set(datedVis.filter((c) => c.d).map((c) => c.d!))].sort();
    const buildGroups = (cs: Couple[]) => {
      const byIns: Record<string, Couple[]> = {};
      cs.forEach((c) => (byIns[c.i] = byIns[c.i] || []).push(c));
      let insList = Object.keys(byIns).sort((a, b) => insOrderIdx[a] - insOrderIdx[b]);
      if (active) insList = sortPerimFirst(insList, (n) => byIns[n].some((c) => inPerim(c.i, c.p)));
      return insList
        .map((iName, gIdx) => {
          const items = byIns[iName].slice().sort((a, b) => prodOrder[a.p] - prodOrder[b.p]);
          const anyPerim = items.some((c) => inPerim(c.i, c.p));
          const groupDim = active && !anyPerim;
          if (hideExp && groupDim) return null;
          return {
            key: iName,
            name: iName,
            initials: inits(iName),
            discStyle: withLogo(iName, smallDisc),
            rowStyle: {
              display: "flex",
              alignItems: "flex-start",
              gap: 14,
              flexWrap: "wrap",
              padding: "11px 0",
              borderTop: gIdx === 0 ? "none" : "1px solid rgba(11,38,33,0.06)",
              opacity: groupDim ? dim : 1,
              transition: "opacity 220ms",
            } as S,
            chips: items.map((c) => prodChip(c, active && !groupDim && !inPerim(c.i, c.p), true)),
          };
        })
        .filter(Boolean) as any[];
    };
    if (avail.length) {
      const g = buildGroups(avail);
      if (g.length) periods.push({ key: "avail", label: "Déjà disponible", groups: g });
    }
    monthKeys.forEach((mk) => {
      const cs = datedVis.filter((c) => c.d === mk);
      const g = buildGroups(cs);
      if (g.length) periods.push({ key: mk, label: monthFull(mk + "-01"), groups: g });
    });

    // ---- 6. timeline ----
    const allMonths = [...new Set(COUPLES.filter((c) => c.d).map((c) => c.d!))].sort();
    const xOrigin = 7;
    const xFor = (mk: string) => {
      const idx = allMonths.indexOf(mk);
      const n = Math.max(allMonths.length - 1, 1);
      return 24 + idx * ((92 - 24) / n);
    };
    const axisCols = [{ label: "Aujourd'hui", x: xOrigin, today: true }]
      .concat(allMonths.map((mk) => ({ label: SHORT_MONTHS[parseInt(mk.slice(5, 7), 10) - 1] + " " + mk.slice(2, 4), x: xFor(mk), today: false })))
      .map((a, i) => ({
        key: i,
        label: a.label,
        labelStyle: {
          position: "absolute",
          left: a.x + "%",
          transform: "translateX(-50%)",
          top: 0,
          fontSize: 11.5,
          fontWeight: 600,
          color: a.today ? "var(--brand-strong)" : "var(--text-faint)",
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        } as S,
        lineStyle: {
          position: "absolute",
          left: a.x + "%",
          top: 0,
          bottom: 0,
          width: 0,
          borderLeft: a.today ? "1.5px solid rgba(15,174,146,0.45)" : "1px dashed rgba(11,38,33,0.1)",
        } as S,
      }));
    const laneIns = visI.filter((iName) => COUPLES.some((c) => c.i === iName && visP.some((p) => p.name === c.p)));
    const laneOrdered = active && nI > 0 ? sortPerimFirst(laneIns, (n) => !!selI[n]) : laneIns;
    const timelineLanes = laneOrdered
      .map((iName) => {
        const laneDim = active && nI > 0 && !selI[iName];
        if (hideExp && laneDim) return null;
        const cs = COUPLES.filter((c) => c.i === iName && visP.some((p) => p.name === c.p));
        const buckets: Record<string, Couple[]> = {};
        cs.forEach((c) => {
          const key = c.s === "Disponible" ? "origin" : c.d!;
          (buckets[key] = buckets[key] || []).push(c);
        });
        const markers = Object.keys(buckets)
          .map((key) => {
            const items = buckets[key].filter((c) => !(hideExp && active && !inPerim(c.i, c.p) && !laneDim));
            if (!items.length) return null;
            const s: StatusKey = key === "origin" ? "Disponible" : items.every((c) => c.s === "En cours") ? "En cours" : items[0].s;
            const x = key === "origin" ? xOrigin : xFor(key);
            const label = items.map((c) => prodMeta[c.p].emoji).join(" ");
            const names = items.map((c) => c.p + (c.d ? " (" + dateLabelFn(c) + ")" : "")).join(", ");
            const anchorLeft = key === "origin";
            const mDim = !laneDim && active && items.every((c) => !inPerim(c.i, c.p));
            return {
              key,
              label,
              title: STATUS[s].label + " — " + names,
              dotStyle: dot(s),
              style: {
                position: "absolute",
                left: x + "%",
                top: "50%",
                transform: anchorLeft ? "translate(0, -50%)" : "translate(-50%, -50%)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 10px",
                borderRadius: 150,
                background: STATUS[s].bg,
                color: STATUS[s].text,
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: "nowrap",
                cursor: "default",
                boxShadow: "0 6px 18px -6px rgba(11,38,33,0.14)",
                opacity: mDim ? dim : 1,
                transition: "opacity 220ms",
                zIndex: 1,
              } as S,
            };
          })
          .filter(Boolean) as any[];
        return {
          key: iName,
          name: iName,
          initials: inits(iName),
          discStyle: withLogo(iName, smallDisc),
          markers,
          style: {
            display: "flex",
            alignItems: "center",
            minHeight: 54,
            borderTop: "1px solid rgba(11,38,33,0.06)",
            opacity: laneDim ? dim : 1,
            transition: "opacity 220ms",
          } as S,
        };
      })
      .filter(Boolean) as any[];

    // ---- hero stats ----
    const nAvail = COUPLES.filter((c) => c.s === "Disponible").length;
    const nComing = COUPLES.length - nAvail;
    const fmtDate = (key?: string) => (key ? MONTHS_ABBR[parseInt(key.slice(5, 7), 10) - 1] + " " + key.slice(0, 4) : "");
    const availInsurers = INSURERS.filter((n) => COUPLES.some((c) => c.i === n && c.s === "Disponible"));
    const comingInsurersList = INSURERS.filter((n) => !availInsurers.includes(n) && COUPLES.some((c) => c.i === n));
    const availProductsList = PRODUCTS.filter((p) => COUPLES.some((c) => c.p === p.name && c.s === "Disponible"));
    const comingProductsList = PRODUCTS.filter((p) => !availProductsList.includes(p) && COUPLES.some((c) => c.p === p.name));
    const firstDateFor = (cs: Couple[]) => cs.filter((c) => c.d).map((c) => c.d!).sort()[0];
    const insComingDates = comingInsurersList.map((n) => firstDateFor(COUPLES.filter((c) => c.i === n))).filter(Boolean).sort();
    const prodComingDates = comingProductsList.map((p) => firstDateFor(COUPLES.filter((c) => c.p === p.name))).filter(Boolean).sort();
    const insMaxDate = insComingDates[insComingDates.length - 1];
    const prodMaxDate = prodComingDates[prodComingDates.length - 1];
    const statItems = [
      {
        key: "ins",
        n: String(availInsurers.length),
        label: "assureurs connectés",
        hasSub: comingInsurersList.length > 0,
        sub: "+" + comingInsurersList.length + " d'ici " + fmtDate(insMaxDate),
      },
      {
        key: "prod",
        n: String(availProductsList.length),
        label: "produits",
        hasSub: comingProductsList.length > 0,
        sub: "+" + comingProductsList.length + " d'ici " + fmtDate(prodMaxDate),
      },
    ];

    // ---- discovery teaser (product-first) ----
    const TEASER_SEG = [
      { key: "Disponible" as StatusKey, word: "dispo" },
      { key: "En cours" as StatusKey, word: "en cours" },
      { key: "Prévu" as StatusKey, word: "prévu" },
    ];
    const toneOf: Record<StatusKey, BadgeTone> = { "Disponible": "covered", "En cours": "warn", "Prévu": "info" };
    let teaserProducts: any[] = [];
    if (active && nI > 0) {
      teaserProducts = visP
        .map((p) => {
          const others = COUPLES.filter((c) => c.p === p.name && !selI[c.i]);
          if (!others.length) return null;
          const byS: Record<StatusKey, number> = { "Disponible": 0, "En cours": 0, "Prévu": 0 };
          others.forEach((c) => byS[c.s]++);
          const present = TEASER_SEG.filter((s) => byS[s.key] > 0);
          const segments = present.map((s, idx) => ({
            key: s.key,
            text: "+" + byS[s.key] + (idx === 0 ? " assureurs " : " ") + s.word,
            style: { color: STATUS[s.key].text, fontWeight: 600, fontSize: 14, whiteSpace: "nowrap" } as S,
            notFirst: idx > 0,
          }));
          const key = "p:" + p.name;
          const open = !!teaser[key];
          const chips = others
            .slice()
            .sort((a, b) => STATUS[a.s].order - STATUS[b.s].order || insOrderIdx[a.i] - insOrderIdx[b.i])
            .map((c) => ({ key: c.i, tone: toneOf[c.s] || "neutral", icon: logoIcon(c.i), label: c.i + (c.d ? "  ·  " + dateLabelFn(c) : "") }));
          return {
            key: p.name,
            emoji: prodMeta[p.name].emoji,
            name: p.name,
            segments,
            linkLabel: open ? "masquer" : "voir",
            open,
            chips,
            onToggle: () => setTeaser((t) => ({ ...t, [key]: !t[key] })),
          };
        })
        .filter(Boolean);
    }
    const showTeaser = active && teaserProducts.length > 0;

    // ---- roadmap footer / capture ----
    const capDoneV = capDone;

    return {
      loaded,
      notLoaded: !loaded,
      teaserProducts,
      showTeaser,
      statItems,
      nComing,
      inviteTitle: active
        ? "Votre couverture"
        : "Sélectionnez vos assureurs et produits pour voir votre couverture",
      selActive: active,
      openIns,
      openProd,
      qIns,
      qProd,
      insHasQuery: !!qIns,
      prodHasQuery: !!qProd,
      insFieldStyle: comboField(openIns),
      insChevStyle: comboChev(openIns),
      insFieldLabel: nI ? nI + " assureur" + (nI > 1 ? "s" : "") + " sélectionné" + (nI > 1 ? "s" : "") : "Sélectionner des assureurs",
      prodFieldStyle: comboField(openProd),
      prodChevStyle: comboChev(openProd),
      prodFieldLabel: nP ? nP + " produit" + (nP > 1 ? "s" : "") + " sélectionné" + (nP > 1 ? "s" : "") : "Sélectionner des produits",
      dropdownPanelStyle,
      dropdownListStyle,
      insOptions,
      insNoOpts: insOptions.length === 0,
      hasInsTags: insTags.length > 0,
      insTags,
      insRoadmapOptions,
      hasInsRoadmap: insRoadmapOptions.length > 0,
      prodOptions,
      prodNoOpts: prodOptions.length === 0,
      hasProdTags: prodTags.length > 0,
      prodTags,
      prodRoadmapOptions,
      hasProdRoadmap: prodRoadmapOptions.length > 0,
      tagStyle,
      tagRemoveStyle,
      viewTabs,
      tabIndStyle,
      heroDarkH: (darkH ? darkH : 460) + "px",
      showGrid: true,
      searchNoMatch,
      gridClass: active ? "" : "pa-mx-full",
      capDone: capDoneV,
      capNotDone: !capDoneV,
      showRoadmapFooter: CAPTURE_ENABLED && active && selNoOffer.length > 0,
      roadmapFooterItems: selNoOffer.map((n) => ({ key: n, name: n, emoji: (prodByName[n] || ({} as Product)).emoji || "" })),
      isMatrice: activeView === "Matrice",
      isByInsurer: activeView === "Par assureur",
      isByProduct: activeView === "Par produit",
      isByStatus: activeView === "Par statut",
      isByDate: activeView === "Par date",
      isTimeline: activeView === "Timeline",
      gridStyle,
      prodCols,
      matrixRows,
      insurerGroups,
      productGroups,
      statusCols,
      hasStatusCols: statusCols.length > 0,
      datePeriods: periods,
      axisCols,
      timelineLanes,
      hasTimeline: timelineLanes.length > 0,
      selNoOfferInsurerItems,
      selNoOfferProductItems,
      ctaSub:
        nComing +
        " nouveaux couples assureur × produit sont engagés d'ici fin 2026. Vérifiez si les vôtres en font partie — ou demandez-les.",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    dataset,
    selI,
    selP,
    query,
    loaded,
    openIns,
    openProd,
    qIns,
    qProd,
    teaser,
    capDone,
    activeView,
    tabInd,
    darkH,
    dimStrength,
    expansionMode,
  ]);

  // ---- handlers not captured in memo ----
  const toggleInsOpen = () => {
    setOpenIns((o) => !o);
    setOpenProd(false);
    setQIns("");
  };
  const toggleProdOpen = () => {
    setOpenProd((o) => !o);
    setOpenIns(false);
    setQProd("");
  };
  const closeAll = () => {
    setOpenIns(false);
    setOpenProd(false);
  };
  const resetSel = () => {
    setSelI({});
    setSelP({});
  };

  // what the open modal is about — one clicked couple, or the whole selection
  const modalInsurers =
    capContext?.kind === "couple" ? [{ key: capContext.i, name: capContext.i }] : vals.selNoOfferInsurerItems;
  const modalProducts =
    capContext?.kind === "couple"
      ? [{ key: capContext.p, name: capContext.p, emoji: emojiFor(capContext.p) }]
      : vals.selNoOfferProductItems;

  const emailValid = () => /.+@.+\..+/.test(capEmail.trim());

  // one row per demand in « Demandes de couverture »
  const postDemande = async (insurers: string[], products: string[]) => {
    const res = await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: capEmail.trim(), insurers, products }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  };

  // modal submit — scoped to the clicked couple (or selection fallback)
  const submitCapture = async () => {
    if (!emailValid()) {
      setCapError("Entrez un email valide.");
      return;
    }
    setCapBusy(true);
    setCapError("");
    try {
      await postDemande(modalInsurers.map((x) => x.name), modalProducts.map((x) => x.name));
      setCapDone(true);
    } catch (e) {
      setCapError(captureErrorMessage(e));
    } finally {
      setCapBusy(false);
    }
  };

  // footer submit — the whole "pas encore couvert" selection
  const submitFooter = async () => {
    if (!emailValid()) {
      setFooterError("Entrez un email valide.");
      return;
    }
    setFooterBusy(true);
    setFooterError("");
    try {
      await postDemande(
        vals.selNoOfferInsurerItems.map((x) => x.name),
        vals.selNoOfferProductItems.map((x) => x.name)
      );
      setFooterDone(true);
    } catch (e) {
      setFooterError(captureErrorMessage(e));
    } finally {
      setFooterBusy(false);
    }
  };

  // a changed selection is a fresh demand — let the footer form reappear
  useEffect(() => {
    setFooterDone(false);
    setFooterError("");
  }, [selI, selP]);

  // modal: close on Escape, lock body scroll while open
  useEffect(() => {
    if (!capOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [capOpen]);

  const comboInputStyle: S = {
    flex: 1,
    minWidth: 0,
    border: "none",
    background: "transparent",
    outline: "none",
    fontFamily: "var(--font-sans)",
    fontSize: 14,
    color: "var(--ink)",
    height: "100%",
    padding: 0,
  };
  const clearBtnStyle: S = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    border: "none",
    cursor: "pointer",
    background: "var(--grey-100)",
    color: "var(--ink-soft)",
    width: 20,
    height: 20,
    borderRadius: "50%",
    padding: 0,
    flex: "none",
  };
  const insChevStyleWithClick: S = { ...vals.insChevStyle };
  const prodChevStyleWithClick: S = { ...vals.prodChevStyle };

  const SearchIcon = (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
  const ChevIcon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
  const ClearIcon = (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );

  return (
    <div
      className="pa-page"
      style={{ fontFamily: "var(--font-sans)", color: "var(--ink)", background: "var(--grey-000)", minHeight: "100vh" }}
    >
      {/* ============ HEADER ============ */}
      <SiteHeader />

      {/* ============ HERO ============ */}
      <div ref={wrapRef} style={{ position: "relative", background: "var(--grey-000)" }}>
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: vals.heroDarkH,
            overflow: "hidden",
            zIndex: 0,
            background: "linear-gradient(180deg, #0B2621 0%, #0B2621 72%, #0E2C26 100%)",
          }}
        >
          <div style={{ position: "absolute", inset: 0, background: "radial-gradient(90% 70% at 12% 6%, rgba(15,174,146,0.20), transparent 55%)" }} />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 7,
              background: "linear-gradient(90deg, #2F6BFF, #6D5CFF, #B45CFF, #FF7A59, #FFB84D)",
            }}
          />
        </div>

        <div style={{ position: "relative", zIndex: 1, maxWidth: 1280, margin: "0 auto", padding: "128px 32px 72px" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
              fontSize: 10.5,
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "rgba(251,251,248,0.72)",
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--brand-strong)" }} />
            Couverture de cotation
          </div>
          <div
            style={{
              display: "flex",
              gap: 0,
              alignItems: "flex-end",
              flexWrap: "nowrap",
              marginTop: 20,
              flexDirection: "row",
              justifyContent: "space-between",
            }}
          >
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 400,
                fontSize: "clamp(40px, 6vw, 72px)",
                lineHeight: 1.02,
                letterSpacing: "-0.02em",
                color: "var(--grey-000)",
                margin: 0,
                maxWidth: 820,
                width: "100%",
              }}
            >
              Ce que vous côtez, on&nbsp;le&nbsp;côte.
            </h1>
            <p
              style={{
                fontSize: 16,
                lineHeight: 1.55,
                color: "rgba(251,251,248,0.72)",
                flex: "1 1 300px",
                minWidth: 400,
                margin: "0 0 8px",
                width: "100%",
                flexGrow: 2,
              }}
            >
              Panora cote automatiquement les extranets des assureurs. La grille ci-dessous montre ce qui est cotable
              aujourd'hui et ce qui arrive, mois après mois.
            </p>
          </div>
        </div>

        {/* ============ CONTROLS ============ */}
        <div style={{ position: "relative", zIndex: 30, maxWidth: 1280, margin: "0 auto", padding: "0 32px" }}>
          <div
            ref={cardRef}
            style={{
              background: "#FFFFFF",
              border: "1px solid rgba(11,38,33,0.08)",
              borderRadius: 8,
              boxShadow: "var(--shadow-card)",
              padding: "26px 28px",
            }}
          >
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--grey-800)" }}>{vals.inviteTitle}</div>
              {vals.selActive && (
                <button
                  onClick={resetSel}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    fontFamily: "var(--font-sans)",
                    fontSize: 13,
                    fontWeight: 600,
                    color: "var(--ink-soft)",
                    textDecoration: "underline",
                    textUnderlineOffset: 3,
                    padding: 0,
                  }}
                >
                  Réinitialiser la sélection
                </button>
              )}
            </div>

            <div style={{ marginTop: 20, display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
              {/* Combobox assureurs */}
              <div style={{ position: "relative", flex: "1 1 0", minWidth: 290 }}>
                <div style={eyebrowFaint(10)}>Les assureurs chez qui vous cotez</div>
                <div style={{ position: "relative" }}>
                  <div style={vals.insFieldStyle}>
                    <span style={{ display: "inline-flex", alignItems: "center", color: "var(--text-faint)", flex: "none" }}>{SearchIcon}</span>
                    <input
                      value={vals.qIns}
                      onFocus={() => {
                        setOpenIns(true);
                        setOpenProd(false);
                      }}
                      onChange={(e) => {
                        setQIns(e.target.value);
                        setOpenIns(true);
                      }}
                      placeholder={vals.insFieldLabel}
                      style={comboInputStyle}
                    />
                    {vals.insHasQuery && (
                      <button onClick={() => setQIns("")} aria-label="Effacer" style={clearBtnStyle}>
                        {ClearIcon}
                      </button>
                    )}
                    <span onClick={toggleInsOpen} style={insChevStyleWithClick}>
                      {ChevIcon}
                    </span>
                  </div>
                  {vals.openIns && (
                    <div>
                      <div onClick={closeAll} style={{ position: "fixed", inset: 0, zIndex: 190 }} />
                      <div style={vals.dropdownPanelStyle}>
                        <div style={vals.dropdownListStyle}>
                          {vals.insOptions.map((opt) => (
                            <OptButton key={opt.key} style={opt.style} hoverStyle={opt.hoverStyle} onClick={opt.onClick}>
                              <span style={opt.boxStyle}>{opt.check}</span>
                              <span style={opt.discStyle}>{opt.initials}</span>
                              <span>{opt.name}</span>
                            </OptButton>
                          ))}
                          {vals.insNoOpts && <div style={{ padding: "12px 14px", fontSize: 13, color: "var(--text-faint)" }}>Aucun assureur</div>}
                          {vals.hasInsRoadmap && (
                            <>
                              <div style={dropdownSectionLabel}>Pas encore planifié</div>
                              {vals.insRoadmapOptions.map((opt) => (
                                <OptButton key={opt.key} style={opt.style} hoverStyle={opt.hoverStyle} onClick={opt.onClick}>
                                  <span style={opt.boxStyle}>{opt.check}</span>
                                  <span style={opt.discStyle}>{opt.initials}</span>
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                    {opt.name}
                                    <span style={{ fontSize: 10.5, color: "var(--text-faint)", fontWeight: 500 }}>pas encore disponible</span>
                                  </span>
                                </OptButton>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {vals.hasInsTags && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                    {vals.insTags.map((tag) => (
                      <span key={tag.key} style={vals.tagStyle}>
                        <span style={tag.discStyle}>{tag.initials}</span>
                        <span>{tag.name}</span>
                        <button onClick={tag.onRemove} aria-label="Retirer" style={vals.tagRemoveStyle}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Combobox produits */}
              <div style={{ position: "relative", flex: "1 1 0", minWidth: 290 }}>
                <div style={eyebrowFaint(10)}>Les produits que vous cotez</div>
                <div style={{ position: "relative" }}>
                  <div style={vals.prodFieldStyle}>
                    <span style={{ display: "inline-flex", alignItems: "center", color: "var(--text-faint)", flex: "none" }}>{SearchIcon}</span>
                    <input
                      value={vals.qProd}
                      onFocus={() => {
                        setOpenProd(true);
                        setOpenIns(false);
                      }}
                      onChange={(e) => {
                        setQProd(e.target.value);
                        setOpenProd(true);
                      }}
                      placeholder={vals.prodFieldLabel}
                      style={comboInputStyle}
                    />
                    {vals.prodHasQuery && (
                      <button onClick={() => setQProd("")} aria-label="Effacer" style={clearBtnStyle}>
                        {ClearIcon}
                      </button>
                    )}
                    <span onClick={toggleProdOpen} style={prodChevStyleWithClick}>
                      {ChevIcon}
                    </span>
                  </div>
                  {vals.openProd && (
                    <div>
                      <div onClick={closeAll} style={{ position: "fixed", inset: 0, zIndex: 190 }} />
                      <div style={vals.dropdownPanelStyle}>
                        <div style={vals.dropdownListStyle}>
                          {vals.prodOptions.map((opt) => (
                            <OptButton key={opt.key} style={opt.style} hoverStyle={opt.hoverStyle} onClick={opt.onClick}>
                              <span style={opt.boxStyle}>{opt.check}</span>
                              <span style={{ fontSize: 16, lineHeight: 1 }}>{opt.emoji}</span>
                              <span>{opt.name}</span>
                            </OptButton>
                          ))}
                          {vals.prodNoOpts && <div style={{ padding: "12px 14px", fontSize: 13, color: "var(--text-faint)" }}>Aucun produit</div>}
                          {vals.hasProdRoadmap && (
                            <>
                              <div style={dropdownSectionLabel}>Pas encore planifié</div>
                              {vals.prodRoadmapOptions.map((opt) => (
                                <OptButton key={opt.key} style={opt.style} hoverStyle={opt.hoverStyle} onClick={opt.onClick}>
                                  <span style={opt.boxStyle}>{opt.check}</span>
                                  <span style={{ fontSize: 16, lineHeight: 1 }}>{opt.emoji}</span>
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                    {opt.name}
                                    <span style={{ fontSize: 10.5, color: "var(--text-faint)", fontWeight: 500 }}>pas encore disponible</span>
                                  </span>
                                </OptButton>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {vals.hasProdTags && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                    {vals.prodTags.map((tag) => (
                      <span key={tag.key} style={vals.tagStyle}>
                        <span style={{ fontSize: 15, lineHeight: 1 }}>{tag.emoji}</span>
                        <span>{tag.name}</span>
                        <button onClick={tag.onRemove} aria-label="Retirer" style={vals.tagRemoveStyle}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ============ AFFICHAGE ============ */}
      <div style={{ maxWidth: 1280, margin: "18px auto 0", padding: "0 32px" }}>
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid rgba(11,38,33,0.08)",
            borderRadius: 8,
            boxShadow: "var(--shadow-card)",
            padding: "22px 28px",
          }}
        >
          <div style={{ ...eyebrowFaint(14) }}>Affichage de la grille</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            <div
              style={{
                position: "relative",
                display: "inline-flex",
                gap: 4,
                background: "var(--grey-100)",
                borderRadius: 150,
                padding: 4,
                maxWidth: "100%",
                overflowX: "auto",
              }}
            >
              <div style={vals.tabIndStyle} />
              {vals.viewTabs.map((tab) => (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabEls.current[tab.idx] = el;
                  }}
                  style={tab.style}
                  onClick={tab.onClick}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 22px", marginTop: 16, alignItems: "center" }}>
            <Legend color="#56C37E" label="Disponible — cotable maintenant" />
            <Legend color="#E9C162" label="En cours d'intégration" />
            <Legend color="#2F6BFF" label="Prévu sur la roadmap" />
            <Legend color="var(--grey-200)" label="Pas disponible" />
          </div>
        </div>
      </div>

      {/* ============ VIEWS ============ */}
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 32px 80px" }}>
        {vals.notLoaded && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Skeleton h={56} />
            <Skeleton h={260} />
            <Skeleton h={120} />
          </div>
        )}

        {vals.loaded && (
          <>
            {vals.showGrid && (
              <>
                {/* 1. MATRICE */}
                {vals.isMatrice && (
                  <div style={{ background: "#fff", border: "1px solid rgba(11,38,33,0.08)", borderRadius: 8, boxShadow: "var(--shadow-card)", overflow: "hidden" }}>
                    <div style={{ overflow: "auto", maxHeight: "72vh" }}>
                      <div className={vals.gridClass} style={vals.gridStyle}>
                        <div style={{ position: "sticky", left: 0, top: 0, background: "#fff", zIndex: 4, minHeight: 68, overflow: "hidden" }}>
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background:
                                "linear-gradient(to top right, transparent calc(50% - 0.7px), rgba(11,38,33,0.16) calc(50% - 0.7px), rgba(11,38,33,0.16) calc(50% + 0.7px), transparent calc(50% + 0.7px))",
                            }}
                          />
                          <span style={{ position: "absolute", top: 12, right: 18, ...monoLabel }}>Produits</span>
                          <span style={{ position: "absolute", bottom: 12, left: 18, ...monoLabel }}>Compagnies</span>
                        </div>
                        {vals.prodCols.map((col) => (
                          <div key={col.key} style={col.style}>
                            <span style={{ fontSize: 16, lineHeight: 1 }}>{col.emoji}</span>
                            <span>{col.name}</span>
                            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-faint)", letterSpacing: 0, textTransform: "none" }}>{col.sub}</span>
                          </div>
                        ))}
                        {vals.matrixRows.map((row) => (
                          <div key={row.key} style={{ display: "contents" }}>
                            <div style={row.headerStyle}>
                              <span style={row.discStyle}>{row.initials}</span>
                              <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                                <span style={{ fontWeight: 600, fontSize: 14, color: "var(--grey-800)" }}>{row.name}</span>
                                <span style={{ fontSize: 11.5, color: "var(--text-faint)" }}>{row.sub}</span>
                              </span>
                            </div>
                            {row.cells.map((cell) => (
                              <div key={cell.key} className="pa-cell" style={cell.style}>
                                {cell.has && (
                                  <>
                                    <span style={cell.pillStyle}>
                                      <span style={cell.dotStyle} />
                                      {cell.label}
                                    </span>
                                    {cell.hasDate && <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--text-faint)" }}>{cell.dateLabel}</span>}
                                  </>
                                )}
                                {cell.empty && (
                                  <>
                                    <NaBadge />
                                    {CAPTURE_ENABLED && <NotifyLink className="pa-prev" onNotify={cell.onNotify} />}
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. PAR ASSUREUR */}
                {vals.isByInsurer && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
                    {vals.insurerGroups.map((g) => (
                      <div key={g.key} style={g.cardStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={g.discStyle}>{g.initials}</span>
                          <span style={{ display: "flex", flexDirection: "column" }}>
                            <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--grey-800)", lineHeight: 1.15 }}>{g.name}</span>
                            <span style={{ fontSize: 12, color: "var(--text-faint)" }}>{g.sub}</span>
                          </span>
                        </div>
                        <div style={{ marginTop: 12 }}>
                          {g.items.map((it: any) => (
                            <div key={it.key} style={it.rowStyle}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 500, color: "var(--ink)" }}>
                                <span style={{ fontSize: 15 }}>{it.emoji}</span>
                                {it.name}
                              </span>
                              {it.empty ? (
                                CAPTURE_ENABLED ? <NotifyLink onNotify={it.onNotify} /> : <NaBadge />
                              ) : (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  {it.hasDate && <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--text-faint)" }}>{it.dateLabel}</span>}
                                  <span style={it.pillStyle}>
                                    <span style={it.dotStyle} />
                                    {it.label}
                                  </span>
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 3. PAR PRODUIT */}
                {vals.isByProduct && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
                    {vals.productGroups.map((g) => (
                      <div key={g.key} style={g.cardStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <span style={{ width: 44, height: 44, borderRadius: 10, background: "var(--grey-100)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 22, lineHeight: 1, flex: "none" }}>{g.emoji}</span>
                          <span style={{ display: "flex", flexDirection: "column" }}>
                            <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--grey-800)", lineHeight: 1.15 }}>{g.name}</span>
                            <span style={{ fontSize: 12, color: "var(--text-faint)" }}>{g.sub}</span>
                          </span>
                        </div>
                        <div style={{ marginTop: 12 }}>
                          {g.items.map((it: any) => (
                            <div key={it.key} style={it.rowStyle}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 500, color: "var(--ink)" }}>
                                <span style={it.discStyle}>{it.initials}</span>
                                {it.name}
                              </span>
                              {it.empty ? (
                                CAPTURE_ENABLED ? <NotifyLink onNotify={it.onNotify} /> : <NaBadge />
                              ) : (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  {it.hasDate && <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--text-faint)" }}>{it.dateLabel}</span>}
                                  <span style={it.pillStyle}>
                                    <span style={it.dotStyle} />
                                    {it.label}
                                  </span>
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 4. PAR STATUT */}
                {vals.isByStatus && vals.hasStatusCols && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, alignItems: "start" }}>
                    {vals.statusCols.map((col) => (
                      <div key={col.key} style={col.colStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
                          <span style={col.headStyle}>
                            <span style={col.dotStyle} />
                            {col.label}
                          </span>
                          <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-soft)" }}>{col.count}</span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {col.groups.map((g: any) => (
                            <div key={g.key} style={g.cardStyle}>
                              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                                <span style={g.discStyle}>{g.initials}</span>
                                <span style={{ fontSize: 14.5, fontWeight: 600, color: "var(--grey-800)" }}>{g.name}</span>
                              </div>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                                {g.chips.map((ch: any) => (
                                  <span key={ch.key} style={ch.style}>
                                    <span style={{ fontSize: 13 }}>{ch.emoji}</span>
                                    {ch.label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 5. PAR DATE */}
                {vals.isByDate && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {vals.datePeriods.map((per: any) => (
                      <div key={per.key} style={{ background: "#fff", border: "1px solid rgba(11,38,33,0.08)", borderRadius: 16, boxShadow: "var(--shadow-card)", padding: "22px 26px" }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                          <span style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--grey-800)" }}>{per.label}</span>
                        </div>
                        <div style={{ marginTop: 8 }}>
                          {per.groups.map((g: any) => (
                            <div key={g.key} style={g.rowStyle}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 9, minWidth: 150 }}>
                                <span style={g.discStyle}>{g.initials}</span>
                                <span style={{ fontSize: 14, fontWeight: 600, color: "var(--grey-800)" }}>{g.name}</span>
                              </span>
                              <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                {g.chips.map((ch: any) => (
                                  <span key={ch.key} style={ch.style}>
                                    <span style={{ fontSize: 13 }}>{ch.emoji}</span>
                                    {ch.label}
                                  </span>
                                ))}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 6. TIMELINE */}
                {vals.isTimeline && vals.hasTimeline && (
                  <div style={{ background: "#fff", border: "1px solid rgba(11,38,33,0.08)", borderRadius: 16, boxShadow: "var(--shadow-card)", padding: "24px 26px", overflowX: "auto" }}>
                    <div style={{ minWidth: 760 }}>
                      <div style={{ display: "flex" }}>
                        <div style={{ width: 170, flex: "none", ...monoLabel, paddingBottom: 12 }}>Assureur</div>
                        <div style={{ position: "relative", flex: 1, height: 26 }}>
                          {vals.axisCols.map((a) => (
                            <span key={a.key} style={a.labelStyle}>
                              {a.label}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div style={{ position: "relative" }}>
                        <div style={{ position: "absolute", left: 170, right: 0, top: 0, bottom: 0, pointerEvents: "none" }}>
                          {vals.axisCols.map((a) => (
                            <span key={a.key} style={a.lineStyle} />
                          ))}
                        </div>
                        {vals.timelineLanes.map((lane: any) => (
                          <div key={lane.key} style={lane.style}>
                            <div style={{ width: 170, flex: "none", display: "flex", alignItems: "center", gap: 9 }}>
                              <span style={lane.discStyle}>{lane.initials}</span>
                              <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--grey-800)" }}>{lane.name}</span>
                            </div>
                            <div style={{ position: "relative", flex: 1, alignSelf: "stretch" }}>
                              {lane.markers.map((m: any) => (
                                <span key={m.key} className="tl-marker" style={m.style}>
                                  <span style={m.dotStyle} />
                                  {m.label}
                                  <span className="tl-tip">{m.title}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 18, marginTop: 16, paddingLeft: 170, fontSize: 12, color: "var(--text-faint)" }}>
                        <span>Chaque ligne suit la séquence de mise en ligne d'un assureur. Les jalons verts sont déjà cotables.</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Roadmap footer / capture — dark evergreen section with inline form */}
                {vals.showRoadmapFooter && (
                  <div id="rm-capture" style={{ position: "relative", overflow: "hidden", marginTop: 22, background: "var(--grey-800)", borderRadius: 16, boxShadow: "var(--shadow-lg)", padding: "26px 28px" }}>
                    <div style={{ position: "absolute", inset: 0, background: "radial-gradient(90% 130% at 100% 0%, rgba(15,174,146,0.20), transparent 58%)", pointerEvents: "none" }} />
                    <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 28, flexWrap: "wrap" }}>
                      <div style={{ flex: "1 1 340px", minWidth: 280 }}>
                        <div style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: 23, lineHeight: 1.25, letterSpacing: "-0.01em", color: "var(--grey-000)", maxWidth: 560 }}>
                          Soyez prévenus quand vos assureurs et produits seront disponibles.
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
                          {vals.roadmapFooterItems.map((it) => (
                            <span key={it.key} style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "5px 13px", borderRadius: 150, background: "rgba(251,251,248,0.08)", fontSize: 13, fontWeight: 500, color: "var(--grey-000)", boxShadow: "inset 0 0 0 1px rgba(251,251,248,0.16)" }}>
                              {it.emoji && <span style={{ fontSize: 14, lineHeight: 1 }}>{it.emoji}</span>}
                              {it.name}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div style={{ flex: "1 1 300px", minWidth: 280, maxWidth: 420 }}>
                        {footerDone ? (
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 9, padding: "12px 18px", borderRadius: 12, background: "rgba(15,174,146,0.18)", color: "var(--brand-soft)", fontSize: 14, fontWeight: 500, boxShadow: "inset 0 0 0 1px rgba(15,174,146,0.35)" }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                            C'est noté — on vous prévient si ça arrive.
                          </div>
                        ) : (
                          <>
                            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                              <input
                                value={capEmail}
                                onChange={(e) => setCapEmail(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") submitFooter();
                                }}
                                placeholder="votre@email.fr"
                                type="email"
                                style={{ flex: "1 1 200px", minWidth: 0, height: 46, padding: "0 18px", borderRadius: 150, border: "none", background: "#fff", outline: "none", fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--ink)" }}
                              />
                              <Button variant="primary" onDark onClick={submitFooter} disabled={footerBusy}>
                                {footerBusy ? "Envoi…" : "Me prévenir"}
                              </Button>
                            </div>
                            {footerError && <div style={{ fontSize: 12.5, color: "#FF9B8A", marginTop: 8 }}>{footerError}</div>}
                            <div style={{ fontSize: 11.5, color: "rgba(251,251,248,0.5)", marginTop: 10, lineHeight: 1.5 }}>
                              Email utilisé uniquement pour vous prévenir de la disponibilité — aucune prospection.
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Teaser */}
                {vals.showTeaser && (
                  <div style={{ marginTop: 22, background: "#fff", border: "1px solid rgba(11,38,33,0.08)", borderRadius: 16, boxShadow: "var(--shadow-card)", padding: "18px 24px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
                      <span style={{ fontFamily: "'IBM Plex Mono', ui-monospace, monospace", fontSize: 10.5, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--brand-strong)", whiteSpace: "nowrap" }}>Et aussi chez Panora</span>
                      <span style={{ flex: 1, height: 1, background: "rgba(11,38,33,0.08)" }} />
                    </div>
                    {vals.teaserProducts.map((t: any) => (
                      <div key={t.key} style={{ padding: "11px 0", borderBottom: "1px solid rgba(11,38,33,0.05)" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 150 }}>
                              <span style={{ fontSize: 16, lineHeight: 1 }}>{t.emoji}</span>
                              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--grey-800)" }}>{t.name}</span>
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              {t.segments.map((seg: any, idx: number) => (
                                <span key={seg.key + idx} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  {seg.notFirst && <span style={{ color: "var(--text-faint)" }}>·</span>}
                                  <span style={seg.style}>{seg.text}</span>
                                </span>
                              ))}
                            </span>
                          </span>
                          <Button variant="secondary" size="sm" onClick={t.onToggle}>
                            {t.linkLabel}
                          </Button>
                        </div>
                        {t.open && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, paddingLeft: 26 }}>
                            {t.chips.map((ch: any) => (
                              <Badge key={ch.key} tone={ch.tone} icon={ch.icon}>
                                {ch.label}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* ============ NOTIFY MODAL ============ */}
      {CAPTURE_ENABLED && capOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Être prévenu"
          onClick={() => setCapOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            background: "rgba(11,38,33,0.45)",
            backdropFilter: "blur(4px)",
            WebkitBackdropFilter: "blur(4px)",
            animation: "paOverlayIn 160ms ease",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              width: "100%",
              maxWidth: 460,
              background: "#fff",
              borderRadius: 20,
              boxShadow: "var(--shadow-lg)",
              padding: "28px 28px 24px",
              animation: "paModalIn 220ms cubic-bezier(0.22,1,0.36,1)",
            }}
          >
            <button
              onClick={() => setCapOpen(false)}
              aria-label="Fermer"
              style={{
                position: "absolute",
                top: 16,
                right: 16,
                border: "none",
                cursor: "pointer",
                background: "var(--grey-100)",
                color: "var(--ink-soft)",
                width: 30,
                height: 30,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>

            <div style={{ ...eyebrowFaint(10) }}>Être prévenu</div>

            {vals.capDone ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", borderRadius: 12, background: "var(--brand-soft)", color: "var(--brand-strong)", fontSize: 14.5, fontWeight: 500, marginBottom: 16 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  C'est noté — on vous prévient dès que c'est cotable.
                </div>
                {vals.roadmapFooterItems.length > 0 && (
                  <>
                    <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>On vous prévient pour :</div>
                    <NotifyGroups insurers={modalInsurers} products={modalProducts} />
                  </>
                )}
                {capError && <div style={{ fontSize: 12.5, color: "var(--red)", marginTop: 12 }}>{capError}</div>}
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
                  <Button variant="secondary" onClick={() => setCapOpen(false)}>
                    Fermer
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--grey-800)", lineHeight: 1.2, marginBottom: 6 }}>
                  On vous prévient dès que c'est cotable.
                </div>
                <div style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 16 }}>
                  Laissez votre email, on s'occupe du reste.
                </div>
                <NotifyGroups insurers={modalInsurers} products={modalProducts} />
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 16 }}>
                  <input
                    value={capEmail}
                    onChange={(e) => setCapEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitCapture();
                    }}
                    placeholder="votre@email.fr"
                    type="email"
                    autoFocus
                    style={{ flex: "1 1 200px", minWidth: 0, height: 46, padding: "0 18px", borderRadius: 150, border: "1px solid rgba(11,38,33,0.14)", background: "#fff", outline: "none", fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--ink)" }}
                  />
                  <Button variant="primary" onClick={submitCapture} disabled={capBusy}>
                    {capBusy ? "Envoi…" : "Me prévenir"}
                  </Button>
                </div>
                {capError && <div style={{ fontSize: 12.5, color: "var(--red)", marginTop: 10 }}>{capError}</div>}
                <div style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 12, lineHeight: 1.5 }}>
                  Email utilisé uniquement pour vous prévenir de la disponibilité — aucune prospection.
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---- small presentational helpers ----
const monoLabel: S = {
  fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
  fontSize: 10,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "var(--text-faint)",
};

const dropdownSectionLabel: S = {
  fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
  fontSize: 9.5,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "var(--text-faint)",
  padding: "12px 10px 6px",
  borderTop: "1px solid rgba(11,38,33,0.06)",
  marginTop: 4,
};

function eyebrowFaint(marginBottom: number): S {
  return {
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    fontSize: 10.5,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "var(--text-faint)",
    marginBottom,
  };
}

// Turn a submit failure into a message that points at the likely cause.
function captureErrorMessage(e: unknown): string {
  const msg = (e as Error)?.message || "";
  if (/NOTION_TOKEN/i.test(msg)) return "Enregistrement indisponible : NOTION_TOKEN non configuré (voir README).";
  if (/failed to fetch|networkerror/i.test(msg)) return "Serveur injoignable — réessayez.";
  return msg || "Impossible d'enregistrer votre demande — réessayez.";
}

function NotifyLink({ onNotify, className }: { onNotify: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        onNotify();
      }}
      style={{
        border: "none",
        background: "transparent",
        padding: 0,
        fontFamily: "var(--font-sans)",
        fontSize: 11.5,
        fontWeight: 600,
        color: "var(--brand-strong)",
        textDecoration: "underline",
        textUnderlineOffset: 3,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      Être prévenu
    </button>
  );
}

function NaBadge() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 500, color: "var(--grey-300)" }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--grey-200)", flex: "none" }} />
      Pas disponible
    </span>
  );
}

interface NotifyItem {
  key: string;
  name: string;
  emoji?: string;
}

function NotifyGroups({ insurers, products }: { insurers: NotifyItem[]; products: NotifyItem[] }) {
  const label: S = {
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    fontSize: 9.5,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "var(--text-faint)",
    marginBottom: 7,
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {insurers.length > 0 && (
        <div>
          <div style={label}>Assureurs</div>
          <ModalItems items={insurers} />
        </div>
      )}
      {products.length > 0 && (
        <div>
          <div style={label}>Produits</div>
          <ModalItems items={products} />
        </div>
      )}
    </div>
  );
}

function ModalItems({ items }: { items: NotifyItem[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {items.map((it) => (
        <span
          key={it.key}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "5px 13px",
            borderRadius: 150,
            background: "var(--grey-100)",
            fontSize: 13,
            fontWeight: 500,
            color: "var(--ink)",
            boxShadow: "inset 0 0 0 1px rgba(11,38,33,0.08)",
          }}
        >
          {it.emoji && <span style={{ fontSize: 14, lineHeight: 1 }}>{it.emoji}</span>}
          {it.name}
        </span>
      ))}
    </div>
  );
}

// Site header — Panora logo + the two marketing CTAs. The nav (Solutions,
// Mission) and announcement bar live in the Webflow shell; only the logo and
// the "Se connecter" / "Planifier une démo" actions are reproduced here.
const LOGIN_URL = "https://app.panora.co/fr/login";
const DEMO_URL =
  "https://meetings-eu1.hubspot.com/diane-roujou-du-paty?uuid=ba444cbf-40ec-4c3a-9817-5c3ada3bd71c";

const HEADER_H = 72;

function SiteHeader() {
  // Transparent over the hero at the top; frosts into a glass bar once scrolled.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        // Negative margin lets the hero render behind the header so the bar can
        // sit transparently over the dark hero at the top of the page.
        marginBottom: -HEADER_H,
        // Dark evergreen glass keeps the cream logo + CTAs legible over anything.
        background: scrolled ? "rgba(11,38,33,0.55)" : "transparent",
        backdropFilter: scrolled ? "blur(16px) saturate(140%)" : "none",
        WebkitBackdropFilter: scrolled ? "blur(16px) saturate(140%)" : "none",
        borderBottom: scrolled ? "1px solid rgba(251,251,248,0.10)" : "1px solid transparent",
        boxShadow: scrolled ? "0 10px 34px -16px rgba(4,19,16,0.6)" : "none",
        transition:
          "background 300ms ease, backdrop-filter 300ms ease, border-color 300ms ease, box-shadow 300ms ease",
      }}
    >
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "0 32px",
          height: HEADER_H,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <a href="https://www.panora.co" aria-label="Panora — accueil" style={{ display: "inline-flex", textDecoration: "none", color: "var(--grey-000)" }}>
          <PanoraLogo height={28} />
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Button
            variant="secondary"
            onDark
            onClick={() => {
              window.location.href = LOGIN_URL;
            }}
          >
            Se connecter
          </Button>
          <Button
            variant="primary"
            onDark
            arrow
            onClick={() => {
              window.open(DEMO_URL, "_blank", "noopener,noreferrer");
            }}
          >
            Planifier une démo
          </Button>
        </div>
      </div>
    </header>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 500, color: "var(--ink-soft)" }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
      {label}
    </span>
  );
}

function Skeleton({ h }: { h: number }) {
  return (
    <div
      style={{
        height: h,
        borderRadius: 12,
        background: "linear-gradient(90deg, #F3F3EE 25%, #EAEAE3 37%, #F3F3EE 63%)",
        backgroundSize: "600px 100%",
        animation: "paShimmer 1.4s infinite linear",
      }}
    />
  );
}
